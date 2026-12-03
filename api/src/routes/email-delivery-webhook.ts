import { createHmac, timingSafeEqual } from 'node:crypto'
import { supabase } from '../lib/supabase'

const MAX_BODY_BYTES = 32 * 1024
const MAX_CLOCK_SKEW_SECONDS = 5 * 60
const DELIVERY_STATES = new Set(['accepted', 'delivered', 'bounced', 'suppressed'])

type EmailDeliveryWebhookPayload = {
  provider: string
  event_id: string
  message_id?: string | null
  state: 'accepted' | 'delivered' | 'bounced' | 'suppressed'
  occurred_at?: string
  reason?: string | null
}

type Dependencies = {
  db?: typeof supabase
  env?: NodeJS.ProcessEnv
  now?: () => number
}

export function emailDeliveryWebhookSignature(secret: string, timestamp: string, body: string) {
  return createHmac('sha256', secret).update(`${timestamp}.${body}`).digest('hex')
}

function safeEqual(left: string, right: string) {
  const a = Buffer.from(left)
  const b = Buffer.from(right)
  return a.length === b.length && timingSafeEqual(a, b)
}

async function readBody(request: Request): Promise<string | null> {
  const declared = Number(request.headers.get('content-length'))
  if (Number.isFinite(declared) && declared > MAX_BODY_BYTES) return null
  if (!request.body) return ''
  const reader = request.body.getReader()
  const chunks: Uint8Array[] = []
  let total = 0
  for (;;) {
    const { done, value } = await reader.read()
    if (done) break
    total += value.byteLength
    if (total > MAX_BODY_BYTES) {
      await reader.cancel().catch(() => undefined)
      return null
    }
    chunks.push(value)
  }
  return Buffer.concat(chunks).toString('utf8')
}

function parsePayload(value: unknown): EmailDeliveryWebhookPayload {
  if (!value || typeof value !== 'object') throw new Error('Invalid email delivery event')
  const input = value as Record<string, unknown>
  const provider = typeof input.provider === 'string' ? input.provider.trim() : ''
  const eventId = typeof input.event_id === 'string' ? input.event_id.trim() : ''
  const messageId = input.message_id == null ? null : typeof input.message_id === 'string' ? input.message_id.trim() : ''
  const state = typeof input.state === 'string' ? input.state : ''
  if (!provider || provider.length > 40 || !eventId || eventId.length > 255 || !DELIVERY_STATES.has(state)) {
    throw new Error('Invalid email delivery event')
  }
  const occurredAt = input.occurred_at == null ? undefined : typeof input.occurred_at === 'string' ? input.occurred_at : ''
  if (occurredAt && Number.isNaN(Date.parse(occurredAt))) throw new Error('Invalid email delivery event')
  const reason = input.reason == null ? null : typeof input.reason === 'string' ? input.reason.slice(0, 500) : ''
  if (input.reason != null && typeof input.reason !== 'string') throw new Error('Invalid email delivery event')
  return {
    provider,
    event_id: eventId,
    message_id: messageId || null,
    state: state as EmailDeliveryWebhookPayload['state'],
    ...(occurredAt ? { occurred_at: occurredAt } : {}),
    reason,
  }
}

/**
 * Receives a normalized provider event. Provider-specific adapters must verify
 * their provider signature before forwarding this bounded, signed contract.
 * This endpoint never treats a provider submission response as delivery.
 */
export async function handleEmailDeliveryWebhook(request: Request, dependencies: Dependencies = {}) {
  const env = dependencies.env || process.env
  const secret = env.EMAIL_DELIVERY_WEBHOOK_SECRET?.trim()
  if (!secret) return Response.json({ error: 'Email delivery webhook is not configured' }, { status: 503 })

  const body = await readBody(request)
  if (body === null) return Response.json({ error: 'Request body too large' }, { status: 413 })
  const timestamp = request.headers.get('x-kanvise-email-delivery-timestamp') || ''
  const supplied = (request.headers.get('x-kanvise-email-delivery-signature') || '').replace(/^sha256=/, '')
  const timestampSeconds = Number(timestamp)
  const nowSeconds = Math.floor((dependencies.now || Date.now)() / 1000)
  if (!timestamp || !Number.isInteger(timestampSeconds) || Math.abs(nowSeconds - timestampSeconds) > MAX_CLOCK_SKEW_SECONDS
    || !safeEqual(supplied, emailDeliveryWebhookSignature(secret, timestamp, body))) {
    return Response.json({ error: 'Invalid email delivery signature' }, { status: 401 })
  }

  let payload: EmailDeliveryWebhookPayload
  try {
    payload = parsePayload(JSON.parse(body))
  } catch {
    return Response.json({ error: 'Invalid email delivery event' }, { status: 400 })
  }

  const db = dependencies.db || (supabase as any)
  const { data, error } = await db.rpc('record_email_delivery_event', {
    p_provider: payload.provider,
    p_provider_event_id: payload.event_id,
    p_provider_message_id: payload.message_id || null,
    p_state: payload.state,
    p_occurred_at: payload.occurred_at || new Date().toISOString(),
    p_reason: payload.reason || null,
  })
  if (error) {
    console.error('email.delivery_event_persist_failed', { provider: payload.provider, eventId: payload.event_id, error: error.message })
    return Response.json({ error: 'Email delivery event temporarily unavailable' }, { status: 503 })
  }
  return Response.json({ accepted: true, duplicate: data === false }, { status: 200 })
}
