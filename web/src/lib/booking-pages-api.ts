import { getApiUrl } from '@/config/api'
import { apiRequest } from '@/lib/api-request'

/** The tutor's own booking links (22 payments and booking, Free booking links). */

export type BookingPage = { id: string; tutor_id: string; tutor_name?: string | null; title: string; duration_minutes: number; active: boolean; url: string; price?: string | null }
/**
 * `hours` says whether the times are the defaults or the tutor's own.
 * `can_create` says whether this person may make a link (admins only today).
 */
export type BookingPages = { pages: BookingPage[]; hours: 'default' | 'own'; can_create?: boolean }

export const bookingPageKeys = { all: ['booking-pages'] as const, list: (accountId: string | null | undefined) => ['booking-pages', accountId ?? null] as const }

const url = (path = '') => `${getApiUrl()}/booking-pages${path}`
const json = (method: string, body: unknown): RequestInit => ({ method, headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) })

export async function fetchBookingPages(): Promise<BookingPages> {
  return (await apiRequest<{ data: BookingPages }>(url(), "We couldn't load your booking links.")).data
}

export async function createBookingPage(input: { title: string; duration_minutes: number; price?: number; currency?: string; tutor_id?: string }) {
  return (await apiRequest<{ data: BookingPage }>(url(), "We couldn't make the booking link. Try again.", json('POST', input))).data
}

export async function setBookingPageActive(id: string, active: boolean) {
  return (await apiRequest<{ data: BookingPage }>(url(`/${encodeURIComponent(id)}`), "We couldn't change the booking link. Try again.", json('PATCH', { active }))).data
}
