import { sendNotificationEmail } from '../emails/send-notification'
import { notificationRepository, type NotificationRepository } from './repository'
import {
  notificationEmailEvents,
  type NotificationEvent,
  type NotificationFailure,
  type NotificationRequest,
  type NotificationResult,
} from './types'
import { sendWebPushNotification } from '../push/service'
import { holdSentClaim, retryWrite } from '../lib/retry-write'
import { buildUnsubscribeLinks } from '../emails/footer'
import { readerTimeZone, resolveAccountTimeZone } from '../emails/format-email-time'
import { notificationChannelRows, rowDefault, type ChannelRule } from './rows'
import { issueUnsubscribeToken } from './unsubscribe'

type Logger = Pick<Console, 'info' | 'error'>

export type NotificationDependencies = {
  repository: NotificationRepository
  sendEmail: typeof sendNotificationEmail
  logger: Logger
  sendPush?: typeof sendWebPushNotification
  /** Issues the token behind a switchable email's unsubscribe link. */
  issueUnsubscribeToken?: typeof issueUnsubscribeToken
  resolveTimeZone?: typeof resolveAccountTimeZone
}

const defaultDependencies: NotificationDependencies = {
  repository: notificationRepository,
  sendEmail: sendNotificationEmail,
  logger: console,
  sendPush: sendWebPushNotification,
  issueUnsubscribeToken,
  resolveTimeZone: resolveAccountTimeZone,
}

function errorMessage(error: unknown): string {
  return error instanceof Error ? error.message : 'Unknown notification error'
}

export async function deliverNotification<K extends NotificationEvent>(
  request: NotificationRequest<K>,
  dependencies: NotificationDependencies = defaultDependencies,
): Promise<NotificationResult> {
  const result: NotificationResult = {
    event: request.event,
    recipients: 0,
    inAppCreated: 0,
    emailsSent: 0,
    emailsAccepted: 0,
    emailsAlreadySent: 0,
    skippedNoEmail: 0,
    pushSent: 0,
    pushAlreadySent: 0,
    pushSkipped: 0,
    switchedOff: 0,
    failures: [],
  }

  let recipients
  try {
    recipients = await dependencies.repository.resolveRecipients(request.schoolId, request.recipients)
  } catch (error) {
    const message = errorMessage(error)
    result.failures.push({ recipientId: '*', channel: 'recipient', error: message })
    dependencies.logger.error('notification.recipient_resolution_failed', {
      schoolId: request.schoolId, event: request.event, error: message,
    })
    return result
  }

  const tenantRecipients = recipients.filter((recipient) => {
    if (recipient.schoolId === request.schoolId) return true
    result.failures.push({
      recipientId: recipient.id,
      channel: 'recipient',
      error: 'Recipient does not belong to the notification tenant',
    })
    return false
  })
  result.recipients = tenantRecipients.length
  const batchSize = Math.max(1, Math.min(request.batchSize ?? 25, 100))

  // Which switch decides each channel (rows.ts). 'always' is never skipped.
  const defaults = notificationChannelRows[request.event]
  const channelRules: { push: ChannelRule; email: ChannelRule } = {
    push: request.channelRules?.push ?? defaults.push,
    email: request.channelRules?.email ?? defaults.email,
  }
  const switchableRows = [...new Set([channelRules.push, channelRules.email]
    .filter((rule): rule is Exclude<ChannelRule, 'always'> => rule !== 'always'))]

  // Sender name and timezone are the same for every recipient; read them once
  // and only when an email may go out. A failed read falls back to the defaults.
  const emailEvent = notificationEmailEvents[request.event]
  let emailContext: Promise<{ senderName: string | null; timeZone: string }> | null = null
  const loadEmailContext = () => {
    emailContext ??= (async () => {
      let senderName: string | null = request.senderName?.trim() || null
      if (!senderName && dependencies.repository.getAccountName) {
        try { senderName = await dependencies.repository.getAccountName(request.schoolId) } catch (error) {
          dependencies.logger.error('notification.account_name_read_failed', { schoolId: request.schoolId, error: errorMessage(error) })
        }
      }
      const timeZone = await (dependencies.resolveTimeZone || resolveAccountTimeZone)(request.schoolId)
      return { senderName, timeZone }
    })()
    return emailContext
  }

  for (let offset = 0; offset < tenantRecipients.length; offset += batchSize) {
    const batch = tenantRecipients.slice(offset, offset + batchSize)

    // One read per batch. If it fails, the catalogue defaults apply, so people
    // are still reached; the failure is logged.
    const preferences = new Map<string, { pushOn: boolean | null; emailOn: boolean | null }>()
    if (switchableRows.length && dependencies.repository.getPreferences) {
      try {
        const rows = await dependencies.repository.getPreferences(request.schoolId, batch.map((recipient) => recipient.id), switchableRows)
        for (const row of rows) preferences.set(`${row.personId}:${row.rowKey}`, { pushOn: row.pushOn, emailOn: row.emailOn })
      } catch (error) {
        dependencies.logger.error('notification.preferences_read_failed', {
          schoolId: request.schoolId, event: request.event, error: errorMessage(error),
        })
      }
    }
    const channelOn = (recipientId: string, channel: 'push' | 'email') => {
      const rule = channelRules[channel]
      if (rule === 'always') return true
      const saved = preferences.get(`${recipientId}:${rule}`)
      const value = channel === 'push' ? saved?.pushOn : saved?.emailOn
      return value ?? rowDefault(rule, channel)
    }

    await Promise.all(batch.map(async (recipient) => {
      const ledgerEntityId = request.occurrenceKey ? `${request.relatedEntityId}:${request.occurrenceKey}` : request.relatedEntityId
      const channelKey = (channel: 'in_app' | 'push' | 'email') => ({
        schoolId: request.schoolId, event: request.event, relatedEntityId: ledgerEntityId, recipientId: recipient.id, channel,
      })
      let pushDelivered = false
      // Channel state is bookkeeping only: a failure to read or write it must
      // never block delivery or turn into a delivery failure.
      const alreadySent = async (channel: 'in_app' | 'push' | 'email') => {
        try { return Boolean(await dependencies.repository.channelAlreadySent?.(channelKey(channel))) } catch { return false }
      }
      const record = async (channel: 'in_app' | 'push' | 'email', status: 'sent' | 'failed' | 'skipped', message?: string) => {
        try { await dependencies.repository.recordChannel?.(channelKey(channel), status, message) } catch (error) {
          dependencies.logger.error('notification.channel_state_write_failed', { channel, error: errorMessage(error) })
        }
      }

      if (request.channels?.inApp === false) {
        await record('in_app', 'skipped', 'Not requested for this notification')
      } else if (!await alreadySent('in_app')) try {
        const created = await dependencies.repository.createInApp({
          schoolId: request.schoolId,
          recipientId: recipient.id,
          event: request.event,
          title: request.title,
          body: request.body,
          relatedEntityType: request.relatedEntityType,
          relatedEntityId: request.relatedEntityId,
          ...(request.occurrenceKey ? { refresh: true } : {}),
        })
        if (created) result.inAppCreated += 1
        await record('in_app', 'sent')
      } catch (error) {
        result.failures.push({ recipientId: recipient.id, channel: 'in_app', error: errorMessage(error) })
        await record('in_app', 'failed', errorMessage(error))
      }

      const pushSentBefore = request.channels?.push === false ? false : await alreadySent('push')
      pushDelivered = pushSentBefore
      if (request.channels?.push === false) {
        await record('push', 'skipped', 'Not requested for this notification')
      } else if (!pushSentBefore && !channelOn(recipient.id, 'push')) {
        result.switchedOff += 1
        await record('push', 'skipped', 'Switched off')
      } else if (!pushSentBefore) try {
        const push = await (dependencies.sendPush || sendWebPushNotification)({
          userId: recipient.id,
          schoolId: request.schoolId,
          event: request.event,
          relatedEntityId: ledgerEntityId,
          payload: {
            title: request.push.title ?? request.title,
            body: request.push.body,
            url: request.push.url,
            tag: `${request.event}:${request.relatedEntityId}`,
          },
        })
        result.pushSent += push.sent
        result.pushAlreadySent += push.alreadySent
        result.pushSkipped += push.skipped
        pushDelivered = push.sent > 0 || push.alreadySent > 0
        for (const failure of push.failures) {
          result.failures.push({ recipientId: recipient.id, channel: 'push', error: failure.error })
        }
        if (push.failures.length) await record('push', 'failed', push.failures[0].error)
        else await record('push', push.sent || push.alreadySent ? 'sent' : 'skipped')
      } catch (error) {
        result.failures.push({ recipientId: recipient.id, channel: 'push', error: errorMessage(error) })
        await record('push', 'failed', errorMessage(error))
      }

      if (!emailEvent || !request.emailInput) return
      if (request.channels?.email === false) {
        await record('email', 'skipped', 'Not requested for this notification')
        return
      }
      if (request.emailOnlyFor && !request.emailOnlyFor.includes(recipient.id)) {
        await record('email', 'skipped', 'The email is only for some recipients of this notification')
        return
      }
      if (!recipient.email) {
        result.skippedNoEmail += 1
        await record('email', 'skipped', 'Recipient has no email address')
        return
      }
      if (request.emailOnlyWithoutPush && pushDelivered) {
        await record('email', 'skipped', 'Push was delivered')
        return
      }
      if (await alreadySent('email')) {
        result.emailsAlreadySent += 1
        return
      }
      if (!channelOn(recipient.id, 'email')) {
        result.switchedOff += 1
        await record('email', 'skipped', 'Switched off')
        return
      }

      const key = `${request.event}:${ledgerEntityId}:${recipient.id}`
      let providerAccepted = false
      try {
        await dependencies.repository.createDelivery(key, request.event, recipient.email)
        const delivery = await dependencies.repository.getDelivery(key)
        if (delivery.status === 'sent') {
          result.emailsAlreadySent += 1
          await record('email', 'sent')
          return
        }

        // Atomic claim: another worker holding the delivery means it is theirs to send.
        if (!await dependencies.repository.claimDelivery(key)) {
          result.emailsAlreadySent += 1
          return
        }
        const { senderName, timeZone: accountTimeZone } = await loadEmailContext()
        // Every time in the email is in the reader's own zone, else the account's.
        const timeZone = readerTimeZone(recipient.timeZone, accountTimeZone)
        // A switchable email always carries its own unsubscribe link (18 NTF-04).
        const emailRule = channelRules.email
        const unsubscribe = emailRule !== 'always'
          ? buildUnsubscribeLinks(await (dependencies.issueUnsubscribeToken || issueUnsubscribeToken)({
            personId: recipient.id, schoolId: request.schoolId, rowKey: emailRule,
          }))
          : undefined
        const sent = await dependencies.sendEmail(emailEvent, {
          ...request.emailInput({ ...recipient, timeZone }),
          to: recipient.email,
          idempotencyKey: key,
          senderName,
          timeZone,
          ...(unsubscribe ? { unsubscribe } : {}),
        } as never)
        providerAccepted = true
        result.emailsSent += 1
        result.emailsAccepted = (result.emailsAccepted || 0) + 1
        // The provider accepted the message. This is not proof of inbox delivery
        // or a non-bounce outcome. If the ledger write keeps failing the delivery
        // stays claimed (and the claim is held for a day) rather than re-sent.
        const markAccepted = dependencies.repository.markDeliveryAccepted || dependencies.repository.markDeliverySent
        const recorded = await retryWrite(() => markAccepted(key, sent.id))
        if (!recorded) {
          dependencies.logger.error('notification.email_sent_state_write_failed', { key })
          await holdSentClaim('email_deliveries', key)
        }
        await record('email', 'sent')
      } catch (error) {
        if (providerAccepted) return
        const message = errorMessage(error)
        try { await dependencies.repository.markDeliveryFailed(key, message) } catch { /* retain original failure */ }
        result.failures.push({ recipientId: recipient.id, channel: 'email', error: message })
        await record('email', 'failed', message)
      }
    }))
  }

  const logContext = {
    schoolId: request.schoolId,
    relatedEntityType: request.relatedEntityType,
    relatedEntityId: request.relatedEntityId,
    ...result,
    failureCount: result.failures.length,
  }
  if (result.failures.length) dependencies.logger.error('notification.delivery_partial_failure', logContext)
  else dependencies.logger.info('notification.delivery_complete', logContext)
  return result
}
