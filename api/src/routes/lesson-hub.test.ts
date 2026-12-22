import { beforeEach, describe, expect, it, vi } from 'vitest'
import { createMemoryDb } from '../test/memory-db'

const A = 'account-1'
const OTHER = 'account-2'
const ADMIN = '00000000-0000-4000-8000-000000000001'
const TUTOR = '00000000-0000-4000-8000-000000000002'
const TUTOR_2 = '00000000-0000-4000-8000-000000000003'
const ALEX = '00000000-0000-4000-8000-000000000011'
const CASEY = '00000000-0000-4000-8000-000000000012'
const COURSE = '10000000-0000-4000-8000-000000000001'
const COURSE_2 = '10000000-0000-4000-8000-000000000002'
const ARCHIVED = '10000000-0000-4000-8000-000000000004'
const SAMPLE = '10000000-0000-4000-8000-000000000005'
const FOREIGN = '10000000-0000-4000-8000-000000000007'
const TOPIC = '30000000-0000-4000-8000-000000000001'
const NEXT = '20000000-0000-4000-8000-000000000001'
const MINE = '20000000-0000-4000-8000-000000000002'
const THEIRS = '20000000-0000-4000-8000-000000000003'
const HELD = '20000000-0000-4000-8000-000000000004'
const SUMMARY = '20000000-0000-4000-8000-000000000005'
const DONE = '20000000-0000-4000-8000-000000000006'
const CANCELLED = '20000000-0000-4000-8000-000000000007'
const ELSEWHERE = '20000000-0000-4000-8000-000000000008'
const SERIES = '40000000-0000-4000-8000-000000000001'

const mocks = vi.hoisted(() => ({
  db: null as any,
  user: { id: '', first_name: 'Ada', last_name: 'Admin' } as any,
  account: { id: 'account-1', membershipId: 'm-1', role: 'admin', membershipRole: 'admin', canTeach: false } as any,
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

import { lessonHubRouter } from './lesson-hub'

const hours = (offset: number) => new Date(Date.now() + offset * 3_600_000).toISOString()
const days = (offset: number) => hours(offset * 24)

const profile = (id: string, first: string, last: string, over: Record<string, unknown> = {}) => ({
  id, school_id: A, role: 'student', first_name: first, last_name: last, email: `${first.toLowerCase()}@example.com`, is_active: true, timezone: null, ...over,
})
const course = (id: string, name: string, over: Record<string, unknown> = {}) => ({
  id, school_id: A, kind: 'course', name, subject: 'Mathematics', level: null, colour: 'indigo', description: null, is_trial: false,
  status: 'active', is_sample: false, archived_at: null, created_at: '2026-11-01T10:00:00Z', created_by: ADMIN, ...over,
})
const lesson = (id: string, over: Record<string, unknown> = {}) => ({
  id, school_id: A, course_id: COURSE, tutor_id: TUTOR, title: 'Quadratics', scheduled_at: days(3), duration_minutes: 60, status: 'scheduled',
  timezone: 'Africa/Lagos', plan_topic_id: null, series_id: null, occurrence_date: null, cancelled_at: null, started_at: null, ended_at: null,
  created_at: '2026-11-01T10:00:00Z', access_mode: 'enrolled_learners', ...over,
})

function seed(over: Record<string, any[]> = {}) {
  const db = createMemoryDb({
    schools: [{ id: A, account_type: 'centre', timezone: 'Africa/Lagos', default_lesson_minutes: 45, classroom_opens_minutes: 15 }, { id: OTHER, account_type: 'centre' }],
    user_profiles: [
      profile(ADMIN, 'Ada', 'Admin', { role: 'admin' }),
      profile(TUTOR, 'Tess', 'Tutor', { role: 'tutor' }),
      profile(TUTOR_2, 'Tim', 'Tutor', { role: 'tutor' }),
      profile(ALEX, 'Alex', 'Thompson', { timezone: 'Europe/London' }),
      profile(CASEY, 'Casey', 'Davis'),
    ],
    account_memberships: [
      { person_id: CASEY, school_id: A, role: 'learner', status: 'active' },
      { person_id: ALEX, school_id: A, role: 'learner', status: 'active' },
    ],
    courses: [
      course(COURSE, 'Algebra 1'),
      course(COURSE_2, 'Biology', { subject: 'Science', colour: 'teal' }),
      course(ARCHIVED, 'Old course', { status: 'archived', archived_at: '2026-11-04T00:00:00Z' }),
      course(SAMPLE, 'Algebra 1 Small Group', { is_sample: true }),
      course(FOREIGN, 'Other account course', { school_id: OTHER }),
    ],
    tutor_course_assignments: [
      { school_id: A, tutor_id: TUTOR, course_id: COURSE },
      { school_id: A, tutor_id: TUTOR_2, course_id: COURSE_2 },
    ],
    enrolments: [
      { school_id: A, student_id: CASEY, course_id: COURSE },
      { school_id: A, student_id: ALEX, course_id: COURSE },
    ],
    pending_student_enrolments: [],
    plan_topics: [{ id: TOPIC, school_id: A, course_id: COURSE, title: 'Quadratics', module_id: 'm1', position: 1 }],
    plan_objectives: [{ id: 'o1', school_id: A, topic_id: TOPIC, text: 'Solve by factorising', position: 1 }],
    live_classes: [
      lesson(MINE, { scheduled_at: days(3), plan_topic_id: TOPIC, series_id: SERIES, occurrence_date: '2026-12-01', students_managed: true }),
      lesson(NEXT, { title: 'Quadratics 2', scheduled_at: days(10), series_id: SERIES, occurrence_date: '2026-12-08', students_managed: true }),
      lesson(THEIRS, { course_id: COURSE_2, tutor_id: TUTOR_2, title: 'Cells', scheduled_at: days(4) }),
      lesson(HELD, { title: 'Never held', scheduled_at: days(-2), students_managed: true }),
      lesson(SUMMARY, { title: 'Ended', scheduled_at: days(-3), status: 'completed' }),
      lesson(DONE, { title: 'Summarised', scheduled_at: days(-4), status: 'completed' }),
      lesson(CANCELLED, { title: 'Called off', scheduled_at: days(5), status: 'cancelled', cancelled_at: new Date(Date.now() - 60_000).toISOString() }),
      lesson(ELSEWHERE, { school_id: OTHER, course_id: FOREIGN, title: 'Not yours', tutor_id: ADMIN }),
    ],
    live_class_recaps: [{ school_id: A, live_class_id: DONE, published_at: hours(-90) }],
    lesson_students: [
      { school_id: A, lesson_id: MINE, student_id: ALEX, removed_at: null },
      { school_id: A, lesson_id: MINE, student_id: CASEY, removed_at: null },
      { school_id: A, lesson_id: NEXT, student_id: CASEY, removed_at: null },
      { school_id: A, lesson_id: HELD, student_id: ALEX, removed_at: null },
    ],
    lesson_notes: [{ school_id: A, lesson_id: MINE, body: 'Bring the graph paper', updated_at: hours(-2), updated_by: TUTOR }],
    lesson_activity: [
      { id: 'e1', school_id: A, lesson_id: MINE, event: 'created', actor_id: TUTOR, details: { students: 2 }, created_at: hours(-30) },
      { id: 'e2', school_id: A, lesson_id: MINE, event: 'rescheduled', actor_id: TUTOR, details: { from: days(2), to: days(3), timezone: 'Africa/Lagos', secret: 'x' }, created_at: hours(-10) },
    ],
    ...over,
  })
  return db
}

async function request(path: string, init?: { method?: string; body?: unknown }) {
  const response = await lessonHubRouter.request(path, {
    method: init?.method || 'GET',
    headers: { 'Content-Type': 'application/json' },
    body: init?.body === undefined ? undefined : JSON.stringify(init.body),
  })
  const text = await response.text()
  return { status: response.status, body: text ? JSON.parse(text) as any : null }
}

const as = (role: 'admin' | 'tutor' | 'learner', userId = ADMIN) => {
  mocks.user = { id: userId, first_name: 'Ada', last_name: 'Admin' }
  mocks.account = { id: A, membershipId: 'm-1', role, membershipRole: role, canTeach: false }
}

beforeEach(() => {
  vi.clearAllMocks()
  mocks.db = seed()
  as('admin')
})

describe('access', () => {
  it('turns away a student', async () => {
    as('learner', ALEX)
    expect((await request('/')).status).toBe(403)
    expect((await request('/', { method: 'POST', body: {} })).status).toBe(403)
    expect((await request(`/${MINE}`)).status).toBe(403)
  })

  it('only an admin may change the tutor of lessons', async () => {
    as('tutor', TUTOR)
    const { status } = await request('/change-tutor', { method: 'POST', body: { lesson_ids: [MINE], tutor_id: TUTOR_2 } })
    expect(status).toBe(403)
    expect((await request(`/${MINE}/tutor`, { method: 'PUT', body: { tutor_id: TUTOR_2 } })).status).toBe(403)
  })
})

describe('lesson list (LL-01)', () => {
  const COUNTS = { all: 7, upcoming: 3, awaiting_summary: 1, not_held: 1, missed: 0, complete: 1, cancelled: 1 }
  /** The database answers with the ids of one page in display order; the route loads only those rows. */
  const listing = (ids: string[], over: Record<string, unknown> = {}) => {
    mocks.db.rpcHandlers.lesson_hub_list = () => ({ data: { ids, total: ids.length, page: 1, page_count: 1, counts: COUNTS, ...over } })
  }
  const listArgs = () => mocks.db.rpcCalls.find((call: any) => call.name === 'lesson_hub_list').args

  it('asks the database for one page and loads only those lessons, with the status words worked out from the clock', async () => {
    listing([MINE, THEIRS, HELD, SUMMARY, DONE, CANCELLED])
    const { status, body } = await request('/')
    expect(status).toBe(200)
    expect(body.data.map((row: any) => row.id)).toEqual([MINE, THEIRS, HELD, SUMMARY, DONE, CANCELLED])
    const byId = Object.fromEntries(body.data.map((row: any) => [row.id, row.status]))
    expect(byId).toMatchObject({ [MINE]: 'planned', [THEIRS]: 'planned', [HELD]: 'not_held', [SUMMARY]: 'awaiting_summary', [DONE]: 'complete', [CANCELLED]: 'cancelled' })
    expect(body.counts).toEqual(COUNTS)
    expect(body.has_lessons).toBe(true)
    expect(body.has_courses).toBe(true)
    expect(body.truncated).toBe(false)
  })

  it('passes the tab, search, sort and page to the database instead of filtering in memory', async () => {
    listing([NEXT], { total: 120, page: 3, page_count: 3 })
    const { body } = await request(`/?tab=upcoming&q=quad&sort=-lesson&page=3&course_id=${COURSE}&student_id=${CASEY}&from=2031-03-01&to=2031-03-31&tz=UTC`)
    expect(listArgs()).toMatchObject({
      p_school_id: A, p_tutor_id: null, p_course_id: COURSE, p_student_id: CASEY, p_tab: 'upcoming', p_q: 'quad', p_sort: '-lesson', p_page: 3, p_page_size: 50,
      p_from: '2031-03-01T00:00:00.000Z', p_to: '2031-03-31T23:59:59.999Z',
    })
    expect(body.pagination).toEqual({ page: 3, page_size: 50, total: 120, page_count: 3 })
    // Only the row the database named is shown, whatever else the account holds.
    expect(body.data.map((row: any) => row.id)).toEqual([NEXT])
  })

  it('does not read every lesson of the account to answer a list', async () => {
    listing([MINE])
    const reads: string[] = []
    const from = mocks.db.from.bind(mocks.db)
    mocks.db.from = (table: string) => { reads.push(table); return from(table) }
    await request('/')
    // One read of live_classes for the page and one for anyLesson at most; never a scan that pages through the account.
    expect(reads.filter((table) => table === 'live_classes').length).toBeLessThanOrEqual(2)
    expect(mocks.db.rpcCalls.filter((call: any) => call.name === 'lesson_hub_list')).toHaveLength(1)
  })

  it('sorts upcoming by date ascending and everything else newest first unless told', async () => {
    listing([])
    await request('/?tab=upcoming')
    expect(listArgs().p_sort).toBe('date')
    mocks.db.rpcCalls.length = 0
    await request('/?tab=complete')
    expect(listArgs().p_sort).toBe('-date')
  })

  it('shows a tutor only their own lessons, and ignores a tutor filter from a tutor', async () => {
    listing([MINE])
    as('tutor', TUTOR)
    await request(`/?tutor_id=${TUTOR_2}`)
    expect(listArgs().p_tutor_id).toBe(TUTOR)
    as('admin')
    mocks.db.rpcCalls.length = 0
    await request(`/?tutor_id=${TUTOR_2}`)
    expect(listArgs().p_tutor_id).toBe(TUTOR_2)
  })

  it('lists nobody on a lesson whose students were all erased, and does not fall back to the course', async () => {
    const ERASED = '20000000-0000-4000-8000-000000000099'
    mocks.db.rows('live_classes').push(lesson(ERASED, { title: 'Everyone erased', scheduled_at: days(6), students_managed: true }))
    listing([ERASED])
    const { body } = await request('/?q=erased')
    expect(body.data[0].students).toEqual({ count: 0, items: [] })
  })

  it('names the course, tutor and up to three students, and counts the rest', async () => {
    listing([MINE])
    const { body } = await request('/')
    const mine = body.data.find((row: any) => row.id === MINE)
    expect(mine).toMatchObject({
      title: 'Quadratics', timezone: 'Africa/Lagos', course: { id: COURSE, name: 'Algebra 1' }, tutor: { first_name: 'Tess' }, topic: { id: TOPIC, title: 'Quadratics' },
      students: { count: 2 },
    })
    expect(mine.students.items.map((student: any) => student.first_name)).toEqual(['Alex', 'Casey'])
  })

  it('places a lesson that crosses midnight on the day it starts', async () => {
    const LATE = '20000000-0000-4000-8000-000000000098'
    // 23:00 to 01:00 in Lagos (UTC+1): starts 22:00 UTC on 2031-03-04.
    mocks.db.rows('live_classes').push(lesson(LATE, { title: 'Late lesson', scheduled_at: '2031-03-04T22:00:00Z', duration_minutes: 120 }))
    listing([LATE])
    const { body } = await request('/?q=late')
    expect(body.data[0]).toMatchObject({ scheduled_at: '2031-03-04T22:00:00Z', ends_at: '2031-03-05T00:00:00.000Z', duration_minutes: 120 })
  })

  it('reports an account with no lessons and no courses', async () => {
    mocks.db = seed({ live_classes: [], courses: [], tutor_course_assignments: [] })
    listing([], { counts: { all: 0, upcoming: 0, awaiting_summary: 0, not_held: 0, missed: 0, complete: 0, cancelled: 0 } })
    const { body } = await request('/')
    expect(body).toMatchObject({ data: [], has_lessons: false, has_courses: false })
  })

  it('rejects an unknown tab', async () => {
    expect((await request('/?tab=nonsense')).status).toBe(400)
  })

  it('answers 503 without the database message', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => {})
    mocks.db.rpcHandlers.lesson_hub_list = () => ({ error: { code: 'XX000', message: 'relation secret_table broke' } })
    const { status, body } = await request('/')
    expect(status).toBe(503)
    expect(body.code).toBe('LESSONS_UNAVAILABLE')
    expect(JSON.stringify(body)).not.toContain('secret_table')
  })
})

describe('lesson options (LW-1, LW-2)', () => {
  it('gives an admin every active course with students, tutors and the defaults', async () => {
    const { status, body } = await request('/options')
    expect(status).toBe(200)
    expect(body.data.courses.map((row: any) => row.id).sort()).toEqual([COURSE, COURSE_2].sort())
    const algebra = body.data.courses.find((row: any) => row.id === COURSE)
    expect(algebra.students.map((student: any) => [student.first_name, student.state])).toEqual([['Alex', 'enrolled'], ['Casey', 'enrolled']])
    expect(algebra.tutors).toEqual([expect.objectContaining({ id: TUTOR })])
    expect(body.data.defaults).toMatchObject({ timezone: 'Africa/Lagos', duration_minutes: 45, tutor_id: ADMIN, independent: false })
  })

  it('gives each student\'s own time zone, or null when they have none (I8)', async () => {
    const { body } = await request('/options')
    const algebra = body.data.courses.find((row: any) => row.id === COURSE)
    expect(algebra.students.map((student: any) => [student.first_name, student.timezone])).toEqual([['Alex', 'Europe/London'], ['Casey', null]])
  })

  it('gives a tutor only the courses they teach, never the sample or an archived one', async () => {
    as('tutor', TUTOR)
    const { body } = await request('/options')
    expect(body.data.courses.map((row: any) => row.id)).toEqual([COURSE])
  })

  it('uses the person\'s own time zone as the default when they have one', async () => {
    mocks.db.rows('user_profiles').find((row: any) => row.id === ADMIN).timezone = 'Europe/London'
    expect((await request('/options')).body.data.defaults.timezone).toBe('Europe/London')
  })
})

describe('calendar (CAL-01)', () => {
  it('returns the lessons in a range, counts per day and the selected day with its students', async () => {
    const from = days(0).slice(0, 10)
    const to = days(12).slice(0, 10)
    const day = days(3).slice(0, 10)
    const { status, body } = await request(`/calendar?from=${from}&to=${to}&tz=UTC&day=${day}`)
    expect(status).toBe(200)
    expect(body.data.lessons.map((row: any) => row.id)).toContain(MINE)
    expect(body.data.lessons.map((row: any) => row.id)).not.toContain(HELD)
    expect(Object.values(body.data.days).reduce((total: number, count: any) => total + count, 0)).toBe(3)
    expect(body.data.selected_day.date).toBe(day)
    expect(body.data.selected_day.lessons.find((row: any) => row.id === MINE).students.count).toBe(2)
    expect(body.data.lessons.find((row: any) => row.id === MINE).students.items).toEqual([])
  })

  it('puts a lesson that crosses midnight on the day it starts, in the calendar zone', async () => {
    const LATE = '20000000-0000-4000-8000-000000000097'
    // 23:00 to 01:00 in Lagos on 4 March 2031.
    mocks.db.rows('live_classes').push(lesson(LATE, { title: 'Late lesson', scheduled_at: '2031-03-04T22:00:00Z', duration_minutes: 120 }))
    const { body } = await request('/calendar?from=2031-03-01&to=2031-03-10&tz=Africa/Lagos&day=2031-03-04')
    const late = body.data.lessons.find((row: any) => row.id === LATE)
    expect(late.day).toBe('2031-03-04')
    expect(body.data.days['2031-03-04']).toBe(1)
    expect(body.data.days['2031-03-05']).toBeUndefined()
    expect(body.data.selected_day.lessons.map((row: any) => row.id)).toEqual([LATE])
  })

  it('scopes a tutor to their own lessons and refuses a range over two months', async () => {
    as('tutor', TUTOR)
    const { body } = await request(`/calendar?from=${days(0).slice(0, 10)}&to=${days(12).slice(0, 10)}&tz=UTC`)
    expect(body.data.lessons.map((row: any) => row.id)).not.toContain(THEIRS)
    const long = await request(`/calendar?from=${days(0).slice(0, 10)}&to=${days(90).slice(0, 10)}`)
    expect(long.status).toBe(400)
  })
})

describe('clash check (LW-2)', () => {
  const clashBody = { course_id: COURSE, student_ids: [ALEX], timezone: 'Africa/Lagos', starts_at_local: '2031-03-04T10:00', duration_minutes: 60 }

  function handlers(clashes: any[], starts = ['2031-03-04T09:00:00Z']) {
    mocks.db.rpcHandlers.lesson_occurrences = () => ({ data: starts.map((scheduled_at, index) => ({ n: index + 1, occurrence_date: '2031-03-04', scheduled_at })) })
    mocks.db.rpcHandlers.lesson_clashes = () => ({ data: clashes })
  }
  const clash = (over: Record<string, unknown> = {}) => ({
    kind: 'tutor', lesson_id: MINE, student_id: null, tutor_id: TUTOR, course_id: COURSE, title: 'Quadratics', scheduled_at: '2031-03-04T09:30:00Z', duration_minutes: 60, for_start: '2031-03-04T09:00:00Z', ...over,
  })

  it('asks for the occurrences and the clashes of the tutor and the students', async () => {
    handlers([clash()])
    as('tutor', TUTOR)
    const { status, body } = await request('/clashes', { method: 'POST', body: clashBody })
    expect(status).toBe(200)
    expect(mocks.db.rpcCalls[1]).toMatchObject({ name: 'lesson_clashes', args: { p_school_id: A, p_tutor_id: TUTOR, p_student_ids: [ALEX], p_duration_minutes: 60 } })
    expect(body.data.clashes).toEqual([expect.objectContaining({ kind: 'tutor', title: 'Quadratics', course_name: 'Algebra 1', ends_at: '2031-03-04T10:30:00.000Z' })])
  })

  it('leaves out a student who is not on the course', async () => {
    handlers([])
    as('tutor', TUTOR)
    const stranger = '00000000-0000-4000-8000-0000000000aa'
    await request('/clashes', { method: 'POST', body: { ...clashBody, student_ids: [ALEX, stranger] } })
    expect(mocks.db.rpcCalls[1].args.p_student_ids).toEqual([ALEX])
    as('admin')
    mocks.db.rpcCalls.length = 0
    await request('/clashes', { method: 'POST', body: { ...clashBody, student_ids: [stranger] } })
    expect(mocks.db.rpcCalls[1].args.p_student_ids).toEqual([])
  })

  it('a tutor schedules for themselves, whoever the body names', async () => {
    handlers([])
    as('tutor', TUTOR)
    await request('/clashes', { method: 'POST', body: { ...clashBody, tutor_id: TUTOR_2 } })
    expect(mocks.db.rpcCalls[1].args.p_tutor_id).toBe(TUTOR)
  })

  it('shows a tutor only a busy time for a student\'s lesson with another tutor', async () => {
    handlers([clash({ kind: 'student', student_id: ALEX, tutor_id: TUTOR_2, course_id: COURSE_2, title: 'Secret topic', lesson_id: THEIRS })])
    as('tutor', TUTOR)
    const { body } = await request('/clashes', { method: 'POST', body: clashBody })
    expect(body.data.clashes[0]).toMatchObject({ kind: 'student', lesson_id: null, title: null, course_name: null, tutor: null, student: { first_name: 'Alex' } })
    expect(JSON.stringify(body)).not.toContain('Secret topic')
  })

  it('shows an admin the whole clash', async () => {
    handlers([clash({ kind: 'student', student_id: ALEX, tutor_id: TUTOR_2, course_id: COURSE_2, title: 'Cells', lesson_id: THEIRS })])
    const { body } = await request('/clashes', { method: 'POST', body: { ...clashBody, tutor_id: TUTOR_2 } })
    expect(mocks.db.rpcCalls[1].args.p_tutor_id).toBe(TUTOR_2)
    expect(body.data.clashes[0]).toMatchObject({ lesson_id: THEIRS, title: 'Cells', course_name: 'Biology', tutor: { first_name: 'Tim' } })
  })

  it('answers 404 for a course the person cannot reach, and passes the repeat on', async () => {
    handlers([])
    as('tutor', TUTOR)
    expect((await request('/clashes', { method: 'POST', body: { ...clashBody, course_id: COURSE_2 } })).status).toBe(404)
    as('admin')
    await request('/clashes', { method: 'POST', body: { ...clashBody, repeat: { weekdays: [2], every_weeks: 2, after: 4 } } })
    expect(mocks.db.rpcCalls[0].args).toMatchObject({ p_weekdays: [2], p_interval_weeks: 2, p_count: 4, p_until: null })
  })

  describe('moving a lesson and the ones after it (I14)', () => {
    const move = { ...clashBody, reschedule: { lesson_id: MINE, scope: 'following' } }
    const movers = [
      { mover_id: MINE, mover_tutor_id: TUTOR, new_start: '2031-03-04T09:00:00Z' },
      { mover_id: NEXT, mover_tutor_id: TUTOR, new_start: '2031-03-11T09:00:00Z' },
      { mover_id: THEIRS, mover_tutor_id: TUTOR_2, new_start: '2031-03-18T09:00:00Z' },
    ]

    it('checks every lesson the move changes, each at its own new start and for its own tutor', async () => {
      mocks.db.rpcHandlers.lesson_move_starts = () => ({ data: movers })
      mocks.db.rpcHandlers.lesson_clashes = (args: any) => ({ data: args.p_tutor_id === TUTOR
        ? [clash({ for_start: '2031-03-11T09:00:00Z', scheduled_at: '2031-03-11T09:30:00Z' })]
        : [] })
      const { status, body } = await request('/clashes', { method: 'POST', body: move })
      expect(status).toBe(200)
      expect(mocks.db.rpcCalls[0]).toMatchObject({ name: 'lesson_move_starts', args: { p_school_id: A, p_actor_id: ADMIN, p_lesson_id: MINE, p_local_start: '2031-03-04T10:00', p_scope: 'following' } })
      const checks = mocks.db.rpcCalls.filter((call: any) => call.name === 'lesson_clashes').map((call: any) => call.args)
      expect(checks).toHaveLength(2)
      expect(checks.find((args: any) => args.p_tutor_id === TUTOR)).toMatchObject({ p_starts: ['2031-03-04T09:00:00Z', '2031-03-11T09:00:00Z'], p_exclude_lesson_ids: [MINE, NEXT, THEIRS] })
      expect(checks.find((args: any) => args.p_tutor_id === TUTOR_2).p_starts).toEqual(['2031-03-18T09:00:00Z'])
      // The clash is on the second lesson, not the first: it would have been missed by a check of the first lesson only.
      expect(body.data.occurrences).toBe(3)
      expect(body.data.clashes).toHaveLength(1)
      expect(body.data.clashes[0].for_start).toBe('2031-03-11T09:00:00Z')
    })

    it('checks only the moved lesson for a move of this lesson', async () => {
      mocks.db.rpcHandlers.lesson_move_starts = () => ({ data: [movers[0]] })
      handlers([])
      await request('/clashes', { method: 'POST', body: { ...move, reschedule: { lesson_id: MINE, scope: 'this' } } })
      expect(mocks.db.rpcCalls[0].args.p_scope).toBe('this')
      expect(mocks.db.rpcCalls.filter((call: any) => call.name === 'lesson_clashes')[0].args.p_starts).toEqual(['2031-03-04T09:00:00Z'])
    })

    it('answers 404 for a lesson the person cannot reach or one of another course', async () => {
      mocks.db.rpcHandlers.lesson_move_starts = () => ({ data: movers })
      as('tutor', TUTOR)
      expect((await request('/clashes', { method: 'POST', body: { ...move, reschedule: { lesson_id: THEIRS, scope: 'this' } } })).status).toBe(404)
      as('admin')
      expect((await request('/clashes', { method: 'POST', body: { ...move, reschedule: { lesson_id: THEIRS, scope: 'this' } } })).status).toBe(404)
      expect(mocks.db.rpcCalls.filter((call: any) => call.name === 'lesson_move_starts')).toHaveLength(0)
    })
  })

  it('accepts a lesson that starts late at night or just after midnight and ends the next day', async () => {
    handlers([])
    for (const starts_at_local of ['2031-03-04T23:00', '2031-03-05T00:30', '2031-03-05T03:15']) {
      const { status } = await request('/clashes', { method: 'POST', body: { ...clashBody, starts_at_local, duration_minutes: 120 } })
      expect(status).toBe(200)
    }
  })

  it('maps a database code to its message', async () => {
    mocks.db.rpcHandlers.lesson_occurrences = () => ({ error: { message: 'TOO_MANY_LESSONS' } })
    const { status, body } = await request('/clashes', { method: 'POST', body: { ...clashBody, repeat: { weekdays: [1], after: 52 } } })
    expect(status).toBe(400)
    expect(body).toMatchObject({ code: 'TOO_MANY_LESSONS', details: { field: 'repeat' } })
  })
})

describe('schedule (LW-3)', () => {
  const body = { course_id: COURSE, tutor_id: TUTOR, title: 'Factorising', student_ids: [ALEX, CASEY], timezone: 'Africa/Lagos', starts_at_local: '2031-03-04T10:00', duration_minutes: 60 }

  beforeEach(() => {
    mocks.db.rpcHandlers.schedule_lessons_with_lifecycle_outbox = () => ({ data: { lesson_ids: ['l-1'], series_id: null } })
  })

  it('schedules one lesson through one database function', async () => {
    const { status, body: result } = await request('/', { method: 'POST', body })
    expect(status).toBe(201)
    expect(result).toMatchObject({ data: { lesson_ids: ['l-1'], first_lesson_id: 'l-1', count: 1 }, message: 'Lesson scheduled' })
    expect(mocks.db.rpcCalls[0]).toMatchObject({ name: 'schedule_lessons_with_lifecycle_outbox', args: {
      p_school_id: A, p_actor_id: ADMIN, p_course_id: COURSE, p_tutor_id: TUTOR, p_title: 'Factorising', p_plan_topic_id: null,
      p_timezone: 'Africa/Lagos', p_local_start: '2031-03-04T10:00', p_duration_minutes: 60, p_student_ids: [ALEX, CASEY], p_weekdays: null, p_count: null,
    } })
  })

  it('accepts any start hour and a lesson that ends after midnight, with no limit on the time of day', async () => {
    for (const starts_at_local of ['2031-03-04T23:00', '2031-03-05T00:30', '2031-03-05T03:15', '2031-03-05T23:59']) {
      const { status } = await request('/', { method: 'POST', body: { ...body, starts_at_local, duration_minutes: 120 } })
      expect(status).toBe(201)
    }
    expect(mocks.db.rpcCalls.map((call: any) => call.args.p_local_start)).toEqual(['2031-03-04T23:00', '2031-03-05T00:30', '2031-03-05T03:15', '2031-03-05T23:59'])
  })

  it('passes a repeat and says how many lessons were made', async () => {
    mocks.db.rpcHandlers.schedule_lessons_with_lifecycle_outbox = () => ({ data: { lesson_ids: ['a', 'b', 'c'], series_id: 's-1' } })
    const { body: result } = await request('/', { method: 'POST', body: { ...body, repeat: { weekdays: [2, 4], every_weeks: 1, until: '2031-04-01' } } })
    expect(result).toMatchObject({ data: { count: 3, series_id: 's-1' }, message: '3 lessons scheduled' })
    expect(mocks.db.rpcCalls[0].args).toMatchObject({ p_weekdays: [2, 4], p_interval_weeks: 1, p_count: null, p_until: '2031-04-01' })
  })

  it('makes a tutor the tutor of their own lessons', async () => {
    as('tutor', TUTOR)
    await request('/', { method: 'POST', body: { ...body, tutor_id: TUTOR_2 } })
    expect(mocks.db.rpcCalls[0].args).toMatchObject({ p_actor_id: TUTOR, p_tutor_id: TUTOR })
  })

  it('refuses the sample course, an archived course and a course the person cannot reach', async () => {
    expect((await request('/', { method: 'POST', body: { ...body, course_id: SAMPLE } })).body.code).toBe('SAMPLE_COURSE')
    expect((await request('/', { method: 'POST', body: { ...body, course_id: ARCHIVED } })).body.code).toBe('COURSE_ARCHIVED')
    expect((await request('/', { method: 'POST', body: { ...body, course_id: FOREIGN } })).status).toBe(404)
    as('tutor', TUTOR)
    expect((await request('/', { method: 'POST', body: { ...body, course_id: COURSE_2 } })).status).toBe(404)
    expect(mocks.db.rpcCalls).toHaveLength(0)
  })

  it('validates the body with messages for people', async () => {
    const bad = async (patch: Record<string, unknown>) => (await request('/', { method: 'POST', body: { ...body, ...patch } })).body
    expect(await bad({ title: '  ' })).toMatchObject({ code: 'VALIDATION_ERROR', error: 'Add a lesson topic.', details: { field: 'title' } })
    expect(await bad({ student_ids: [] })).toMatchObject({ error: 'Choose at least one student.' })
    expect(await bad({ duration_minutes: 5 })).toMatchObject({ details: { field: 'duration_minutes' } })
    expect(await bad({ starts_at_local: 'tomorrow' })).toMatchObject({ details: { field: 'starts_at_local' } })
    expect(await bad({ repeat: { weekdays: [1] } })).toMatchObject({ details: { field: 'repeat' } })
    expect(await bad({ repeat: { weekdays: [1], after: 3, until: '2031-05-01' } })).toMatchObject({ details: { field: 'repeat' } })
    expect(await bad({ unknown: 1 })).toMatchObject({ code: 'VALIDATION_ERROR' })
    expect(mocks.db.rpcCalls).toHaveLength(0)
  })

  it.each([
    ['TUTOR_NOT_ON_COURSE', 400], ['STUDENT_NOT_ON_COURSE', 400], ['NOT_IN_FUTURE', 400], ['TOO_MANY_LESSONS', 400], ['COURSE_NOT_AVAILABLE', 409], ['NOT_ALLOWED', 403],
  ])('maps %s to %i', async (code, status) => {
    mocks.db.rpcHandlers.schedule_lessons_with_lifecycle_outbox = () => ({ error: { message: code } })
    const result = await request('/', { method: 'POST', body })
    expect(result.status).toBe(status)
    expect(result.body.code).toBe(code)
  })

  it('answers 503 for any other database failure, with nothing from the database in it', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => {})
    mocks.db.rpcHandlers.schedule_lessons_with_lifecycle_outbox = () => ({ error: { code: '23P01', message: 'conflicting key value violates exclusion constraint' } })
    const { status, body: result } = await request('/', { method: 'POST', body })
    expect(status).toBe(503)
    expect(result.code).toBe('LESSONS_UNAVAILABLE')
    expect(JSON.stringify(result)).not.toContain('exclusion')
  })
})

describe('one lesson (LP-01, LP-02)', () => {
  it('shows an admin the lesson with students, notes, activity, series and what can be done', async () => {
    const { status, body } = await request(`/${MINE}`)
    expect(status).toBe(200)
    const data = body.data
    expect(data).toMatchObject({ id: MINE, status: 'planned', course: { name: 'Algebra 1' }, tutor: { first_name: 'Tess' } })
    expect(data.students.items).toEqual([
      expect.objectContaining({ first_name: 'Alex', timezone: 'Europe/London', has_email: true }),
      expect.objectContaining({ first_name: 'Casey', timezone: null }),
    ])
    expect(data.objectives).toEqual([{ id: 'o1', text: 'Solve by factorising' }])
    expect(data.notes).toMatchObject({ body: 'Bring the graph paper', updated_by: { first_name: 'Tess' } })
    expect(data.activity.map((event: any) => event.event)).toEqual(expect.arrayContaining(['created', 'rescheduled']))
    expect(JSON.stringify(data.activity)).not.toContain('secret')
    expect(data.series).toEqual({ id: SERIES, position: 1, total: 2, following: 1 })
    expect(data.permissions).toEqual({ can_reschedule: true, can_cancel: true, can_edit_students: true, can_change_tutor: true, can_undo: false })
  })

  it('has no join link, classroom or summary in it', async () => {
    const text = JSON.stringify((await request(`/${MINE}`)).body)
    for (const hidden of ['join', 'share_token', 'classroom_provider', 'livekit', 'summary', 'recording']) expect(text.toLowerCase()).not.toContain(hidden)
  })

  it('lets a tutor open their own lesson and gives other lessons the same 404 as one that does not exist', async () => {
    as('tutor', TUTOR)
    expect((await request(`/${MINE}`)).status).toBe(200)
    expect((await request(`/${THEIRS}`)).status).toBe(404)
    expect((await request(`/${ELSEWHERE}`)).status).toBe(404)
    expect((await request('/not-an-id')).status).toBe(404)
    expect((await request('/20000000-0000-4000-8000-0000000000ff')).status).toBe(404)
    as('tutor', TUTOR_2)
    expect((await request(`/${MINE}`)).status).toBe(404)
  })

  it('cannot reach a lesson of another account, even as an admin', async () => {
    expect((await request(`/${ELSEWHERE}`)).status).toBe(404)
  })

  it('offers Undo for five minutes after a cancel', async () => {
    const { body } = await request(`/${CANCELLED}`)
    expect(body.data.status).toBe('cancelled')
    expect(body.data.permissions).toMatchObject({ can_undo: true, can_reschedule: false, can_cancel: false })
    mocks.db.rows('live_classes').find((row: any) => row.id === CANCELLED).cancelled_at = new Date(Date.now() - 6 * 60_000).toISOString()
    expect((await request(`/${CANCELLED}`)).body.data.permissions.can_undo).toBe(false)
  })

  it('lets a Not held lesson be moved and closed as cancelled, with no Undo (I10)', async () => {
    const { body } = await request(`/${HELD}`)
    expect(body.data.status).toBe('not_held')
    expect(body.data.permissions).toEqual({ can_reschedule: true, can_cancel: true, can_edit_students: true, can_change_tutor: true, can_undo: false })
  })

  it('lets a one-off lesson, which has no course, be moved, cancelled and given other students or a tutor', async () => {
    const row = mocks.db.rows('live_classes').find((item: any) => item.id === MINE)
    Object.assign(row, { course_id: null, students_managed: true, plan_topic_id: null })
    const { status, body } = await request(`/${MINE}`)
    expect(status).toBe(200)
    expect(body.data.course).toBeNull()
    expect(body.data.permissions).toEqual({ can_reschedule: true, can_cancel: true, can_edit_students: true, can_change_tutor: true, can_undo: false })
  })
})

describe('changing a lesson', () => {
  const ok = (name: string, data: any = { lesson_ids: [MINE] }) => { mocks.db.rpcHandlers[name] = () => ({ data }) }

  it('moves a lesson', async () => {
    ok('reschedule_lessons_with_lifecycle_outbox')
    const { status, body } = await request(`/${MINE}/reschedule`, { method: 'POST', body: { starts_at_local: '2031-03-05T11:00', scope: 'following', duration_minutes: 90 } })
    expect(status).toBe(200)
    expect(body.message).toBe('Lesson moved')
    expect(mocks.db.rpcCalls[0]).toMatchObject({ name: 'reschedule_lessons_with_lifecycle_outbox', args: { p_school_id: A, p_actor_id: ADMIN, p_lesson_id: MINE, p_local_start: '2031-03-05T11:00', p_duration_minutes: 90, p_scope: 'following' } })
  })

  it('moves a lesson to start at 23:30 and end after midnight, and says when a series was split', async () => {
    ok('reschedule_lessons_with_lifecycle_outbox', { lesson_ids: [MINE, NEXT], skipped: 0, series_id: 'new-series', series_split: true })
    const { status, body } = await request(`/${MINE}/reschedule`, { method: 'POST', body: { starts_at_local: '2031-03-05T23:30', scope: 'following', duration_minutes: 90 } })
    expect(status).toBe(200)
    expect(mocks.db.rpcCalls[0].args).toMatchObject({ p_local_start: '2031-03-05T23:30', p_duration_minutes: 90 })
    expect(body.data).toMatchObject({ series_id: 'new-series', series_split: true })
  })

  it('cancels a Not held lesson through the same command (I10)', async () => {
    ok('cancel_lessons', { lesson_ids: [HELD], cancelled_at: '2026-12-01T10:00:00Z', skipped: 0 })
    const { status, body } = await request(`/${HELD}/cancel`, { method: 'POST', body: { reason: 'Never happened' } })
    expect(status).toBe(200)
    expect(body.message).toBe('Lesson cancelled')
    expect(mocks.db.rpcCalls[0]).toMatchObject({ name: 'cancel_lessons', args: { p_lesson_id: HELD, p_reason: 'Never happened' } })
  })

  it('says how many later lessons of another tutor a move or a cancel left alone', async () => {
    ok('reschedule_lessons_with_lifecycle_outbox', { lesson_ids: [MINE], skipped: 2 })
    const moved = await request(`/${MINE}/reschedule`, { method: 'POST', body: { starts_at_local: '2031-03-05T11:00', scope: 'following' } })
    expect(moved.body.data.skipped).toBe(2)
    expect(moved.body.message).toBe('Lesson moved. 2 later lessons belong to another tutor and were left as they are.')
    ok('cancel_lessons', { lesson_ids: [MINE], cancelled_at: '2026-12-01T10:00:00Z', skipped: 1 })
    const cancelled = await request(`/${MINE}/cancel`, { method: 'POST', body: { scope: 'following' } })
    expect(cancelled.body.data.skipped).toBe(1)
    expect(cancelled.body.message).toBe('Lesson cancelled. 1 later lesson belongs to another tutor and was left as it is.')
  })

  it('answers 400, not 500, for a cancel body that is not JSON', async () => {
    ok('cancel_lessons')
    const response = await lessonHubRouter.request(`/${MINE}/cancel`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: '{oops' })
    expect(response.status).toBe(400)
    expect(await response.json()).toMatchObject({ code: 'VALIDATION_ERROR', details: { field: 'body' } })
    expect(mocks.db.rpcCalls).toHaveLength(0)
  })

  it('does not call the database for a lesson the tutor does not own', async () => {
    ok('reschedule_lessons_with_lifecycle_outbox')
    as('tutor', TUTOR)
    expect((await request(`/${THEIRS}/reschedule`, { method: 'POST', body: { starts_at_local: '2031-03-05T11:00' } })).status).toBe(404)
    expect((await request(`/${THEIRS}/cancel`, { method: 'POST', body: {} })).status).toBe(404)
    expect((await request(`/${THEIRS}/notes`, { method: 'PUT', body: { body: 'x' } })).status).toBe(404)
    expect((await request(`/${THEIRS}/students`, { method: 'PUT', body: { student_ids: [ALEX] } })).status).toBe(404)
    expect(mocks.db.rpcCalls).toHaveLength(0)
  })

  it('maps a move into a slot another lesson of the tutor just took (N8): the second of two moves fails', async () => {
    let taken = false
    mocks.db.rpcHandlers.reschedule_lessons_with_lifecycle_outbox = () => {
      if (taken) return { error: { message: 'SLOT_TAKEN' } }
      taken = true
      return { data: { lesson_ids: [MINE] } }
    }
    const body = { starts_at_local: '2031-03-05T11:00' }
    const first = await request(`/${MINE}/reschedule`, { method: 'POST', body })
    const second = await request(`/${NEXT}/reschedule`, { method: 'POST', body })
    expect([first.status, second.status]).toEqual([200, 409])
    expect(second.body.code).toBe('SLOT_TAKEN')
    expect(second.body.error).toBe('That time is already taken by another lesson of this tutor. Choose a different time.')
  })

  it('maps a move to the past', async () => {
    mocks.db.rpcHandlers.reschedule_lessons_with_lifecycle_outbox = () => ({ error: { message: 'NOT_IN_FUTURE' } })
    const { status, body } = await request(`/${MINE}/reschedule`, { method: 'POST', body: { starts_at_local: '2020-01-01T10:00' } })
    expect(status).toBe(400)
    expect(body.error).toBe('Choose a time in the future.')
  })

  it('cancels with a reason, this lesson or this and following, and says how long Undo lasts', async () => {
    ok('cancel_lessons', { lesson_ids: [MINE, NEXT], cancelled_at: '2026-12-01T10:00:00Z' })
    const { status, body } = await request(`/${MINE}/cancel`, { method: 'POST', body: { scope: 'following', reason: '  Tutor is ill ' } })
    expect(status).toBe(200)
    expect(body).toMatchObject({ data: { lesson_ids: [MINE, NEXT], undo_seconds: 300 }, message: '2 lessons cancelled' })
    expect(mocks.db.rpcCalls[0].args).toMatchObject({ p_scope: 'following', p_reason: 'Tutor is ill' })
  })

  it('cancels with no body at all', async () => {
    ok('cancel_lessons', { lesson_ids: [MINE], cancelled_at: null })
    expect((await request(`/${MINE}/cancel`, { method: 'POST' })).status).toBe(200)
    expect(mocks.db.rpcCalls[0].args).toMatchObject({ p_scope: 'this', p_reason: null })
  })

  it('refuses a cancel that is not allowed', async () => {
    mocks.db.rpcHandlers.cancel_lessons = () => ({ error: { message: 'LESSON_NOT_EDITABLE' } })
    const { status, body } = await request(`/${MINE}/cancel`, { method: 'POST', body: {} })
    expect(status).toBe(409)
    expect(body.code).toBe('LESSON_NOT_EDITABLE')
  })

  it('puts a cancelled lesson back (Undo) and refuses it when too late', async () => {
    ok('restore_lessons', { lesson_ids: [MINE] })
    expect((await request('/restore', { method: 'POST', body: { lesson_ids: [MINE] } })).body.data.lesson_ids).toEqual([MINE])
    mocks.db.rpcHandlers.restore_lessons = () => ({ error: { message: 'UNDO_EXPIRED' } })
    expect((await request('/restore', { method: 'POST', body: { lesson_ids: [MINE] } })).status).toBe(409)
    expect((await request('/restore', { method: 'POST', body: { lesson_ids: [] } })).status).toBe(400)
  })

  it('sets the students of a lesson and the tutor', async () => {
    ok('set_lesson_students_with_lifecycle_outbox', { added: 0, removed: 1 })
    ok('set_lesson_tutor')
    expect((await request(`/${MINE}/students`, { method: 'PUT', body: { student_ids: [ALEX] } })).status).toBe(200)
    expect(mocks.db.rpcCalls[0]).toMatchObject({ name: 'set_lesson_students_with_lifecycle_outbox', args: { p_lesson_id: MINE, p_student_ids: [ALEX] } })
    expect((await request(`/${MINE}/tutor`, { method: 'PUT', body: { tutor_id: TUTOR_2 } })).status).toBe(200)
    expect((await request('/change-tutor', { method: 'POST', body: { lesson_ids: [MINE, NEXT], tutor_id: TUTOR_2 } })).body.data.lesson_ids).toEqual([MINE])
    // A one-off lesson may be emptied; the database refuses it for a course lesson.
    mocks.db.rpcHandlers.set_lesson_students_with_lifecycle_outbox = () => ({ error: { message: 'STUDENT_REQUIRED' } })
    expect((await request(`/${MINE}/students`, { method: 'PUT', body: { student_ids: [] } })).status).toBe(400)
  })

  it('saves the note', async () => {
    mocks.db.rpcHandlers.save_lesson_notes = () => ({ data: '2031-03-04T10:00:00Z' })
    const { status, body } = await request(`/${MINE}/notes`, { method: 'PUT', body: { body: 'Bring a ruler' } })
    expect(status).toBe(200)
    expect(body.data.updated_at).toBe('2031-03-04T10:00:00Z')
    expect(mocks.db.rpcCalls[0].args).toMatchObject({ p_lesson_id: MINE, p_body: 'Bring a ruler', p_actor_id: ADMIN })
    expect((await request(`/${MINE}/notes`, { method: 'PUT', body: { body: 'x'.repeat(20_001) } })).status).toBe(400)
  })

  it('saves, reads and clears the lesson plan, and refuses a plan with extra fields', async () => {
    const plan = { objectives: ['Factorise x² + 5x + 6'], timed_structure: [{ title: 'Warm-up', minutes: 10, details: 'Factor pairs' }], activities: [], check_for_understanding: [] }
    mocks.db.rpcHandlers.save_lesson_plan = () => ({ data: '2031-03-04T10:00:00Z' })
    const saved = await request(`/${MINE}/plan`, { method: 'PUT', body: { plan, source: 'kavi', kavi_draft_id: ALEX, edited: true } })
    expect(saved.status).toBe(200)
    expect(saved.body.data.updated_at).toBe('2031-03-04T10:00:00Z')
    expect(mocks.db.rpcCalls[0]).toMatchObject({ name: 'save_lesson_plan', args: { p_lesson_id: MINE, p_actor_id: ADMIN, p_source: 'kavi', p_edited: true, p_plan: plan } })
    expect((await request(`/${MINE}/plan`, { method: 'PUT', body: { plan: { ...plan, notes: 'x' }, source: 'manual' } })).status).toBe(400)
    expect((await request(`/${MINE}/plan`, { method: 'PUT', body: { plan, source: 'pasted' } })).status).toBe(400)

    const empty = await request(`/${MINE}/plan`)
    expect(empty.status).toBe(200)
    expect(empty.body.data).toBeNull()

    mocks.db.rpcHandlers.clear_lesson_plan = () => ({ data: null })
    expect((await request(`/${MINE}/plan`, { method: 'DELETE' })).status).toBe(200)
    expect(mocks.db.rpcCalls.at(-1)).toMatchObject({ name: 'clear_lesson_plan', args: { p_lesson_id: MINE } })
  })

  it('changes the topic and links a plan topic of the same course only', async () => {
    const ok1 = await request(`/${NEXT}`, { method: 'PATCH', body: { title: 'Completing the square', plan_topic_id: TOPIC } })
    expect(ok1.status).toBe(200)
    const row = mocks.db.rows('live_classes').find((entry: any) => entry.id === NEXT)
    expect(row).toMatchObject({ title: 'Completing the square', plan_topic_id: TOPIC })
    const bad = await request(`/${NEXT}`, { method: 'PATCH', body: { plan_topic_id: '30000000-0000-4000-8000-0000000000ff' } })
    expect(bad.status).toBe(400)
    expect((await request(`/${NEXT}`, { method: 'PATCH', body: {} })).status).toBe(400)
    expect(mocks.db.rows('live_classes').find((entry: any) => entry.id === NEXT).plan_topic_id).toBe(TOPIC)
  })

  it('does not change the topic of a lesson that was cancelled', async () => {
    expect((await request(`/${CANCELLED}`, { method: 'PATCH', body: { title: 'New' } })).status).toBe(409)
  })
})

describe('one-off lesson (22 payments and booking)', () => {
  const body = { title: 'Trial lesson', student_ids: [ALEX], timezone: 'Africa/Lagos', starts_at_local: '2031-03-04T10:00', duration_minutes: 60 }

  it('schedules the lesson', async () => {
    mocks.db.rpcHandlers.schedule_one_off_lesson = () => ({ data: { lesson_ids: ['l-1'], course_id: 'c-9' } })
    const { status, body: out } = await request('/one-off', { method: 'POST', body })
    expect(status).toBe(201)
    expect(out.data).toMatchObject({ lesson_ids: ['l-1'], first_lesson_id: 'l-1', course_id: 'c-9', count: 1 })
    expect(mocks.db.rpcCalls[0].args).toMatchObject({ p_tutor_id: ADMIN, p_student_ids: [ALEX] })
  })

  it('tells an admin whose teaching is off to turn it on, not to try again', async () => {
    mocks.db.rpcHandlers.schedule_one_off_lesson = () => ({ error: { code: 'P0001', message: 'TUTOR_NOT_ELIGIBLE' } })
    const { status, body: out } = await request('/one-off', { method: 'POST', body })
    expect(status).toBe(409)
    expect(out.code).toBe('TEACHING_OFF')
  })

  it('says the chosen tutor is not on the team', async () => {
    mocks.db.rpcHandlers.schedule_one_off_lesson = () => ({ error: { code: 'P0001', message: 'TUTOR_NOT_ELIGIBLE' } })
    const { status, body: out } = await request('/one-off', { method: 'POST', body: { ...body, tutor_id: TUTOR_2 } })
    expect(status).toBe(400)
    expect(out).toMatchObject({ code: 'TUTOR_NOT_FOUND', details: { field: 'tutor_id' } })
  })

  it('says a student is not in the account', async () => {
    mocks.db.rpcHandlers.schedule_one_off_lesson = () => ({ error: { code: 'P0001', message: 'STUDENT_NOT_FOUND' } })
    const { status, body: out } = await request('/one-off', { method: 'POST', body })
    expect(status).toBe(400)
    expect(out).toMatchObject({ code: 'STUDENT_NOT_FOUND', details: { field: 'student_ids' } })
  })

  it('still answers 503 for any other database failure', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => {})
    mocks.db.rpcHandlers.schedule_one_off_lesson = () => ({ error: { code: 'XX000', message: 'relation secret_table broke' } })
    const { status, body: out } = await request('/one-off', { method: 'POST', body })
    expect(status).toBe(503)
    expect(JSON.stringify(out)).not.toContain('secret_table')
  })
})
