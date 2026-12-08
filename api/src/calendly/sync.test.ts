import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { createMemoryDb } from '../test/memory-db'

const mocks = vi.hoisted(() => ({ db: null as any }))
vi.mock('../lib/supabase', () => ({
  supabase: { from: (table: string) => mocks.db.from(table), rpc: (name: string, args: unknown) => mocks.db.rpc(name, args) },
}))

import { calendlyAvailability, clearCalendlyCache, refreshHours, saveHoursToCalendly } from './availability'
import { encryptSecret } from './crypto'
import { bookFromCalendly, cancelFromCalendly, moveFromCalendly } from './inbound'
import { clearCalendlyBackoff, runCalendlySync } from './push'

const SCHOOL = 'school-1'
const TUTOR = 'tutor-1'
const DAY = 86_400_000
const soon = (days: number, hour = 10) => { const at = new Date(Date.now() + days * DAY); at.setUTCHours(hour, 0, 0, 0); return at.toISOString() }
const calls: Array<{ url: string; method: string; body: any }> = []
let busy: Array<{ start_time: string; end_time: string }> = []
let refuse = 0

function seed(over: Record<string, any[]> = {}) {
  mocks.db = createMemoryDb({
    calendly_connections: [{ school_id: SCHOOL, tutor_id: TUTOR, calendly_user_uri: 'https://api.calendly.com/users/u1', access_token_enc: encryptSecret('token'), refresh_token_enc: encryptSecret('refresh'), expires_at: soon(1) }],
    live_classes: [], calendly_blocks: [], lesson_students: [], tutor_availability: [], booking_settings: [], user_profiles: [], account_memberships: [],
    ...over,
  }, { unique: { calendly_blocks: [['lesson_id']] } })
  return mocks.db
}
const lesson = (over: Record<string, unknown> = {}) => ({ id: 'lesson-1', school_id: SCHOOL, tutor_id: TUTOR, title: 'Maths', status: 'scheduled', scheduled_at: soon(3), duration_minutes: 45, timezone: 'Africa/Lagos', ...over })

beforeEach(() => {
  process.env.CALENDLY_CLIENT_ID = 'id'
  process.env.CALENDLY_CLIENT_SECRET = 'secret'
  process.env.CALENDLY_TOKEN_KEY = Buffer.alloc(32, 1).toString('base64')
  process.env.CALENDLY_BOOKINGS_EMAIL = 'bookings@kanvise.test'
  calls.length = 0
  busy = []
  refuse = 0
  clearCalendlyCache()
  clearCalendlyBackoff()
  vi.stubGlobal('fetch', vi.fn(async (url: string, init: RequestInit = {}) => {
    calls.push({ url: String(url), method: init.method || 'GET', body: init.body ? JSON.parse(String(init.body)) : null })
    const reply = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status })
    if (String(url).includes('/user_availability_schedules')) return reply({ collection: [{ uri: 'https://api.calendly.com/user_availability_schedules/s1', default: true, timezone: 'UTC', rules: [0, 1, 2, 3, 4, 5, 6].map((day) => ({ type: 'wday', wday: ['sunday', 'monday', 'tuesday', 'wednesday', 'thursday', 'friday', 'saturday'][day], intervals: [{ from: '09:00', to: '17:00' }] })) }] })
    if (String(url).includes('/user_busy_times')) return reply({ collection: busy })
    if (String(url).endsWith('/one_off_event_types')) return refuse ? reply({}, refuse) : reply({ resource: { uri: 'https://api.calendly.com/event_types/one' } }, 201)
    if (String(url).endsWith('/invitees')) return reply({ resource: { event: 'https://api.calendly.com/scheduled_events/ev1' } }, 201)
    if (String(url).endsWith('/cancellation')) return reply({}, 201)
    return reply({ resource: { uri: 'https://api.calendly.com/scheduled_events/theirs', status: 'active', start_time: soon(4), end_time: new Date(new Date(soon(4)).getTime() + 30 * 60_000).toISOString(), event_type: 'x' } })
  }))
})
afterEach(() => vi.unstubAllGlobals())

describe('Calendly decides when a connected tutor is free', () => {
  it('copies their hours into Kanvise and reports their busy times', async () => {
    seed()
    busy = [{ start_time: soon(2, 11), end_time: soon(2, 12) }]
    const found = await calendlyAvailability(SCHOOL, TUTOR, new Date(), new Date(Date.now() + 10 * DAY))
    expect(found?.windows).toHaveLength(7)
    expect(mocks.db.tables.tutor_availability).toHaveLength(7)
    expect(mocks.db.tables.booking_settings[0]).toMatchObject({ timezone: 'UTC', hours_are_default: false })
    expect(found?.busy[0]).toMatchObject({ durationMinutes: 60 })
    // Ten days takes two requests: Calendly answers a week at a time.
    expect(calls.filter((call) => call.url.includes('/user_busy_times'))).toHaveLength(2)
  })

  it('stays out of the way for a tutor who has not connected', async () => {
    seed({ calendly_connections: [] })
    expect(await calendlyAvailability(SCHOOL, TUTOR, new Date(), new Date(Date.now() + DAY))).toBeNull()
    expect(calls).toHaveLength(0)
  })
})

// Calendly's free plan allows 50 requests a minute for each tutor.
describe('hours saved in Kanvise', () => {
  it('replaces the week in Calendly, every day named', async () => {
    seed()
    await saveHoursToCalendly(SCHOOL, TUTOR, 'Africa/Lagos', [{ weekday: 1, start: '14:00', end: '16:00' }, { weekday: 1, start: '09:00', end: '12:00' }])
    const sent = calls.find((call) => call.method === 'PATCH')!
    expect(sent.url).toBe('https://api.calendly.com/user_availability_schedules/s1')
    expect(sent.body.timezone).toBe('Africa/Lagos')
    expect(sent.body.rules).toHaveLength(7)
    expect(sent.body.rules[1]).toEqual({ type: 'wday', wday: 'monday', intervals: [{ from: '09:00', to: '12:00' }, { from: '14:00', to: '16:00' }] })
    expect(sent.body.rules[0]).toEqual({ type: 'wday', wday: 'sunday', intervals: [] })
  })

  it('reads Calendly again rather than trusting an earlier copy', async () => {
    seed()
    await refreshHours(SCHOOL, TUTOR)
    await refreshHours(SCHOOL, TUTOR)
    expect(calls.filter((call) => call.url.includes('/user_availability_schedules'))).toHaveLength(2)
  })
})

describe('a Kanvise lesson moved inside Calendly', () => {
  const OLD = 'https://api.calendly.com/scheduled_events/old'
  const NEW = 'https://api.calendly.com/scheduled_events/theirs'
  const block = { lesson_id: 'lesson-1', school_id: SCHOOL, tutor_id: TUTOR, event_uri: OLD, starts_at: soon(3), duration_minutes: 45, source: 'kanvise' }
  const connection = () => mocks.db.tables.calendly_connections[0]

  it('is not cancelled by the first half of the move, and takes the new time from the second', async () => {
    const db = seed({ live_classes: [lesson()], calendly_blocks: [{ ...block }], schools: [{ id: SCHOOL, timezone: 'Africa/Lagos' }] })
    const moves: any[] = []
    db.rpc = async (name: string, args: unknown) => { moves.push([name, args]); return { data: {}, error: null } }
    expect(await cancelFromCalendly(OLD, true)).toBe('moving')
    expect(await moveFromCalendly(connection(), OLD, NEW)).toBe('moved')
    expect(moves).toHaveLength(1)
    expect(moves[0][0]).toBe('reschedule_lessons_with_lifecycle_outbox')
    // 10:00 UTC is 11:00 in Lagos, where the lesson is written.
    expect(moves[0][1]).toMatchObject({ p_lesson_id: 'lesson-1', p_duration_minutes: 30, p_scope: 'this', p_local_start: `${soon(4).slice(0, 10)}T11:00:00` })
    expect(db.tables.calendly_blocks[0]).toMatchObject({ event_uri: NEW, duration_minutes: 30 })
  })

  it('leaves a booking made on calendly.com to the usual cancel and rebook', async () => {
    seed({ calendly_blocks: [{ ...block, source: 'calendly' }] })
    expect(await moveFromCalendly(connection(), OLD, NEW)).toBeNull()
  })
})

describe('many visitors at once', () => {
  const month = () => [new Date(), new Date(Date.now() + 30 * DAY)] as const

  it('200 visitors opening a link together cost Calendly no more than one visitor', async () => {
    seed()
    const [from, to] = month()
    const all = await Promise.all(Array.from({ length: 200 }, () => calendlyAvailability(SCHOOL, TUTOR, from, to)))
    expect(all.every((found) => found?.windows.length === 7)).toBe(true)
    expect(calls.length).toBeLessThanOrEqual(6)
    expect(mocks.db.tables.tutor_availability).toHaveLength(7)
  })

  it('keeps showing times it read a few minutes ago when Calendly says slow down', async () => {
    vi.useFakeTimers({ now: Date.now(), toFake: ['Date'] })
    seed()
    const [from, to] = month()
    await calendlyAvailability(SCHOOL, TUTOR, from, to)
    vi.setSystemTime(Date.now() + 6 * 60_000)
    vi.stubGlobal('fetch', vi.fn(async () => new Response('{}', { status: 429 })))
    expect((await calendlyAvailability(SCHOOL, TUTOR, from, to))?.windows).toHaveLength(7)
    vi.setSystemTime(Date.now() + 20 * 60_000)
    // Too old to trust: better no times than a double booking.
    await expect(calendlyAvailability(SCHOOL, TUTOR, from, to)).rejects.toThrow()
    vi.useRealTimers()
  })
})

describe('Kanvise lessons are blocked in Calendly', () => {
  it('does not run through a long list of lessons Calendly keeps refusing', async () => {
    seed({ live_classes: Array.from({ length: 60 }, (_, i) => lesson({ id: `lesson-${i}`, scheduled_at: soon(1 + (i % 50), 9 + (i % 8)) })) })
    refuse = 400
    vi.spyOn(console, 'error').mockImplementation(() => undefined)
    await runCalendlySync()
    expect(calls.length).toBeLessThanOrEqual(20)
    expect(mocks.db.tables.calendly_blocks).toHaveLength(0)
    vi.restoreAllMocks()
  })

  it('books each lesson once, under Kanvise\'s own address', async () => {
    seed({ live_classes: [lesson()] })
    await runCalendlySync()
    await runCalendlySync()
    const booked = calls.filter((call) => call.url.endsWith('/invitees'))
    expect(booked).toHaveLength(1)
    expect(booked[0].body.invitee.email).toBe('bookings@kanvise.test')
    expect(mocks.db.tables.calendly_blocks[0]).toMatchObject({ lesson_id: 'lesson-1', event_uri: 'https://api.calendly.com/scheduled_events/ev1', source: 'kanvise' })
  })

  it('cancels the booking when the lesson is cancelled', async () => {
    seed({ live_classes: [lesson()] })
    await runCalendlySync()
    mocks.db.tables.live_classes[0].status = 'cancelled'
    await runCalendlySync()
    expect(calls.some((call) => call.url.endsWith('/scheduled_events/ev1/cancellation'))).toBe(true)
    expect(mocks.db.tables.calendly_blocks).toHaveLength(0)
  })

  it('waits after Calendly\'s daily limit instead of asking every minute', async () => {
    seed({ live_classes: [lesson()] })
    refuse = 429
    await runCalendlySync()
    await runCalendlySync()
    expect(calls.filter((call) => call.url.endsWith('/one_off_event_types'))).toHaveLength(1)
    expect(mocks.db.tables.calendly_blocks).toHaveLength(0)
  })

  it('does nothing until the bookings address is set', async () => {
    seed({ live_classes: [lesson()] })
    process.env.CALENDLY_BOOKINGS_EMAIL = ''
    await runCalendlySync()
    expect(calls).toHaveLength(0)
  })
})

describe('Calendly bookings come into Kanvise', () => {
  const connection = () => mocks.db.tables.calendly_connections[0]
  const input = { eventUri: 'https://api.calendly.com/scheduled_events/theirs', email: 'ada@example.com', name: 'Ada Obi', title: 'Trial' }

  it('makes a lesson for someone who booked on Calendly, and ignores Kanvise\'s own bookings', async () => {
    const db = seed()
    db.rpcHandlers.import_roster_students = () => ({ data: [{ ok: true, student_profile_id: 'student-1' }] })
    db.rpcHandlers.book_calendly_lesson = () => ({ data: { lesson_id: 'l1' } })
    expect(await bookFromCalendly(connection(), { ...input, email: 'bookings@kanvise.test' })).toBe('own_booking')
    expect(await bookFromCalendly(connection(), input)).toBe('booked')
    expect(db.rpcCalls.find((call: any) => call.name === 'book_calendly_lesson').args).toMatchObject({ p_student_id: 'student-1', p_duration: 30, p_title: 'Trial' })
  })

  it('cancels the lesson and tells students when the tutor cancels in Calendly', async () => {
    const db = seed({ live_classes: [lesson()], calendly_blocks: [{ lesson_id: 'lesson-1', school_id: SCHOOL, tutor_id: TUTOR, event_uri: input.eventUri }] })
    db.rpcHandlers.cancel_lessons_with_exception_outbox = () => ({ data: {} })
    expect(await cancelFromCalendly(input.eventUri)).toBe('cancelled')
    expect(db.rpcCalls[0].args).toMatchObject({ p_lesson_id: 'lesson-1', p_let_students_know: true })
    expect(await cancelFromCalendly(input.eventUri)).toBe('unknown_event')
  })
})
