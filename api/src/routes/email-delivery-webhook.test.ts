import { describe, expect, it, vi } from 'vitest'
import { emailDeliveryWebhookSignature, handleEmailDeliveryWebhook } from './email-delivery-webhook'

const SECRET = 'email-delivery-test-secret'
const NOW = Date.parse('2026-12-02T10:00:00Z')

function request(body: unknown, state: string = 'delivered', timestamp = '1796205600') {
  const raw = JSON.stringify({
    provider: 'resend', event_id: 'evt-1', message_id: 'msg-1', state, occurred_at: '2026-12-02T09:59:00Z', reason: null,
    ...(body && typeof body === 'object' ? body : {}),
  })
  return new Request('https://api.example/webhooks/email-delivery', {
    method: 'POST', body: raw,
    headers: {
      'content-type': 'application/json',
      'x-kanvise-email-delivery-timestamp': timestamp,
      'x-kanvise-email-delivery-signature': emailDeliveryWebhookSignature(SECRET, timestamp, raw),
    },
  })
}

function db(data: unknown = true, error: unknown = null) {
  return { rpc: vi.fn(async () => ({ data, error })) } as any
}

describe('email delivery webhook', () => {
  it('rejects a stale signed event before touching the database', async () => {
    const database = db()
    const response = await handleEmailDeliveryWebhook(request({}, 'delivered', '1796200000'), { db: database, env: { EMAIL_DELIVERY_WEBHOOK_SECRET: SECRET }, now: () => NOW })
    expect(response.status).toBe(401)
    expect(database.rpc).not.toHaveBeenCalled()
  })

  it('records normalized provider truth and does not infer it from acceptance', async () => {
    const database = db(true)
    const response = await handleEmailDeliveryWebhook(request({}, 'bounced'), { db: database, env: { EMAIL_DELIVERY_WEBHOOK_SECRET: SECRET }, now: () => NOW })
    expect(response.status).toBe(200)
    expect(await response.json()).toEqual({ accepted: true, duplicate: false })
    expect(database.rpc).toHaveBeenCalledWith('record_email_delivery_event', expect.objectContaining({
      p_provider: 'resend', p_provider_event_id: 'evt-1', p_provider_message_id: 'msg-1', p_state: 'bounced',
    }))
  })

  it('acknowledges a provider retry without repeating the durable event', async () => {
    const database = db(false)
    const response = await handleEmailDeliveryWebhook(request(), { db: database, env: { EMAIL_DELIVERY_WEBHOOK_SECRET: SECRET }, now: () => NOW })
    expect(response.status).toBe(200)
    expect(await response.json()).toEqual({ accepted: true, duplicate: true })
  })

  it('rejects an event state outside the normalized truth contract', async () => {
    const database = db()
    const response = await handleEmailDeliveryWebhook(request({}, 'sent'), { db: database, env: { EMAIL_DELIVERY_WEBHOOK_SECRET: SECRET }, now: () => NOW })
    expect(response.status).toBe(400)
    expect(database.rpc).not.toHaveBeenCalled()
  })
})
