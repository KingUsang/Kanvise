import { randomUUID } from 'node:crypto'
import { Hono } from 'hono'
import { z } from 'zod'
import { supabase } from '../lib/supabase'
import {
  accountContextMiddleware,
  jwtVerificationMiddleware,
  profileResolutionMiddleware,
  requireMembershipRole,
} from '../middleware/auth'
import { UUID_PATTERN } from '../lib/product-courses'
import { isPriceCurrency, toMinor, formatMinor, MAX_PRICE_MINOR, PRICE_CURRENCIES } from '../payments/money'
import { getRateToNaira, FxUnavailableError } from '../payments/fx'
import { hashPaymentToken, offerToken, payUrl } from '../payments/tokens'
import { loadOfferById, offerAvailability, OFFER_COLUMNS, type OfferRow } from '../payments/offers'
import { sendPaymentLinkEmail } from '../emails/send-payment-link'
import type { AccountContext, TenantUser, TenantVariables } from '../types'

/*
 * Payment links, the tutor side (22 payments and booking).
 *
 * Owners and agency admins create, send and close links. An agency tutor never
 * reaches these routes (decision of 6 Dec 2026: admins only). A link can only be
 * made once the account has a payout bank account: Paystack needs it to pay out.
 */

export const paymentLinksRouter = new Hono<{ Variables: TenantVariables }>()

paymentLinksRouter.use('*', jwtVerificationMiddleware, profileResolutionMiddleware, accountContextMiddleware)

const adminOnly = requireMembershipRole('admin')
const db = supabase as any
const uuid = z.string().regex(UUID_PATTERN)
const accountOf = (c: any) => c.get('account') as AccountContext
const userOf = (c: any) => c.get('user') as TenantUser

const invalid = (c: any, field: string, message: string) =>
  c.json({ error: message, code: 'VALIDATION_ERROR', details: { field } }, 400)

function failed(c: any, error: unknown, what: string) {
  console.error(`[payment-links] ${what} failed`, { message: error instanceof Error ? error.message : (error as any)?.message || 'unknown' })
  return c.json({ error: `We couldn't ${what}. Try again.`, code: 'PAYMENTS_UNAVAILABLE' }, 503)
}

const createSchema = z.object({
  target: z.enum(['lesson', 'course']),
  course_id: uuid.optional(),
  lesson_id: uuid.optional(),
  tutor_id: uuid.optional(),
  title: z.string().trim().min(1).max(160).optional(),
  price: z.union([z.number(), z.string()]),
  currency: z.enum(PRICE_CURRENCIES),
  client_name: z.string().trim().max(120).nullish(),
  client_email: z.string().trim().toLowerCase().email().max(254).nullish(),
  send_email: z.boolean().optional(),
  booking: z.enum(['fixed', 'payer_picks']).default('fixed'),
  booking_source: z.enum(['kanvise', 'calendly']).optional(),
  duration_minutes: z.number().int().min(15).max(240).optional(),
}).strict()

function whenWords(startsAt: string | null, timezone: string | null) {
  if (!startsAt) return null
  const zone = timezone || 'Africa/Lagos'
  return `${new Intl.DateTimeFormat('en-GB', { weekday: 'long', day: 'numeric', month: 'long', hour: 'numeric', minute: '2-digit', timeZone: zone, timeZoneName: 'short' }).format(new Date(startsAt))}`
}

/** What the tutor sees for one link: its state, price and the link itself (derived from the id, never stored). */
export async function linkOut(offer: OfferRow) {
  const availability = await offerAvailability(offer)
  const { data: orders, error } = await db.from('payment_orders').select('status').eq('offer_id', offer.id)
  if (error) throw error
  const counts: Record<string, number> = {}
  for (const row of (orders || []) as Array<{ status: string }>) counts[row.status] = (counts[row.status] || 0) + 1
  return {
    id: offer.id,
    created_at: offer.created_at,
    target: offer.target,
    course_id: offer.course_id,
    lesson_id: offer.lesson_id,
    title: offer.title,
    price: { minor: offer.price_minor, currency: offer.price_currency, display: formatMinor(offer.price_minor, offer.price_currency) },
    booking: offer.booking,
    booking_source: offer.booking_source,
    client_name: offer.client_name,
    client_email: offer.client_email,
    email_sent_at: offer.email_sent_at,
    status: offer.status === 'active' ? (availability.open ? 'active' : availability.reason) : offer.status,
    seats_left: availability.open ? availability.seatsLeft : null,
    paid_count: counts.successful || 0,
    pending_count: counts.pending || 0,
    url: payUrl(offerToken(offer.id)),
  }
}

// POST /payment-links ---------------------------------------------------------

paymentLinksRouter.post('/', adminOnly, async (c) => {
  const parsed = createSchema.safeParse(await c.req.json().catch(() => null))
  if (!parsed.success) {
    const field = String(parsed.error.issues[0]?.path[0] ?? 'body')
    const messages: Record<string, string> = {
      price: 'Enter a price greater than zero.', currency: 'Choose a currency.', title: 'Add a title.',
      client_email: 'Enter a valid email address.', duration_minutes: 'A lesson is 15 minutes to 4 hours long.',
    }
    return invalid(c, field, messages[field] || 'Check the payment link details and try again.')
  }
  const input = parsed.data
  const priceMinor = toMinor(input.price)
  if (priceMinor === null || priceMinor > MAX_PRICE_MINOR || !isPriceCurrency(input.currency)) return invalid(c, 'price', 'Enter a price greater than zero.')
  if (input.send_email && !input.client_email) return invalid(c, 'client_email', 'Add the client\'s email to send the link.')

  try {
    const account = accountOf(c)
    const user = userOf(c)

    // No payout account, no payment links: the money would have nowhere to go.
    const { data: subaccount, error: subError } = await db.from('paystack_subaccounts').select('subaccount_code').eq('school_id', account.id).maybeSingle()
    if (subError) throw subError
    if (!subaccount) return c.json({ error: 'Add your bank account to get paid.', code: 'PAYOUT_REQUIRED' }, 409)

    let courseId: string | null = null
    let lessonId: string | null = null
    let tutorId = input.tutor_id ?? user.id
    let title = input.title ?? ''
    let booking = input.booking

    if (input.target === 'course') {
      if (!input.course_id) return invalid(c, 'course_id', 'Choose a course.')
      const { data: course, error } = await db.from('courses').select('id, name, kind, status, is_sample').eq('school_id', account.id).eq('id', input.course_id).maybeSingle()
      if (error) throw error
      if (!course || course.kind !== 'course' || course.is_sample) return c.json({ error: 'Course not found', code: 'NOT_FOUND' }, 404)
      if (course.status !== 'active') return c.json({ error: 'Restore this course before you share a payment link.', code: 'COURSE_ARCHIVED' }, 409)
      courseId = course.id
      title = title || course.name
      booking = 'fixed'
      const { data: assigned, error: assignedError } = await db.from('tutor_course_assignments').select('tutor_id').eq('school_id', account.id).eq('course_id', course.id).order('assigned_at').limit(1)
      if (assignedError) throw assignedError
      tutorId = (assigned?.[0]?.tutor_id as string | undefined) ?? tutorId
    } else if (input.lesson_id) {
      const { data: lesson, error } = await db.from('live_classes').select('id, title, status, scheduled_at, tutor_id, course_id').eq('school_id', account.id).eq('id', input.lesson_id).maybeSingle()
      if (error) throw error
      if (!lesson) return c.json({ error: 'Lesson not found', code: 'NOT_FOUND' }, 404)
      if (lesson.status !== 'scheduled' || new Date(lesson.scheduled_at).getTime() <= Date.now()) {
        return c.json({ error: 'This lesson has already started or ended.', code: 'LESSON_NOT_EDITABLE' }, 409)
      }
      lessonId = lesson.id
      courseId = lesson.course_id
      title = title || lesson.title
      tutorId = lesson.tutor_id
      booking = 'fixed'
    } else {
      // A lesson the payer will time after paying.
      booking = 'payer_picks'
      if (!input.title) return invalid(c, 'title', 'Add a title.')
      if (!input.duration_minutes) return invalid(c, 'duration_minutes', 'Choose how long the lesson is.')
      if (!input.booking_source) return invalid(c, 'booking_source', 'Choose how the payer picks a time.')
      const { data: eligible, error } = await db.rpc('course_tutor_is_eligible', { p_school_id: account.id, p_person_id: tutorId })
      if (error) throw error
      if (!eligible) return invalid(c, 'tutor_id', 'Choose a tutor who teaches.')
      if (input.booking_source === 'calendly') {
        const { data: connection, error: calError } = await db.from('calendly_connections').select('event_type_uri').eq('school_id', account.id).eq('tutor_id', tutorId).maybeSingle()
        if (calError) throw calError
        if (!connection?.event_type_uri) return c.json({ error: 'Connect Calendly and choose an event type first.', code: 'CALENDLY_REQUIRED' }, 409)
      }
      if (input.booking_source === 'kanvise') {
        const { count, error: hoursError } = await db.from('tutor_availability').select('id', { count: 'exact', head: true }).eq('school_id', account.id).eq('tutor_id', tutorId)
        if (hoursError) throw hoursError
        if (!count) return c.json({ error: 'Set your weekly hours first, so people can pick a time.', code: 'HOURS_REQUIRED' }, 409)
      }
    }

    const id = randomUUID()
    const token = offerToken(id)
    const { data: created, error: insertError } = await db.from('payment_offers').insert({
      id, school_id: account.id, created_by: user.id, tutor_id: tutorId, target: input.target,
      course_id: courseId, lesson_id: lessonId, title,
      price_minor: priceMinor, price_currency: input.currency,
      client_name: input.client_name || null, client_email: input.client_email || null,
      booking, booking_source: booking === 'payer_picks' ? input.booking_source : null,
      duration_minutes: booking === 'payer_picks' ? input.duration_minutes : null,
      token_hash: hashPaymentToken(token),
      status: 'active',
    }).select(OFFER_COLUMNS).single()
    if (insertError || !created) throw insertError || new Error('Insert failed')
    const offer = created as OfferRow

    let emailed = false
    if (input.send_email && offer.client_email) emailed = await emailLink(offer, account, user)

    return c.json({ data: { ...(await linkOut(offer)), emailed }, message: 'Payment link created' }, 201)
  } catch (error) {
    return failed(c, error, 'create the payment link')
  }
})

async function emailLink(offer: OfferRow, account: AccountContext, user: TenantUser): Promise<boolean> {
  if (!offer.client_email) return false
  try {
    const [{ data: tutor }, { data: school }, availability] = await Promise.all([
      db.from('user_profiles').select('first_name, last_name').eq('id', offer.tutor_id).maybeSingle(),
      db.from('schools').select('name').eq('id', offer.school_id).maybeSingle(),
      offerAvailability(offer),
    ])
    const tutorName = [tutor?.first_name, tutor?.last_name].filter(Boolean).join(' ') || 'Your tutor'
    await sendPaymentLinkEmail({
      to: offer.client_email,
      idempotencyKey: `payment_link:${offer.id}:${offer.client_email}`,
      clientName: offer.client_name || 'there',
      tutorName,
      schoolName: school?.name || '',
      title: offer.title,
      price: formatMinor(offer.price_minor, offer.price_currency),
      whenText: availability.open ? whenWords(availability.startsAt, availability.timezone) : null,
      payUrl: payUrl(offerToken(offer.id)),
    })
    await db.from('payment_offers').update({ email_sent_at: new Date().toISOString(), updated_at: new Date().toISOString() }).eq('id', offer.id)
    return true
  } catch (error) {
    console.error('[payment-links] Email delivery failed', { message: error instanceof Error ? error.message : 'unknown', account: account.id, user: user.id })
    return false
  }
}

// GET /payment-links -----------------------------------------------------------

paymentLinksRouter.get('/', adminOnly, async (c) => {
  try {
    let query = db.from('payment_offers').select(OFFER_COLUMNS).eq('school_id', accountOf(c).id)
    const courseId = c.req.query('course_id')
    const lessonId = c.req.query('lesson_id')
    if (courseId) { if (!UUID_PATTERN.test(courseId)) return invalid(c, 'course_id', 'That course id is not valid.'); query = query.eq('course_id', courseId) }
    if (lessonId) { if (!UUID_PATTERN.test(lessonId)) return invalid(c, 'lesson_id', 'That lesson id is not valid.'); query = query.eq('lesson_id', lessonId) }
    const { data, error } = await query.order('created_at', { ascending: false }).limit(200)
    if (error) throw error
    const links = await Promise.all(((data || []) as OfferRow[]).map(linkOut))
    return c.json({ data: links })
  } catch (error) {
    return failed(c, error, 'load your payment links')
  }
})

// GET /payment-links/badge : the read-only "Paid" chip any teaching member may see.
// It carries the price only: no payer, no amounts in naira, no link.

paymentLinksRouter.get('/badge', requireMembershipRole('admin', 'tutor'), async (c) => {
  const courseId = c.req.query('course_id')
  const lessonId = c.req.query('lesson_id')
  if ((!courseId && !lessonId) || (courseId && !UUID_PATTERN.test(courseId)) || (lessonId && !UUID_PATTERN.test(lessonId))) return invalid(c, 'id', 'A course or lesson id is required.')
  try {
    let query = db.from('payment_offers').select('price_minor, price_currency').eq('school_id', accountOf(c).id).eq('status', 'active')
    query = lessonId ? query.eq('lesson_id', lessonId) : query.eq('course_id', courseId)
    const { data, error } = await query.order('created_at', { ascending: false }).limit(1)
    if (error) throw error
    const row = (data || [])[0] as { price_minor: number; price_currency: any } | undefined
    return c.json({ data: row ? { paid: true, price: formatMinor(row.price_minor, row.price_currency) } : { paid: false, price: null } })
  } catch (error) {
    return failed(c, error, 'load the payment status')
  }
})

// POST /payment-links/:id/send ---------------------------------------------------

const sendSchema = z.object({ email: z.string().trim().toLowerCase().email().max(254).optional(), name: z.string().trim().max(120).optional() }).strict()

paymentLinksRouter.post('/:id/send', adminOnly, async (c) => {
  const id = c.req.param('id') ?? ''
  if (!UUID_PATTERN.test(id)) return c.json({ error: 'Payment link not found', code: 'NOT_FOUND' }, 404)
  const parsed = sendSchema.safeParse(await c.req.json().catch(() => ({})))
  if (!parsed.success) return invalid(c, 'email', 'Enter a valid email address.')
  try {
    const offer = await loadOfferById(accountOf(c).id, id)
    if (!offer) return c.json({ error: 'Payment link not found', code: 'NOT_FOUND' }, 404)
    if (offer.status !== 'active') return c.json({ error: 'This link is closed.', code: 'LINK_CLOSED' }, 409)
    const email = parsed.data.email || offer.client_email
    if (!email) return invalid(c, 'email', 'Add the client\'s email to send the link.')
    const target = { ...offer, client_email: email, client_name: parsed.data.name || offer.client_name }
    const sent = await emailLink(target, accountOf(c), userOf(c))
    if (!sent) return c.json({ error: 'The email could not be sent. Copy the link and send it yourself.', code: 'EMAIL_FAILED' }, 502)
    if (email !== offer.client_email) await db.from('payment_offers').update({ client_email: email, client_name: target.client_name }).eq('id', offer.id)
    return c.json({ message: `Sent to ${email}`, data: { sent_to: email } })
  } catch (error) {
    return failed(c, error, 'send the payment link')
  }
})

// POST /payment-links/:id/close -----------------------------------------------------

paymentLinksRouter.post('/:id/close', adminOnly, async (c) => {
  const id = c.req.param('id') ?? ''
  if (!UUID_PATTERN.test(id)) return c.json({ error: 'Payment link not found', code: 'NOT_FOUND' }, 404)
  try {
    const { data, error } = await db.from('payment_offers')
      .update({ status: 'closed', closed_at: new Date().toISOString(), updated_at: new Date().toISOString() })
      .eq('school_id', accountOf(c).id).eq('id', id).eq('status', 'active').select(OFFER_COLUMNS)
    if (error) throw error
    if (!data || data.length === 0) {
      const existing = await loadOfferById(accountOf(c).id, id)
      if (!existing) return c.json({ error: 'Payment link not found', code: 'NOT_FOUND' }, 404)
      return c.json({ message: 'Link closed', data: await linkOut(existing) })
    }
    return c.json({ message: 'Link closed', data: await linkOut(data[0] as OfferRow) })
  } catch (error) {
    return failed(c, error, 'close the payment link')
  }
})

// GET /payment-links/rate?currency=GBP&price=20 : the hint under the price field ----------

paymentLinksRouter.get('/rate', adminOnly, async (c) => {
  const currency = c.req.query('currency')
  const minor = toMinor(c.req.query('price'))
  if (!isPriceCurrency(currency)) return invalid(c, 'currency', 'Choose a currency.')
  try {
    const { rate } = await getRateToNaira(currency)
    const kobo = minor ? Math.round(minor * rate) : null
    return c.json({ data: { currency, rate, naira: kobo ? formatMinor(kobo, 'NGN') : null } })
  } catch (error) {
    if (error instanceof FxUnavailableError) return c.json({ data: { currency, rate: null, naira: null }, code: 'FX_UNAVAILABLE' })
    return failed(c, error, 'look up the exchange rate')
  }
})

// GET /payment-links/orders : the Payments tab ----------------------------------------------

paymentLinksRouter.get('/orders', adminOnly, async (c) => {
  const page = Math.max(1, Number(c.req.query('page')) || 1)
  const pageSize = 25
  const status = c.req.query('status')
  const search = (c.req.query('q') || '').trim().slice(0, 80)
  try {
    let query = db.from('payment_orders')
      .select('id, created_at, paid_at, status, payer_name, payer_email, student_name, price_minor, price_currency, fx_rate, amount_kobo, reference, booking_status, lesson_id, offer:payment_offers(id, title, target, course_id)', { count: 'exact' })
      .eq('school_id', accountOf(c).id)
    if (status === 'paid') query = query.eq('status', 'successful')
    else if (status === 'pending' || status === 'failed') query = query.eq('status', status)
    else if (status === 'needs_time') query = query.eq('status', 'successful').eq('booking_status', 'awaiting')
    else if (status === 'refund_needed') query = query.in('status', ['no_seat', 'duplicate_payment', 'needs_review'])
    if (search) {
      const safe = search.replace(/[%,()]/g, ' ')
      query = query.or(`payer_name.ilike.%${safe}%,payer_email.ilike.%${safe}%`)
    }
    const { data, error, count } = await query.order('created_at', { ascending: false }).range((page - 1) * pageSize, page * pageSize - 1)
    if (error) throw error
    return c.json({
      data: ((data || []) as any[]).map((row) => ({
        id: row.id, created_at: row.created_at, paid_at: row.paid_at, status: row.status,
        payer_name: row.payer_name, payer_email: row.payer_email, student_name: row.student_name,
        price: { minor: row.price_minor, currency: row.price_currency, display: formatMinor(row.price_minor, row.price_currency) },
        naira: { kobo: row.amount_kobo, display: formatMinor(row.amount_kobo, 'NGN'), rate: Number(row.fx_rate) },
        reference: row.reference, booking_status: row.booking_status, lesson_id: row.lesson_id,
        offer: row.offer ? { id: row.offer.id, title: row.offer.title, target: row.offer.target, course_id: row.offer.course_id } : null,
      })),
      meta: { page, page_size: pageSize, total: count ?? 0 },
    })
  } catch (error) {
    return failed(c, error, 'load your payments')
  }
})

// GET /payment-links/summary : the four tiles ----------------------------------------------------

paymentLinksRouter.get('/summary', adminOnly, async (c) => {
  const period = c.req.query('period') === 'last_month' ? 'last_month' : c.req.query('period') === 'all' ? 'all' : 'this_month'
  const now = new Date()
  const startOfMonth = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), 1))
  const startOfLast = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth() - 1, 1))
  const from = period === 'this_month' ? startOfMonth : period === 'last_month' ? startOfLast : null
  const to = period === 'last_month' ? startOfMonth : null
  try {
    const accountId = accountOf(c).id
    let paid = db.from('payment_orders').select('amount_kobo, price_minor, price_currency').eq('school_id', accountId).eq('status', 'successful')
    if (from) paid = paid.gte('paid_at', from.toISOString())
    if (to) paid = paid.lt('paid_at', to.toISOString())
    const [paidRes, awaitingRes, failedRes, openRes] = await Promise.all([
      paid,
      db.from('payment_orders').select('id', { count: 'exact', head: true }).eq('school_id', accountId).eq('status', 'successful').eq('booking_status', 'awaiting'),
      db.from('payment_orders').select('id', { count: 'exact', head: true }).eq('school_id', accountId).eq('status', 'failed').gte('created_at', new Date(Date.now() - 30 * 86400_000).toISOString()),
      db.from('payment_offers').select('id', { count: 'exact', head: true }).eq('school_id', accountId).eq('status', 'active'),
    ])
    for (const result of [paidRes, awaitingRes, failedRes, openRes]) if (result.error) throw result.error
    const rows = (paidRes.data || []) as Array<{ amount_kobo: number; price_minor: number; price_currency: string }>
    const currencies = new Set(rows.map((row) => row.price_currency))
    const onlyForeign = currencies.size === 1 && !currencies.has('NGN') ? [...currencies][0] : null
    return c.json({
      data: {
        period,
        collected: {
          kobo: rows.reduce((sum, row) => sum + row.amount_kobo, 0),
          display: formatMinor(rows.reduce((sum, row) => sum + row.amount_kobo, 0), 'NGN'),
          count: rows.length,
          also: onlyForeign ? formatMinor(rows.reduce((sum, row) => sum + row.price_minor, 0), onlyForeign as any) : null,
        },
        open_links: openRes.count ?? 0,
        needs_time: awaitingRes.count ?? 0,
        failed_recent: failedRes.count ?? 0,
      },
    })
  } catch (error) {
    return failed(c, error, 'load your payment totals')
  }
})
