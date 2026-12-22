import { createHash, createHmac } from 'node:crypto'

/*
 * Payment link and booking link tokens.
 *
 * The database stores only sha256(token). The token is HMAC-SHA256(secret, id), so the server can show the same
 * link again (Copy, WhatsApp, Email) without storing it, exactly like the lesson join links (lib/join-links.ts).
 * A closed or revoked link is refused by its row's status, not by forgetting the token.
 */

function secret() {
  const value = process.env.LESSON_LINK_SECRET || process.env.CLASS_LINK_ENCRYPTION_KEY
  if (!value || value.length < 16) throw new Error('LESSON_LINK_SECRET is required to make payment links')
  return value
}

export const PAYMENT_TOKEN_PATTERN = /^[A-Za-z0-9_-]{43}$/

export function offerToken(offerId: string): string {
  return createHmac('sha256', secret()).update(`payment-offer:${offerId}`).digest('base64url')
}

export function bookingToken(orderId: string): string {
  return createHmac('sha256', secret()).update(`payment-booking:${orderId}`).digest('base64url')
}

/** The change-or-cancel link of a booking made through a free booking link. */
export function lessonBookingToken(bookingId: string): string {
  return createHmac('sha256', secret()).update(`lesson-booking:${bookingId}`).digest('base64url')
}

export function hashPaymentToken(token: string): string {
  return createHash('sha256').update(token).digest('hex')
}

function origin() {
  return (process.env.FRONTEND_URL || '').replace(/\/$/, '')
}

export const payUrl = (token: string) => `${origin()}/pay/${encodeURIComponent(token)}`
export const bookUrl = (token: string) => `${origin()}/book/${encodeURIComponent(token)}`
export const pageUrl = (slug: string) => `${origin()}/b/${slug}`
export const returnUrl = () => `${origin()}/pay/return`
/** Where Paystack's Cancel sends the payer (metadata.cancel_action), so a declined or abandoned payment has a way back. */
export const cancelUrl = (reference: string) => `${returnUrl()}?reference=${encodeURIComponent(reference)}&cancelled=1`
