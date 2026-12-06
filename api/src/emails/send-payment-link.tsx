import { getEmailConfig } from './config'
import { sendEmail } from './provider-router'
import { renderEmail } from './render-email'
import type { PaymentBookingEmailInput, PaymentLinkEmailInput, PaymentReceiptEmailInput } from './types'
import type { EmailPayload } from './transport'

type Common = { to: string; idempotencyKey: string }

async function deliver(event: 'payment_link' | 'payment_receipt' | 'payment_booking', to: string, idempotencyKey: string, rendered: { subject: string; html: string; text: string; headers?: Record<string, string> }, attachments?: EmailPayload['attachments']) {
  const config = getEmailConfig()
  const payload = {
    from: config.from,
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
  const { to, idempotencyKey, ...template } = input
  const rendered = await renderEmail('payment_link', template, getEmailConfig().logoUrl)
  return deliver('payment_link', to, idempotencyKey, rendered)
}

export async function sendPaymentReceiptEmail(input: PaymentReceiptEmailInput & Common) {
  const { to, idempotencyKey, ...template } = input
  const rendered = await renderEmail('payment_receipt', template, getEmailConfig().logoUrl)
  return deliver('payment_receipt', to, idempotencyKey, rendered)
}

/** Booked, cancelled or reminder. A calendar invite rides along on booked and cancelled emails. */
export async function sendPaymentBookingEmail(input: PaymentBookingEmailInput & Common & { attachments?: EmailPayload['attachments'] }) {
  const { to, idempotencyKey, attachments, ...template } = input
  const rendered = await renderEmail('payment_booking', template, getEmailConfig().logoUrl)
  return deliver('payment_booking', to, idempotencyKey, rendered, attachments)
}
