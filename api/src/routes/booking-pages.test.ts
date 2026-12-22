import { beforeEach, describe, expect, it, vi } from 'vitest'
import { createMemoryDb } from '../test/memory-db'

const A = 'account-1'
const ADMIN = '00000000-0000-4000-8000-000000000001'
const TUTOR = '00000000-0000-4000-8000-000000000002'
const OTHER_TUTOR = '00000000-0000-4000-8000-000000000003'
const PAGE = '50000000-0000-4000-8000-000000000001'
const STUDENT = '60000000-0000-4000-8000-000000000001'

const mocks = vi.hoisted(() => ({
  db: null as any,
  user: { id: '' } as any,
  account: { id: 'account-1', role: 'tutor' } as any,
  saveZone: vi.fn(async () => true),
}))
vi.mock('../lib/person-timezone', async (original) => ({ ...(await original<typeof import('../lib/person-timezone')>()), saveBrowserTimezone: mocks.saveZone }))

vi.mock('../lib/supabase', () => ({
  supabase: { from: (table: string) => mocks.db.from(table), rpc: (name: string, args: unknown) => mocks.db.rpc(name, args) },
}))
vi.mock('../middleware/auth', () => ({
  jwtVerificationMiddleware: async (_c: any, next: () => Promise<void>) => { await next() },
  profileResolutionMiddleware: async (c: any, next: () => Promise<void>) => { c.set('user', mocks.user); await next() },
  accountContextMiddleware: async (c: any, next: () => Promise<void>) => { c.set('account', mocks.account); await next() },
  requireMembershipRole: () => async (_c: any, next: () => Promise<void>) => { await next() },
}))

import { bookingPagesRouter } from './booking-pages'
import { publicBookingPagesRouter } from './public-booking-pages'

function seed(over: Record<string, any[]> = {}) {
  const db = createMemoryDb({
    user_profiles: [{ id: TUTOR, first_name: 'Tess', last_name: 'Tutor', email: 'tess@example.com', timezone: 'Africa/Lagos' }],
    account_memberships: [{ school_id: A, person_id: TUTOR, role: 'tutor', status: 'active' }],
    booking_pages: [],
    booking_settings: [],
    tutor_availability: [],
    live_classes: [],
    ...over,
  }, { unique: { booking_pages: [['slug']] } })
  db.rpcHandlers.course_tutor_is_eligible = () => ({ data: true })
  db.rpcHandlers.import_roster_students = () => ({ data: [{ ok: true, student_profile_id: STUDENT }] })
  db.rpcHandlers.book_free_lesson = () => ({ data: { lesson_id: 'l1' } })
  return db
}

const send = (router: any, method: string, path: string, body: unknown) => router.request(path, { method, headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) })
const page = { id: PAGE, school_id: A, tutor_id: TUTOR, slug: 'tess', title: 'Trial lesson', duration_minutes: 60, active: true, created_by: TUTOR }
const everyDay = [0, 1, 2, 3, 4, 5, 6].map((weekday) => ({ school_id: A, tutor_id: TUTOR, weekday, start_local: '09:00:00', end_local: '18:00:00' }))
const firstSlot = async () => (await (await publicBookingPagesRouter.request('/tess')).json()).data.slots[0] as string

beforeEach(() => {
  process.env.LESSON_LINK_SECRET = 'test-secret-for-payment-links-0123456789'
  process.env.WEB_APP_URL = 'https://app.kanvise.test'
  mocks.user = { id: TUTOR }
  mocks.account = { id: A, role: 'tutor' }
  mocks.db = seed()
})

describe('booking links, tutor side', () => {
  it('makes a link for a tutor with no hours, with a second address when the first is taken', async () => {
    // An independent tutor is the admin of their own account.
    mocks.account = { id: A, role: 'admin', membershipRole: 'admin' }
    const first = await send(bookingPagesRouter, 'POST', '/', { title: 'Trial lesson', duration_minutes: 60 })
    expect(first.status).toBe(201)
    expect((await first.json()).data.url).toMatch(/\/b\/tess$/)
    const second = await send(bookingPagesRouter, 'POST', '/', { title: 'Long lesson', duration_minutes: 90 })
    expect((await second.json()).data.url).toMatch(/\/b\/tess-[a-f0-9]{4}$/)
    expect(mocks.db.rows('tutor_availability')).toHaveLength(6)
    const list = await (await bookingPagesRouter.request('/')).json()
    expect(list.data.hours).toBe('default')
    expect(list.data.pages).toHaveLength(2)
    expect(list.data.can_create).toBe(true)
  })

  it('lets an admin make a link for another tutor, but not a tutor', async () => {
    const body = { title: 'Trial lesson', duration_minutes: 60, tutor_id: TUTOR }
    mocks.user = { id: OTHER_TUTOR }
    expect((await send(bookingPagesRouter, 'POST', '/', body)).status).toBe(403)
    expect(mocks.db.tables.booking_pages).toHaveLength(0)
    mocks.user = { id: ADMIN }
    mocks.account = { id: A, role: 'admin' }
    expect((await send(bookingPagesRouter, 'POST', '/', body)).status).toBe(201)
    expect(mocks.db.tables.booking_pages[0]).toMatchObject({ tutor_id: TUTOR, created_by: ADMIN, slug: 'tess' })
    const list = await (await bookingPagesRouter.request('/')).json()
    expect(list.data.pages[0].tutor_name).toBe('Tess Tutor')
  })

  it("shows and changes only a tutor's own links", async () => {
    mocks.db = seed({ booking_pages: [{ ...page, tutor_id: OTHER_TUTOR }] })
    expect((await (await bookingPagesRouter.request('/')).json()).data.pages).toEqual([])
    expect((await send(bookingPagesRouter, 'PATCH', `/${PAGE}`, { active: false })).status).toBe(404)
    mocks.user = { id: ADMIN }
    mocks.account = { id: A, role: 'admin' }
    expect((await send(bookingPagesRouter, 'PATCH', `/${PAGE}`, { active: false })).status).toBe(200)
  })

  it('refuses someone who does not teach, and a length outside 15 minutes to 4 hours', async () => {
    mocks.account = { id: A, role: 'admin', membershipRole: 'admin' }
    expect((await send(bookingPagesRouter, 'POST', '/', { title: 'X', duration_minutes: 10 })).status).toBe(400)
    mocks.db.rpcHandlers.course_tutor_is_eligible = () => ({ data: false })
    expect((await send(bookingPagesRouter, 'POST', '/', { title: 'X', duration_minutes: 60 })).status).toBe(409)
  })

  it('leaves making a link to admins, since whoever books becomes a student', async () => {
    mocks.account = { id: A, role: 'tutor', membershipRole: 'tutor' }
    const refused = await send(bookingPagesRouter, 'POST', '/', { title: 'Trial lesson', duration_minutes: 60 })
    expect(refused.status).toBe(403)
    expect(await refused.json()).toMatchObject({ code: 'FORBIDDEN', error: 'Ask an admin to make a booking link.' })
    expect(mocks.db.tables.booking_pages).toHaveLength(0)
    expect((await (await bookingPagesRouter.request('/')).json()).data.can_create).toBe(false)
    // An admin working in the Tutor view is told to switch.
    mocks.account = { id: A, role: 'tutor', membershipRole: 'admin' }
    expect(await (await send(bookingPagesRouter, 'POST', '/', { title: 'Trial lesson', duration_minutes: 60 })).json()).toMatchObject({ code: 'SWITCH_TO_ADMIN' })
  })

  it('still lets a tutor see and turn off a link an admin made for them', async () => {
    mocks.db = seed({ booking_pages: [{ ...page, created_by: ADMIN }] })
    mocks.account = { id: A, role: 'tutor', membershipRole: 'tutor' }
    expect((await (await bookingPagesRouter.request('/')).json()).data.pages).toHaveLength(1)
    expect((await send(bookingPagesRouter, 'PATCH', `/${PAGE}`, { active: false })).status).toBe(200)
  })
})

describe('paid booking links', () => {
  const body = { title: 'Maths', duration_minutes: 60, price: 5000, currency: 'NGN' }
  const asAdmin = () => { mocks.account = { id: A, role: 'admin' } }
  const payout = { paystack_subaccounts: [{ school_id: A, subaccount_code: 'ACCT_x' }], payment_offers: [], payment_orders: [] }

  it('takes an admin and a bank account', async () => {
    mocks.db = seed(payout)
    expect((await send(bookingPagesRouter, 'POST', '/', body)).status).toBe(403)
    asAdmin()
    mocks.db = seed({ paystack_subaccounts: [], payment_offers: [] })
    expect((await (await send(bookingPagesRouter, 'POST', '/', body)).json()).code).toBe('PAYOUT_REQUIRED')
    expect(mocks.db.rows('payment_offers')).toHaveLength(0)
  })

  it('sends the visitor to pay, never books for free, and stops taking money when turned off', async () => {
    asAdmin()
    mocks.db = seed({ ...payout, tutor_availability: everyDay })
    const made = (await (await send(bookingPagesRouter, 'POST', '/', body)).json()).data
    expect(made.price).toContain('5,000')
    expect(mocks.db.rows('payment_offers')[0]).toMatchObject({ booking: 'payer_picks', price_minor: 500000, status: 'active' })
    const view = (await (await publicBookingPagesRouter.request('/tess')).json()).data
    expect(view).toMatchObject({ currency: 'NGN', price: expect.stringContaining('5,000') })
    expect(view.pay_token).toBeTruthy()
    expect(view.slots.length).toBeGreaterThan(1)
    // A time someone is paying for is no longer offered; an expired hold gives it back.
    const offerId = mocks.db.rows('payment_offers')[0].id
    mocks.db.rows('payment_offers')[0].school_id = A
    const held = { school_id: A, offer_id: offerId, requested_start: view.slots[0], status: 'pending', held_until: new Date(Date.now() + 600_000).toISOString() }
    mocks.db.rows('payment_orders').push(held)
    const during = (await (await publicBookingPagesRouter.request('/tess')).json()).data.slots
    expect(during).not.toContain(view.slots[0])
    held.held_until = new Date(Date.now() - 1000).toISOString()
    expect((await (await publicBookingPagesRouter.request('/tess')).json()).data.slots).toContain(view.slots[0])
    const booked = await send(publicBookingPagesRouter, 'POST', '/tess', { starts_at: new Date(Date.now() + 86_400_000).toISOString(), name: 'Ada', email: 'ada@example.com' })
    expect((await booked.json()).code).toBe('PAYMENT_REQUIRED')
    await send(bookingPagesRouter, 'PATCH', `/${mocks.db.rows('booking_pages')[0].id}`, { active: false })
    expect(mocks.db.rows('payment_offers')[0].status).toBe('closed')
  })
})

describe('public booking link', () => {
  beforeEach(() => { mocks.db = seed({ booking_pages: [page], tutor_availability: everyDay }) })

  it('shows the lesson and free times, and nothing once turned off', async () => {
    const { data } = await (await publicBookingPagesRouter.request('/tess')).json()
    expect(data).toMatchObject({ title: 'Trial lesson', tutor_name: 'Tess Tutor', duration_minutes: 60 })
    expect(data.slots.length).toBeGreaterThan(0)
    expect(JSON.stringify(data)).not.toContain('tess@example.com')
    mocks.db = seed({ booking_pages: [{ ...page, active: false }] })
    expect((await publicBookingPagesRouter.request('/tess')).status).toBe(404)
  })

  it('books a free time and hands back the change-or-cancel link', async () => {
    const startsAt = await firstSlot()
    const res = await send(publicBookingPagesRouter, 'POST', '/tess', { starts_at: startsAt, name: 'Ada Obi', email: 'Ada@Example.com' })
    expect(res.status).toBe(201)
    expect((await res.json()).data.manage_url).toMatch(/\/book\/[A-Za-z0-9_-]{43}$/)
    expect(mocks.db.rpcCalls.find((call: any) => call.name === 'book_free_lesson').args).toMatchObject({ p_page_id: PAGE, p_student_id: STUDENT, p_email: 'ada@example.com', p_start: startsAt })
  })

  it('saves the booking browser\'s time zone to the student', async () => {
    const res = await send(publicBookingPagesRouter, 'POST', '/tess', { starts_at: await firstSlot(), name: 'Ada Obi', email: 'ada@example.com', timezone: 'America/Toronto' })
    expect(res.status).toBe(201)
    expect(mocks.saveZone).toHaveBeenCalledWith(STUDENT, 'America/Toronto')
  })

  it('adds no student for a time that is not free or a teaching-team email', async () => {
    const taken = await send(publicBookingPagesRouter, 'POST', '/tess', { starts_at: '2020-01-01T10:00:00.000Z', name: 'Ada Obi', email: 'ada@example.com' })
    expect((await taken.json()).code).toBe('SLOT_TAKEN')
    const staffEmail = await send(publicBookingPagesRouter, 'POST', '/tess', { starts_at: await firstSlot(), name: 'Tess', email: 'tess@example.com' })
    expect((await staffEmail.json()).code).toBe('STAFF_EMAIL')
    expect(mocks.db.rpcCalls.some((call: any) => call.name === 'import_roster_students')).toBe(false)
  })

  it('says plainly when the database refuses the booking', async () => {
    mocks.db.rpcHandlers.book_free_lesson = () => ({ error: { message: 'TOO_MANY' } })
    const res = await send(publicBookingPagesRouter, 'POST', '/tess', { starts_at: await firstSlot(), name: 'Ada Obi', email: 'ada@example.com' })
    expect(res.status).toBe(409)
    expect((await res.json()).code).toBe('TOO_MANY')
  })
})
