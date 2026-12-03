import { render } from '@react-email/render'
import { getEmailConfig } from './config'
import { sendEmail } from './provider-router'
import { AuthActionEmail } from './templates/auth-action'
import type { EmailPayload } from './transport'

// 18 NTF-112 (D-10): the notice to the old address, sent at the same time as
// the confirmation to the new one. It is an account-security email, so it is
// never held and never switchable: the footer says why it was sent.
export const EMAIL_CHANGE_NOTICE_SUBJECT = 'Someone asked to change your Kanvise email.'
export const EMAIL_CHANGE_NOTICE_BODY = 'If this was you, no action is needed. If it wasn\'t, reset your password now.'
export const EMAIL_CHANGE_NOTICE_ACTION = 'Reset password'
const EMAIL_CHANGE_NOTICE_REASON = "You're getting this because someone asked to change the email address on your Kanvise account."

type NoticeSender = (
  payload: EmailPayload,
  options: { event: string; idempotencyKey?: string; providerTimeoutMs?: number },
) => Promise<{ id: string | null; provider: string }>

export function emailChangeNoticeResetUrl(frontendUrl: string, oldEmail: string) {
  return `${frontendUrl.replace(/\/$/, '')}/auth/forgot-password?email=${encodeURIComponent(oldEmail)}`
}

/**
 * Sends the notice to the address the person is leaving. `requestId` names the
 * change request, so asking again sends a new notice and a retry of the same
 * request does not send a second one.
 */
export async function sendEmailChangeNotice(input: {
  oldEmail: string
  requestId: string
  env?: NodeJS.ProcessEnv
  send?: NoticeSender
}) {
  const env = input.env || process.env
  const config = getEmailConfig(env)
  const oldEmail = input.oldEmail.trim().toLowerCase()
  if (!oldEmail) throw new Error('oldEmail is required')
  const frontendUrl = env.FRONTEND_URL!.trim()
  const rendered = <AuthActionEmail
    actionLabel={EMAIL_CHANGE_NOTICE_ACTION}
    actionUrl={emailChangeNoticeResetUrl(frontendUrl, oldEmail)}
    body={EMAIL_CHANGE_NOTICE_BODY}
    heading={EMAIL_CHANGE_NOTICE_SUBJECT}
    logoUrl={config.logoUrl}
    footer={{ kind: 'essential', reason: EMAIL_CHANGE_NOTICE_REASON }}
    preview={EMAIL_CHANGE_NOTICE_SUBJECT}
    hideIgnoreNote
  />
  const payload: EmailPayload = {
    from: config.from,
    to: [oldEmail],
    subject: EMAIL_CHANGE_NOTICE_SUBJECT,
    html: await render(rendered),
    text: await render(rendered, { plainText: true }),
    replyTo: config.replyTo,
  }
  return (input.send || sendEmail)(payload, {
    event: 'email_change_notice',
    idempotencyKey: `email-change-notice:${input.requestId}:${oldEmail}`,
  })
}
