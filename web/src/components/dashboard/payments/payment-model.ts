import { PRICE_CURRENCIES, type PriceCurrency } from '@/lib/payments-api'

/*
 * The price fields shared by the lesson and course wizards (22 payments and
 * booking): Free or Paid, the price in any supported currency, and the
 * client's email for the payment link.
 */

export type PaymentValues = {
  paid: boolean
  /** What the tutor typed, e.g. "20" or "20.50". */
  price: string
  currency: PriceCurrency
  clientName: string
  clientEmail: string
  emailLink: boolean
}

export type PaymentErrors = { price?: string; clientEmail?: string }

export const PAYMENT_MESSAGES = {
  price: 'Enter a price greater than zero.',
  clientEmail: 'Enter a valid email address.',
  emailNeeded: "Add the client's email to send the link.",
} as const

const CURRENCY_KEY = 'kanvise:last-price-currency'

/** The currency the tutor used last, else naira. Safe on the server and in private windows. */
export function lastCurrency(): PriceCurrency {
  try {
    const stored = typeof window === 'undefined' ? null : window.localStorage.getItem(CURRENCY_KEY)
    return (PRICE_CURRENCIES as readonly string[]).includes(stored ?? '') ? (stored as PriceCurrency) : 'NGN'
  } catch {
    return 'NGN'
  }
}

export function rememberCurrency(currency: PriceCurrency) {
  try { window.localStorage.setItem(CURRENCY_KEY, currency) } catch { /* private window: nothing to remember */ }
}

export function emptyPaymentValues(): PaymentValues {
  return { paid: false, price: '', currency: 'NGN', clientName: '', clientEmail: '', emailLink: false }
}

/** A typed price as a positive number with at most 2 decimals, or null. */
export function parsePrice(text: string): number | null {
  const trimmed = text.trim().replace(/,/g, '')
  if (!/^\d+(\.\d{1,2})?$/.test(trimmed)) return null
  const value = Number(trimmed)
  return Number.isFinite(value) && value > 0 && value <= 1_000_000_000 ? value : null
}

const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/

export function validatePayment(values: PaymentValues): PaymentErrors {
  if (!values.paid) return {}
  const errors: PaymentErrors = {}
  if (parsePrice(values.price) === null) errors.price = PAYMENT_MESSAGES.price
  const email = values.clientEmail.trim()
  if (email && !EMAIL.test(email)) errors.clientEmail = PAYMENT_MESSAGES.clientEmail
  else if (values.emailLink && !email) errors.clientEmail = PAYMENT_MESSAGES.emailNeeded
  return errors
}

/** The request body for the payment link of something just created. */
export function toLinkInput(values: PaymentValues, target: { lessonId: string } | { courseId: string }, title: string) {
  const email = values.clientEmail.trim()
  return {
    ...('lessonId' in target ? { target: 'lesson' as const, lesson_id: target.lessonId } : { target: 'course' as const, course_id: target.courseId }),
    title,
    price: values.price.trim().replace(/,/g, ''),
    currency: values.currency,
    ...(values.clientName.trim() ? { client_name: values.clientName.trim() } : {}),
    ...(email ? { client_email: email, send_email: values.emailLink } : {}),
  }
}

/** A payment link for one lesson the payer will time after paying. No lesson exists until they pick. */
export function toPickLinkInput(values: PaymentValues, input: { title: string; tutorId?: string; minutes: number; source?: 'kanvise' | 'calendly' }) {
  const email = values.clientEmail.trim()
  return {
    target: 'lesson' as const,
    title: input.title,
    price: values.price.trim().replace(/,/g, ''),
    currency: values.currency,
    ...(input.tutorId ? { tutor_id: input.tutorId } : {}),
    booking: 'payer_picks' as const,
    booking_source: input.source ?? ('kanvise' as const),
    duration_minutes: input.minutes,
    ...(values.clientName.trim() ? { client_name: values.clientName.trim() } : {}),
    ...(email ? { client_email: email, send_email: values.emailLink } : {}),
  }
}

/** The line shown under the price: "Payment link: £20.00". */
export function priceSummary(values: PaymentValues) {
  const amount = parsePrice(values.price)
  if (!values.paid || amount === null) return 'Free'
  return new Intl.NumberFormat(values.currency === 'NGN' ? 'en-NG' : 'en', { style: 'currency', currency: values.currency }).format(amount)
}
