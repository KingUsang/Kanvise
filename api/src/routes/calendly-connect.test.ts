import { createHash } from 'node:crypto'
import { Hono } from 'hono'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { createMemoryDb } from '../test/memory-db'

const SCHOOL = '00000000-0000-4000-8000-000000000001'
const TUTOR = '00000000-0000-4000-8000-000000000002'
const mocks = vi.hoisted(() => ({ db: null as any, signedIn: true, role: 'admin', membershipRole: 'admin' }))

vi.mock('../lib/supabase', () => ({ supabase: { from: (table: string) => mocks.db.from(table) } }))
vi.mock('../middleware/auth', () => ({
  jwtVerificationMiddleware: async (c: any, next: () => Promise<void>) => { if (!mocks.signedIn) return c.json({ error: 'Unauthorized' }, 401); await next() },
  profileResolutionMiddleware: async (c: any, next: () => Promise<void>) => { c.set('user', { id: '00000000-0000-4000-8000-000000000002' }); await next() },
  accountContextMiddleware: async (c: any, next: () => Promise<void>) => { c.set('account', { id: '00000000-0000-4000-8000-000000000001', role: mocks.role, membershipRole: mocks.membershipRole }); await next() },
  requireMembershipRole: () => async (_c: any, next: () => Promise<void>) => { await next() },
}))

import { calendlyCallbackRouter, calendlyRouter } from './calendly'
import { validAccessToken } from '../calendly/connection'
import { decryptSecret, encryptSecret } from '../calendly/crypto'

// Mounted in the same order as src/index.ts.
const app = new Hono()
app.route('/calendly/callback', calendlyCallbackRouter)
app.route('/calendly', calendlyRouter)

const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } })
const tokenBody = { access_token: 'access', refresh_token: 'refresh', expires_in: 7200 }

beforeEach(() => {
  process.env.CALENDLY_TOKEN_KEY = Buffer.alloc(32, 7).toString('base64')
  process.env.CALENDLY_CLIENT_ID = 'client'
  process.env.CALENDLY_CLIENT_SECRET = 'secret'
  process.env.LESSON_LINK_SECRET = 'test-secret-for-payment-links-0123456789'
  process.env.API_PUBLIC_URL = 'https://api.test'
  process.env.FRONTEND_URL = 'https://web.test'
  mocks.signedIn = true
  mocks.role = 'admin'
  mocks.membershipRole = 'admin'
  mocks.db = createMemoryDb({ calendly_connections: [] })
})
afterEach(() => vi.restoreAllMocks())

describe('Connect Calendly', () => {
  it('leaves connecting to admins, since whoever books on it becomes a student', async () => {
    mocks.role = 'tutor'
    mocks.membershipRole = 'tutor'
    const refused = await app.request('/calendly/connect', { method: 'POST' })
    expect(refused.status).toBe(403)
    expect(await refused.json()).toMatchObject({ code: 'FORBIDDEN', error: 'Ask an admin to connect Calendly.' })
    expect((await (await app.request('/calendly/status')).json()).data.can_connect).toBe(false)
    mocks.membershipRole = 'admin'
    expect(await (await app.request('/calendly/connect', { method: 'POST' })).json()).toMatchObject({ code: 'SWITCH_TO_ADMIN' })
  })

  it('goes from the button to a saved connection, with PKCE both times', async () => {
    const started = await app.request('/calendly/connect', { method: 'POST' })
    const url = new URL((await started.json()).data.url)
    expect(url.origin + url.pathname).toBe('https://auth.calendly.com/oauth/authorize')
    expect(url.searchParams.get('redirect_uri')).toBe('https://api.test/calendly/callback')
    expect(url.searchParams.get('code_challenge_method')).toBe('S256')

    let tokenRequest: RequestInit | undefined
    vi.spyOn(globalThis, 'fetch').mockImplementation(async (input: any, init?: RequestInit) => {
      const target = String(input)
      if (target.endsWith('/oauth/token')) { tokenRequest = init; return json(tokenBody) }
      if (target.endsWith('/users/me')) return json({ resource: { uri: 'https://api.calendly.com/users/U', email: 't@test.dev', current_organization: 'https://api.calendly.com/organizations/O' } })
      return json({ resource: { uri: 'https://api.calendly.com/webhook_subscriptions/W' } }, 201)
    })

    // Calendly sends the browser back with no Kanvise sign-in.
    mocks.signedIn = false
    const back = await app.request(`/calendly/callback?code=abc&state=${encodeURIComponent(url.searchParams.get('state')!)}`)
    expect(back.headers.get('location')).toBe('https://web.test/dashboard/settings?section=availability&calendly=connected')

    const body = new URLSearchParams(String(tokenRequest!.body))
    expect(createHash('sha256').update(body.get('code_verifier')!).digest('base64url')).toBe(url.searchParams.get('code_challenge'))
    expect(body.get('client_id')).toBe('client')
    expect(body.has('client_secret')).toBe(false)
    expect((tokenRequest!.headers as any).Authorization).toBe(`Basic ${Buffer.from('client:secret').toString('base64')}`)

    const [saved] = (await mocks.db.from('calendly_connections').select('*')).data
    expect(saved).toMatchObject({ school_id: SCHOOL, tutor_id: TUTOR, email: 't@test.dev' })
    expect(decryptSecret(saved.refresh_token_enc)).toBe('refresh')
  })
})

describe('renewing a Calendly sign-in', () => {
  const expired = () => ({
    school_id: SCHOOL, tutor_id: TUTOR, access_token_enc: encryptSecret('old'), refresh_token_enc: encryptSecret('once'),
    expires_at: new Date(Date.now() - 1000).toISOString(),
  }) as any

  it('spends the one-time refresh token once when two requests need it together', async () => {
    const connection = expired()
    mocks.db = createMemoryDb({ calendly_connections: [{ ...connection }] })
    const fetchImpl = vi.fn(async () => json(tokenBody)) as any
    expect(await Promise.all([validAccessToken(connection, fetchImpl), validAccessToken(connection, fetchImpl)])).toEqual(['access', 'access'])
    expect(fetchImpl).toHaveBeenCalledTimes(1)
    // A caller still holding the old row reads the new one instead of reusing the spent token.
    expect(await validAccessToken(connection, fetchImpl)).toBe('access')
    expect(fetchImpl).toHaveBeenCalledTimes(1)
  })

  it('says the connection is gone when Calendly refuses', async () => {
    const connection = expired()
    mocks.db = createMemoryDb({ calendly_connections: [{ ...connection }] })
    expect(await validAccessToken(connection, vi.fn(async () => json({ error: 'invalid_grant' }, 400)) as any)).toBeNull()
  })
})
