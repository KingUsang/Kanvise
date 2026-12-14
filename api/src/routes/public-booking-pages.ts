import { randomUUID } from 'node:crypto'
import { Hono } from 'hono'
import { z } from 'zod'
import { supabase } from '../lib/supabase'
import { clientAddress, createIpRateLimiter } from '../lib/ip-rate-limit'
import { loadBookingSettings, loadFreeSlots } from '../payments/booking'
import { ensureStudentRecord } from '../payments/confirm-order'
import { bookUrl, hashPaymentToken, lessonBookingToken, offerToken } from '../payments/tokens'
import { loadOfferById, offerAvailability, offerPriceDisplay } from '../payments/offers'
import { BOOK_ERRORS } from './public-booking'
import { browserTimezoneField, saveBrowserTimezone } from '../lib/person-timezone'

/*
 * The public booking page (/b/:slug). Anyone with the link may take a free time
 * with a name and an email. On a priced page they pick a time, then pay for it
 * through the payment link's checkout, which holds the time meanwhile. Every rule that matters is enforced again inside
 * book_free_lesson, which also caps upcoming bookings per email.
 */

export const publicBookingPagesRouter = new Hono()

const db = supabase as any
const viewLimiter = createIpRateLimiter({ limit: 120, windowMs: 10 * 60_000 })
const writeLimiter = createIpRateLimiter({ limit: 10, windowMs: 10 * 60_000 })
const OFF = { error: 'This link is turned off.', code: 'LINK_NOT_FOUND' }
/** How long hold_booking_time keeps a time while someone pays. */
const HOLD_MINUTES = 20

function limited(c: any, limiter: { hit: (key: string) => number | null }) {
  const retryAfter = limiter.hit(clientAddress(c))
  if (retryAfter === null) return null
  c.header('Retry-After', String(retryAfter))
  return c.json({ error: 'Too many requests. Try again in a moment.', code: 'RATE_LIMITED' }, 429)
}

async function loadPage(slug: string) {
  if (!/^[a-z0-9-]{3,60}$/.test(slug)) return null
  const { data: page, error } = await db.from('booking_pages').select('id, school_id, tutor_id, title, duration_minutes, active, created_by, offer_id').eq('slug', slug).maybeSingle()
  if (error) throw error
  if (!page || !page.active) return null
  const { data: tutor } = await db.from('user_profiles').select('first_name, last_name').eq('id', page.tutor_id).maybeSingle()
  return { page, tutorName: [tutor?.first_name, tutor?.last_name].filter(Boolean).join(' ') || 'Your tutor' }
}

/** `leadMinutes` drops times too close to still be bookable after a payment that takes that long. */
async function freeTimes(page: { school_id: string; tutor_id: string; duration_minutes: number }, leadMinutes = 0) {
  const settings = await loadBookingSettings(page.school_id, page.tutor_id)
  const from = new Date()
  const to = new Date(from.getTime() + settings.horizon_days * 86_400_000)
  const found = await loadFreeSlots({ schoolId: page.school_id, tutorId: page.tutor_id, durationMinutes: page.duration_minutes, from, to })
  const earliest = from.getTime() + (settings.min_notice_minutes + leadMinutes) * 60_000
  return found.slots.filter((slot) => leadMinutes === 0 || slot.getTime() >= earliest).map((slot) => slot.toISOString())
}

const unavailable = (c: any, error: unknown, what: string) => {
  console.error(`[public-booking-pages] ${what} failed`, { message: (error as any)?.message || 'unknown' })
  return c.json({ error: "Booking isn't available right now. Try again in a moment.", code: 'BOOKING_UNAVAILABLE' }, 503)
}

publicBookingPagesRouter.get('/:slug', async (c) => {
  const blocked = limited(c, viewLimiter)
  if (blocked) return blocked
  try {
    const found = await loadPage(c.req.param('slug') ?? '')
    if (!found) return c.json(OFF, 404)
    const info = { title: found.page.title, tutor_name: found.tutorName, duration_minutes: found.page.duration_minutes }
    if (found.page.offer_id) {
      const offer = await loadOfferById(found.page.school_id, found.page.offer_id)
      if (!offer || !(await offerAvailability(offer)).open) return c.json(OFF, 404)
      return c.json({ data: { ...info, slots: await freeTimes(found.page, HOLD_MINUTES), price: offerPriceDisplay(offer), currency: offer.price_currency, pay_token: offerToken(offer.id) } })
    }
    return c.json({ data: { ...info, slots: await freeTimes(found.page) } })
  } catch (error) {
    return unavailable(c, error, 'view')
  }
})

const bookSchema = z.object({
  starts_at: z.string().datetime(),
  name: z.string().trim().min(1).max(120),
  email: z.string().trim().toLowerCase().email().max(254),
  timezone: browserTimezoneField,
}).strict()

publicBookingPagesRouter.post('/:slug', async (c) => {
  const blocked = limited(c, writeLimiter)
  if (blocked) return blocked
  const parsed = bookSchema.safeParse(await c.req.json().catch(() => null))
  if (!parsed.success) return c.json({ error: 'Add your name and a valid email.', code: 'VALIDATION_ERROR', details: { field: String(parsed.error.issues[0]?.path[0] ?? 'body') } }, 400)
  try {
    const found = await loadPage(c.req.param('slug') ?? '')
    if (!found) return c.json(OFF, 404)
    if (found.page.offer_id) return c.json({ error: 'This lesson is paid for first. Open the link again.', code: 'PAYMENT_REQUIRED' }, 409)
    const start = new Date(parsed.data.starts_at).toISOString()
    // Checked before the student is added, so a bad request leaves nothing behind.
    if (!(await freeTimes(found.page)).includes(start)) return c.json({ error: 'Someone just took that time. Pick another.', code: 'SLOT_TAKEN' }, 409)
    const student = await ensureStudentRecord({ schoolId: found.page.school_id, invitedBy: found.page.created_by, name: parsed.data.name, email: parsed.data.email, phone: null })
    if ('refused' in student) return c.json({ error: "That email belongs to the teaching team. Use the student's email.", code: 'STAFF_EMAIL' }, 409)
    await saveBrowserTimezone(student.studentId, parsed.data.timezone)
    const id = randomUUID()
    const token = lessonBookingToken(id)
    const { error } = await db.rpc('book_free_lesson', {
      p_booking_id: id, p_page_id: found.page.id, p_student_id: student.studentId, p_name: parsed.data.name,
      p_email: parsed.data.email, p_token_hash: hashPaymentToken(token), p_start: start,
    })
    if (error) {
      const known = BOOK_ERRORS.find(([code]) => String(error.message || '').includes(code))
      if (known) return c.json({ error: known[3], code: known[2] }, known[1] as any)
      throw error
    }
    return c.json({ data: { starts_at: start, manage_url: bookUrl(token) } }, 201)
  } catch (error) {
    return unavailable(c, error, 'book')
  }
})
