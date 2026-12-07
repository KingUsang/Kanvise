import { getEmailConfig } from './config'
import { sendEmail } from './provider-router'
import { renderEmail } from './render-email'

export async function sendStudentInvitation(input: {
  to: string
  inviteUrl: string
  invitedByName: string
  schoolName: string
  programmeName: string
  expiresAt: string
  /** Stops a retried send delivering twice. Omit for a person-triggered send. */
  idempotencyKey?: string
}) {
  const config = getEmailConfig()
  const { to, idempotencyKey, ...templateInput } = input
  const rendered = await renderEmail('student_invitation', templateInput, config.logoUrl)
  const delivery = await sendEmail({
    from: config.from,
    to: [to],
    ...rendered,
    ...(config.replyTo ? { replyTo: config.replyTo } : {}),
  }, { event: 'student_invitation', ...(idempotencyKey ? { idempotencyKey } : {}) })
  return { id: delivery.id, provider: delivery.provider }
}
