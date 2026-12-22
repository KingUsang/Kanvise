import { freeOnCalendly } from '../calendly/availability'
import { randomUUID } from 'node:crypto'
import { Hono } from 'hono'
import { z } from 'zod'
import { supabase } from '../lib/supabase'
import { clientAddress, createIpRateLimiter } from '../lib/ip-rate-limit'
import { confirmPaymentOrder, ConfirmRetryableError } from '../payments/confirm-order'
import { FxUnavailableError, getRateToNaira } from '../payments/fx'
import { formatMinor, toKobo } from '../payments/money'
import { loadOfferByHash, offerAvailability, type OfferRow } from '../payments/offers'
import { BOOK_ERRORS } from './public-booking'
import { bookingToken, cancelUrl, hashPaymentToken, PAYMENT_TOKEN_PATTERN, returnUrl } from '../payments/tokens'
import { browserTimezoneField } from '../lib/person-timezone'

/*
 * Payment links, the payer side. No account is needed: the unguessable link is
 * the only credential, and it can do one thing, start a payment for one offer.
 * Money is only ever granted by the confirmation use case (webhook, return page
 * or reconciliation), never by these routes trusting the browser.
 */

export const publicPaymentsRouter = new Hono()

const db = supabase as any
const viewLimiter = createIpRateLimiter({ limit: 120, windowMs: 10 * 60_000 })
const checkoutLimiter = createIpRateLimiter({ limit: 20, windowMs: 10 * 60_000 })
const statusLimiter = createIpRateLimiter({ limit: 120, windowMs: 10 * 60_000 })
const RATE_LOCK_MS = 30 * 60_000
const REFERENCE_PATTERN = /^KPL-[0-9a-f-]{36}$/

const NOT_FOUND = { error: 'This payment link is not available.', code: 'LINK_NOT_FOUND' }

function limited(c: any, limiter: { hit: (key: string) => number | null }) {
  const retryAfter = limiter.hit(clientAddress(c))
  if (retryAfter === null) return null
  c.header('Retry-After', String(retryAfter))
  return c.json({ error: 'Too many requests. Try again in a moment.', code: 'RATE_LIMITED' }, 429)
}

const CLOSED_COPY: Record<string, string> = {
  closed: 'This payment link has been closed.',
  full: 'This course is full.',
  ended: 'This lesson has already started or ended.',
  unavailable: 'This is no longer available.',
  paused: 'This tutor is not taking payments right now.',
}

async function loadContext(token: string): Promise<{ offer: OfferRow } | null> {
  if (!PAYMENT_TOKEN_PATTERN.test(token)) return null
  const offer = await loadOfferByHash(hashPaymentToken(token))
  return offer ? { offer } : null
}

async function names(offer: OfferRow) {
  const [{ data: school }, { data: tutor }] = await Promise.all([
    db.from('schools').select('name').eq('id', offer.school_id).maybeSingle(),
    db.from('user_profiles').select('first_name, last_name').eq('id', offer.tutor_id).maybeSingle(),
  ])
  return {
    schoolName: (school?.name as string | undefined) || 'Kanvise',
    tutorName: [tutor?.first_name, tutor?.last_name].filter(Boolean).join(' ') || 'Your tutor',
  }
}

// GET /public/pay/:token -------------------------------------------------------------

publicPaymentsRouter.get('/:token', async (c) => {
  const blocked = limited(c, viewLimiter)
  if (blocked) return blocked
  try {
    const ctx = await loadContext(c.req.param('token') ?? '')
    if (!ctx) return c.json(NOT_FOUND, 404)
    const { offer } = ctx
    const [availability, who] = await Promise.all([offerAvailability(offer), names(offer)])
    let rateUnavailable = false
    if (offer.price_currency !== 'NGN') {
      try {
        await getRateToNaira(offer.price_currency)
      } catch (error) {
        if (!(error instanceof FxUnavailableError)) throw error
        rateUnavailable = true
      }
    }
    c.header('Cache-Control', 'no-store')
    return c.json({
      data: {
        title: offer.title,
        target: offer.target,
        tutor_name: who.tutorName,
        school_name: who.schoolName,
        price: formatMinor(offer.price_minor, offer.price_currency),
        currency: offer.price_currency,
        rate_unavailable: rateUnavailable,
        booking: offer.booking,
        duration_minutes: offer.duration_minutes,
        client_name: offer.client_name,
        open: availability.open,
        closed_reason: availability.open ? null : availability.reason,
        closed_message: availability.open ? null : CLOSED_COPY[availability.reason],
        seats_left: availability.open ? availability.seatsLeft : null,
        starts_at: availability.open ? availability.startsAt : null,
        timezone: availability.open ? availability.timezone : null,
      },
    })
  } catch (error) {
    console.error('[public-payments] view failed', { message: error instanceof Error ? error.message : 'unknown' })
    return c.json({ error: 'We couldn\'t load this payment link. Try again.', code: 'PAYMENTS_UNAVAILABLE' }, 503)
  }
})

// POST /public/pay/:token/checkout --------------------------------------------------

const checkoutSchema = z.object({
  name: z.string().trim().min(1).max(120),
  email: z.string().trim().toLowerCase().email().max(254),
  phone: z.string().trim().max(40).optional().or(z.literal('')),
  // Whoever pays is the student. A page opened before "Someone else" was removed may still send these; they are ignored.
  student_name: z.string().optional(),
  student_email: z.string().optional(),
  /** A booking link: the time chosen before paying. */
  starts_at: z.string().datetime().optional(),
  /** The paying browser's time zone, copied to the student once the payment clears. */
  timezone: browserTimezoneField,
}).strict()

// With a chosen time, the browser that is paying also gets the pass to the booking page, so it can pick another time at
// once if this one is lost. It is useless until the payment is confirmed, and is never given to the reference alone.
const checkoutOut = (orderId: string, authorizationUrl: string, reference: string, timed: boolean) =>
  ({ authorization_url: authorizationUrl, reference, ...(timed ? { booking_token: bookingToken(orderId) } : {}) })

publicPaymentsRouter.post('/:token/checkout', async (c) => {
  const blocked = limited(c, checkoutLimiter)
  if (blocked) return blocked
  const key = c.req.header('Idempotency-Key') || ''
  if (!/^[0-9a-f-]{36}$/i.test(key)) return c.json({ error: 'Idempotency-Key header is required', code: 'IDEMPOTENCY_KEY_REQUIRED' }, 400)
  const parsed = checkoutSchema.safeParse(await c.req.json().catch(() => null))
  if (!parsed.success) {
    const field = String(parsed.error.issues[0]?.path[0] ?? 'name')
    return c.json({ error: field === 'email' ? 'Enter a valid email address.' : 'Check your details and try again.', code: 'VALIDATION_ERROR', details: { field } }, 400)
  }
  const input = parsed.data

  const paystackSecret = process.env.PAYSTACK_SECRET_KEY
  if (!paystackSecret) return c.json({ error: 'Payments are not available right now.', code: 'PAYMENTS_UNAVAILABLE' }, 503)

  try {
    const ctx = await loadContext(c.req.param('token') ?? '')
    if (!ctx) return c.json(NOT_FOUND, 404)
    const { offer } = ctx

    const availability = await offerAvailability(offer)
    if (!availability.open) return c.json({ error: CLOSED_COPY[availability.reason], code: `LINK_${availability.reason.toUpperCase()}` }, 409)

    // The same Idempotency-Key reuses the order: a double click opens the same checkout.
    const { data: existing, error: existingError } = await db.from('payment_orders')
      .select('id, status, authorization_url, rate_locked_until, reference, requested_start')
      .eq('offer_id', offer.id).eq('idempotency_key', key).maybeSingle()
    if (existingError) throw existingError
    if (existing) {
      const sameTime = new Date(existing.requested_start ?? 0).getTime() === new Date(input.starts_at ?? 0).getTime()
      if (existing.status === 'pending' && sameTime && existing.authorization_url && new Date(existing.rate_locked_until).getTime() > Date.now()) {
        return c.json({ data: checkoutOut(existing.id, existing.authorization_url, existing.reference, Boolean(existing.requested_start)) })
      }
      if (existing.status === 'successful') return c.json({ error: 'This payment is already complete.', code: 'ALREADY_PAID', data: { reference: existing.reference } }, 409)
      return c.json({ error: 'Start the payment again.', code: 'RETRY_WITH_NEW_KEY' }, 409)
    }

    // The same person must not pay twice for the same link.
    // A booking link is bought again for each lesson: it only waits for the last one to get a time.
    const { data: page, error: pageError } = await db.from('booking_pages').select('id').eq('offer_id', offer.id).maybeSingle()
    if (pageError) throw pageError
    // Only a booking link takes a time with the payment.
    if (input.starts_at && (!page || offer.booking !== 'payer_picks')) return c.json({ error: 'Check your details and try again.', code: 'VALIDATION_ERROR', details: { field: 'starts_at' } }, 400)
    let earlier = db.from('payment_orders').select('id').eq('offer_id', offer.id).eq('payer_email', input.email).in('status', ['successful'])
    if (page) earlier = earlier.eq('booking_status', 'awaiting')
    const { data: paid, error: paidError } = await earlier.limit(1)
    if (paidError) throw paidError
    if (offer.target === 'lesson' && paid && paid.length > 0) {
      return c.json({ error: page ? 'You\'ve already paid. Pick your time from the link we emailed you.' : 'You\'ve already paid for this. Check your email for the details.', code: 'ALREADY_PAID' }, 409)
    }

    let rate: number
    try {
      rate = (await getRateToNaira(offer.price_currency)).rate
    } catch (error) {
      if (error instanceof FxUnavailableError) {
        return c.json({ error: `Prices in ${offer.price_currency} can't be paid right now. Try again later.`, code: 'RATE_UNAVAILABLE' }, 503)
      }
      throw error
    }
    const amountKobo = toKobo(offer.price_minor, rate)
    const orderId = randomUUID()
    const reference = `KPL-${randomUUID()}`

    const { error: insertError } = await db.from('payment_orders').insert({
      id: orderId,
      school_id: offer.school_id,
      offer_id: offer.id,
      payer_name: input.name,
      payer_email: input.email,
      payer_phone: input.phone || null,
      student_name: null,
      student_email: null,
      price_minor: offer.price_minor,
      price_currency: offer.price_currency,
      fx_rate: rate,
      amount_kobo: amountKobo,
      rate_locked_until: new Date(Date.now() + RATE_LOCK_MS).toISOString(),
      reference,
      idempotency_key: key,
      status: 'pending',
      booking_status: 'not_needed',
      booking_token_hash: offer.booking === 'payer_picks' ? hashPaymentToken(bookingToken(orderId)) : null,
      payer_timezone: input.timezone ?? null,
    })
    if (insertError) {
      // A parallel request with the same key won the insert: the caller retries and gets its checkout.
      if (insertError.code === '23505') return c.json({ error: 'Your payment is being set up. Try again in a moment.', code: 'PAYMENT_INITIALIZING' }, 409)
      throw insertError
    }

    // The database does not know what is on the tutor's Calendly, so that is asked first.
    if (input.starts_at && !(await freeOnCalendly(offer.school_id, offer.tutor_id, new Date(input.starts_at), Number(offer.duration_minutes)))) {
      await db.from('payment_orders').update({ status: 'failed', updated_at: new Date().toISOString() }).eq('id', orderId)
      return c.json({ error: 'Someone just took that time. Pick another.', code: 'SLOT_TAKEN' }, 409)
    }

    // Held before Paystack is asked, so nobody pays for a time someone else is already paying for.
    if (input.starts_at) {
      const { error: holdError } = await db.rpc('hold_booking_time', { p_order_id: orderId, p_start: input.starts_at })
      if (holdError) {
        await db.from('payment_orders').update({ status: 'failed', updated_at: new Date().toISOString() }).eq('id', orderId)
        const known = BOOK_ERRORS.find(([code]) => String(holdError.message || '').includes(code))
        if (!known) throw holdError
        return c.json({ error: known[3], code: known[2] }, known[1] as any)
      }
    }

    const { data: subaccount, error: subaccountError } = await db.from('paystack_subaccounts').select('subaccount_code, percentage_charge').eq('school_id', offer.school_id).maybeSingle()
    if (subaccountError) throw subaccountError
    if (!subaccount) {
      await db.from('payment_orders').update({ status: 'failed', updated_at: new Date().toISOString() }).eq('id', orderId)
      return c.json({ error: CLOSED_COPY.paused, code: 'LINK_PAUSED' }, 409)
    }
    // The tutor receives the whole price, so the subaccount must not keep Kanvise's old 10% split.
    if (Number(subaccount.percentage_charge) !== 0) {
      try {
        const response = await fetch(`https://api.paystack.co/subaccount/${encodeURIComponent(subaccount.subaccount_code)}`, {
          method: 'PUT',
          headers: { Authorization: `Bearer ${paystackSecret}`, 'Content-Type': 'application/json' },
          signal: AbortSignal.timeout(15_000),
          body: JSON.stringify({ percentage_charge: 0 }),
        })
        const body: any = await response.json().catch(() => null)
        if (!response.ok || !body?.status) throw new Error('subaccount update refused')
        await db.from('paystack_subaccounts').update({ percentage_charge: 0 }).eq('school_id', offer.school_id)
      } catch (error) {
        console.error('[public-payments] could not zero the subaccount split', { message: error instanceof Error ? error.message : 'unknown' })
        // Nothing was sent to Paystack for this order, so it can fail cleanly and the payer tries again.
        await db.from('payment_orders').update({ status: 'failed', updated_at: new Date().toISOString() }).eq('id', orderId)
        return c.json({ error: 'We couldn\'t start your payment. Try again in a minute.', code: 'PAYMENTS_UNAVAILABLE' }, 503)
      }
    }

    let init: any
    try {
      const response = await fetch('https://api.paystack.co/transaction/initialize', {
        method: 'POST',
        headers: { Authorization: `Bearer ${paystackSecret}`, 'Content-Type': 'application/json' },
        signal: AbortSignal.timeout(15_000),
        body: JSON.stringify({
          email: input.email,
          amount: amountKobo,
          currency: 'NGN',
          reference,
          callback_url: returnUrl(),
          subaccount: subaccount.subaccount_code,
          // Paystack takes its charge from the tutor's share; without this it comes out of Kanvise's account.
          bearer: 'subaccount',
          // cancel_action gives Paystack's checkout a Cancel that comes back here, for a declined card or a change of mind.
          metadata: JSON.stringify({ order_id: orderId, offer_id: offer.id, school_id: offer.school_id, cancel_action: cancelUrl(reference) }),
        }),
      })
      init = await response.json()
      if (!response.ok || !init?.status || !init.data?.authorization_url) {
        // Paystack answered with a refusal: nothing was created there, so the order can fail.
        await db.from('payment_orders').update({ status: 'failed', updated_at: new Date().toISOString() }).eq('id', orderId)
        return c.json({ error: 'We couldn\'t start your payment. Try again.', code: 'PAYSTACK_INITIALIZATION_FAILED' }, 502)
      }
    } catch (error) {
      // A timeout is ambiguous (Paystack may have accepted it), so the order stays pending for reconciliation.
      console.error('[public-payments] initialize ambiguous', { reference, message: error instanceof Error ? error.message : 'unknown' })
      return c.json({ error: 'We couldn\'t reach the payment provider. Try again in a minute.', code: 'PAYSTACK_UNAVAILABLE' }, 502)
    }

    await db.from('payment_orders').update({
      authorization_url: init.data.authorization_url,
      access_code: init.data.access_code ?? null,
      updated_at: new Date().toISOString(),
    }).eq('id', orderId)

    return c.json({ data: checkoutOut(orderId, init.data.authorization_url, reference, Boolean(input.starts_at)) })
  } catch (error) {
    console.error('[public-payments] checkout failed', { message: error instanceof Error ? error.message : (error as any)?.message || 'unknown' })
    return c.json({ error: 'We couldn\'t start your payment. Try again.', code: 'PAYMENTS_UNAVAILABLE' }, 503)
  }
})

// GET /public/pay/orders/:reference ------------------------------------------------------
// The return page polls this. A pending order is checked with Paystack through the
// same confirmation use case the webhook uses, so the browser never decides anything.

publicPaymentsRouter.get('/orders/:reference', async (c) => {
  const blocked = limited(c, statusLimiter)
  if (blocked) return blocked
  const reference = c.req.param('reference') ?? ''
  if (!REFERENCE_PATTERN.test(reference)) return c.json({ error: 'Payment not found', code: 'NOT_FOUND' }, 404)
  try {
    let { data: order, error } = await db.from('payment_orders')
      .select('id, offer_id, status, price_minor, price_currency, amount_kobo, booking_status, lesson_id, requested_start, created_at').eq('reference', reference).maybeSingle()
    if (error) throw error
    if (!order) return c.json({ error: 'Payment not found', code: 'NOT_FOUND' }, 404)

    if (order.status === 'pending') {
      try {
        await confirmPaymentOrder(reference)
      } catch (confirmError) {
        if (!(confirmError instanceof ConfirmRetryableError)) throw confirmError
      }
      const refreshed = await db.from('payment_orders')
        .select('id, offer_id, status, price_minor, price_currency, amount_kobo, booking_status, lesson_id, requested_start, created_at').eq('reference', reference).maybeSingle()
      if (refreshed.error) throw refreshed.error
      order = refreshed.data ?? order
    }

    const { data: offer } = await db.from('payment_offers').select('title').eq('id', order.offer_id).maybeSingle()
    let startsAt: string | null = null
    if (order.booking_status === 'booked' && order.lesson_id) {
      const { data: lesson } = await db.from('live_classes').select('scheduled_at').eq('id', order.lesson_id).maybeSingle()
      startsAt = lesson?.scheduled_at ?? null
    }
    c.header('Cache-Control', 'no-store')
    return c.json({
      data: {
        starts_at: startsAt,
        // They chose a time before paying and it went before the payment landed.
        time_lost: order.booking_status === 'awaiting' && Boolean(order.requested_start),
        status: order.status,
        title: offer?.title ?? null,
        price: formatMinor(Number(order.price_minor), order.price_currency),
        booking_status: order.booking_status,
        // The page links to the booking page only when this payer must still pick a time.
        // The link itself is emailed, never returned here, so the reference cannot be used to take it.
      },
    })
  } catch (error) {
    console.error('[public-payments] status failed', { message: error instanceof Error ? error.message : 'unknown' })
    return c.json({ error: 'We couldn\'t check your payment. Try again.', code: 'PAYMENTS_UNAVAILABLE' }, 503)
  }
})
