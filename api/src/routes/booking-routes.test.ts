import { beforeEach, describe, expect, it, vi } from 'vitest'
import { createMemoryDb } from '../test/memory-db'

const A = 'account-1'
const ADMIN = '00000000-0000-4000-8000-000000000001'
const TUTOR = '00000000-0000-4000-8000-000000000002'
const OTHER_TUTOR = '00000000-0000-4000-8000-000000000003'
const ORDER = '40000000-0000-4000-8000-000000000001'
const OFFER = '30000000-0000-4000-8000-000000000001'

const mocks = vi.hoisted(() => ({
  db: null as any,
  user: { id: '' } as any,
  account: { id: 'account-1', role: 'tutor' } as any,
}))

vi.mock('../lib/supabase', () => ({
  supabase: { from: (table: string) => mocks.db.from(table), rpc: (name: string, args: unknown) => mocks.db.rpc(name, args) },
}))
vi.mock('../middleware/auth', () => ({
  jwtVerificationMiddleware: async (_c: any, next: () => Promise<void>) => { await next() },
  profileResolutionMiddleware: async (c: any, next: () => Promise<void>) => { c.set('user', mocks.user); await next() },
  accountContextMiddleware: async (c: any, next: () => Promise<void>) => { c.set('account', mocks.account); await next() },
  requireMembershipRole: (...roles: string[]) => async (c: any, next: () => Promise<void>) => {
    if (!roles.includes(c.get('account')?.role)) return c.json({ error: 'Insufficient role', code: 'INSUFFICIENT_ROLE' }, 403)
    await next()
  },
}))

import { publicBookingRouter } from './public-booking'
import { availabilityRouter } from './availability'
import { bookingToken, hashPaymentToken } from '../payments/tokens'

function seed(over: Record<string, any[]> = {}) {
  return createMemoryDb({
    user_profiles: [{ id: TUTOR, first_name: 'Tess', last_name: 'Tutor' }, { id: ADMIN, first_name: 'Ada', last_name: 'Admin' }],
    payment_offers: [{ id: OFFER, school_id: A, tutor_id: TUTOR, title: 'Algebra trial', booking: 'payer_picks', booking_source: 'kanvise', duration_minutes: 60, status: 'active' }],
    payment_orders: [{ id: ORDER, school_id: A, offer_id: OFFER, status: 'successful', booking_status: 'awaiting', lesson_id: null, payer_name: 'Ada Obi', booking_token_hash: hashPaymentToken(bookingToken(ORDER)) }],
    tutor_availability: [],
    booking_settings: [],
    live_classes: [],
    account_memberships: [{ school_id: A, person_id: TUTOR, role: 'tutor', status: 'active' }, { school_id: A, person_id: ADMIN, role: 'admin', status: 'active' }],
    ...over,
  })
}

const token = () => bookingToken(ORDER)
const post = (router: any, path: string, body: unknown) => router.request(path, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) })
const put = (path: string, body: unknown) => availabilityRouter.request(path, { method: 'PUT', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) })

beforeEach(() => {
  process.env.LESSON_LINK_SECRET = 'test-secret-for-payment-links-0123456789'
  mocks.user = { id: TUTOR }
  mocks.account = { id: A, role: 'tutor' }
  mocks.db = seed()
})

describe('public booking page', () => {
  it('shows the paid lesson to whoever holds the booking link, and nothing about payment', async () => {
    const res = await publicBookingRouter.request(`/${token()}`)
    expect(res.status).toBe(200)
    const { data } = await res.json()
    expect(data).toMatchObject({ title: 'Algebra trial', tutor_name: 'Tess Tutor', duration_minutes: 60, status: 'awaiting' })
    expect(JSON.stringify(data)).not.toMatch(/amount|price|reference|email/i)
  })

  it('does not know a made-up or malformed link', async () => {
    expect((await publicBookingRouter.request('/short')).status).toBe(404)
    expect((await publicBookingRouter.request(`/${'a'.repeat(43)}`)).status).toBe(404)
  })

  it('does not open for an order that was never paid', async () => {
    mocks.db = seed({ payment_orders: [{ id: ORDER, school_id: A, offer_id: OFFER, status: 'pending', booking_status: 'awaiting', booking_token_hash: hashPaymentToken(bookingToken(ORDER)) }] })
    expect((await publicBookingRouter.request(`/${token()}`)).status).toBe(404)
  })

  it('offers only times inside the tutor hours, and says when there are no hours', async () => {
    const none = await (await publicBookingRouter.request(`/${token()}/slots`)).json()
    expect(none.data).toMatchObject({ slots: [], has_hours: false })
    const rows = [0, 1, 2, 3, 4, 5, 6].map((weekday) => ({ school_id: A, tutor_id: TUTOR, weekday, start_local: '10:00:00', end_local: '12:00:00' }))
    mocks.db = seed({ tutor_availability: rows })
    const from = new Date(Date.now() + 3 * 86_400_000).toISOString()
    const to = new Date(Date.now() + 5 * 86_400_000).toISOString()
    const found = await (await publicBookingRouter.request(`/${token()}/slots?from=${from}&to=${to}`)).json()
    expect(found.data.has_hours).toBe(true)
    expect(found.data.slots.length).toBeGreaterThan(0)
  })

  it('refuses a range longer than four months', async () => {
    const from = new Date().toISOString()
    const to = new Date(Date.now() + 130 * 86_400_000).toISOString()
    expect((await publicBookingRouter.request(`/${token()}/slots?from=${from}&to=${to}`)).status).toBe(400)
  })

  it('books through the database function, and says plainly when someone else took the time', async () => {
    const startsAt = new Date(Date.now() + 3 * 86_400_000).toISOString()
    mocks.db.rpcHandlers.book_paid_lesson = () => ({ data: { lesson_id: 'l1', starts_at: startsAt } })
    const ok = await post(publicBookingRouter, `/${token()}`, { starts_at: startsAt })
    expect(ok.status).toBe(200)
    mocks.db.rpcHandlers.book_paid_lesson = () => ({ error: { message: 'SLOT_TAKEN' } })
    const taken = await post(publicBookingRouter, `/${token()}`, { starts_at: startsAt })
    expect(taken.status).toBe(409)
    expect((await taken.json()).code).toBe('SLOT_TAKEN')
  })

  it('refuses a booking time that is not a date', async () => {
    expect((await post(publicBookingRouter, `/${token()}`, { starts_at: 'tomorrow' })).status).toBe(400)
  })

  it('cancels, and refuses once the notice window has closed', async () => {
    mocks.db.rpcHandlers.cancel_paid_booking = () => ({ data: { lesson_id: 'l1' } })
    expect((await post(publicBookingRouter, `/${token()}/cancel`, {})).status).toBe(200)
    mocks.db.rpcHandlers.cancel_paid_booking = () => ({ error: { message: 'TOO_LATE' } })
    const late = await post(publicBookingRouter, `/${token()}/cancel`, {})
    expect(late.status).toBe(409)
    expect((await late.json()).error).toContain('Tess Tutor')
  })
})

describe('tutor hours', () => {
  const hours = { windows: [{ weekday: 2, start: '14:00', end: '17:00' }], settings: { timezone: 'Africa/Lagos', min_notice_minutes: 720, buffer_minutes: 15, horizon_days: 30, cancel_notice_hours: 24 } }

  it('saves and reads back a tutor\'s own hours', async () => {
    expect((await put('/', hours)).status).toBe(200)
    const read = await (await availabilityRouter.request('/')).json()
    expect(read.data.windows).toEqual([{ weekday: 2, start: '14:00', end: '17:00' }])
    expect(read.data.settings.buffer_minutes).toBe(15)
  })

  it('refuses overlapping ranges, backwards ranges and unknown zones', async () => {
    expect((await put('/', { ...hours, windows: [{ weekday: 2, start: '14:00', end: '17:00' }, { weekday: 2, start: '16:00', end: '18:00' }] })).status).toBe(400)
    expect((await put('/', { ...hours, windows: [{ weekday: 2, start: '17:00', end: '14:00' }] })).status).toBe(400)
    expect((await put('/', { ...hours, settings: { ...hours.settings, timezone: 'Mars/Base' } })).status).toBe(400)
  })

  it('stops a tutor changing a colleague\'s hours, but lets an admin', async () => {
    mocks.db = seed({ account_memberships: [{ school_id: A, person_id: TUTOR, role: 'tutor', status: 'active' }, { school_id: A, person_id: OTHER_TUTOR, role: 'tutor', status: 'active' }] })
    expect((await put('/', { ...hours, tutor_id: OTHER_TUTOR })).status).toBe(403)
    mocks.user = { id: ADMIN }
    mocks.account = { id: A, role: 'admin' }
    expect((await put('/', { ...hours, tutor_id: OTHER_TUTOR })).status).toBe(200)
    expect((await put('/', { ...hours, tutor_id: '00000000-0000-4000-8000-0000000000ff' })).status).toBe(404)
  })

  it('never lets a student reach the hours', async () => {
    mocks.account = { id: A, role: 'learner' }
    expect((await availabilityRouter.request('/')).status).toBe(403)
  })
})
