import { render } from '@react-email/render'
import { getEmailConfig } from './config'
import { sendEmail } from './provider-router'
import { AuthActionEmail } from './templates/auth-action'
import type { EmailPayload } from './transport'

export const DATA_EXPORT_READY_SUBJECT = 'Your Kanvise export is ready'
export const DATA_EXPORT_READY_ACTION = 'Download export'
const DATA_EXPORT_READY_REASON = "You're getting this because you asked Kanvise to prepare an export."

type NoticeSender = (
  payload: EmailPayload,
  options: { event: string; idempotencyKey?: string; providerTimeoutMs?: number },
) => Promise<{ id: string | null; provider: string }>

export async function sendDataExportReadyNotice(input: {
  email: string
  exportToken: string
  exportId: string
  env?: NodeJS.ProcessEnv
  send?: NoticeSender
}) {
  const env = input.env || process.env
  const config = getEmailConfig(env)
  const email = input.email.trim().toLowerCase()
  if (!email) throw new Error('email is required')
  if (!input.exportToken.trim()) throw new Error('exportToken is required')
  const frontendUrl = env.FRONTEND_URL!.trim().replace(/\/$/, '')
  const actionUrl = `${frontendUrl}/dashboard/settings?section=data&export=${encodeURIComponent(input.exportToken)}`
  const rendered = <AuthActionEmail
    actionLabel={DATA_EXPORT_READY_ACTION}
    actionUrl={actionUrl}
    body="Your requested export is ready. The download link works for 7 days."
    heading={DATA_EXPORT_READY_SUBJECT}
    logoUrl={config.logoUrl}
    footer={{ kind: 'essential', reason: DATA_EXPORT_READY_REASON }}
    preview={DATA_EXPORT_READY_SUBJECT}
    hideIgnoreNote
  />
  const payload: EmailPayload = {
    from: config.from,
    to: [email],
    subject: DATA_EXPORT_READY_SUBJECT,
    html: await render(rendered),
    text: await render(rendered, { plainText: true }),
    replyTo: config.replyTo,
  }
  return (input.send || sendEmail)(payload, {
    event: 'data_export_ready',
    idempotencyKey: `data-export-ready:${input.exportId}:${email}`,
  })
}
