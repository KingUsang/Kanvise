import { supabase } from '../lib/supabase'
import { formatMinor, type PriceCurrency } from './money'

const db = supabase as any

export type OfferRow = {
  id: string
  school_id: string
  created_by: string
  tutor_id: string
  target: 'lesson' | 'course'
  course_id: string | null
  lesson_id: string | null
  title: string
  price_minor: number
  price_currency: PriceCurrency
  billing: 'once' | 'monthly'
  client_name: string | null
  client_email: string | null
  booking: 'fixed' | 'payer_picks'
  booking_source: 'kanvise' | 'calendly' | null
  duration_minutes: number | null
  token_hash: string
  status: 'active' | 'closed' | 'revoked'
  closed_at: string | null
  email_sent_at: string | null
  created_at: string
}

export const OFFER_COLUMNS = 'id, school_id, created_by, tutor_id, target, course_id, lesson_id, title, price_minor, price_currency, billing, client_name, client_email, booking, booking_source, duration_minutes, token_hash, status, closed_at, email_sent_at, created_at'

export type OfferAvailability =
  | { open: true; seatsLeft: number | null; startsAt: string | null; timezone: string | null }
  | { open: false; reason: 'closed' | 'full' | 'ended' | 'unavailable' | 'paused' }

/**
 * Whether a link can still take a payment, from the live lesson or course.
 * Closed and revoked links, cancelled or started lessons, archived courses and
 * full courses are all refused with their own reason (no dead ends in the UI).
 */
export async function offerAvailability(offer: OfferRow, now = Date.now()): Promise<OfferAvailability> {
  if (offer.status !== 'active') return { open: false, reason: 'closed' }

  const { data: subaccount, error: subError } = await db.from('paystack_subaccounts').select('subaccount_code').eq('school_id', offer.school_id).maybeSingle()
  if (subError) throw subError
  if (!subaccount) return { open: false, reason: 'paused' }

  if (offer.target === 'lesson' && offer.lesson_id) {
    const { data: lesson, error } = await db.from('live_classes').select('status, scheduled_at, timezone').eq('id', offer.lesson_id).eq('school_id', offer.school_id).maybeSingle()
    if (error) throw error
    if (!lesson || lesson.status === 'cancelled') return { open: false, reason: 'unavailable' }
    if (lesson.status !== 'scheduled' || new Date(lesson.scheduled_at).getTime() <= now) return { open: false, reason: 'ended' }
    return { open: true, seatsLeft: null, startsAt: lesson.scheduled_at as string, timezone: (lesson.timezone as string | null) ?? null }
  }

  if (offer.target === 'course') {
    const { data: course, error } = await db.from('courses').select('status, seat_limit, is_sample').eq('id', offer.course_id).eq('school_id', offer.school_id).maybeSingle()
    if (error) throw error
    if (!course || course.status !== 'active' || course.is_sample) return { open: false, reason: 'unavailable' }
    let seatsLeft: number | null = null
    if (course.seat_limit != null) {
      const { data: taken, error: takenError } = await db.from('enrolments').select('student_id').eq('school_id', offer.school_id).eq('course_id', offer.course_id)
      if (takenError) throw takenError
      seatsLeft = Math.max(0, (course.seat_limit as number) - new Set(((taken || []) as Array<{ student_id: string }>).map((row) => row.student_id)).size)
      if (seatsLeft === 0) return { open: false, reason: 'full' }
    }
    return { open: true, seatsLeft, startsAt: null, timezone: null }
  }

  // A payer-picks lesson has no time yet.
  return { open: true, seatsLeft: null, startsAt: null, timezone: null }
}

export function offerPriceDisplay(offer: Pick<OfferRow, 'price_minor' | 'price_currency'>) {
  return formatMinor(offer.price_minor, offer.price_currency)
}

export async function loadOfferByHash(hash: string): Promise<OfferRow | null> {
  const { data, error } = await db.from('payment_offers').select(OFFER_COLUMNS).eq('token_hash', hash).maybeSingle()
  if (error) throw error
  return (data as OfferRow | null) ?? null
}

export async function loadOfferById(schoolId: string, id: string): Promise<OfferRow | null> {
  const { data, error } = await db.from('payment_offers').select(OFFER_COLUMNS).eq('school_id', schoolId).eq('id', id).maybeSingle()
  if (error) throw error
  return (data as OfferRow | null) ?? null
}
