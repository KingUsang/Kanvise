import { getApiUrl } from '@/config/api'
import { apiRequest } from '@/lib/api-request'

/*
 * Payouts and payment links (22 payments and booking). Only owners and agency
 * admins call these; the API refuses everyone else, so the screens hide them
 * too and never rely on hiding alone.
 */

export type PayoutAccount = {
  subaccount_code: string
  business_name: string
  bank_code: string
  account_number: string
}

export type Bank = { id: number; name: string; code: string }

const payments = (path: string) => `${getApiUrl()}/payments${path}`
const json = (method: string, body: unknown): RequestInit => ({ method, headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) })

export const paymentQueryKeys = {
  payout: (accountId: string | null | undefined) => ['payments', accountId ?? null, 'payout'] as const,
  banks: ['payments', 'banks'] as const,
}

export async function fetchPayoutAccount(): Promise<PayoutAccount | null> {
  const body = await apiRequest<{ data: { subaccount: PayoutAccount | null } }>(payments('/summary'), "We couldn't load your payout account.")
  return body.data.subaccount ?? null
}

export async function fetchBanks(): Promise<Bank[]> {
  return (await apiRequest<{ data: Bank[] }>(payments('/banks'), "We couldn't load the list of banks.")).data
}

export async function resolveBankAccount(input: { account_number: string; bank_code: string }, signal?: AbortSignal) {
  return (await apiRequest<{ data: { account_name: string } }>(payments('/subaccount/resolve'), "We couldn't check that account. Try again in a minute.", { ...json('POST', input), signal })).data
}

export async function savePayoutAccount(input: { business_name: string; account_number: string; bank_code: string }) {
  return (await apiRequest<{ data: PayoutAccount }>(payments('/subaccount'), "We couldn't save your bank account. Try again.", json('POST', input))).data
}

/** "••••1234" */
export const maskedAccount = (accountNumber: string) => `••••${accountNumber.slice(-4)}`

// ---------------------------------------------------------------------------
// Payment links
// ---------------------------------------------------------------------------

export const PRICE_CURRENCIES = ['NGN', 'USD', 'GBP', 'EUR', 'CAD'] as const
export type PriceCurrency = (typeof PRICE_CURRENCIES)[number]

export const CURRENCY_LABELS: Record<PriceCurrency, string> = {
  NGN: '₦ NGN', USD: '$ USD', GBP: '£ GBP', EUR: '€ EUR', CAD: '$ CAD',
}

export type PaymentLink = {
  id: string
  created_at: string
  target: 'lesson' | 'course'
  course_id: string | null
  lesson_id: string | null
  title: string
  price: { minor: number; currency: PriceCurrency; display: string }
  booking: 'fixed' | 'payer_picks'
  booking_source: 'kanvise' | 'calendly' | null
  client_name: string | null
  client_email: string | null
  email_sent_at: string | null
  status: 'active' | 'closed' | 'revoked' | 'full' | 'ended' | 'unavailable' | 'paused'
  seats_left: number | null
  paid_count: number
  pending_count: number
  url: string
}

export type NewPaymentLink = {
  target: 'lesson' | 'course'
  lesson_id?: string
  course_id?: string
  title?: string
  price: string
  currency: PriceCurrency
  client_name?: string | null
  client_email?: string | null
  send_email?: boolean
  tutor_id?: string
  booking?: 'fixed' | 'payer_picks'
  booking_source?: 'kanvise' | 'calendly'
  duration_minutes?: number
}

const links = (path: string) => `${getApiUrl()}/payment-links${path}`

export async function createPaymentLink(input: NewPaymentLink) {
  return (await apiRequest<{ data: PaymentLink & { emailed: boolean } }>(links(''), "We couldn't create the payment link. Try again.", json('POST', input))).data
}

export async function sendPaymentLink(id: string, input: { email?: string; name?: string }) {
  return (await apiRequest<{ data: { sent_to: string } }>(links(`/${encodeURIComponent(id)}/send`), "We couldn't send the email. Copy the link and send it yourself.", json('POST', input))).data
}

export async function closePaymentLink(id: string) {
  return (await apiRequest<{ data: PaymentLink }>(links(`/${encodeURIComponent(id)}/close`), "We couldn't close the link. Try again.", json('POST', {}))).data
}

/** What a price is worth in naira today. `naira` is null when the rate is unavailable or the price is empty. */
export async function fetchNairaEstimate(currency: PriceCurrency, price: string, signal?: AbortSignal) {
  const query = `?currency=${encodeURIComponent(currency)}&price=${encodeURIComponent(price)}`
  return (await apiRequest<{ data: { rate: number | null; naira: string | null } }>(links(`/rate${query}`), "We couldn't look up the exchange rate.", { signal })).data
}

/** The message a tutor shares on WhatsApp. */
export function whatsappShareUrl(message: string) {
  return `https://wa.me/?text=${encodeURIComponent(message)}`
}

// ---------------------------------------------------------------------------
// Payments page: orders, totals, links list
// ---------------------------------------------------------------------------

export type PaymentPeriod = 'this_month' | 'last_month' | 'all'
export type OrderFilter = 'all' | 'paid' | 'pending' | 'failed' | 'needs_time' | 'refund_needed'

export type PaymentOrder = {
  id: string
  created_at: string
  paid_at: string | null
  status: 'pending' | 'successful' | 'failed' | 'expired' | 'no_seat' | 'duplicate_payment' | 'needs_review'
  payer_name: string
  payer_email: string
  student_name: string | null
  price: { minor: number; currency: PriceCurrency; display: string }
  naira: { kobo: number; display: string; rate: number }
  reference: string
  booking_status: 'not_needed' | 'awaiting' | 'booked'
  lesson_id: string | null
  offer: { id: string; title: string; target: 'lesson' | 'course'; course_id: string | null } | null
}

export type PaymentTotals = {
  period: PaymentPeriod
  collected: { kobo: number; display: string; count: number; also: string | null }
  open_links: number
  needs_time: number
  failed_recent: number
}

export type PaymentsOverview = {
  subaccount: PayoutAccount | null
  subscription: { amount: number; status: string; expires_at: string | null } | null
}

export const paymentsPageKeys = {
  overview: (accountId: string | null | undefined) => ['payments', accountId ?? null, 'overview'] as const,
  totals: (accountId: string | null | undefined, period: PaymentPeriod) => ['payments', accountId ?? null, 'totals', period] as const,
  orders: (accountId: string | null | undefined, filter: OrderFilter, search: string, page: number) => ['payments', accountId ?? null, 'orders', filter, search, page] as const,
  links: (accountId: string | null | undefined) => ['payments', accountId ?? null, 'links'] as const,
  legacy: (accountId: string | null | undefined) => ['payments', accountId ?? null, 'legacy'] as const,
}

export async function fetchPaymentsOverview(): Promise<PaymentsOverview> {
  return (await apiRequest<{ data: PaymentsOverview }>(payments('/summary'), "We couldn't load your payout account.")).data
}

export async function fetchPaymentTotals(period: PaymentPeriod): Promise<PaymentTotals> {
  return (await apiRequest<{ data: PaymentTotals }>(links(`/summary?period=${period}`), "We couldn't load your totals.")).data
}

export async function fetchPaymentOrders(input: { filter: OrderFilter; search: string; page: number }) {
  const query = new URLSearchParams({ page: String(input.page) })
  if (input.filter !== 'all') query.set('status', input.filter)
  if (input.search.trim()) query.set('q', input.search.trim())
  return apiRequest<{ data: PaymentOrder[]; meta: { page: number; page_size: number; total: number } }>(links(`/orders?${query}`), "We couldn't load your payments.")
}

export async function fetchPaymentLinks(): Promise<PaymentLink[]> {
  return (await apiRequest<{ data: PaymentLink[] }>(links(''), "We couldn't load your payment links.")).data
}

export type LegacyPayment = {
  id: string
  status: string
  amount: number
  centre_amount: number
  paid_at: string | null
  created_at: string
  courses?: { name: string } | null
  programmes?: { name: string } | null
  user_profiles?: { first_name: string | null; last_name: string | null } | null
}

/** Earlier course checkouts (students who signed up and bought a published course). */
export async function fetchLegacyPayments(): Promise<LegacyPayment[]> {
  return (await apiRequest<{ data: LegacyPayment[] }>(payments(''), "We couldn't load your course payments.")).data
}

// ---------------------------------------------------------------------------
// Lesson and course pages
// ---------------------------------------------------------------------------

export type PaymentTarget = { lessonId: string; courseId?: undefined } | { courseId: string; lessonId?: undefined }

export const paymentTargetKeys = {
  links: (accountId: string | null | undefined, target: PaymentTarget) => ['payments', accountId ?? null, 'target-links', target.lessonId ?? target.courseId] as const,
  badge: (accountId: string | null | undefined, target: PaymentTarget) => ['payments', accountId ?? null, 'badge', target.lessonId ?? target.courseId] as const,
}

const targetQuery = (target: PaymentTarget) => target.lessonId ? `lesson_id=${encodeURIComponent(target.lessonId)}` : `course_id=${encodeURIComponent(target.courseId!)}`

export async function fetchTargetLinks(target: PaymentTarget): Promise<PaymentLink[]> {
  return (await apiRequest<{ data: PaymentLink[] }>(links(`?${targetQuery(target)}`), "We couldn't load the payment link.")).data
}

/** The read-only chip an agency tutor sees: whether it is paid and the price, nothing else. */
export async function fetchPaidBadge(target: PaymentTarget): Promise<{ paid: boolean; price: string | null }> {
  return (await apiRequest<{ data: { paid: boolean; price: string | null } }>(links(`/badge?${targetQuery(target)}`), "We couldn't load the payment status.")).data
}

// ---------------------------------------------------------------------------
// Availability (a tutor's weekly hours and booking rules)
// ---------------------------------------------------------------------------

export type HoursWindow = { weekday: number; start: string; end: string }
export type BookingRules = { timezone: string; min_notice_minutes: number; buffer_minutes: number; horizon_days: number; cancel_notice_hours: number }
export type Availability = { tutor_id: string; windows: HoursWindow[]; settings: BookingRules }

export const availabilityKeys = {
  mine: (accountId: string | null | undefined, tutorId?: string) => ['availability', accountId ?? null, tutorId ?? 'me'] as const,
}

export async function fetchAvailability(tutorId?: string): Promise<Availability> {
  const query = tutorId ? `?tutor_id=${encodeURIComponent(tutorId)}` : ''
  return (await apiRequest<{ data: Availability }>(`${getApiUrl()}/availability${query}`, "We couldn't load your hours.")).data
}

export async function saveAvailability(input: { tutor_id?: string; windows: HoursWindow[]; settings: BookingRules }): Promise<Availability> {
  return (await apiRequest<{ data: Availability }>(`${getApiUrl()}/availability`, "We couldn't save your hours. Try again.", json('PUT', input))).data
}

export type CalendlyStatus = { configured: boolean; connected: boolean; email: string | null; event_type: { uri: string; name: string | null } | null }
export type CalendlyEventType = { uri: string; name: string; duration: number }
export const calendlyKeys = { status: (accountId: string | null | undefined) => ['calendly', accountId ?? null, 'status'] as const }

export async function fetchCalendlyStatus(): Promise<CalendlyStatus> {
  return (await apiRequest<{ data: CalendlyStatus }>(`${getApiUrl()}/calendly/status`, "We couldn't check Calendly.")).data
}
export async function startCalendlyConnect(): Promise<string> {
  return (await apiRequest<{ data: { url: string } }>(`${getApiUrl()}/calendly/connect`, "We couldn't start the Calendly connection. Try again.", json('POST', {}))).data.url
}
export async function fetchCalendlyEventTypes(): Promise<CalendlyEventType[]> {
  return (await apiRequest<{ data: CalendlyEventType[] }>(`${getApiUrl()}/calendly/event-types`, "We couldn't load your Calendly event types.")).data
}
export async function chooseCalendlyEventType(input: { uri: string; name: string }) {
  return (await apiRequest<{ data: { uri: string; name: string } }>(`${getApiUrl()}/calendly/event-type`, "We couldn't save that event type. Try again.", json('PUT', input))).data
}
export async function disconnectCalendly() {
  await apiRequest(`${getApiUrl()}/calendly`, "We couldn't disconnect Calendly. Try again.", { method: 'DELETE' })
}
