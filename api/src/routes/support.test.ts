import { afterEach, describe, expect, it, vi } from 'vitest'

vi.mock('../middleware/auth', () => ({
  jwtVerificationMiddleware: async (c: any, next: any) => {
    const auth = c.req.header('Authorization')
    if (!auth) return c.json({ error: 'Missing authorisation header', code: 'MISSING_AUTH' }, 401)
    c.set('jwt_payload', auth === 'Bearer no-sub' ? {} : { sub: 'user-123' })
    await next()
  },
}))

import { createHmac } from 'node:crypto'
import { signSupportIdentity, supportRouter } from './support'

const authed = { headers: { Authorization: 'Bearer ok' } }

describe('GET /support/identity', () => {
  afterEach(() => vi.unstubAllEnvs())

  it('requires a signed-in caller', async () => {
    vi.stubEnv('POSTHOG_SUPPORT_IDENTITY_SECRET', 's3cret')
    expect((await supportRouter.request('/identity')).status).toBe(401)
  })

  it('answers 503 until the signing secret is configured', async () => {
    vi.stubEnv('POSTHOG_SUPPORT_IDENTITY_SECRET', '')
    const response = await supportRouter.request('/identity', authed)
    expect(response.status).toBe(503)
    await expect(response.json()).resolves.toMatchObject({ code: 'SUPPORT_NOT_CONFIGURED' })
  })

  it('signs the caller\'s own id with HMAC-SHA256 and never returns the secret', async () => {
    vi.stubEnv('POSTHOG_SUPPORT_IDENTITY_SECRET', 's3cret')
    const response = await supportRouter.request('/identity', authed)
    expect(response.status).toBe(200)
    expect(response.headers.get('Cache-Control')).toBe('no-store')
    const body = await response.json()
    expect(body).toEqual({ distinct_id: 'user-123', hash: createHmac('sha256', 's3cret').update('user-123').digest('hex') })
    expect(JSON.stringify(body)).not.toContain('s3cret')
    expect(signSupportIdentity('user-123', 's3cret')).toBe(body.hash)
  })

  it('rejects a token with no subject', async () => {
    vi.stubEnv('POSTHOG_SUPPORT_IDENTITY_SECRET', 's3cret')
    const response = await supportRouter.request('/identity', { headers: { Authorization: 'Bearer no-sub' } })
    expect(response.status).toBe(401)
  })
})
