import { getApiUrl } from '@/config/api'
import { ApiRequestError, parseApiResponse } from '@/lib/api-request'
import { browserTimezone } from '@/lib/browser-timezone'

/** The payer's booking page (22 payments and booking). No sign-in: the link in the receipt is the credential. */

export type BookingView = {
  title: string
  /** Booked through a free booking link, so nothing was paid. */
  free?: boolean
  tutor_name: string
  payer_name: string
  duration_minutes: number
  source: 'kanvise' | 'calendly'
  calendly_url: string | null
  payer_email: string
  status: 'awaiting' | 'booked'
  tutor_timezone: string
  cancel_notice_hours: number
  lesson: { starts_at: string; timezone: string; can_change: boolean } | null
}

export type SlotsView = { slots: string[]; tutor_timezone: string; has_hours: boolean }

const base = () => `${getApiUrl()}/public/book`

async function call<T>(path: string, fallback: string, init?: RequestInit): Promise<T> {
  let response: Response
  try {
    response = await fetch(`${base()}${path}`, { ...init, cache: 'no-store' })
  } catch {
    throw new ApiRequestError(0, fallback)
  }
  return parseApiResponse<T>(response, fallback)
}

const post = (body: unknown): RequestInit => ({ method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) })

export async function fetchBooking(token: string) {
  return (await call<{ data: BookingView }>(`/${encodeURIComponent(token)}`, "We couldn't open your booking page. Try again.")).data
}

export async function fetchSlots(token: string, from: Date, to: Date) {
  const query = `?from=${encodeURIComponent(from.toISOString())}&to=${encodeURIComponent(to.toISOString())}`
  return (await call<{ data: SlotsView }>(`/${encodeURIComponent(token)}/slots${query}`, "We couldn't load the free times. Try again.")).data
}

export async function bookSlot(token: string, startsAt: string) {
  return (await call<{ data: { starts_at: string } }>(`/${encodeURIComponent(token)}`, "We couldn't book that time. Try again.", post({ starts_at: startsAt, timezone: browserTimezone() }))).data
}

export async function cancelBooking(token: string) {
  return (await call<{ data: { status: 'awaiting' } }>(`/${encodeURIComponent(token)}/cancel`, "We couldn't cancel the lesson. Try again.", post({}))).data
}

export async function confirmCalendlyBooking(token: string, eventUri: string) {
  return (await call<{ data: { starts_at: string } }>(`/${encodeURIComponent(token)}/calendly`, "We couldn't confirm your Calendly booking. Try again.", post({ event_uri: eventUri }))).data
}

/** A tutor's booking link (/b/:slug). Anyone who has it may take a free time. */
export type BookingPageView = { title: string; tutor_name: string; duration_minutes: number; slots: string[]; price?: string; currency?: string; pay_token?: string }

const pagePath = (slug: string) => `${getApiUrl()}/public/booking-page/${encodeURIComponent(slug)}`

async function callPage<T>(slug: string, fallback: string, init?: RequestInit): Promise<T> {
  let response: Response
  try {
    response = await fetch(pagePath(slug), { ...init, cache: 'no-store' })
  } catch {
    throw new ApiRequestError(0, fallback)
  }
  return parseApiResponse<T>(response, fallback)
}

export async function fetchBookingPage(slug: string) {
  return (await callPage<{ data: BookingPageView }>(slug, "We couldn't open this page. Try again.")).data
}

export async function bookFreeLesson(slug: string, input: { starts_at: string; name: string; email: string }) {
  return (await callPage<{ data: { starts_at: string; manage_url: string } }>(slug, "We couldn't book that time. Try again.", post({ ...input, timezone: browserTimezone() }))).data
}
