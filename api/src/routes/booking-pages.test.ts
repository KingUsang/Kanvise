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
}))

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
    const first = await send(bookingPagesRouter, 'POST', '/', { title: 'Trial lesson', duration_minutes: 60 })
    expect(first.status).toBe(201)
    expect((await first.json()).data.url).toMatch(/\/b\/tess$/)
    const second = await send(bookingPagesRouter, 'POST', '/', { title: 'Long lesson', duration_minutes: 90 })
    expect((await second.json()).data.url).toMatch(/\/b\/tess-[a-f0-9]{4}$/)
    expect(mocks.db.rows('tutor_availability')).toHaveLength(6)
    const list = await (await bookingPagesRouter.request('/')).json()
    expect(list.data.hours).toBe('default')
    expect(list.data.pages).toHaveLength(2)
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
    expect((await send(bookingPagesRouter, 'POST', '/', { title: 'X', duration_minutes: 10 })).status).toBe(400)
    mocks.db.rpcHandlers.course_tutor_is_eligible = () => ({ data: false })
    expect((await send(bookingPagesRouter, 'POST', '/', { title: 'X', duration_minutes: 60 })).status).toBe(409)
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
