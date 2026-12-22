import { beforeEach, describe, expect, it, vi } from 'vitest'
import { createMemoryDb } from '../test/memory-db'

const A = 'account-1'
const ADMIN = '00000000-0000-4000-8000-000000000001'
const TUTOR = '00000000-0000-4000-8000-000000000002'
const TUTOR_2 = '00000000-0000-4000-8000-000000000003'
const SAM = '00000000-0000-4000-8000-000000000011'
const SUE = '00000000-0000-4000-8000-000000000012'
const COURSE = '10000000-0000-4000-8000-000000000001'
const PLAN = '50000000-0000-4000-8000-000000000001'
const MODULE = '51000000-0000-4000-8000-000000000001'
const T_FACTOR = '30000000-0000-4000-8000-000000000001'
const T_GRAPHS = '30000000-0000-4000-8000-000000000002'
const OBJECTIVE = '60000000-0000-4000-8000-000000000001'
const ENDED = '20000000-0000-4000-8000-000000000001'
const EMPTY = '20000000-0000-4000-8000-000000000002'
const PLANNED = '20000000-0000-4000-8000-000000000003'
const HOMEWORK = '70000000-0000-4000-8000-000000000001'

const mocks = vi.hoisted(() => ({
  db: null as any,
  user: { id: '' } as any,
  account: { id: 'account-1', membershipId: 'm-1', role: 'admin', membershipRole: 'admin', canTeach: false } as any,
  enrolled: [] as string[],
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
vi.mock('../lib/student-course-access', () => ({ loadStudentCourseIds: async () => mocks.enrolled }))

import { lessonHubRouter } from './lesson-hub'
import { studentLessonsRouter } from './student-lessons'

const hours = (offset: number) => new Date(Date.now() + offset * 3_600_000).toISOString()
const lesson = (id: string, over: Record<string, unknown> = {}) => ({
  id, school_id: A, course_id: COURSE, tutor_id: TUTOR, title: 'Factorising', scheduled_at: hours(-3), duration_minutes: 60, status: 'completed',
  timezone: 'Africa/Lagos', plan_topic_id: T_FACTOR, series_id: null, occurrence_date: null, cancelled_at: null, started_at: hours(-3), ended_at: hours(-2),
  created_at: '2026-11-01T10:00:00Z', access_mode: 'enrolled_learners', students_managed: true, ...over,
})
const person = (id: string, first: string, role = 'student') => ({ id, school_id: A, role, first_name: first, last_name: 'Test', email: `${first.toLowerCase()}@example.com`, is_active: true })

function seed(over: Record<string, any[]> = {}) {
  mocks.enrolled = [COURSE]
  const db = createMemoryDb({
    schools: [{ id: A, name: 'Chen Maths', is_active: true, timezone: 'Africa/Lagos', classroom_opens_minutes: 15 }],
    user_profiles: [person(ADMIN, 'Ada', 'admin'), person(TUTOR, 'Tess', 'tutor'), person(TUTOR_2, 'Tim', 'tutor'), person(SAM, 'Sam'), person(SUE, 'Sue')],
    account_memberships: [
      { person_id: SAM, school_id: A, role: 'learner', status: 'active' },
      { person_id: SUE, school_id: A, role: 'learner', status: 'active' },
    ],
    courses: [{ id: COURSE, school_id: A, kind: 'course', name: 'Algebra', subject: 'Maths', colour: 'indigo', status: 'active', is_sample: false }],
    course_plans: [{ id: PLAN, school_id: A, course_id: COURSE, status: 'active' }],
    plan_modules: [{ id: MODULE, school_id: A, plan_id: PLAN, title: 'Equations', position: 1 }],
    plan_topics: [
      { id: T_FACTOR, school_id: A, module_id: MODULE, course_id: COURSE, title: 'Factorising', position: 1 },
      { id: T_GRAPHS, school_id: A, module_id: MODULE, course_id: COURSE, title: 'Graphs', position: 2 },
    ],
    plan_objectives: [{ id: OBJECTIVE, school_id: A, topic_id: T_FACTOR, text: 'Take out a common factor', position: 1 }],
    live_classes: [lesson(ENDED), lesson(EMPTY, { title: 'Graphs lesson', plan_topic_id: T_GRAPHS }), lesson(PLANNED, { status: 'scheduled', scheduled_at: hours(48), ended_at: null, started_at: null })],
    lesson_students: [ENDED, EMPTY, PLANNED].flatMap((id) => [SAM, SUE].map((student) => ({ school_id: A, lesson_id: id, student_id: student, removed_at: null }))),
    lesson_presence: [{ school_id: A, lesson_id: ENDED, person_id: SAM, role: 'student', joined_at: hours(-3) }],
    live_class_recaps: [],
    lesson_summaries: [], lesson_summary_topics: [], lesson_summary_marks: [], lesson_summary_students: [],
    lesson_objective_ticks: [{ school_id: A, lesson_id: ENDED, objective_id: OBJECTIVE }],
    lesson_notes: [{ school_id: A, lesson_id: ENDED, body: 'PRIVATE: Sam struggles with signs', updated_at: hours(-2) }],
    topic_status_proposals: [], topic_statuses: [],
    ...over,
  })
  return db
}

async function call(router: any, path: string, init?: { method?: string; body?: unknown }) {
  const response = await router.request(path, {
    method: init?.method || 'GET', headers: { 'Content-Type': 'application/json' }, body: init?.body === undefined ? undefined : JSON.stringify(init.body),
  })
  const text = await response.text()
  return { status: response.status, body: text ? JSON.parse(text) as any : null }
}
const staff = (path: string, init?: { method?: string; body?: unknown }) => call(lessonHubRouter, path, init)
const student = (path: string) => call(studentLessonsRouter, path)
const as = (role: 'admin' | 'tutor' | 'learner', id: string) => {
  mocks.user = { id }
  mocks.account = { id: A, membershipId: 'm-1', role, membershipRole: role, canTeach: false }
}

const body = (over: Record<string, unknown> = {}) => ({
  went_well: 'Set up both equations.', work_on: 'Signs when subtracting.', per_student: false, no_homework: false,
  topic_ids: [T_FACTOR], extra_covered: [], marks: [{ topic_id: T_FACTOR, student_id: SAM, mark: 'needs_more_work' }], students: [], ...over,
})

beforeEach(() => {
  mocks.db = seed()
  as('tutor', TUTOR)
})

describe('GET /lesson-hub/:id/summary', () => {
  it('gives the tutor the editor state: topics from the plan, ticks from the classroom, the notes and who joined', async () => {
    const { status, body: result } = await staff(`/${ENDED}/summary`)
    expect(status).toBe(200)
    const data = result.data
    expect(data.state).toBe('awaiting')
    expect(data.ticked_in_lesson_topic_ids).toEqual([T_FACTOR])
    expect(data.topics.map((topic: any) => topic.title)).toEqual(['Factorising', 'Graphs'])
    expect(data.topics[0].objectives).toEqual([{ id: OBJECTIVE, text: 'Take out a common factor', ticked_in_lesson: true }])
    expect(data.notes.body).toContain('PRIVATE')
    expect(data.students).toEqual([
      expect.objectContaining({ id: SAM, joined: true, included: true }),
      expect.objectContaining({ id: SUE, joined: false, included: false }),
    ])
    expect(data.homework).toEqual([])
    expect(data.plan).toEqual({ total: 2, covered: 0 })
  })

  it('is not available before the lesson has ended', async () => {
    expect((await staff(`/${PLANNED}/summary`)).body.data.state).toBe('unavailable')
  })

  it("answers 404 for another tutor's lesson and 403 for a student", async () => {
    as('tutor', TUTOR_2)
    expect((await staff(`/${ENDED}/summary`)).status).toBe(404)
    as('learner', SAM)
    expect((await staff(`/${ENDED}/summary`)).status).toBe(403)
  })

  it('lets an admin read any lesson', async () => {
    as('admin', ADMIN)
    expect((await staff(`/${ENDED}/summary`)).status).toBe(200)
  })

  it('reads a closed and a missed lesson as such', async () => {
    mocks.db = seed({ live_class_recaps: [
      { live_class_id: ENDED, school_id: A, published_at: hours(-1), closed_without_summary: true, closed_reason: 'trial', closed_note: null, missed_at: null, missed_let_know: false },
      { live_class_id: EMPTY, school_id: A, published_at: null, closed_without_summary: false, closed_reason: null, closed_note: null, missed_at: hours(-1), missed_let_know: true },
    ] })
    expect((await staff(`/${ENDED}/summary`)).body.data).toMatchObject({ state: 'closed', closed: { reason: 'trial', note: null } })
    expect((await staff(`/${EMPTY}/summary`)).body.data).toMatchObject({ state: 'missed', missed: { let_know: true } })
  })

  it('includes everyone when nobody joined (Write a summary anyway)', async () => {
    mocks.db = seed({ lesson_presence: [] })
    const { body: result } = await staff(`/${ENDED}/summary`)
    expect(result.data.nobody_came).toBe(true)
    expect(result.data.students.every((row: any) => row.included)).toBe(true)
  })

  it('returns linked published homework and filters student-targeted work', async () => {
    mocks.db = seed({ live_class_recaps: [{ live_class_id: ENDED, school_id: A, published_at: hours(-1), missed_at: null, closed_without_summary: false }], lesson_summaries: [{ lesson_id: ENDED, school_id: A, status: 'complete', went_well: 'Set up both equations.', work_on: 'Signs when subtracting.', extra_covered: ['Checking by substitution'], per_student: true, no_homework: false, completed_at: hours(-1), edited_at: null }], lesson_summary_topics: [{ lesson_id: ENDED, topic_id: T_FACTOR, school_id: A }], lesson_summary_marks: [{ lesson_id: ENDED, topic_id: T_FACTOR, student_id: SAM, mark: 'needs_more_work' }], lesson_summary_students: [{ lesson_id: ENDED, student_id: SAM, went_well: null, work_on: 'Sam: slow down on step 2.', include_anyway: false }], lesson_presence: [{ school_id: A, lesson_id: ENDED, person_id: SAM, role: 'student', joined_at: hours(-3) }, { school_id: A, lesson_id: ENDED, person_id: SUE, role: 'student', joined_at: hours(-3) }], assignments: [
      { id: HOMEWORK, school_id: A, course_id: COURSE, lesson_id: ENDED, title: 'Factorising practice', deadline_at: hours(24), closed_at: null, is_published: true, for_student_ids: [SUE] },
    ] })
    expect((await staff(`/${ENDED}/summary`)).body.data.homework).toEqual([expect.objectContaining({ id: HOMEWORK, title: 'Factorising practice', status: 'open' })])
    as('learner', SAM)
    expect((await student(`/${ENDED}`)).body.data.summary.homework).toEqual([])
    as('learner', SUE)
    expect((await student(`/${ENDED}`)).body.data.summary.homework).toEqual([expect.objectContaining({ id: HOMEWORK })])
  })
})

describe('summary commands', () => {
  it('saves through save_lesson_summary with the caller and the whole editor state', async () => {
    mocks.db.rpcHandlers.save_lesson_summary = () => ({ data: { status: 'draft', proposals_added: 0 } })
    const { status, body: result } = await staff(`/${ENDED}/summary`, { method: 'PUT', body: body() })
    expect(status).toBe(200)
    expect(result.data.status).toBe('draft')
    const call = mocks.db.rpcCalls.find((entry: any) => entry.name === 'save_lesson_summary')
    expect(call.args).toMatchObject({ p_school_id: A, p_actor_id: TUTOR, p_lesson_id: ENDED })
    expect(call.args.p_body.topic_ids).toEqual([T_FACTOR])
  })

  it('refuses a malformed body and an over-long section before the database', async () => {
    expect((await staff(`/${ENDED}/summary`, { method: 'PUT', body: body({ went_well: 'x'.repeat(5001) }) })).status).toBe(400)
    expect((await staff(`/${ENDED}/summary`, { method: 'PUT', body: body({ topic_ids: ['nope'] }) })).status).toBe(400)
    expect((await staff(`/${ENDED}/summary`, { method: 'PUT', body: { ...body(), surprise: true } })).status).toBe(400)
    expect(mocks.db.rpcCalls.length).toBe(0)
  })

  it("does not let another tutor save, complete or undo", async () => {
    as('tutor', TUTOR_2)
    expect((await staff(`/${ENDED}/summary`, { method: 'PUT', body: body() })).status).toBe(404)
    expect((await staff(`/${ENDED}/summary/complete`, { method: 'POST' })).status).toBe(404)
    expect((await staff(`/${ENDED}/summary/reopen`, { method: 'POST' })).status).toBe(404)
    expect(mocks.db.rpcCalls.length).toBe(0)
  })

  it('says what is missing when Complete is refused', async () => {
    mocks.db.rpcHandlers.complete_lesson_summary = () => ({ error: { message: 'SUMMARY_INCOMPLETE' } })
    const { status, body: result } = await staff(`/${ENDED}/summary/complete`, { method: 'POST' })
    expect(status).toBe(400)
    expect(result.error).toBe('Add what you covered and at least one comment before completing.')
  })

  it('completes and reports the proposals made', async () => {
    mocks.db.rpcHandlers.complete_lesson_summary = () => ({ data: { completed_at: '2026-12-01T10:00:00Z', already: false, proposals_added: 2 } })
    const { status, body: result } = await staff(`/${ENDED}/summary/complete`, { method: 'POST' })
    expect(status).toBe(200)
    expect(result.data.proposals_added).toBe(2)
  })

  it('undoes, and says when it is too late', async () => {
    mocks.db.rpcHandlers.reopen_lesson_summary = () => ({ data: { set_back: 3, withdrawn: 4 } })
    expect((await staff(`/${ENDED}/summary/reopen`, { method: 'POST' })).body.data).toEqual({ set_back: 3, withdrawn: 4 })
    mocks.db.rpcHandlers.reopen_lesson_summary = () => ({ error: { message: 'UNDO_EXPIRED' } })
    expect((await staff(`/${ENDED}/summary/reopen`, { method: 'POST' })).status).toBe(409)
  })

  it('marks a lesson missed only through the database rule', async () => {
    mocks.db.rpcHandlers.mark_lesson_missed = (args: any) => ({ data: { missed: true, let_know: args.p_let_know } })
    expect((await staff(`/${EMPTY}/missed`, { method: 'POST', body: { let_know: true } })).body.data).toEqual({ missed: true, let_know: true })
    mocks.db.rpcHandlers.mark_lesson_missed = () => ({ error: { message: 'NOBODY_CAME_REQUIRED' } })
    expect((await staff(`/${ENDED}/missed`, { method: 'POST', body: {} })).status).toBe(409)
  })
})

describe('lesson status', () => {
  it('shows a lesson marked missed as Missed, a published one as Complete and an unfinished one as Awaiting summary', async () => {
    mocks.db = seed({ live_class_recaps: [
      { live_class_id: EMPTY, school_id: A, published_at: null, missed_at: hours(-1) },
    ] })
    expect((await staff(`/${EMPTY}`)).body.data.status).toBe('missed')
    expect((await staff(`/${ENDED}`)).body.data.status).toBe('awaiting_summary')
    mocks.db = seed({ live_class_recaps: [{ live_class_id: ENDED, school_id: A, published_at: hours(-1), missed_at: null }] })
    expect((await staff(`/${ENDED}`)).body.data.status).toBe('complete')
  })
})

describe("the student's lesson", () => {
  const completed = () => seed({
    live_class_recaps: [{ live_class_id: ENDED, school_id: A, published_at: hours(-1), missed_at: null, closed_without_summary: false }],
    lesson_summaries: [{ lesson_id: ENDED, school_id: A, status: 'complete', went_well: 'Set up both equations.', work_on: 'Signs when subtracting.', extra_covered: ['Checking by substitution'], per_student: true, no_homework: false, completed_at: hours(-1), edited_at: null }],
    lesson_summary_topics: [{ lesson_id: ENDED, topic_id: T_FACTOR, school_id: A }],
    lesson_summary_marks: [{ lesson_id: ENDED, topic_id: T_FACTOR, student_id: SAM, mark: 'needs_more_work' }],
    lesson_summary_students: [{ lesson_id: ENDED, student_id: SAM, went_well: null, work_on: 'Sam: slow down on step 2.', include_anyway: false }],
  })

  it('shows the completed summary with the student\'s own choices, and never the lesson notes', async () => {
    mocks.db = completed()
    as('learner', SAM)
    const { status, body: result } = await student(`/${ENDED}`)
    expect(status).toBe(200)
    expect(result.data.summary).toEqual({
      completed_at: expect.any(String), edited_at: null,
      went_well: 'Set up both equations.', work_on: 'Sam: slow down on step 2.',
      covered: [{ topic_id: T_FACTOR, title: 'Factorising', mark: 'needs_more_work' }],
      extra_covered: ['Checking by substitution'], homework: [],
    })
    expect(JSON.stringify(result)).not.toContain('PRIVATE')
    expect(JSON.stringify(result)).not.toContain('notes')
  })

  it('shows nothing while the summary is a draft', async () => {
    mocks.db = seed({
      lesson_summaries: [{ lesson_id: ENDED, school_id: A, status: 'draft', went_well: 'half done', work_on: '', extra_covered: [], per_student: false, no_homework: false, completed_at: null, edited_at: null }],
    })
    as('learner', SAM)
    const { body: result } = await student(`/${ENDED}`)
    expect(result.data.summary).toBeNull()
    expect(JSON.stringify(result)).not.toContain('half done')
  })

  it('leaves out a student who did not join unless the tutor included them', async () => {
    mocks.db = completed()
    as('learner', SUE)
    expect((await student(`/${ENDED}`)).body.data.summary).toBeNull()
    mocks.db.tables.lesson_summary_students.push({ lesson_id: ENDED, student_id: SUE, went_well: null, work_on: null, include_anyway: true })
    expect((await student(`/${ENDED}`)).body.data.summary).toMatchObject({ went_well: 'Set up both equations.', work_on: 'Signs when subtracting.' })
  })

  it('shows no summary for a lesson closed without one', async () => {
    mocks.db = completed()
    mocks.db.tables.live_class_recaps[0].closed_without_summary = true
    as('learner', SAM)
    expect((await student(`/${ENDED}`)).body.data.summary).toBeNull()
  })
})
