import { Hono } from 'hono'
import { z } from 'zod'
import { supabase } from '../lib/supabase'
import { clientAddress, createIpRateLimiter } from '../lib/ip-rate-limit'
import { loadBookingSettings, loadFreeSlots } from '../payments/booking'
import { hashPaymentToken, PAYMENT_TOKEN_PATTERN } from '../payments/tokens'
import { CalendlyError, createSingleUseLink, getEvent, getInviteeEmails } from '../calendly/client'
import { loadConnection, validAccessToken } from '../calendly/connection'
import { browserTimezoneField, saveBrowserTimezone } from '../lib/person-timezone'

/*
 * Payer picks a time (22 payments and booking, section 4). The booking link in
 * the receipt is the only credential. It can book, change or cancel the one paid
 * lesson it belongs to, and shows no payment details. Every rule that matters
 * (hours, notice, clashes) is enforced again inside book_paid_lesson.
 */

export const publicBookingRouter = new Hono()

const db = supabase as any
const viewLimiter = createIpRateLimiter({ limit: 120, windowMs: 10 * 60_000 })
const writeLimiter = createIpRateLimiter({ limit: 30, windowMs: 10 * 60_000 })
const NOT_FOUND = { error: 'This booking link is not available.', code: 'LINK_NOT_FOUND' }
// The month calendar asks for everything bookable at once.
const MAX_RANGE_MS = 124 * 86_400_000

function limited(c: any, limiter: { hit: (key: string) => number | null }) {
  const retryAfter = limiter.hit(clientAddress(c))
  if (retryAfter === null) return null
  c.header('Retry-After', String(retryAfter))
  return c.json({ error: 'Too many requests. Try again in a moment.', code: 'RATE_LIMITED' }, 429)
}

async function loadBooking(token: string) {
  if (!PAYMENT_TOKEN_PATTERN.test(token)) return null
  const hash = hashPaymentToken(token)
  const { data: order, error } = await db.from('payment_orders')
    .select('id, school_id, offer_id, status, booking_status, lesson_id, payer_name, payer_email, student_email, student_id, calendly_link')
    .eq('booking_token_hash', hash).maybeSingle()
  if (error) throw error
  if (!order) return loadFreeBooking(hash)
  if (order.status !== 'successful') return null
  const { data: offer, error: offerError } = await db.from('payment_offers')
    .select('title, tutor_id, duration_minutes, booking, booking_source').eq('id', order.offer_id).maybeSingle()
  if (offerError) throw offerError
  if (!offer || offer.booking !== 'payer_picks') return null
  return { free: null, order, offer, tutorName: await tutorNameOf(offer.tutor_id) }
}

async function tutorNameOf(tutorId: string) {
  const { data: tutor } = await db.from('user_profiles').select('first_name, last_name').eq('id', tutorId).maybeSingle()
  return [tutor?.first_name, tutor?.last_name].filter(Boolean).join(' ') || 'Your tutor'
}

/** A booking made through a free booking link, shaped like a paid order so the page treats both alike. */
async function loadFreeBooking(hash: string) {
  const { data: booking, error } = await db.from('lesson_bookings')
    .select('id, school_id, page_id, student_id, lesson_id, status, booker_name, booker_email').eq('manage_token_hash', hash).maybeSingle()
  if (error) throw error
  if (!booking) return null
  const { data: page, error: pageError } = await db.from('booking_pages').select('title, tutor_id, duration_minutes').eq('id', booking.page_id).maybeSingle()
  if (pageError) throw pageError
  if (!page) return null
  return {
    free: { pageId: booking.page_id as string, studentId: booking.student_id as string },
    order: { id: booking.id, school_id: booking.school_id, booking_status: booking.status, lesson_id: booking.lesson_id, payer_name: booking.booker_name, payer_email: booking.booker_email, student_email: null as string | null, student_id: booking.student_id as string | null, calendly_link: null as string | null },
    offer: { title: page.title, tutor_id: page.tutor_id, duration_minutes: page.duration_minutes, booking_source: 'kanvise' },
    tutorName: await tutorNameOf(page.tutor_id),
  }
}

/**
 * The Calendly page for this order, or null when Calendly cannot be used (tutor
 * disconnected, plan refuses, Calendly down). Then the payer books from the
 * tutor's Kanvise hours instead, so a paid lesson never gets stuck.
 */
async function calendlyPage(booking: NonNullable<Awaited<ReturnType<typeof loadBooking>>>): Promise<string | null> {
  if (booking.offer.booking_source !== 'calendly') return null
  if (booking.order.calendly_link) return booking.order.calendly_link
  try {
    const connection = await loadConnection(booking.order.school_id, booking.offer.tutor_id)
    if (!connection?.event_type_uri) return null
    const token = await validAccessToken(connection)
    if (!token) return null
    const link = await createSingleUseLink(token, connection.event_type_uri)
    await db.from('payment_orders').update({ calendly_link: link, updated_at: new Date().toISOString() }).eq('id', booking.order.id)
    return link
  } catch (error) {
    console.error('[public-booking] calendly link failed', { status: error instanceof CalendlyError ? error.status : null })
    return null
  }
}

const unavailable = (c: any) => c.json({ error: "Booking isn't available right now. Try again in a moment.", code: 'BOOKING_UNAVAILABLE' }, 503)

// GET /public/book/:token ------------------------------------------------------------------

publicBookingRouter.get('/:token', async (c) => {
  const blocked = limited(c, viewLimiter)
  if (blocked) return blocked
  try {
    const booking = await loadBooking(c.req.param('token') ?? '')
    if (!booking) return c.json(NOT_FOUND, 404)
    const settings = await loadBookingSettings(booking.order.school_id, booking.offer.tutor_id)
    let lesson: { starts_at: string; timezone: string; can_change: boolean } | null = null
    if (booking.order.booking_status === 'booked' && booking.order.lesson_id) {
      const { data } = await db.from('live_classes').select('scheduled_at, status, timezone').eq('id', booking.order.lesson_id).maybeSingle()
      if (data && data.status === 'scheduled') {
        lesson = {
          starts_at: data.scheduled_at, timezone: data.timezone || settings.timezone,
          can_change: new Date(data.scheduled_at).getTime() >= Date.now() + settings.cancel_notice_hours * 3_600_000,
        }
      }
    }
    const calendly = lesson ? null : await calendlyPage(booking)
    return c.json({
      data: {
        title: booking.offer.title, free: Boolean(booking.free), tutor_name: booking.tutorName, payer_name: booking.order.payer_name, payer_email: booking.order.payer_email,
        duration_minutes: booking.offer.duration_minutes, source: calendly ? 'calendly' : 'kanvise', calendly_url: calendly,
        status: lesson ? 'booked' : 'awaiting', tutor_timezone: settings.timezone, cancel_notice_hours: settings.cancel_notice_hours, lesson,
      },
    })
  } catch (error) {
    console.error('[public-booking] view failed', { message: error instanceof Error ? error.message : 'unknown' })
    return unavailable(c)
  }
})

// GET /public/book/:token/slots?from=&to= ---------------------------------------------------

publicBookingRouter.get('/:token/slots', async (c) => {
  const blocked = limited(c, viewLimiter)
  if (blocked) return blocked
  try {
    const booking = await loadBooking(c.req.param('token') ?? '')
    if (!booking) return c.json(NOT_FOUND, 404)
    if (booking.order.booking_status !== 'awaiting') return c.json({ error: 'This lesson already has a time.', code: 'ALREADY_BOOKED' }, 409)
    const from = new Date(c.req.query('from') || Date.now())
    const to = new Date(c.req.query('to') || from.getTime() + 7 * 86_400_000)
    if (Number.isNaN(from.getTime()) || Number.isNaN(to.getTime()) || to <= from || to.getTime() - from.getTime() > MAX_RANGE_MS) {
      return c.json({ error: 'Choose a shorter range.', code: 'VALIDATION_ERROR', details: { field: 'range' } }, 400)
    }
    const found = await loadFreeSlots({ schoolId: booking.order.school_id, tutorId: booking.offer.tutor_id, durationMinutes: booking.offer.duration_minutes, from, to })
    return c.json({ data: { slots: found.slots.map((slot) => slot.toISOString()), tutor_timezone: found.settings.timezone, has_hours: found.hasHours } })
  } catch (error) {
    console.error('[public-booking] slots failed', { message: error instanceof Error ? error.message : 'unknown' })
    return unavailable(c)
  }
})

// POST /public/book/:token ------------------------------------------------------------------

export const BOOK_ERRORS: Array<[string, number, string, string]> = [
  ['SLOT_TAKEN', 409, 'SLOT_TAKEN', 'Someone just took that time. Pick another.'],
  ['OUTSIDE_HOURS', 409, 'SLOT_TAKEN', "That time isn't available. Pick another."],
  ['TOO_SOON', 409, 'TOO_SOON', "That time is too soon. Pick a later one."],
  ['TOO_FAR', 409, 'TOO_FAR', 'That time is too far ahead. Pick an earlier one.'],
  ['TOO_MANY', 409, 'TOO_MANY', 'You already have two lessons booked through this link.'],
  ['ALREADY_BOOKED', 409, 'ALREADY_BOOKED', 'This lesson already has a time.'],
  ['BOOKING_NOT_FOUND', 404, 'LINK_NOT_FOUND', NOT_FOUND.error],
]

publicBookingRouter.post('/:token', async (c) => {
  const blocked = limited(c, writeLimiter)
  if (blocked) return blocked
  const parsed = z.object({ starts_at: z.string().datetime(), timezone: browserTimezoneField }).strict().safeParse(await c.req.json().catch(() => null))
  if (!parsed.success) return c.json({ error: 'Choose a time.', code: 'VALIDATION_ERROR', details: { field: 'starts_at' } }, 400)
  try {
    const booking = await loadBooking(c.req.param('token') ?? '')
    if (!booking) return c.json(NOT_FOUND, 404)
    // Whoever picks the time is the student, unless the payer named someone else to take the lesson.
    if (!booking.order.student_email || booking.order.student_email === booking.order.payer_email) {
      await saveBrowserTimezone(booking.order.student_id, parsed.data.timezone)
    }
    if (await calendlyPage(booking)) return c.json({ error: 'This lesson is booked through Calendly.', code: 'USE_CALENDLY' }, 409)
    const { data, error } = booking.free
      ? await db.rpc('book_free_lesson', {
          p_booking_id: booking.order.id, p_page_id: booking.free.pageId, p_student_id: booking.free.studentId,
          p_name: booking.order.payer_name, p_email: booking.order.payer_email, p_token_hash: hashPaymentToken(c.req.param('token') ?? ''), p_start: parsed.data.starts_at,
        })
      : await db.rpc('book_paid_lesson', { p_order_id: booking.order.id, p_start: parsed.data.starts_at })
    if (error) {
      const message = String(error.message || '')
      const known = BOOK_ERRORS.find(([code]) => message.includes(code))
      if (known) return c.json({ error: known[3], code: known[2] }, known[1] as any)
      throw error
    }
    return c.json({ data: { starts_at: data?.starts_at ?? parsed.data.starts_at } })
  } catch (error) {
    console.error('[public-booking] book failed', { message: error instanceof Error ? error.message : (error as any)?.message || 'unknown' })
    return unavailable(c)
  }
})

// POST /public/book/:token/cancel -----------------------------------------------------------

publicBookingRouter.post('/:token/cancel', async (c) => {
  const blocked = limited(c, writeLimiter)
  if (blocked) return blocked
  try {
    const booking = await loadBooking(c.req.param('token') ?? '')
    if (!booking) return c.json(NOT_FOUND, 404)
    const { error } = booking.free
      ? await db.rpc('cancel_free_booking', { p_booking_id: booking.order.id })
      : await db.rpc('cancel_paid_booking', { p_order_id: booking.order.id })
    if (error) {
      const message = String(error.message || '')
      if (message.includes('TOO_LATE')) return c.json({ error: `It is too late to change this lesson. Contact ${booking.tutorName}.`, code: 'TOO_LATE' }, 409)
      if (message.includes('BOOKING_NOT_FOUND')) return c.json({ error: 'There is no booked lesson to cancel.', code: 'NOT_BOOKED' }, 409)
      throw error
    }
    return c.json({ data: { status: 'awaiting' } })
  } catch (error) {
    console.error('[public-booking] cancel failed', { message: error instanceof Error ? error.message : (error as any)?.message || 'unknown' })
    return unavailable(c)
  }
})

// POST /public/book/:token/calendly : the page tells us a Calendly booking was made ------------------

publicBookingRouter.post('/:token/calendly', async (c) => {
  const blocked = limited(c, writeLimiter)
  if (blocked) return blocked
  const parsed = z.object({ event_uri: z.string().url().max(300).regex(/^https:\/\/api\.calendly\.com\/scheduled_events\/[A-Za-z0-9-]+$/) }).strict().safeParse(await c.req.json().catch(() => null))
  if (!parsed.success) return c.json({ error: 'That booking could not be read.', code: 'VALIDATION_ERROR' }, 400)
  try {
    const booking = await loadBooking(c.req.param('token') ?? '')
    if (!booking) return c.json(NOT_FOUND, 404)
    const connection = await loadConnection(booking.order.school_id, booking.offer.tutor_id)
    const token = connection ? await validAccessToken(connection) : null
    if (!connection || !token) return unavailable(c)
    // Never trust the browser's word: read the event from Calendly with the tutor's own key.
    const event = await getEvent(token, parsed.data.event_uri)
    const emails = await getInviteeEmails(token, parsed.data.event_uri)
    const mine = [booking.order.payer_email, booking.order.student_email].filter(Boolean).map((email: string) => email.toLowerCase())
    if (event.status !== 'active' || event.eventTypeUri !== connection.event_type_uri || !emails.some((email) => mine.includes(email))) {
      return c.json({ error: "We couldn't match that booking to your payment. Contact your tutor.", code: 'BOOKING_MISMATCH' }, 409)
    }
    const { error } = await db.rpc('book_paid_lesson_external', { p_order_id: booking.order.id, p_start: event.startTime, p_event_uri: event.uri })
    if (error) {
      if (String(error.message || '').includes('ALREADY_BOOKED')) return c.json({ error: 'This lesson already has a time.', code: 'ALREADY_BOOKED' }, 409)
      throw error
    }
    return c.json({ data: { starts_at: event.startTime } })
  } catch (error) {
    console.error('[public-booking] calendly booking failed', { message: error instanceof Error ? error.message : (error as any)?.message || 'unknown' })
    return unavailable(c)
  }
})
