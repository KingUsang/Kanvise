import { getEmailConfig } from './config'
import { formatFrom } from './footer'
import { DEFAULT_ACCOUNT_TIME_ZONE } from './format-email-time'
import { sendEmail } from './provider-router'
import { renderEmail } from './render-email'
import type { PaymentBookingEmailInput, PaymentLinkEmailInput, PaymentReceiptEmailInput } from './types'
import type { EmailPayload } from './transport'

type Common = {
  to: string
  idempotencyKey: string
  /** The reader's zone for every time in the email: theirs, else the account's. */
  timeZone?: string | null
  /** The account's name: the email comes from "Ada's Tutoring via Kanvise", as every other email does. */
  senderName?: string | null
}

async function deliver(event: 'payment_link' | 'payment_receipt' | 'payment_booking', to: string, idempotencyKey: string, rendered: { subject: string; html: string; text: string; headers?: Record<string, string> }, attachments?: EmailPayload['attachments'], senderName?: string | null) {
  const config = getEmailConfig()
  const payload = {
    from: formatFrom(senderName, config.from),
    to: [to],
    ...rendered,
    ...(attachments?.length ? { attachments } : {}),
    ...(config.replyTo ? { replyTo: config.replyTo } : {}),
  }
  const delivery = await sendEmail(payload, { event, idempotencyKey })
  return { id: delivery.id, provider: delivery.provider }
}

/** Sends the payment link to the client. The idempotency key stops a double click sending two. */
export async function sendPaymentLinkEmail(input: PaymentLinkEmailInput & Common) {
  const { to, idempotencyKey, timeZone, senderName, ...template } = input
  const rendered = await renderEmail('payment_link', template, getEmailConfig().logoUrl, { timeZone: timeZone || DEFAULT_ACCOUNT_TIME_ZONE })
  return deliver('payment_link', to, idempotencyKey, rendered, undefined, senderName)
}

export async function sendPaymentReceiptEmail(input: PaymentReceiptEmailInput & Common) {
  const { to, idempotencyKey, timeZone, senderName, ...template } = input
  const rendered = await renderEmail('payment_receipt', template, getEmailConfig().logoUrl, { timeZone: timeZone || DEFAULT_ACCOUNT_TIME_ZONE })
  return deliver('payment_receipt', to, idempotencyKey, rendered, undefined, senderName)
}

/** Booked, cancelled or reminder. A calendar invite rides along on booked and cancelled emails. */
export async function sendPaymentBookingEmail(input: PaymentBookingEmailInput & Common & { attachments?: EmailPayload['attachments'] }) {
  const { to, idempotencyKey, attachments, timeZone, senderName, ...template } = input
  const rendered = await renderEmail('payment_booking', template, getEmailConfig().logoUrl, { timeZone: timeZone || DEFAULT_ACCOUNT_TIME_ZONE })
  return deliver('payment_booking', to, idempotencyKey, rendered, attachments, senderName)
}
