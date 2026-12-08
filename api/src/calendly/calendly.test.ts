import { authorizeUrl } from './client'
import { createHmac } from 'node:crypto'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { decryptSecret, encryptSecret, readState, signState } from './crypto'
import { CalendlyError, createSingleUseLink, exchangeCode, getInviteeEmails } from './client'
import { signatureMatches } from '../routes/public-calendly'

beforeEach(() => {
  process.env.CALENDLY_TOKEN_KEY = Buffer.alloc(32, 7).toString('base64')
  process.env.CALENDLY_CLIENT_ID = 'id'
  process.env.CALENDLY_CLIENT_SECRET = 'secret'
  process.env.LESSON_LINK_SECRET = 'test-secret-for-payment-links-0123456789'
})
afterEach(() => vi.restoreAllMocks())

const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } })

describe('calendly secrets', () => {
  it('encrypts so the stored value is not the secret, and decrypts back', () => {
    const stored = encryptSecret('refresh-token-123')
    expect(stored).not.toContain('refresh-token-123')
    expect(decryptSecret(stored)).toBe('refresh-token-123')
    expect(() => decryptSecret(`${stored}x`)).toThrow()
  })

  it('reads back the tutor from a fresh state, and refuses a forged or old one', () => {
    const school = '00000000-0000-4000-8000-000000000001'
    const tutor = '00000000-0000-4000-8000-000000000002'
    const state = signState(school, tutor, 1_000_000)
    expect(readState(state, 1_000_000 + 60_000)).toEqual({ schoolId: school, tutorId: tutor })
    expect(readState(state.replace(tutor, '00000000-0000-4000-8000-000000000009'), 1_000_000)).toBeNull()
    expect(readState(state, 1_000_000 + 16 * 60_000)).toBeNull()
    expect(readState('nonsense')).toBeNull()
  })
})

describe('calendly client', () => {
  it('asks for the permissions it needs when connecting', () => {
    const scope = new URL(authorizeUrl('state', 'https://api.test/calendly/callback', 'challenge')).searchParams.get('scope')
    expect(scope?.split(' ')).toEqual(expect.arrayContaining(['users:read', 'scheduled_events:write', 'event_types:write', 'availability:read', 'webhooks:write']))
  })

  it('asks for a link that works once', async () => {
    const fetchImpl = vi.fn(async () => json({ resource: { booking_url: 'https://calendly.com/d/abc' } })) as any
    expect(await createSingleUseLink('tok', 'https://api.calendly.com/event_types/E1', fetchImpl)).toBe('https://calendly.com/d/abc')
    const [url, init] = fetchImpl.mock.calls[0]
    expect(url).toBe('https://api.calendly.com/scheduling_links')
    expect(JSON.parse(init.body)).toMatchObject({ max_event_count: 1, owner: 'https://api.calendly.com/event_types/E1', owner_type: 'EventType' })
    expect(init.headers.Authorization).toBe('Bearer tok')
  })

  it('reports the status when Calendly refuses, so a plan limit can be told from an outage', async () => {
    const refused = vi.fn(async () => json({ title: 'Permission Denied' }, 403)) as any
    await expect(createSingleUseLink('tok', 'x', refused)).rejects.toMatchObject({ name: 'CalendlyError', status: 403 })
    const down = vi.fn(async () => { throw new Error('network') }) as any
    await expect(createSingleUseLink('tok', 'x', down)).rejects.toMatchObject({ status: 0 })
  })

  it('turns a sign-in code into tokens and skips cancelled invitees', async () => {
    const tokens = await exchangeCode('code', 'https://api.test/calendly/callback', 'verifier', vi.fn(async () => json({ access_token: 'a', refresh_token: 'r', expires_in: 7200, owner: 'https://api.calendly.com/users/U' })) as any)
    expect(tokens).toMatchObject({ accessToken: 'a', refreshToken: 'r', ownerUri: 'https://api.calendly.com/users/U' })
    const emails = await getInviteeEmails('tok', 'https://api.calendly.com/scheduled_events/E', vi.fn(async () => json({ collection: [{ email: 'Ada@Example.com' }, { email: 'gone@example.com', status: 'canceled' }] })) as any)
    expect(emails).toEqual(['ada@example.com'])
    expect(CalendlyError).toBeDefined()
  })
})

describe('calendly webhook signature', () => {
  const body = '{"event":"invitee.created"}'
  const now = 1_800_000_000_000
  const header = (key: string, at = now / 1000) => `t=${at},v1=${createHmac('sha256', key).update(`${at}.${body}`).digest('hex')}`

  it('accepts the tutor key, refuses another key, a changed body and a stale timestamp', () => {
    expect(signatureMatches(header('k'), body, 'k', now)).toBe(true)
    expect(signatureMatches(header('other'), body, 'k', now)).toBe(false)
    expect(signatureMatches(header('k'), `${body} `, 'k', now)).toBe(false)
    expect(signatureMatches(header('k', now / 1000 - 3600), body, 'k', now)).toBe(false)
    expect(signatureMatches(undefined, body, 'k', now)).toBe(false)
  })
})
