import { createHmac, timingSafeEqual } from 'node:crypto'
import { Hono } from 'hono'
import { supabase } from '../lib/supabase'
import { getEvent } from '../calendly/client'
import { decryptSecret } from '../calendly/crypto'
import { validAccessToken, type Connection } from '../calendly/connection'
import { clientAddress, createIpRateLimiter } from '../lib/ip-rate-limit'
import { bookFromCalendly, cancelFromCalendly, moveFromCalendly } from '../calendly/inbound'

/*
 * Calendly's webhook (22 payments and booking, section 5). It is the safety net
 * behind the booking page: a payer who rebooks or cancels from Calendly's own
 * email, or closes the page before it reports back, still ends up right in Kanvise.
 * Each event is checked against the tutor's own signing key, stored once, then acted on.
 */

export const publicCalendlyRouter = new Hono()

const db = supabase as any
const limiter = createIpRateLimiter({ limit: 300, windowMs: 60_000 })
const MAX_BODY = 64 * 1024
const TOLERANCE_MS = 5 * 60_000

type CalendlyWebhook = {
  event?: string
  created_at?: string
  payload?: {
    uri?: string; email?: string; name?: string; old_invitee?: string | null; rescheduled?: boolean
    scheduled_event?: { uri?: string; name?: string; event_type?: string; status?: string; start_time?: string; event_memberships?: Array<{ user?: string }> }
  }
}

/** `Calendly-Webhook-Signature: t=<unix>,v1=<hex hmac of "t.body">`. */
export function signatureMatches(header: string | undefined, body: string, signingKey: string, now = Date.now()) {
  if (!header) return false
  const parts = Object.fromEntries(header.split(',').map((part) => part.split('=', 2) as [string, string]))
  const timestamp = Number(parts.t)
  if (!parts.v1 || !Number.isFinite(timestamp) || Math.abs(now - timestamp * 1000) > TOLERANCE_MS) return false
  const expected = createHmac('sha256', signingKey).update(`${parts.t}.${body}`).digest('hex')
  const left = Buffer.from(parts.v1)
  const right = Buffer.from(expected)
  return left.length === right.length && timingSafeEqual(left, right)
}

const eventOfInvitee = (inviteeUri: string) => inviteeUri.replace(/\/invitees\/[^/]+$/, '')

publicCalendlyRouter.post('/webhook', async (c) => {
  const retryAfter = limiter.hit(clientAddress(c))
  if (retryAfter !== null) { c.header('Retry-After', String(retryAfter)); return c.json({ error: 'Too many requests' }, 429) }
  const declared = Number(c.req.header('content-length'))
  if (Number.isFinite(declared) && declared > MAX_BODY) return c.json({ error: 'Payload too large' }, 413)
  const raw = await c.req.text()
  if (raw.length > MAX_BODY) return c.json({ error: 'Payload too large' }, 413)
  let body: CalendlyWebhook
  try { body = JSON.parse(raw) } catch { return c.json({ error: 'Invalid JSON' }, 400) }

  // Which tutor is this about? Only then do we know whose signing key to check.
  const userUri = body.payload?.scheduled_event?.event_memberships?.[0]?.user
  if (!userUri || !body.event || !body.payload?.uri) return c.json({ received: true })
  try {
    const { data: rows, error } = await db.from('calendly_connections').select('*').eq('calendly_user_uri', userUri)
    if (error) throw error
    const connection = ((rows || []) as Connection[]).find((row) => row.webhook_signing_key_enc && signatureMatches(c.req.header('Calendly-Webhook-Signature'), raw, decryptSecret(row.webhook_signing_key_enc)))
    if (!connection) return c.json({ error: 'Invalid signature' }, 401)

    const providerEventId = `${body.event}:${body.payload.uri}`
    let stored = await db.from('calendly_event_inbox').insert({ provider_event_id: providerEventId, event: body.event, payload: body }).select('id').maybeSingle()
    if (stored.error) {
      if (stored.error.code !== '23505') throw stored.error
      // Seen before. If handling it failed that time, this retry does it.
      stored = await db.from('calendly_event_inbox').select('id, processed_at').eq('provider_event_id', providerEventId).maybeSingle()
      if (stored.error) throw stored.error
      if (!stored.data || stored.data.processed_at) return c.json({ received: true, duplicate: true })
    }
    const outcome = await handle(body, connection)
    await db.from('calendly_event_inbox').update({ processed_at: new Date().toISOString(), outcome, attempts: 1 }).eq('id', stored.data?.id)
    return c.json({ received: true })
  } catch (error) {
    console.error('[calendly-webhook] failed', { message: error instanceof Error ? error.message : (error as any)?.message || 'unknown' })
    // Calendly retries a 5xx, so a blip is not lost.
    return c.json({ error: 'Could not process the event' }, 500)
  }
})

async function handle(body: CalendlyWebhook, connection: Connection): Promise<string> {
  const event = body.payload!.scheduled_event
  if (!event?.uri) return 'ignored'

  if (body.event === 'invitee.canceled') {
    const synced = await cancelFromCalendly(event.uri, body.payload!.rescheduled)
    // Older bookings made through a payment link live on the order instead.
    const { data, error } = await db.rpc('cancel_paid_booking_external', { p_event_uri: event.uri })
    if (error) throw error
    return synced === 'cancelled' ? synced : data?.outcome ?? synced
  }

  if (body.event === 'invitee.created') {
    // A reschedule: the old booking goes first, so the time and any order are free for the new one.
    if (body.payload!.old_invitee) {
      const moved = await moveFromCalendly(connection, eventOfInvitee(body.payload!.old_invitee), event.uri)
      if (moved) return moved
      await cancelFromCalendly(eventOfInvitee(body.payload!.old_invitee))
      const { error } = await db.rpc('cancel_paid_booking_external', { p_event_uri: eventOfInvitee(body.payload!.old_invitee) })
      if (error) throw error
    }
    const email = (body.payload!.email || '').toLowerCase()
    if (!email) return 'no_email'
    const asLesson = () => bookFromCalendly(connection, { eventUri: event.uri!, email, name: body.payload!.name || '', title: event.name || 'Lesson' })
    // Only the event type an old payment link used can be paying for an order.
    if (event.event_type !== connection.event_type_uri) return asLesson()
    const { data: orders, error } = await db.from('payment_orders')
      .select('id, payer_email, student_email, offer_id, calendly_event_uri')
      .eq('school_id', connection.school_id).eq('status', 'successful').eq('booking_status', 'awaiting').order('paid_at', { ascending: false }).limit(50)
    if (error) throw error
    for (const order of (orders || []) as Array<{ id: string; payer_email: string; student_email: string | null; offer_id: string }>) {
      if (![order.payer_email, order.student_email].filter(Boolean).some((value) => (value as string).toLowerCase() === email)) continue
      const { data: offer } = await db.from('payment_offers').select('tutor_id, booking_source').eq('id', order.offer_id).maybeSingle()
      if (!offer || offer.tutor_id !== connection.tutor_id || offer.booking_source !== 'calendly') continue
      const token = await validAccessToken(connection)
      if (!token) return 'token_expired'
      const verified = await getEvent(token, event.uri)
      if (verified.status !== 'active') return 'event_not_active'
      const booked = await db.rpc('book_paid_lesson_external', { p_order_id: order.id, p_start: verified.startTime, p_event_uri: verified.uri })
      if (booked.error && !String(booked.error.message || '').includes('ALREADY_BOOKED')) throw booked.error
      return booked.error ? 'already_booked' : 'booked'
    }
    return asLesson()
  }
  return 'ignored'
}
