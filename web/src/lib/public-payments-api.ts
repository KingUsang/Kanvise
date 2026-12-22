import { getApiUrl } from '@/config/api'
import { ApiRequestError, parseApiResponse } from '@/lib/api-request'
import { browserTimezone } from '@/lib/browser-timezone'

/*
 * The payer's side of a payment link (22 payments and booking). No sign-in:
 * the unguessable link is the only credential, so these calls use plain fetch
 * with no account headers.
 */

export type PublicOffer = {
  title: string
  target: 'lesson' | 'course'
  tutor_name: string
  school_name: string
  price: string
  currency: string
  rate_unavailable: boolean
  booking: 'fixed' | 'payer_picks'
  duration_minutes: number | null
  client_name: string | null
  open: boolean
  closed_reason: string | null
  closed_message: string | null
  seats_left: number | null
  starts_at: string | null
  timezone: string | null
}

export type CheckoutInput = { name: string; email: string; phone?: string; starts_at?: string }
export type OrderStatus = { status: string; title: string | null; price: string; booking_status: string; starts_at?: string | null; time_lost?: boolean }

const base = () => `${getApiUrl()}/public/pay`

async function call<T>(path: string, fallback: string, init?: RequestInit): Promise<T> {
  let response: Response
  try {
    response = await fetch(`${base()}${path}`, { ...init, cache: 'no-store' })
  } catch {
    throw new ApiRequestError(0, fallback)
  }
  return parseApiResponse<T>(response, fallback)
}

export async function fetchOffer(token: string) {
  return (await call<{ data: PublicOffer }>(`/${encodeURIComponent(token)}`, "We couldn't open this payment link. Try again.")).data
}

export async function startCheckout(token: string, input: CheckoutInput, idempotencyKey: string) {
  return (await call<{ data: { authorization_url: string; reference: string; booking_token?: string } }>(`/${encodeURIComponent(token)}/checkout`, "We couldn't start your payment. Try again.", {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', 'Idempotency-Key': idempotencyKey },
    body: JSON.stringify({ ...input, timezone: browserTimezone() }),
  })).data
}

/** The page the payer paid from stays in the tab, so Cancel on Paystack can offer it again. */
const backKey = (reference: string) => `kanvise.pay-back.${reference}`
export function rememberPayBack(reference: string, path: string) {
  try { window.sessionStorage.setItem(backKey(reference), path) } catch { /* private window: they open their link again */ }
}
export function payBack(reference: string) {
  try {
    const path = window.sessionStorage.getItem(backKey(reference))
    // Only a page on this site: a path, never another address.
    return path && path.startsWith('/') && !path.startsWith('//') ? path : null
  } catch { return null }
}

/** The pass to the booking page stays in the tab that paid, for the return from Paystack. */
const passKey = (reference: string) => `kanvise.booking.${reference}`
export function rememberBookingPass(reference: string, token: string) {
  try { window.sessionStorage.setItem(passKey(reference), token) } catch { /* private window: the email has the link */ }
}
export function bookingPass(reference: string) {
  try { return window.sessionStorage.getItem(passKey(reference)) } catch { return null }
}

export async function fetchOrderStatus(reference: string) {
  return (await call<{ data: OrderStatus }>(`/orders/${encodeURIComponent(reference)}`, "We couldn't check your payment. Try again.")).data
}
