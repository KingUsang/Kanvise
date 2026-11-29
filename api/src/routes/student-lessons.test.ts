import { beforeEach, describe, expect, it, vi } from 'vitest'
import { createMemoryDb } from '../test/memory-db'

const A = 'account-1'
const B = 'account-2'
const ME = '00000000-0000-4000-8000-000000000011'
const OTHER_STUDENT = '00000000-0000-4000-8000-000000000012'
const TUTOR = '00000000-0000-4000-8000-000000000002'
const C1 = '10000000-0000-4000-8000-000000000001'
const C2 = '10000000-0000-4000-8000-000000000002'
const SAMPLE = '10000000-0000-4000-8000-000000000003'
const NEXT = '20000000-0000-4000-8000-000000000001'
const LATER = '20000000-0000-4000-8000-000000000002'
const PAST = '20000000-0000-4000-8000-000000000003'
const CANCELLED = '20000000-0000-4000-8000-000000000004'
const NOT_MINE = '20000000-0000-4000-8000-000000000005'
const REMOVED = '20000000-0000-4000-8000-000000000006'
const LEGACY = '20000000-0000-4000-8000-000000000007'
const ELSEWHERE = '20000000-0000-4000-8000-000000000008'
const NO_COURSE = '20000000-0000-4000-8000-000000000009'
const ERASED = '20000000-0000-4000-8000-000000000010'
const TOPIC = '30000000-0000-4000-8000-000000000001'

const mocks = vi.hoisted(() => ({ db: null as any, user: { id: '' } as any, enrolled: {} as Record<string, string[]> }))

vi.mock('../lib/supabase', () => ({
  supabase: { from: (table: string) => mocks.db.from(table), rpc: (name: string, args: unknown) => mocks.db.rpc(name, args) },
}))
vi.mock('../middleware/auth', () => ({
  jwtVerificationMiddleware: async (_c: any, next: () => Promise<void>) => { await next() },
  profileResolutionMiddleware: async (c: any, next: () => Promise<void>) => { c.set('user', mocks.user); await next() },
}))
vi.mock('../lib/student-course-access', () => ({
  loadStudentCourseIds: async (studentId: string, schoolId: string) => (studentId === mocks.user.id ? mocks.enrolled[schoolId] || [] : []),
}))

import { studentLessonsRouter } from './student-lessons'

const hours = (offset: number) => new Date(Date.now() + offset * 3_600_000).toISOString()
const lesson = (id: string, over: Record<string, unknown> = {}) => ({
  id, school_id: A, course_id: C1, tutor_id: TUTOR, title: 'Quadratics', scheduled_at: hours(48), duration_minutes: 60, status: 'scheduled',
  timezone: 'Africa/Lagos', plan_topic_id: null, series_id: null, occurrence_date: null, cancelled_at: null, started_at: null, ended_at: null,
  created_at: '2026-11-01T10:00:00Z', access_mode: 'enrolled_learners', students_managed: true, ...over,
})

function seed() {
  mocks.user = { id: ME }
  mocks.enrolled = { [A]: [C1], [B]: [C2] }
  mocks.db = createMemoryDb({
    schools: [{ id: A, name: 'Chen Maths', is_active: true, classroom_opens_minutes: 15 }, { id: B, name: 'Bright Minds', is_active: true }],
    account_memberships: [
      { person_id: ME, school_id: A, role: 'learner', status: 'active' },
      { person_id: ME, school_id: B, role: 'learner', status: 'active' },
      { person_id: OTHER_STUDENT, school_id: A, role: 'learner', status: 'active' },
    ],
    user_profiles: [
      { id: TUTOR, first_name: 'Tess', last_name: 'Tutor', email: 'tess@example.com' },
      { id: ME, first_name: 'Me', last_name: 'Student', email: 'me@example.com' },
      { id: OTHER_STUDENT, first_name: 'Other', last_name: 'Student', email: 'other@example.com' },
    ],
    courses: [
      { id: C1, school_id: A, kind: 'course', name: 'Algebra 1', subject: 'Maths', colour: 'indigo', status: 'active', is_sample: false },
      { id: C2, school_id: B, kind: 'course', name: 'Biology', subject: 'Science', colour: 'teal', status: 'active', is_sample: false },
      { id: SAMPLE, school_id: A, kind: 'course', name: 'Sample', subject: 'Maths', colour: 'pink', status: 'active', is_sample: true },
    ],
    plan_topics: [{ id: TOPIC, school_id: A, title: 'Quadratics' }],
    live_classes: [
      lesson(NEXT, { plan_topic_id: TOPIC }),
      lesson(LATER, { scheduled_at: hours(96), title: 'Indices' }),
      lesson(PAST, { scheduled_at: hours(-48), status: 'completed', title: 'Done' }),
      lesson(CANCELLED, { scheduled_at: hours(70), status: 'cancelled', cancelled_at: hours(-1), title: 'Called off' }),
      lesson(NOT_MINE, { title: 'Someone else only' }),
      lesson(REMOVED, { title: 'Taken off' }),
      lesson(LEGACY, { title: 'Older lesson', scheduled_at: hours(120), students_managed: false }),
      lesson(ERASED, { title: 'Everyone erased', scheduled_at: hours(130) }),
      lesson(ELSEWHERE, { school_id: B, course_id: C2, title: 'Biology lesson', scheduled_at: hours(30) }),
      lesson(NO_COURSE, { course_id: null, title: 'Shared link', access_mode: 'anyone_with_link', scheduled_at: hours(20) }),
    ],
    lesson_students: [
      { school_id: A, lesson_id: NEXT, student_id: ME, removed_at: null },
      { school_id: A, lesson_id: NEXT, student_id: OTHER_STUDENT, removed_at: null },
      { school_id: A, lesson_id: LATER, student_id: ME, removed_at: null },
      { school_id: A, lesson_id: PAST, student_id: ME, removed_at: null },
      { school_id: A, lesson_id: CANCELLED, student_id: ME, removed_at: null },
      { school_id: A, lesson_id: NOT_MINE, student_id: OTHER_STUDENT, removed_at: null },
      { school_id: A, lesson_id: REMOVED, student_id: ME, removed_at: hours(-5) },
      { school_id: A, lesson_id: REMOVED, student_id: OTHER_STUDENT, removed_at: null },
      { school_id: B, lesson_id: ELSEWHERE, student_id: ME, removed_at: null },
    ],
    lesson_activity: [{ id: 'e1', school_id: A, lesson_id: CANCELLED, event: 'cancelled', actor_id: TUTOR, details: { reason: 'Tutor is ill' }, created_at: hours(-1) }],
    lesson_notes: [{ school_id: A, lesson_id: NEXT, body: 'Private note for tutors' }],
    live_class_recaps: [],
  })
}

async function request(path: string) {
  const response = await studentLessonsRouter.request(path)
  const text = await response.text()
  return { status: response.status, body: text ? JSON.parse(text) as any : null }
}

beforeEach(() => {
  vi.clearAllMocks()
  seed()
})

describe('student lessons list (SA-04)', () => {
  it('lists upcoming lessons across accounts, soonest first, only the ones the student is on', async () => {
    const { status, body } = await request('/')
    expect(status).toBe(200)
    expect(body.data.map((row: any) => row.id)).toEqual([ELSEWHERE, NEXT, LATER, LEGACY])
    expect(body.counts).toEqual({ upcoming: 4, past: 2 })
    expect(body.data[0].account).toEqual({ id: B, name: 'Bright Minds' })
  })

  it('lists past and cancelled lessons newest first under Past', async () => {
    const { body } = await request('/?tab=past')
    expect(body.data.map((row: any) => [row.id, row.status])).toEqual([[CANCELLED, 'cancelled'], [PAST, 'awaiting_summary']])
  })

  it('never lists a lesson the student was taken off, a lesson of another student, a lesson with no course or the sample', async () => {
    const ids = [...(await request('/')).body.data, ...(await request('/?tab=past')).body.data].map((row: any) => row.id)
    for (const hidden of [NOT_MINE, REMOVED, NO_COURSE]) expect(ids).not.toContain(hidden)
  })

  it('gives an older lesson with no student rows to the students of its course', async () => {
    mocks.user = { id: OTHER_STUDENT }
    mocks.enrolled = { [A]: [C1] }
    const ids = (await request('/')).body.data.map((row: any) => row.id)
    expect(ids).toContain(LEGACY)
    expect(ids).toContain(NEXT)
    expect(ids).not.toContain(LATER)
  })

  it('does not give a lesson to the course when every student on it was erased', async () => {
    mocks.user = { id: OTHER_STUDENT }
    mocks.enrolled = { [A]: [C1] }
    const ids = (await request('/')).body.data.map((row: any) => row.id)
    expect(ids).toContain(LEGACY)
    expect(ids).not.toContain(ERASED)
    expect((await request(`/${ERASED}`)).status).toBe(404)
  })

  it('gives the tutor and course, never the other students, notes or join data', async () => {
    const { body } = await request('/')
    const next = body.data.find((row: any) => row.id === NEXT)
    expect(next).toMatchObject({ title: 'Quadratics', course: { name: 'Algebra 1' }, tutor: { first_name: 'Tess' }, topic: { title: 'Quadratics' }, timezone: 'Africa/Lagos' })
    const text = JSON.stringify(body).toLowerCase()
    for (const hidden of ['other', 'private note', 'join', 'share_token', 'classroom', 'students', 'notes', 'email']) expect(text).not.toContain(hidden)
  })

  it('answers 503 with a plain message when the database fails', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => {})
    mocks.db.failures.set('live_classes', { message: 'secret detail' })
    const { status, body } = await request('/')
    expect(status).toBe(503)
    expect(JSON.stringify(body)).not.toContain('secret')
  })

  it('rejects an unknown tab', async () => {
    expect((await request('/?tab=other')).status).toBe(400)
  })
})

describe('student lesson (SA-05)', () => {
  it('shows the lesson to a student who is on it', async () => {
    const { status, body } = await request(`/${NEXT}`)
    expect(status).toBe(200)
    expect(body.data).toMatchObject({ id: NEXT, status: 'planned', course: { id: C1 }, tutor: { first_name: 'Tess' }, account: { name: 'Chen Maths' } })
    expect(JSON.stringify(body)).not.toContain('Private note')
  })

  it('says why a lesson was cancelled', async () => {
    const { body } = await request(`/${CANCELLED}`)
    expect(body.data).toMatchObject({ status: 'cancelled', cancel_reason: 'Tutor is ill' })
  })

  it('answers 404 for another student\'s lesson, one they were taken off, another person\'s account, a lesson with no course and a made-up id', async () => {
    for (const id of [NOT_MINE, REMOVED, NO_COURSE, '20000000-0000-4000-8000-0000000000ff', 'nope']) expect((await request(`/${id}`)).status).toBe(404)
    mocks.user = { id: OTHER_STUDENT }
    mocks.enrolled = { [A]: [C1] }
    expect((await request(`/${ELSEWHERE}`)).status).toBe(404)
    expect((await request(`/${LATER}`)).status).toBe(404)
  })
})
