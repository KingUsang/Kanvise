import { beforeEach, describe, expect, it, vi } from 'vitest'
import { createMemoryDb } from '../test/memory-db'
import { installPlanRpc } from '../test/plan-rpc'

const A = 'account-1'
const OTHER = 'account-2'
const id = (prefix: number, n: number) => `${String(prefix).padStart(8, '0')}-0000-4000-8000-${String(n).padStart(12, '0')}`
const ADMIN = id(0, 1)
const TUTOR = id(0, 2)
const TUTOR_2 = id(0, 3)
const ALEX = id(0, 11)
const CASEY = id(0, 12)
const WAITING = id(0, 13)
const OUTSIDER = id(0, 14)
const SOLO = id(0, 15)
const COURSE = id(1, 1)
const COURSE_2 = id(1, 2)
const ONE_TO_ONE = id(1, 3)
const ARCHIVED = id(1, 4)
const SAMPLE = id(1, 5)
const FOREIGN = id(1, 6)
const LEGACY = id(1, 7)
const PLAN = id(2, 1)
const M1 = id(3, 1)
const M2 = id(3, 2)
const T1 = id(4, 1)
const T2 = id(4, 2)
const T3 = id(4, 3)
const T4 = id(4, 4)
const O1 = id(5, 1)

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

import { coursePlansRouter } from './course-plans'

const day = (daysAgo: number) => new Date(Date.now() - daysAgo * 86_400_000).toISOString()
const course = (courseId: string, over: Record<string, unknown> = {}) => ({
  id: courseId, school_id: A, kind: 'course', name: `Course ${courseId.slice(-1)}`, subject: 'Mathematics', level: 'High School', colour: 'indigo', description: null,
  is_trial: false, status: 'active', is_sample: false, archived_at: null, created_at: `2026-11-0${courseId.slice(-1)}T10:00:00Z`, created_by: ADMIN, ...over,
})
const profile = (pid: string, first: string, last: string, over: Record<string, unknown> = {}) => ({
  id: pid, school_id: A, role: 'student', first_name: first, last_name: last, email: `${first.toLowerCase()}@example.com`, is_active: true, ...over,
})
const status = (topic: string, student: string, value: string, over: Record<string, unknown> = {}) => ({
  topic_id: topic, student_id: student, school_id: A, course_id: COURSE, status: value, source: 'by_hand', source_id: null,
  next_position: value === 'next' ? 1 : null, why: null, changed_by: ADMIN, changed_at: '2026-12-01T10:00:00.000Z', ...over,
})
const planRows = (courseId = COURSE, planId = PLAN) => ({
  course_plans: [{ id: planId, school_id: A, course_id: courseId, status: 'active', copied_from_plan_id: null, created_at: '2026-11-02T10:00:00Z' }],
  plan_modules: [
    { id: M1, school_id: A, plan_id: planId, title: 'Numbers', description: 'Expressions', position: 1 },
    { id: M2, school_id: A, plan_id: planId, title: 'Equations', description: null, position: 2 },
  ],
  plan_topics: [
    { id: T1, school_id: A, module_id: M1, course_id: courseId, title: 'Order of operations', position: 1, seed_key: null },
    { id: T2, school_id: A, module_id: M1, course_id: courseId, title: 'Evaluating', position: 2, seed_key: null },
    { id: T3, school_id: A, module_id: M2, course_id: courseId, title: 'One-step', position: 1, seed_key: null },
    { id: T4, school_id: A, module_id: M2, course_id: courseId, title: 'Two-step', position: 2, seed_key: null },
  ],
  plan_objectives: [
    { id: O1, school_id: A, topic_id: T1, text: 'State the order', position: 1 },
  ],
})

function seed(over: Record<string, any[]> = {}) {
  const db = createMemoryDb({
    schools: [{ id: A, account_type: 'centre' }, { id: OTHER, account_type: 'centre' }],
    user_profiles: [
      profile(ADMIN, 'Ada', 'Admin', { role: 'admin' }),
      profile(TUTOR, 'Tess', 'Tutor', { role: 'tutor' }),
      profile(TUTOR_2, 'Tim', 'Tutor', { role: 'tutor' }),
      profile(ALEX, 'Alex', 'Thompson'),
      profile(CASEY, 'Casey', 'Davis'),
      profile(SOLO, 'Sol', 'Solo'),
      profile(WAITING, 'Wendy', 'Waiting', { school_id: OTHER, onboarding_status: 'active' }),
      profile(OUTSIDER, 'Olga', 'Outsider', { school_id: OTHER }),
    ],
    account_memberships: [
      { person_id: ALEX, school_id: A, role: 'learner', status: 'active' },
      { person_id: CASEY, school_id: A, role: 'learner', status: 'active' },
      { person_id: SOLO, school_id: A, role: 'learner', status: 'active' },
    ],
    account_invitations: [
      { school_id: A, role: 'student', student_profile_id: WAITING, email: 'wendy@example.com', status: 'pending', created_at: '2026-11-01T00:00:00Z', metadata: { first_name: 'Wendy', last_name: 'Typed' } },
    ],
    courses: [
      course(COURSE, { name: 'Algebra 1' }),
      course(COURSE_2, { name: 'Biology' }),
      course(ONE_TO_ONE, { name: 'Sol one to one' }),
      course(ARCHIVED, { name: 'Old course', status: 'archived', archived_at: '2026-11-04T00:00:00Z' }),
      course(SAMPLE, { name: 'Algebra 1 Small Group', is_sample: true, created_at: '2026-11-05T10:00:00Z' }),
      course(FOREIGN, { name: 'Other account', school_id: OTHER }),
      { ...course(LEGACY, { name: 'Legacy' }), kind: 'subject' },
    ],
    tutor_course_assignments: [
      { school_id: A, tutor_id: TUTOR, course_id: COURSE },
      { school_id: A, tutor_id: TUTOR, course_id: ARCHIVED },
      { school_id: A, tutor_id: TUTOR_2, course_id: COURSE_2 },
    ],
    enrolments: [
      { school_id: A, student_id: ALEX, course_id: COURSE },
      { school_id: A, student_id: CASEY, course_id: COURSE },
      { school_id: A, student_id: SOLO, course_id: ONE_TO_ONE },
      { school_id: A, student_id: ALEX, course_id: ARCHIVED },
    ],
    pending_student_enrolments: [{ school_id: A, student_profile_id: WAITING, course_id: COURSE }],
    live_classes: [],
    lesson_presence: [],
    account_onboarding_answers: [{ school_id: A, has_students: true, sample_dismissed_at: null }],
    course_plans: [], plan_modules: [], plan_topics: [], plan_objectives: [],
    topic_statuses: [], topic_status_events: [], topic_status_proposals: [],
    ...over,
  })
  return installPlanRpc(db)
}

async function request(path: string, init?: { method?: string; body?: unknown }) {
  const response = await coursePlansRouter.request(path, {
    method: init?.method || 'GET',
    headers: { 'Content-Type': 'application/json' },
    body: init?.body === undefined ? undefined : JSON.stringify(init.body),
  })
  const text = await response.text()
  let body: any = null
  try { body = text ? JSON.parse(text) : null } catch { body = { text } }
  return { status: response.status, body }
}

const as = (role: 'admin' | 'tutor' | 'learner', userId = ADMIN) => {
  mocks.user = { id: userId, first_name: 'Ada', last_name: 'Admin' }
  mocks.account = { id: A, membershipId: 'm-1', role, membershipRole: role, canTeach: false }
}
const withPlan = (extra: Record<string, any[]> = {}) => { mocks.db = seed({ ...planRows(), ...extra }) }
const statusRows = () => mocks.db.rows('topic_statuses') as any[]
const eventRows = () => mocks.db.rows('topic_status_events') as any[]
const moduleOrder = () => (mocks.db.rows('plan_modules') as any[]).filter((row) => row.plan_id === PLAN).sort((a, b) => a.position - b.position)

beforeEach(() => {
  vi.clearAllMocks()
  mocks.db = seed()
  as('admin')
})

describe('who can reach the plan', () => {
  it('lets an admin and the tutor of the course read it', async () => {
    withPlan()
    expect((await request(`/${COURSE}/plan`)).status).toBe(200)
    as('tutor', TUTOR)
    expect((await request(`/${COURSE}/plan`)).status).toBe(200)
  })

  it('answers 404 to a tutor who is not on the course, on every route, and changes nothing', async () => {
    withPlan({ topic_status_proposals: [{ id: id(6, 1), school_id: A, course_id: COURSE_2, topic_id: T1, student_id: ALEX, proposed_status: 'taught', source: 'quiz', source_id: null, state: 'pending', created_at: day(1) }] })
    as('tutor', TUTOR_2)
    const calls: Array<[string, string, unknown?]> = [
      ['GET', `/${COURSE}/plan`], ['GET', `/${COURSE}/plan/sources`], ['POST', `/${COURSE}/plan/start-blank`], ['POST', `/${COURSE}/plan/copy-from`, { source_course_id: COURSE_2 }],
      ['POST', `/${COURSE}/plan/use`], ['POST', `/${COURSE}/plan/modules`, { title: 'X' }], ['PATCH', `/${COURSE}/plan/modules/${M1}`, { title: 'X' }],
      ['POST', `/${COURSE}/plan/modules/${M1}/move`, { direction: 'down' }], ['GET', `/${COURSE}/plan/modules/${M1}/dependencies`], ['DELETE', `/${COURSE}/plan/modules/${M1}`],
      ['POST', `/${COURSE}/plan/modules/${M1}/topics`, { title: 'X' }], ['POST', `/${COURSE}/plan/topics/${T1}/objectives`, { text: 'X' }],
      ['POST', `/${COURSE}/plan/restore`, { kind: 'module', parent_id: PLAN, position: 1, nodes: [{ title: 'X', topics: [] }] }],
      ['PUT', `/${COURSE}/topics/${T1}/status`, { student_id: ALEX, status: 'taught' }], ['POST', `/${COURSE}/next`, { student_id: ALEX, topic_id: T1 }],
      ['DELETE', `/${COURSE}/next/${T1}?student_id=${ALEX}`], ['PUT', `/${COURSE}/next/order`, { student_id: ALEX, topic_ids: [T1] }],
      ['GET', `/${COURSE}/topics/${T1}/history`], ['GET', `/${COURSE}/proposals`], ['POST', `/${COURSE}/proposals/accept`, { ids: [id(6, 1)] }],
      ['POST', `/${COURSE}/proposals/dismiss`, { ids: [id(6, 1)] }],
    ]
    for (const [method, path, body] of calls) {
      const response = await request(path, { method, body })
      expect([method, path, response.status]).toEqual([method, path, 404])
    }
    expect(mocks.db.wrote('plan_modules', 'insert')).toHaveLength(0)
    expect(statusRows()).toHaveLength(0)
    expect(mocks.db.rpcCalls.map((call: any) => call.name).filter((name: string) => name !== 'course_plan_stats')).toEqual([])
  })

  it('answers 404 to a tutor for the sample course, and 404 for another account\'s course, a legacy subject or a bad id', async () => {
    as('tutor', TUTOR)
    expect((await request(`/${SAMPLE}/plan`)).status).toBe(404)
    as('admin')
    expect((await request(`/${FOREIGN}/plan`)).status).toBe(404)
    expect((await request(`/${LEGACY}/plan`)).status).toBe(404)
    expect((await request(`/not-an-id/plan`)).status).toBe(404)
  })

  it('keeps the sample from a tutor even if the tutor is somehow assigned to it', async () => {
    mocks.db.rows('tutor_course_assignments').push({ school_id: A, tutor_id: TUTOR, course_id: SAMPLE })
    as('tutor', TUTOR)
    expect((await request(`/${SAMPLE}/plan`)).status).toBe(404)
    expect((await request(`/${SAMPLE}/proposals`)).status).toBe(404)
  })

  it('is closed to students on every route', async () => {
    withPlan()
    as('learner', ALEX)
    for (const [method, path, body] of [
      ['GET', `/${COURSE}/plan`, undefined], ['POST', `/${COURSE}/plan/start-blank`, undefined], ['PATCH', `/${COURSE}/plan/modules/${M1}`, { title: 'X' }],
      ['PUT', `/${COURSE}/topics/${T1}/status`, { student_id: ALEX, status: 'knows_it' }], ['GET', `/${COURSE}/proposals`], ['POST', `/${COURSE}/proposals/accept`, { ids: [id(6, 1)] }],
      ['GET', `/${COURSE}/topics/${T1}/history`, undefined], ['PUT', `/${COURSE}/next/order`, { student_id: ALEX, topic_ids: [T1] }],
    ] as Array<[string, string, unknown]>) {
      expect([method, path, (await request(path, { method, body })).status]).toEqual([method, path, 403])
    }
    expect(statusRows()).toHaveLength(0)
  })

  it('never reads another account\'s plan rows', async () => {
    withPlan({ plan_modules: [...planRows().plan_modules, { id: id(3, 9), school_id: OTHER, plan_id: PLAN, title: 'Leaked', description: null, position: 3 }] })
    const body = (await request(`/${COURSE}/plan`)).body
    expect(JSON.stringify(body)).not.toContain('Leaked')
  })
})

describe('reading the plan (CRS-04)', () => {
  it('says there is no plan yet, with the course\'s students', async () => {
    const { status, body } = await request(`/${COURSE}/plan`)
    expect(status).toBe(200)
    expect(body.data.plan).toBeNull()
    expect(body.data.modules).toEqual([])
    expect(body.data.students.map((s: any) => s.first_name)).toEqual(['Alex', 'Casey'])
    expect(body.data.can).toEqual({ edit_plan: true, set_status: false })
  })

  it('lists enrolled students only, not someone who has not accepted their invitation', async () => {
    const { body } = await request(`/${COURSE}/plan`)
    expect(body.data.students.map((s: any) => s.id)).toEqual([ALEX, CASEY])
  })

  it('returns modules, topics and objectives in order with counts and a default view of Everyone for a group', async () => {
    withPlan()
    const { body } = await request(`/${COURSE}/plan`)
    expect(body.data.plan).toMatchObject({ status: 'active', counts: { modules: 2, topics: 4, objectives: 1 } })
    expect(body.data.view).toEqual({ student_id: 'everyone', one_to_one: false })
    expect(body.data.modules.map((m: any) => [m.title, m.topics.map((t: any) => t.title)])).toEqual([['Numbers', ['Order of operations', 'Evaluating']], ['Equations', ['One-step', 'Two-step']]])
    expect(body.data.modules[0].topics[0].objectives).toEqual([{ id: O1, text: 'State the order', position: 1 }])
    expect(body.data.can).toEqual({ edit_plan: true, set_status: true })
  })

  it('defaults to the one student of a one-to-one course', async () => {
    mocks.db = seed({ ...planRows(ONE_TO_ONE), topic_statuses: [status(T1, SOLO, 'knows_it', { course_id: ONE_TO_ONE })] })
    const { body } = await request(`/${ONE_TO_ONE}/plan`)
    expect(body.data.view).toEqual({ student_id: SOLO, one_to_one: true })
    expect(body.data.modules[0].topics[0]).toMatchObject({ status: 'knows_it', last_change: { source: 'by_hand', source_label: 'set by hand' } })
    expect(body.data.progress).toMatchObject({ covered: 1, total: 4, percent: 25, students: 1, average: false })
  })

  it('shows one student\'s statuses and progress, or the group average in Everyone view', async () => {
    withPlan({ topic_statuses: [status(T1, ALEX, 'knows_it'), status(T2, ALEX, 'taught'), status(T3, ALEX, 'needs_work'), status(T1, CASEY, 'taught')] })
    const alex = (await request(`/${COURSE}/plan?student_id=${ALEX}`)).body.data
    expect(alex.modules[0].topics.map((t: any) => t.status)).toEqual(['knows_it', 'taught'])
    expect(alex.modules[1].topics.map((t: any) => t.status)).toEqual(['needs_work', 'none'])
    expect(alex.progress).toMatchObject({ covered: 2, total: 4, percent: 50, students: 1 })
    const everyone = (await request(`/${COURSE}/plan?student_id=everyone`)).body.data
    expect(everyone.progress).toMatchObject({ covered: 2, total: 4, students: 2, average: true })
    expect(everyone.progress.percent).toBe(38)
    expect(everyone.per_student).toEqual([{ student_id: ALEX, covered: 2 }, { student_id: CASEY, covered: 1 }])
    expect(everyone.modules[0].topics[0].statuses.map((s: any) => [s.student_id, s.status])).toEqual([[ALEX, 'knows_it'], [CASEY, 'taught']])
    expect([everyone.modules[0].topics[0].covered_count, everyone.modules[0].topics[0].student_count]).toEqual([2, 2])
  })

  it('shows Needs work to the tutor, with the last change', async () => {
    withPlan({ topic_statuses: [status(T3, ALEX, 'needs_work', { source: 'starting_check', changed_at: '2026-11-26T10:00:00.000Z' })] })
    const topic = (await request(`/${COURSE}/plan?student_id=${ALEX}`)).body.data.modules[1].topics[0]
    expect(topic).toMatchObject({ status: 'needs_work', last_change: { source: 'starting_check', source_label: 'from the starting check', changed_at: '2026-11-26T10:00:00.000Z' } })
  })

  it('refuses a student who is not on the course, who has not accepted, or who is in another account', async () => {
    withPlan()
    for (const student of [SOLO, WAITING, OUTSIDER, 'nonsense']) {
      expect([student, (await request(`/${COURSE}/plan?student_id=${student}`)).status]).toEqual([student, 400])
    }
  })

  it('returns the Next strip for the viewed student in their order', async () => {
    withPlan({ topic_statuses: [status(T4, ALEX, 'next', { next_position: 1 }), status(T1, ALEX, 'next', { next_position: 2 }), status(T2, CASEY, 'next')] })
    const { body } = await request(`/${COURSE}/plan?student_id=${ALEX}`)
    expect(body.data.next.map((n: any) => n.title)).toEqual(['Two-step', 'Order of operations'])
    const everyone = (await request(`/${COURSE}/plan`)).body.data
    expect(everyone.next).toEqual([])
    expect(everyone.next_differs).toBe(true)
  })

  it('reads an archived course\'s plan as Archived and read only', async () => {
    mocks.db = seed({ ...planRows(ARCHIVED) })
    const { body } = await request(`/${ARCHIVED}/plan`)
    expect(body.data.plan.status).toBe('archived')
    expect(body.data.can).toEqual({ edit_plan: false, set_status: false })
    expect(body.data.modules).toHaveLength(2)
  })

  it('counts waiting changes for the "4 changes to review" line, without the superseded ones', async () => {
    withPlan({
      topic_status_proposals: [
        { id: id(6, 1), school_id: A, course_id: COURSE, topic_id: T1, student_id: ALEX, proposed_status: 'taught', source: 'quiz', source_id: null, state: 'pending', created_at: day(3) },
        { id: id(6, 2), school_id: A, course_id: COURSE, topic_id: T1, student_id: ALEX, proposed_status: 'knows_it', source: 'homework', source_id: null, state: 'pending', created_at: day(1) },
        { id: id(6, 3), school_id: A, course_id: COURSE, topic_id: T2, student_id: CASEY, proposed_status: 'taught', source: 'homework', source_id: null, state: 'pending', created_at: day(1) },
      ],
    })
    expect((await request(`/${COURSE}/plan`)).body.data.pending_proposals).toBe(2)
  })

  it('answers with a safe message when the database fails', async () => {
    withPlan()
    mocks.db.failures.set('course_plans', { code: 'XX000', message: 'secret detail' })
    const { status, body } = await request(`/${COURSE}/plan`)
    expect(status).toBe(503)
    expect(JSON.stringify(body)).not.toContain('secret')
    expect(body.code).toBe('COURSE_PLAN_UNAVAILABLE')
  })
})

describe('the sample course plan', () => {
  it('makes the plan from the fixture on first use: 8 modules, 32 topics, 96 objectives, stored as real rows', async () => {
    const { status, body } = await request(`/${SAMPLE}/plan`)
    expect(status).toBe(200)
    expect(body.data.plan.counts).toEqual({ modules: 8, topics: 32, objectives: 96 })
    expect(mocks.db.rows('plan_modules')).toHaveLength(8)
    expect(mocks.db.rows('plan_topics').every((topic: any) => topic.course_id === SAMPLE)).toBe(true)
    expect(mocks.db.rpcCalls.filter((call: any) => call.name === 'create_course_plan')).toHaveLength(1)
    await request(`/${SAMPLE}/plan`)
    expect(mocks.db.rows('plan_modules')).toHaveLength(8)
  })

  it('serves the demo students\' statuses from the fixture and writes none', async () => {
    const { body } = await request(`/${SAMPLE}/plan`)
    expect(body.data.students).toEqual([
      { id: 'sample-alex', first_name: 'Alex', last_name: 'Thompson', is_demo: true },
      { id: 'sample-casey', first_name: 'Casey', last_name: 'Davis', is_demo: true },
    ])
    expect(body.data.progress).toMatchObject({ covered: 12, total: 32, students: 2, average: true })
    expect(body.data.per_student).toEqual([{ student_id: 'sample-alex', covered: 6 }, { student_id: 'sample-casey', covered: 18 }])
    const first = body.data.modules[0].topics[0]
    expect(first.statuses.map((s: any) => [s.student_id, s.status])).toEqual([['sample-alex', 'knows_it'], ['sample-casey', 'knows_it']])
    expect(mocks.db.rows('topic_statuses')).toHaveLength(0)
    expect(body.data.can.set_status).toBe(false)
  })

  it('shows one demo student\'s Next strip from the fixture, in its order', async () => {
    const { body } = await request(`/${SAMPLE}/plan?student_id=sample-alex`)
    expect(body.data.next.map((n: any) => n.title)).toEqual(['Checking solutions', 'Writing inequalities', 'One-step inequalities'])
    expect(body.data.view.student_id).toBe('sample-alex')
  })

  it('refuses a real student id on the sample, and a demo id on a real course', async () => {
    expect((await request(`/${SAMPLE}/plan?student_id=${ALEX}`)).status).toBe(400)
    withPlan()
    expect((await request(`/${COURSE}/plan?student_id=sample-alex`)).status).toBe(400)
  })

  it('lets the owner try editing the plan', async () => {
    await request(`/${SAMPLE}/plan`)
    const added = await request(`/${SAMPLE}/plan/modules`, { method: 'POST', body: { title: 'My own module' } })
    expect(added.status).toBe(201)
    expect(added.body.data).toMatchObject({ kind: 'module', title: 'My own module', position: 9 })
  })

  it('refuses to set a status on the sample, because its students are never stored', async () => {
    await request(`/${SAMPLE}/plan`)
    const topic = mocks.db.rows('plan_topics')[0].id
    const put = await request(`/${SAMPLE}/topics/${topic}/status`, { method: 'PUT', body: { student_id: 'sample-alex', status: 'taught' } })
    expect([put.status, put.body.code]).toEqual([409, 'SAMPLE_COURSE'])
    expect((await request(`/${SAMPLE}/next`, { method: 'POST', body: { student_id: 'sample-alex', topic_id: topic } })).body.code).toBe('SAMPLE_COURSE')
    expect((await request(`/${SAMPLE}/proposals/accept`, { method: 'POST', body: { ids: [id(6, 1)] } })).body.code).toBe('SAMPLE_COURSE')
    expect(mocks.db.rows('topic_statuses')).toHaveLength(0)
    expect(mocks.db.rpcCalls.some((call: any) => call.name === 'apply_topic_status_changes')).toBe(false)
  })

  it('serves review rows from the fixture, marked as demo, with the older quiz row superseded', async () => {
    const { body } = await request(`/${SAMPLE}/proposals`)
    expect(body.pending_count).toBe(3)
    expect(body.data.every((row: any) => row.is_demo === true)).toBe(true)
    const byId = Object.fromEntries(body.data.map((row: any) => [row.id, row]))
    expect(byId['sample-proposal-1']).toMatchObject({ student_id: 'sample-alex', proposed_status: 'taught', current_status: 'next', superseded: false })
    expect(byId['sample-proposal-2']).toMatchObject({ superseded: true, superseded_by: 'sample-proposal-1' })
    expect(byId['sample-proposal-3']).toMatchObject({ current_status: 'needs_work', proposed_status: 'knows_it', replaces_hand_choice: false })
    expect(byId['sample-proposal-4']).toMatchObject({ student_id: 'sample-casey', current_status: 'next', replaces_hand_choice: true })
    expect(mocks.db.rows('topic_status_proposals')).toHaveLength(0)
  })
})

describe('Start blank and Copy plan from another course (CRS-06)', () => {
  it('starts an empty Active plan', async () => {
    const { status, body } = await request(`/${COURSE}/plan/start-blank`, { method: 'POST' })
    expect(status).toBe(201)
    expect(body.data.plan).toMatchObject({ status: 'active', counts: { modules: 0, topics: 0, objectives: 0 } })
    expect(mocks.db.rpcCalls.find((call: any) => call.name === 'create_course_plan').args).toMatchObject({ p_school_id: A, p_course_id: COURSE, p_created_by: ADMIN, p_status: 'active', p_modules: [], p_copied_from: null })
  })

  it('lets the tutor of the course start it, and says a second start is a conflict', async () => {
    as('tutor', TUTOR)
    expect((await request(`/${COURSE}/plan/start-blank`, { method: 'POST' })).status).toBe(201)
    const again = await request(`/${COURSE}/plan/start-blank`, { method: 'POST' })
    expect([again.status, again.body.code]).toEqual([409, 'PLAN_EXISTS'])
    expect(mocks.db.rows('course_plans')).toHaveLength(1)
  })

  it('does not start a plan on an archived course', async () => {
    const { status, body } = await request(`/${ARCHIVED}/plan/start-blank`, { method: 'POST' })
    expect([status, body.code]).toEqual([409, 'COURSE_ARCHIVED'])
    expect(mocks.db.rows('course_plans')).toHaveLength(0)
  })

  describe('copy', () => {
    const source = () => ({
      ...planRows(COURSE_2, id(2, 2)),
      topic_statuses: [status(T1, ALEX, 'knows_it', { course_id: COURSE_2 })],
      topic_status_events: [{ id: id(7, 1), school_id: A, course_id: COURSE_2, topic_id: T1, topic_title: 'x', student_id: ALEX, event_type: 'changed', old_status: 'none', new_status: 'knows_it', source: 'by_hand', changed_at: day(1) }],
    })
    // Rows of the source course have to carry their own ids: give the topics of the copy source different ones.
    const sourceRows = () => {
      const rows = source()
      const swap = (value: string) => value.replace(/^0000000(\d)/, '0000009$1')
      return {
        ...rows,
        plan_modules: rows.plan_modules.map((row) => ({ ...row, id: swap(row.id) })),
        plan_topics: rows.plan_topics.map((row) => ({ ...row, id: swap(row.id), module_id: swap(row.module_id) })),
        plan_objectives: rows.plan_objectives.map((row) => ({ ...row, id: swap(row.id), topic_id: swap(row.topic_id) })),
        topic_statuses: rows.topic_statuses.map((row) => ({ ...row, topic_id: swap(row.topic_id) })),
      }
    }

    it('copies modules, topics and objectives in order and never a status, event or link', async () => {
      mocks.db = seed(sourceRows())
      const { status: code, body } = await request(`/${COURSE}/plan/copy-from`, { method: 'POST', body: { source_course_id: COURSE_2 } })
      expect(code).toBe(201)
      expect(body.message).toBe('Plan copied from Biology.')
      expect(body.data.modules.map((m: any) => [m.title, m.topics.map((t: any) => t.title)])).toEqual([['Numbers', ['Order of operations', 'Evaluating']], ['Equations', ['One-step', 'Two-step']]])
      expect(body.data.modules[0].topics[0].objectives.map((o: any) => o.text)).toEqual(['State the order'])
      // Nothing of the source's progress came along.
      expect(statusRows().filter((row) => row.course_id === COURSE)).toEqual([])
      expect(eventRows().filter((row) => row.course_id === COURSE)).toEqual([])
      const call = mocks.db.rpcCalls.find((c: any) => c.name === 'create_course_plan' && c.args.p_course_id === COURSE)
      expect(JSON.stringify(call.args.p_modules)).not.toMatch(/status|student|source|seed_key/)
      expect(call.args.p_copied_from).toBe(id(2, 2))
      // The source plan is untouched.
      expect(mocks.db.rows('plan_topics').filter((t: any) => t.course_id === COURSE_2)).toHaveLength(4)
    })

    it('copies new rows, not the source\'s ids', async () => {
      mocks.db = seed(sourceRows())
      await request(`/${COURSE}/plan/copy-from`, { method: 'POST', body: { source_course_id: COURSE_2 } })
      const copied = mocks.db.rows('plan_topics').filter((t: any) => t.course_id === COURSE)
      const original = mocks.db.rows('plan_topics').filter((t: any) => t.course_id === COURSE_2)
      expect(copied).toHaveLength(4)
      expect(copied.map((t: any) => t.id).some((tid: string) => original.some((o: any) => o.id === tid))).toBe(false)
    })

    it('lists what can be copied with module and topic counts, and previews through the plan route', async () => {
      mocks.db = seed(sourceRows())
      const { body } = await request(`/${COURSE}/plan/sources`)
      expect(body.data.find((row: any) => row.course_id === COURSE_2)).toMatchObject({ name: 'Biology', modules: 2, topics: 4, objectives: 1, is_sample: false, archived: false })
      expect((await request(`/${COURSE_2}/plan`)).body.data.plan.counts.topics).toBe(4)
    })

    it('lets an admin copy from the sample and from any course of the account, and a tutor only from their own', async () => {
      mocks.db = seed(sourceRows())
      const admin = (await request(`/${COURSE}/plan/sources`)).body.data.map((row: any) => row.course_id)
      expect(admin).toEqual([COURSE_2, SAMPLE])
      as('tutor', TUTOR)
      expect((await request(`/${COURSE}/plan/sources`)).body.data).toEqual([])
      const refused = await request(`/${COURSE}/plan/copy-from`, { method: 'POST', body: { source_course_id: COURSE_2 } })
      expect([refused.status, refused.body.code]).toEqual([404, 'SOURCE_NOT_FOUND'])
      const sample = await request(`/${COURSE}/plan/copy-from`, { method: 'POST', body: { source_course_id: SAMPLE } })
      expect(sample.status).toBe(404)
      expect(mocks.db.rows('course_plans').filter((p: any) => p.course_id === COURSE)).toHaveLength(0)
    })

    it('copies the sample\'s plan for an admin, without its fixture keys', async () => {
      const { status: code, body } = await request(`/${COURSE}/plan/copy-from`, { method: 'POST', body: { source_course_id: SAMPLE } })
      expect(code).toBe(201)
      expect(body.message).toBe('Plan copied from Algebra 1 Small Group.')
      expect(body.data.plan.counts).toEqual({ modules: 8, topics: 32, objectives: 96 })
      expect(mocks.db.rows('plan_topics').filter((t: any) => t.course_id === COURSE).every((t: any) => t.seed_key === null)).toBe(true)
      expect(statusRows()).toEqual([])
    })

    it('refuses a source in another account, an empty plan, a legacy subject and a missing id', async () => {
      mocks.db = seed({ ...sourceRows(), ...{ course_plans: [...sourceRows().course_plans, { id: id(2, 8), school_id: A, course_id: ARCHIVED, status: 'active', created_at: 'x' }] } })
      for (const source_course_id of [FOREIGN, LEGACY, ARCHIVED, id(1, 9)]) {
        const response = await request(`/${COURSE}/plan/copy-from`, { method: 'POST', body: { source_course_id } })
        expect([source_course_id, response.status]).toEqual([source_course_id, 404])
      }
      expect((await request(`/${COURSE}/plan/copy-from`, { method: 'POST', body: {} })).status).toBe(400)
      expect((await request(`/${COURSE}/plan/copy-from`, { method: 'POST', body: { source_course_id: 'x' } })).status).toBe(400)
    })

    it('does not copy onto a course that has a plan, or an archived one', async () => {
      mocks.db = seed({ ...sourceRows(), course_plans: [...sourceRows().course_plans, { id: id(2, 9), school_id: A, course_id: COURSE, status: 'active', created_at: 'x' }] })
      expect((await request(`/${COURSE}/plan/copy-from`, { method: 'POST', body: { source_course_id: COURSE_2 } })).body.code).toBe('PLAN_EXISTS')
      expect((await request(`/${ARCHIVED}/plan/copy-from`, { method: 'POST', body: { source_course_id: COURSE_2 } })).body.code).toBe('COURSE_ARCHIVED')
    })
  })

  describe('Use this plan', () => {
    it('turns a Draft into an Active plan', async () => {
      withPlan({ course_plans: [{ ...planRows().course_plans[0], status: 'draft' }] })
      const { status: code, body } = await request(`/${COURSE}/plan/use`, { method: 'POST' })
      expect(code).toBe(200)
      expect(body.data.plan.status).toBe('active')
      expect(mocks.db.rows('course_plans')[0]).toMatchObject({ status: 'active' })
      expect(mocks.db.rows('course_plans')[0].activated_at).toBeTruthy()
    })

    it('says it is only for a draft, and that a course without a plan has none to use', async () => {
      withPlan()
      expect((await request(`/${COURSE}/plan/use`, { method: 'POST' })).body.code).toBe('NOT_A_DRAFT')
      expect((await request(`/${COURSE_2}/plan/use`, { method: 'POST' })).body.code).toBe('PLAN_NOT_FOUND')
    })

    it('never lets a Draft take statuses or show as active', async () => {
      withPlan({ course_plans: [{ ...planRows().course_plans[0], status: 'draft' }] })
      expect((await request(`/${COURSE}/plan`)).body.data.can.set_status).toBe(false)
      const put = await request(`/${COURSE}/topics/${T1}/status`, { method: 'PUT', body: { student_id: ALEX, status: 'taught' } })
      expect([put.status, put.body.code]).toEqual([409, 'PLAN_NOT_ACTIVE'])
    })
  })
})

describe('editing the plan', () => {
  beforeEach(() => withPlan())

  it('adds a module at the end, then in the middle, and keeps places dense', async () => {
    const first = await request(`/${COURSE}/plan/modules`, { method: 'POST', body: { title: '  Inequalities ', description: 'Ranges' } })
    expect(first.status).toBe(201)
    expect(first.body.data).toMatchObject({ kind: 'module', title: 'Inequalities', description: 'Ranges', position: 3 })
    const second = await request(`/${COURSE}/plan/modules`, { method: 'POST', body: { title: 'Intro', position: 1 } })
    expect(second.body.data.position).toBe(1)
    expect(moduleOrder().map((m) => [m.title, m.position])).toEqual([['Intro', 1], ['Numbers', 2], ['Equations', 3], ['Inequalities', 4]])
  })

  it('adds topics under a module and objectives under a topic', async () => {
    const topic = await request(`/${COURSE}/plan/modules/${M2}/topics`, { method: 'POST', body: { title: 'Both sides' } })
    expect(topic.status).toBe(201)
    expect(topic.body.data).toMatchObject({ kind: 'topic', title: 'Both sides', module_id: M2, position: 3 })
    const objective = await request(`/${COURSE}/plan/topics/${topic.body.data.id}/objectives`, { method: 'POST', body: { text: 'Collect terms' } })
    expect(objective.body.data).toMatchObject({ kind: 'objective', text: 'Collect terms', position: 1 })
    expect(mocks.db.rows('plan_topics').find((t: any) => t.id === topic.body.data.id).course_id).toBe(COURSE)
  })

  it('refuses a parent that belongs to another course, or does not exist', async () => {
    mocks.db = seed({ ...planRows(), ...{ course_plans: [...planRows().course_plans, { id: id(2, 2), school_id: A, course_id: COURSE_2, status: 'active', created_at: 'x' }] } })
    mocks.db.rows('plan_modules').push({ id: id(3, 7), school_id: A, plan_id: id(2, 2), title: 'Biology module', description: null, position: 1 })
    expect((await request(`/${COURSE}/plan/modules/${id(3, 7)}/topics`, { method: 'POST', body: { title: 'X' } })).status).toBe(404)
    expect((await request(`/${COURSE}/plan/modules/${id(3, 99)}/topics`, { method: 'POST', body: { title: 'X' } })).status).toBe(404)
    expect((await request(`/${COURSE}/plan/topics/not-an-id/objectives`, { method: 'POST', body: { text: 'X' } })).status).toBe(404)
    expect(mocks.db.rows('plan_topics')).toHaveLength(4)
  })

  it('checks lengths and unknown fields before saving', async () => {
    for (const [path, body] of [
      [`/${COURSE}/plan/modules`, { title: '' }], [`/${COURSE}/plan/modules`, { title: 'x'.repeat(121) }], [`/${COURSE}/plan/modules`, { title: 'ok', description: 'x'.repeat(301) }],
      [`/${COURSE}/plan/modules`, { title: 'ok', position: 0 }], [`/${COURSE}/plan/modules`, { title: 'ok', plan_id: PLAN }],
      [`/${COURSE}/plan/modules/${M1}/topics`, { title: 'x'.repeat(161) }], [`/${COURSE}/plan/topics/${T1}/objectives`, { text: 'x'.repeat(301) }], [`/${COURSE}/plan/topics/${T1}/objectives`, { text: ' ' }],
    ] as Array<[string, unknown]>) {
      const response = await request(path, { method: 'POST', body })
      expect([path, JSON.stringify(body).slice(0, 40), response.status]).toEqual([path, JSON.stringify(body).slice(0, 40), 400])
    }
    expect(mocks.db.rpcCalls.filter((call: any) => call.name === 'plan_insert_nodes')).toHaveLength(0)
  })

  it('stops at the limits: 50 modules, 100 topics, 30 objectives', async () => {
    mocks.db = seed({ ...planRows(), plan_modules: Array.from({ length: 50 }, (_, i) => ({ id: id(3, 100 + i), school_id: A, plan_id: PLAN, title: `M${i}`, description: null, position: i + 1 })) })
    const modules = await request(`/${COURSE}/plan/modules`, { method: 'POST', body: { title: 'One too many' } })
    expect([modules.status, modules.body.code, modules.body.details]).toEqual([409, 'PLAN_LIMIT', { limit: 50 }])
    withPlan({ plan_objectives: Array.from({ length: 30 }, (_, i) => ({ id: id(5, 100 + i), school_id: A, topic_id: T1, text: `O${i}`, position: i + 1 })) })
    expect((await request(`/${COURSE}/plan/topics/${T1}/objectives`, { method: 'POST', body: { text: 'More' } })).body.code).toBe('PLAN_LIMIT')
  })

  it('renames a module, edits its one-line description and clears it', async () => {
    const renamed = await request(`/${COURSE}/plan/modules/${M1}`, { method: 'PATCH', body: { title: 'Numbers and expressions', description: 'Read and write them' } })
    expect(renamed.body.data).toMatchObject({ title: 'Numbers and expressions', description: 'Read and write them' })
    const cleared = await request(`/${COURSE}/plan/modules/${M1}`, { method: 'PATCH', body: { description: '' } })
    expect(cleared.body.data).toMatchObject({ title: 'Numbers and expressions', description: null })
    expect((await request(`/${COURSE}/plan/topics/${T1}`, { method: 'PATCH', body: { title: 'Order' } })).body.data.title).toBe('Order')
    expect((await request(`/${COURSE}/plan/objectives/${O1}`, { method: 'PATCH', body: { text: 'Say the order' } })).body.data.text).toBe('Say the order')
    expect((await request(`/${COURSE}/plan/modules/${M1}`, { method: 'PATCH', body: {} })).status).toBe(400)
    expect((await request(`/${COURSE}/plan/topics/${T1}`, { method: 'PATCH', body: { module_id: M2 } })).status).toBe(400)
  })

  it('cannot edit an item of another course through this one', async () => {
    mocks.db = seed({
      ...planRows(),
      course_plans: [...planRows().course_plans, { id: id(2, 2), school_id: A, course_id: COURSE_2, status: 'active', created_at: 'x' }],
      plan_modules: [...planRows().plan_modules, { id: id(3, 7), school_id: A, plan_id: id(2, 2), title: 'Biology', description: null, position: 1 }],
      plan_topics: [...planRows().plan_topics, { id: id(4, 7), school_id: A, module_id: id(3, 7), course_id: COURSE_2, title: 'Cells', position: 1, seed_key: null }],
      plan_objectives: [...planRows().plan_objectives, { id: id(5, 7), school_id: A, topic_id: id(4, 7), text: 'Name organelles', position: 1 }],
    })
    for (const [method, path, body] of [
      ['PATCH', `/${COURSE}/plan/modules/${id(3, 7)}`, { title: 'Hacked' }], ['PATCH', `/${COURSE}/plan/topics/${id(4, 7)}`, { title: 'Hacked' }], ['PATCH', `/${COURSE}/plan/objectives/${id(5, 7)}`, { text: 'Hacked' }],
      ['DELETE', `/${COURSE}/plan/modules/${id(3, 7)}`, undefined], ['DELETE', `/${COURSE}/plan/topics/${id(4, 7)}`, undefined], ['DELETE', `/${COURSE}/plan/objectives/${id(5, 7)}`, undefined],
      ['POST', `/${COURSE}/plan/modules/${id(3, 7)}/move`, { direction: 'down' }], ['GET', `/${COURSE}/plan/topics/${id(4, 7)}/dependencies`, undefined],
    ] as Array<[string, string, unknown]>) {
      expect([method, path, (await request(path, { method, body })).status]).toEqual([method, path, 404])
    }
    expect(mocks.db.rows('plan_modules').find((m: any) => m.id === id(3, 7)).title).toBe('Biology')
    expect(mocks.db.rows('plan_topics')).toHaveLength(5)
  })

  it('refuses edits on an archived course and on a course with no plan', async () => {
    mocks.db = seed({ ...planRows(ARCHIVED) })
    const archived = await request(`/${ARCHIVED}/plan/modules`, { method: 'POST', body: { title: 'X' } })
    expect([archived.status, archived.body.code]).toEqual([409, 'COURSE_ARCHIVED'])
    expect((await request(`/${ARCHIVED}/plan/modules/${M1}`, { method: 'DELETE' })).body.code).toBe('COURSE_ARCHIVED')
    mocks.db = seed()
    const none = await request(`/${COURSE}/plan/modules`, { method: 'POST', body: { title: 'X' } })
    expect([none.status, none.body.code]).toEqual([404, 'PLAN_NOT_FOUND'])
  })

  describe('reordering', () => {
    it('moves a module to a place and keeps places dense and unique', async () => {
      withPlan({ plan_modules: [...planRows().plan_modules, { id: id(3, 3), school_id: A, plan_id: PLAN, title: 'Third', description: null, position: 3 }, { id: id(3, 4), school_id: A, plan_id: PLAN, title: 'Fourth', description: null, position: 4 }] })
      const moved = await request(`/${COURSE}/plan/modules/${id(3, 4)}/move`, { method: 'POST', body: { position: 1 } })
      expect(moved.body.data).toEqual({ kind: 'module', id: id(3, 4), position: 1 })
      expect(moduleOrder().map((m) => [m.title, m.position])).toEqual([['Fourth', 1], ['Numbers', 2], ['Equations', 3], ['Third', 4]])
      expect(new Set(moduleOrder().map((m) => m.position)).size).toBe(4)
    })

    it('moves a topic up and down inside its module with Move up and Move down', async () => {
      const down = await request(`/${COURSE}/plan/topics/${T1}/move`, { method: 'POST', body: { direction: 'down' } })
      expect(down.body.data.position).toBe(2)
      expect((mocks.db.rows('plan_topics') as any[]).filter((t) => t.module_id === M1).sort((a, b) => a.position - b.position).map((t) => t.title)).toEqual(['Evaluating', 'Order of operations'])
      const up = await request(`/${COURSE}/plan/topics/${T1}/move`, { method: 'POST', body: { direction: 'up' } })
      expect(up.body.data.position).toBe(1)
      expect(mocks.db.rpcCalls.filter((call: any) => call.name === 'plan_move_item').map((call: any) => call.args.p_position)).toEqual([2, 1])
    })

    it('leaves the first item where it is when moved up, and the last when moved down', async () => {
      expect((await request(`/${COURSE}/plan/modules/${M1}/move`, { method: 'POST', body: { direction: 'up' } })).body.data.position).toBe(1)
      expect((await request(`/${COURSE}/plan/modules/${M2}/move`, { method: 'POST', body: { direction: 'down' } })).body.data.position).toBe(2)
      expect(moduleOrder().map((m) => m.title)).toEqual(['Numbers', 'Equations'])
    })

    it('moves objectives, and needs a place or a direction', async () => {
      expect((await request(`/${COURSE}/plan/objectives/${O1}/move`, { method: 'POST', body: { direction: 'down' } })).status).toBe(200)
      expect((await request(`/${COURSE}/plan/modules/${M1}/move`, { method: 'POST', body: {} })).status).toBe(400)
      expect((await request(`/${COURSE}/plan/modules/${M1}/move`, { method: 'POST', body: { position: 1, direction: 'up' } })).status).toBe(400)
      expect((await request(`/${COURSE}/plan/modules/${M1}/move`, { method: 'POST', body: { position: 0 } })).status).toBe(400)
    })
  })

  describe('removing, with a dependency summary and undo', () => {
    it('says what a topic with statuses takes with it, and names the students', async () => {
      withPlan({ topic_statuses: [status(T1, ALEX, 'taught'), status(T1, CASEY, 'knows_it'), status(T2, ALEX, 'next')] })
      const { body } = await request(`/${COURSE}/plan/topics/${T1}/dependencies`)
      expect(body.data).toEqual({ students: 2, topics_with_statuses: 1, lessons: 0, quiz_questions: 0, in_use: true, message: 'This topic has statuses for 2 students. Removing it removes those links.' })
      const module = await request(`/${COURSE}/plan/modules/${M1}/dependencies`)
      expect(module.body.data).toMatchObject({ students: 2, topics_with_statuses: 2, in_use: true })
      expect(module.body.data.message).toBe('This module has statuses for 2 students. Removing it removes those links.')
    })

    it('says nothing is used when no student has a status, and counts lessons and quiz questions as 0 in 4a', async () => {
      withPlan({ topic_statuses: [status(T1, ALEX, 'none')] })
      expect((await request(`/${COURSE}/plan/topics/${T1}/dependencies`)).body.data).toEqual({ students: 0, topics_with_statuses: 0, lessons: 0, quiz_questions: 0, in_use: false, message: null })
    })

    it('removes an unused topic at once and returns what is needed to undo it', async () => {
      const { status: code, body } = await request(`/${COURSE}/plan/topics/${T1}`, { method: 'DELETE' })
      expect(code).toBe(200)
      expect(body.data).toMatchObject({ removed: true, kind: 'topic', id: T1 })
      expect(body.data.undo).toEqual({ kind: 'topic', parent_id: M1, position: 1, nodes: [{ title: 'Order of operations', objectives: ['State the order'] }] })
      expect(mocks.db.rows('plan_topics').map((t: any) => t.id)).not.toContain(T1)
      expect(mocks.db.rows('plan_objectives')).toHaveLength(0)
      // The topic after it moved up.
      expect(mocks.db.rows('plan_topics').find((t: any) => t.id === T2).position).toBe(1)
    })

    it('puts it back at its place with new rows when the tutor presses Undo', async () => {
      const removed = await request(`/${COURSE}/plan/topics/${T1}`, { method: 'DELETE' })
      const restored = await request(`/${COURSE}/plan/restore`, { method: 'POST', body: removed.body.data.undo })
      expect(restored.status).toBe(201)
      expect(restored.body.data.ids).toHaveLength(1)
      const topics = (mocks.db.rows('plan_topics') as any[]).filter((t) => t.module_id === M1).sort((a, b) => a.position - b.position)
      expect(topics.map((t) => [t.title, t.position])).toEqual([['Order of operations', 1], ['Evaluating', 2]])
      expect(topics[0].id).not.toBe(T1)
      expect(mocks.db.rows('plan_objectives').map((o: any) => o.text)).toEqual(['State the order'])
    })

    it('undoes the removal of a whole module with its topics and objectives', async () => {
      const removed = await request(`/${COURSE}/plan/modules/${M1}`, { method: 'DELETE' })
      expect(removed.body.data.undo.nodes[0]).toMatchObject({ title: 'Numbers', description: 'Expressions' })
      expect(moduleOrder().map((m) => m.title)).toEqual(['Equations'])
      await request(`/${COURSE}/plan/restore`, { method: 'POST', body: removed.body.data.undo })
      expect(moduleOrder().map((m) => [m.title, m.position])).toEqual([['Numbers', 1], ['Equations', 2]])
      expect(mocks.db.rows('plan_topics').filter((t: any) => t.course_id === COURSE)).toHaveLength(4)
      expect(mocks.db.rows('plan_objectives')).toHaveLength(1)
    })

    it('asks first when students have statuses, and removes only with ?confirm=true, with no undo', async () => {
      withPlan({ topic_statuses: [status(T1, ALEX, 'taught'), status(T1, CASEY, 'knows_it')] })
      const refused = await request(`/${COURSE}/plan/topics/${T1}`, { method: 'DELETE' })
      expect([refused.status, refused.body.code]).toEqual([409, 'PLAN_ITEM_IN_USE'])
      expect(refused.body.error).toBe('This topic has statuses for 2 students. Removing it removes those links.')
      expect(refused.body.details).toMatchObject({ students: 2, in_use: true })
      expect(mocks.db.rows('plan_topics').map((t: any) => t.id)).toContain(T1)
      const confirmed = await request(`/${COURSE}/plan/topics/${T1}?confirm=true`, { method: 'DELETE' })
      expect(confirmed.status).toBe(200)
      expect(confirmed.body.data.undo).toBeNull()
      expect(mocks.db.rows('plan_topics').map((t: any) => t.id)).not.toContain(T1)
      expect(statusRows().filter((row) => row.topic_id === T1)).toEqual([])
    })

    it('treats ?confirm=false and any other value as not confirmed', async () => {
      withPlan({ topic_statuses: [status(T1, ALEX, 'taught')] })
      expect((await request(`/${COURSE}/plan/topics/${T1}?confirm=1`, { method: 'DELETE' })).status).toBe(409)
      expect((await request(`/${COURSE}/plan/topics/${T1}?confirm=false`, { method: 'DELETE' })).status).toBe(409)
    })

    it('keeps the history of a removed topic', async () => {
      withPlan({
        topic_statuses: [status(T1, ALEX, 'taught')],
        topic_status_events: [{ id: id(7, 1), school_id: A, course_id: COURSE, topic_id: T1, topic_title: 'Order of operations', student_id: ALEX, event_type: 'changed', old_status: 'none', new_status: 'taught', source: 'by_hand', changed_at: day(1) }],
      })
      await request(`/${COURSE}/plan/topics/${T1}?confirm=true`, { method: 'DELETE' })
      expect(eventRows()).toHaveLength(1)
    })

    it('removes an objective at once with an undo, and closes the gap in the module', async () => {
      const objective = await request(`/${COURSE}/plan/objectives/${O1}`, { method: 'DELETE' })
      expect(objective.body.data.undo).toEqual({ kind: 'objective', parent_id: T1, position: 1, nodes: ['State the order'] })
      const gap = await request(`/${COURSE}/plan/modules/${M1}`, { method: 'DELETE' })
      expect(gap.status).toBe(200)
      expect(moduleOrder().map((m) => [m.title, m.position])).toEqual([['Equations', 1]])
    })

    it('has no dependency summary for an objective, and refuses an undo that points somewhere else', async () => {
      expect((await request(`/${COURSE}/plan/objectives/${O1}/dependencies`)).status).toBe(404)
      const body = { kind: 'topic', parent_id: id(3, 99), position: 1, nodes: [{ title: 'X', objectives: [] }] }
      expect((await request(`/${COURSE}/plan/restore`, { method: 'POST', body })).status).toBe(404)
      expect((await request(`/${COURSE}/plan/restore`, { method: 'POST', body: { ...body, parent_id: M1, nodes: [] } })).status).toBe(400)
      expect((await request(`/${COURSE}/plan/restore`, { method: 'POST', body: { ...body, parent_id: M1, nodes: [{ title: 'X', objectives: [], plan_id: 'x' }] } })).status).toBe(400)
      expect((await request(`/${COURSE}/plan/restore`, { method: 'POST', body: { kind: 'module', parent_id: M1, position: 1, nodes: [{ title: 'X', topics: [] }] } })).status).toBe(404)
      expect(mocks.db.rows('plan_topics')).toHaveLength(4)
    })

    it('answers 404 for an item that does not exist', async () => {
      expect((await request(`/${COURSE}/plan/topics/${id(4, 99)}`, { method: 'DELETE' })).status).toBe(404)
      expect((await request(`/${COURSE}/plan/modules/nonsense`, { method: 'DELETE' })).status).toBe(404)
    })
  })
})

describe('setting a status by hand', () => {
  beforeEach(() => withPlan())
  const put = (topic: string, body: unknown) => request(`/${COURSE}/topics/${topic}/status`, { method: 'PUT', body })

  it('saves one student\'s status with who set it, the source "by hand" and the Why line, and keeps the history', async () => {
    as('tutor', TUTOR)
    const { status: code, body } = await put(T1, { student_id: ALEX, status: 'needs_work', why: '  Mixed up the order  ' })
    expect(code).toBe(200)
    expect(body.data.changed).toBe(1)
    expect(statusRows()).toEqual([expect.objectContaining({ topic_id: T1, student_id: ALEX, school_id: A, course_id: COURSE, status: 'needs_work', source: 'by_hand', why: 'Mixed up the order', changed_by: TUTOR })])
    expect(eventRows()).toEqual([expect.objectContaining({ topic_title: 'Order of operations', student_id: ALEX, old_status: 'none', new_status: 'needs_work', source: 'by_hand', why: 'Mixed up the order', changed_by: TUTOR })])
    expect(body.data.statuses).toEqual([expect.objectContaining({ student_id: ALEX, status: 'needs_work', last_change: expect.objectContaining({ source: 'by_hand', source_label: 'set by hand', why: 'Mixed up the order' }) })])
  })

  it('changes one student without touching the other', async () => {
    await put(T1, { student_id: ALEX, status: 'taught' })
    await put(T1, { student_id: CASEY, status: 'knows_it' })
    await put(T1, { student_id: ALEX, status: 'knows_it' })
    expect(statusRows().map((row) => [row.student_id, row.status]).sort()).toEqual([[ALEX, 'knows_it'], [CASEY, 'knows_it']].sort())
    expect(eventRows().filter((row) => row.student_id === ALEX).map((row) => [row.old_status, row.new_status])).toEqual([['none', 'taught'], ['taught', 'knows_it']])
  })

  it('sets Everyone for every student on the course, and none for the one who has not accepted', async () => {
    const { body } = await put(T2, { student_id: 'everyone', status: 'taught' })
    expect(body.data.changed).toBe(2)
    expect(statusRows().map((row) => row.student_id).sort()).toEqual([ALEX, CASEY].sort())
  })

  it('can clear a status by hand, and a second clear changes nothing', async () => {
    await put(T1, { student_id: ALEX, status: 'taught' })
    expect((await put(T1, { student_id: ALEX, status: 'none' })).body.data.changed).toBe(1)
    expect(statusRows()).toEqual([expect.objectContaining({ status: 'none', source: 'by_hand' })])
    expect((await put(T1, { student_id: ALEX, status: 'none' })).body.data.changed).toBe(0)
    expect(eventRows()).toHaveLength(2)
  })

  it('says the same status again is not a change and writes no history, but keeps a new Why line', async () => {
    await put(T1, { student_id: ALEX, status: 'taught' })
    expect((await put(T1, { student_id: ALEX, status: 'taught' })).body.data.changed).toBe(0)
    expect(eventRows()).toHaveLength(1)
    expect((await put(T1, { student_id: ALEX, status: 'taught', why: 'Checked again' })).body.data.changed).toBe(1)
    expect(eventRows()).toHaveLength(2)
  })

  it('refuses a status that is not one of the five, a Why line over 200 characters and extra fields', async () => {
    expect((await put(T1, { student_id: ALEX, status: 'learned' })).status).toBe(400)
    expect((await put(T1, { student_id: ALEX, status: 'taught', why: 'x'.repeat(201) })).status).toBe(400)
    expect((await put(T1, { student_id: ALEX, status: 'taught', source: 'quiz' })).status).toBe(400)
    expect((await put(T1, { status: 'taught' })).status).toBe(400)
    expect((await put(T1, { student_id: ALEX, status: 'taught', why: 'x'.repeat(200) })).status).toBe(200)
    expect(statusRows()).toHaveLength(1)
  })

  it('refuses a student who is not on the course, who has not accepted, or who belongs to another account', async () => {
    for (const student of [SOLO, WAITING, OUTSIDER]) expect([student, (await put(T1, { student_id: student, status: 'taught' })).status]).toEqual([student, 400])
    expect(statusRows()).toHaveLength(0)
  })

  it('answers 404 for a topic that is in another course, or does not exist', async () => {
    mocks.db = seed({ ...planRows(COURSE_2, id(2, 2)), ...{} })
    mocks.db.rows('course_plans').push(...planRows().course_plans.map((p: any) => ({ ...p, id: PLAN, course_id: COURSE })))
    expect((await put(T1, { student_id: ALEX, status: 'taught' })).status).toBe(404)
    expect((await put('nonsense', { student_id: ALEX, status: 'taught' })).status).toBe(404)
    expect(statusRows()).toHaveLength(0)
  })

  it('does not change a status on an archived course', async () => {
    mocks.db = seed({ ...planRows(ARCHIVED) })
    const response = await request(`/${ARCHIVED}/topics/${T1}/status`, { method: 'PUT', body: { student_id: ALEX, status: 'taught' } })
    expect([response.status, response.body.code]).toEqual([409, 'COURSE_ARCHIVED'])
  })

  it('says there is no plan when the course has none', async () => {
    mocks.db = seed()
    expect((await put(T1, { student_id: ALEX, status: 'taught' })).body.code).toBe('PLAN_NOT_FOUND')
  })

  it('answers with a safe message when the database fails', async () => {
    mocks.db.rpcHandlers.apply_topic_status_changes = () => ({ error: { code: 'XX000', message: 'relation secret_table missing' } })
    const response = await put(T1, { student_id: ALEX, status: 'taught' })
    expect(response.status).toBe(503)
    expect(JSON.stringify(response.body)).not.toContain('secret_table')
  })
})

describe('the Next strip', () => {
  beforeEach(() => withPlan())
  const strip = async (view = ALEX) => ((await request(`/${COURSE}/plan?student_id=${view}`)).body.data.next as any[]).map((item) => item.title)

  it('adds topics in order, and shows them in the plan', async () => {
    for (const topic of [T3, T1, T4]) expect((await request(`/${COURSE}/next`, { method: 'POST', body: { student_id: ALEX, topic_id: topic } })).status).toBe(200)
    expect(await strip()).toEqual(['One-step', 'Order of operations', 'Two-step'])
    expect(statusRows().map((row) => [row.topic_id, row.status, row.next_position])).toEqual([[T3, 'next', 1], [T1, 'next', 2], [T4, 'next', 3]])
    expect(eventRows().every((row) => row.new_status === 'next' && row.source === 'by_hand')).toBe(true)
  })

  it('holds at most five topics', async () => {
    mocks.db = seed({ ...planRows(), plan_topics: [...planRows().plan_topics, { id: id(4, 5), school_id: A, module_id: M2, course_id: COURSE, title: 'Five', position: 3, seed_key: null }, { id: id(4, 6), school_id: A, module_id: M2, course_id: COURSE, title: 'Six', position: 4, seed_key: null }] })
    for (const topic of [T1, T2, T3, T4, id(4, 5)]) await request(`/${COURSE}/next`, { method: 'POST', body: { student_id: ALEX, topic_id: topic } })
    const sixth = await request(`/${COURSE}/next`, { method: 'POST', body: { student_id: ALEX, topic_id: id(4, 6) } })
    expect([sixth.status, sixth.body.code, sixth.body.details]).toEqual([409, 'NEXT_FULL', { limit: 5 }])
    expect(statusRows()).toHaveLength(5)
    // Another student's strip is separate.
    expect((await request(`/${COURSE}/next`, { method: 'POST', body: { student_id: CASEY, topic_id: id(4, 6) } })).status).toBe(200)
  })

  it('takes a topic off Next: it goes back to no status and the places close up', async () => {
    for (const topic of [T1, T2, T3]) await request(`/${COURSE}/next`, { method: 'POST', body: { student_id: ALEX, topic_id: topic } })
    const removed = await request(`/${COURSE}/next/${T2}?student_id=${ALEX}`, { method: 'DELETE' })
    expect(removed.status).toBe(200)
    expect(await strip()).toEqual(['Order of operations', 'One-step'])
    expect(statusRows().find((row) => row.topic_id === T2)).toMatchObject({ status: 'none', source: 'by_hand', next_position: null })
    expect(statusRows().filter((row) => row.status === 'next').map((row) => row.next_position).sort()).toEqual([1, 2])
    expect(eventRows().at(-1)).toMatchObject({ topic_id: T2, old_status: 'next', new_status: 'none' })
  })

  it('says a topic that is not in Next cannot be taken off it', async () => {
    const response = await request(`/${COURSE}/next/${T1}?student_id=${ALEX}`, { method: 'DELETE' })
    expect([response.status, response.body.code]).toEqual([409, 'NOT_NEXT'])
    expect((await request(`/${COURSE}/next/${T1}`, { method: 'DELETE' })).status).toBe(400)
    expect(statusRows()).toHaveLength(0)
  })

  it('reorders the strip: the chosen topics first, the rest after', async () => {
    for (const topic of [T1, T2, T3]) await request(`/${COURSE}/next`, { method: 'POST', body: { student_id: ALEX, topic_id: topic } })
    expect((await request(`/${COURSE}/next/order`, { method: 'PUT', body: { student_id: ALEX, topic_ids: [T3] } })).status).toBe(200)
    expect(await strip()).toEqual(['One-step', 'Order of operations', 'Evaluating'])
    expect((await request(`/${COURSE}/next/order`, { method: 'PUT', body: { student_id: ALEX, topic_ids: [T2, T3, T1] } })).status).toBe(200)
    expect(await strip()).toEqual(['Evaluating', 'One-step', 'Order of operations'])
  })

  it('refuses to order a topic that is not Next, more than five, or a student who is not on the course', async () => {
    await request(`/${COURSE}/next`, { method: 'POST', body: { student_id: ALEX, topic_id: T1 } })
    expect((await request(`/${COURSE}/next/order`, { method: 'PUT', body: { student_id: ALEX, topic_ids: [T2] } })).body.code).toBe('NOT_NEXT')
    expect((await request(`/${COURSE}/next/order`, { method: 'PUT', body: { student_id: ALEX, topic_ids: [T1, T2, T3, T4, O1, id(4, 7)] } })).status).toBe(400)
    expect((await request(`/${COURSE}/next/order`, { method: 'PUT', body: { student_id: SOLO, topic_ids: [T1] } })).status).toBe(400)
    expect((await request(`/${COURSE}/next/order`, { method: 'PUT', body: { student_id: ALEX, topic_ids: [] } })).status).toBe(400)
  })

  it('leaves Next when the topic is taught: a status change removes it from the strip', async () => {
    await request(`/${COURSE}/next`, { method: 'POST', body: { student_id: ALEX, topic_id: T1 } })
    await request(`/${COURSE}/next`, { method: 'POST', body: { student_id: ALEX, topic_id: T2 } })
    await request(`/${COURSE}/topics/${T1}/status`, { method: 'PUT', body: { student_id: ALEX, status: 'taught' } })
    expect(await strip()).toEqual(['Evaluating'])
    expect(statusRows().find((row) => row.topic_id === T2).next_position).toBe(1)
  })

  it('shows Everyone the topics that are Next for every student, and says when they differ', async () => {
    await request(`/${COURSE}/next`, { method: 'POST', body: { student_id: 'everyone', topic_id: T3 } })
    await request(`/${COURSE}/next`, { method: 'POST', body: { student_id: ALEX, topic_id: T4 } })
    const everyone = (await request(`/${COURSE}/plan`)).body.data
    expect(everyone.next.map((n: any) => n.title)).toEqual(['One-step'])
    expect(everyone.next_differs).toBe(true)
  })
})

describe('history of a topic', () => {
  it('lists changes newest first with who made them, the source and the Why line', async () => {
    withPlan()
    as('tutor', TUTOR)
    await request(`/${COURSE}/topics/${T1}/status`, { method: 'PUT', body: { student_id: ALEX, status: 'needs_work', why: 'Slow with brackets' } })
    await request(`/${COURSE}/topics/${T1}/status`, { method: 'PUT', body: { student_id: ALEX, status: 'taught' } })
    mocks.db.rows('topic_status_events')[0].changed_at = day(2)
    const { status: code, body } = await request(`/${COURSE}/topics/${T1}/history?student_id=${ALEX}`)
    expect(code).toBe(200)
    expect(body.data.map((event: any) => [event.old_status, event.new_status])).toEqual([['needs_work', 'taught'], ['none', 'needs_work']])
    expect(body.data[1]).toMatchObject({ student_id: ALEX, source: 'by_hand', source_label: 'set by hand', why: 'Slow with brackets', event_type: 'changed', changed_by: { id: TUTOR, first_name: 'Tess' } })
  })

  it('filters by student and keeps another course\'s history out', async () => {
    withPlan({
      topic_status_events: [
        { id: id(7, 1), school_id: A, course_id: COURSE, topic_id: T1, topic_title: 'x', student_id: ALEX, event_type: 'changed', old_status: 'none', new_status: 'taught', source: 'quiz', changed_by: null, changed_at: day(2), why: null },
        { id: id(7, 2), school_id: A, course_id: COURSE, topic_id: T1, topic_title: 'x', student_id: CASEY, event_type: 'changed', old_status: 'none', new_status: 'knows_it', source: 'starting_check', changed_by: null, changed_at: day(1), why: null },
        { id: id(7, 3), school_id: A, course_id: COURSE_2, topic_id: T1, topic_title: 'x', student_id: ALEX, event_type: 'changed', old_status: 'none', new_status: 'needs_work', source: 'quiz', changed_by: null, changed_at: day(1), why: null },
        { id: id(7, 4), school_id: OTHER, course_id: COURSE, topic_id: T1, topic_title: 'x', student_id: ALEX, event_type: 'changed', old_status: 'none', new_status: 'needs_work', source: 'quiz', changed_by: null, changed_at: day(1), why: null },
      ],
    })
    expect((await request(`/${COURSE}/topics/${T1}/history`)).body.data.map((e: any) => e.id)).toEqual([id(7, 2), id(7, 1)])
    expect((await request(`/${COURSE}/topics/${T1}/history?student_id=${ALEX}`)).body.data.map((e: any) => e.id)).toEqual([id(7, 1)])
    expect((await request(`/${COURSE}/topics/${T1}/history`)).body.data[0]).toMatchObject({ source_label: 'from the starting check', changed_by: null })
  })

  it('has no stored history for the sample, and 404 for a topic of another course', async () => {
    expect((await request(`/${SAMPLE}/topics/${T1}/history`)).body.data).toEqual([])
    withPlan()
    expect((await request(`/${COURSE}/topics/${id(4, 99)}/history`)).status).toBe(404)
  })
})

describe('Review changes (CRS-08)', () => {
  const proposal = (pid: string, topic: string, student: string, proposed: string, over: Record<string, unknown> = {}) => ({
    id: pid, school_id: A, course_id: COURSE, topic_id: topic, student_id: student, proposed_status: proposed, source: 'quiz', source_id: null,
    state: 'pending', decided_by: null, decided_at: null, created_at: day(1), ...over,
  })
  const P1 = id(6, 1)
  const P2 = id(6, 2)
  const P3 = id(6, 3)
  const P4 = id(6, 4)
  const list = async () => (await request(`/${COURSE}/proposals`)).body
  const stateOf = (pid: string) => mocks.db.rows('topic_status_proposals').find((row: any) => row.id === pid).state

  it('lists waiting changes with the current and proposed status, the source and the module', async () => {
    withPlan({
      topic_statuses: [status(T1, ALEX, 'needs_work', { source: 'starting_check' })],
      topic_status_proposals: [proposal(P1, T1, ALEX, 'knows_it', { source: 'homework' }), proposal(P2, T2, CASEY, 'taught', { source: 'lesson_summary' })],
    })
    const body = await list()
    expect(body.pending_count).toBe(2)
    expect(body.data.find((row: any) => row.id === P1)).toMatchObject({
      topic_title: 'Order of operations', module_title: 'Numbers', student: { first_name: 'Alex', last_name: 'Thompson' }, current_status: 'needs_work', proposed_status: 'knows_it',
      source: 'homework', source_label: 'from homework', replaces_hand_choice: false, superseded: false,
    })
    expect(body.data.find((row: any) => row.id === P2)).toMatchObject({ current_status: 'none', proposed_status: 'taught', source_label: 'from a lesson summary' })
  })

  it('marks a row that would replace a choice the tutor made by hand, with its date', async () => {
    withPlan({
      topic_statuses: [status(T1, ALEX, 'needs_work', { changed_at: '2026-12-03T09:00:00.000Z' }), status(T2, ALEX, 'taught', { source: 'lesson_summary' })],
      topic_status_proposals: [proposal(P1, T1, ALEX, 'knows_it'), proposal(P2, T2, ALEX, 'knows_it')],
    })
    const body = await list()
    expect(body.data.find((row: any) => row.id === P1)).toMatchObject({ replaces_hand_choice: true, replaces_since: '2026-12-03T09:00:00.000Z' })
    expect(body.data.find((row: any) => row.id === P2)).toMatchObject({ replaces_hand_choice: false, replaces_since: null })
  })

  it('shows two proposals for one topic and student as one row, the newer, with the older under it as superseded', async () => {
    withPlan({ topic_status_proposals: [proposal(P1, T1, ALEX, 'taught', { created_at: day(3), source: 'lesson_summary' }), proposal(P2, T1, ALEX, 'knows_it', { created_at: day(1) })] })
    const body = await list()
    expect(body.data.map((row: any) => [row.id, row.superseded, row.superseded_by])).toEqual([[P2, false, null], [P1, true, P2]])
    expect(body.pending_count).toBe(1)
  })

  it('drops proposals older than 30 days and writes Not reviewed in the history', async () => {
    withPlan({ topic_status_proposals: [proposal(P1, T1, ALEX, 'taught', { created_at: day(31) }), proposal(P2, T2, ALEX, 'taught', { created_at: day(29) })] })
    const body = await list()
    expect(body.data.map((row: any) => row.id)).toEqual([P2])
    expect(stateOf(P1)).toBe('expired')
    expect(stateOf(P2)).toBe('pending')
    expect(eventRows()).toEqual([expect.objectContaining({ event_type: 'not_reviewed', topic_id: T1, student_id: ALEX, new_status: 'none' })])
  })

  it('leaves out a student who was absent from the lesson when attendance was recorded', async () => {
    withPlan({
      topic_status_proposals: [proposal(P1, T1, ALEX, 'taught', { source: 'lesson_summary', source_id: id(8, 1) }), proposal(P2, T1, CASEY, 'taught', { source: 'lesson_summary', source_id: id(8, 1) }), proposal(P3, T2, CASEY, 'taught', { source: 'lesson_summary', source_id: id(8, 2) })],
      lesson_presence: [{ school_id: A, lesson_id: id(8, 1), person_id: ALEX, role: 'student' }],
    })
    const body = await list()
    expect(body.data.map((row: any) => row.id).sort()).toEqual([P1, P3].sort())
  })

  it('never lists another account\'s or another course\'s proposals', async () => {
    withPlan({ topic_status_proposals: [proposal(P1, T1, ALEX, 'taught'), proposal(P2, T1, ALEX, 'taught', { school_id: OTHER }), proposal(P3, T1, ALEX, 'taught', { course_id: COURSE_2 })] })
    expect((await list()).data.map((row: any) => row.id)).toEqual([P1])
  })

  it('is empty for a course with no plan', async () => {
    expect(await list()).toEqual({ data: [], pending_count: 0 })
  })

  describe('accept', () => {
    it('writes the statuses and their history from the proposal, answers "Course plan updated", and closes the rows', async () => {
      withPlan({ topic_status_proposals: [proposal(P1, T1, ALEX, 'knows_it', { source: 'homework', source_id: id(9, 1) }), proposal(P2, T2, CASEY, 'taught')] })
      as('tutor', TUTOR)
      const { status: code, body } = await request(`/${COURSE}/proposals/accept`, { method: 'POST', body: { ids: [P1, P2] } })
      expect(code).toBe(200)
      expect(body.message).toBe('Course plan updated')
      expect(body.data).toEqual({ accepted: 2, skipped: [] })
      expect(statusRows().map((row) => [row.topic_id, row.student_id, row.status, row.source, row.source_id, row.changed_by])).toEqual([
        [T1, ALEX, 'knows_it', 'homework', id(9, 1), TUTOR], [T2, CASEY, 'taught', 'quiz', null, TUTOR],
      ])
      expect(eventRows().map((row) => [row.topic_title, row.old_status, row.new_status, row.source, row.changed_by])).toEqual([
        ['Order of operations', 'none', 'knows_it', 'homework', TUTOR], ['Evaluating', 'none', 'taught', 'quiz', TUTOR],
      ])
      expect([stateOf(P1), stateOf(P2)]).toEqual(['accepted', 'accepted'])
      expect(mocks.db.rows('topic_status_proposals')[0]).toMatchObject({ decided_by: TUTOR })
    })

    it('changes only the rows that are ticked', async () => {
      withPlan({ topic_status_proposals: [proposal(P1, T1, ALEX, 'taught'), proposal(P2, T2, CASEY, 'taught')] })
      await request(`/${COURSE}/proposals/accept`, { method: 'POST', body: { ids: [P2] } })
      expect(statusRows().map((row) => row.topic_id)).toEqual([T2])
      expect([stateOf(P1), stateOf(P2)]).toEqual(['pending', 'accepted'])
    })

    it('makes one status from two proposals for the same topic and student: the newest, with the older withdrawn', async () => {
      withPlan({ topic_status_proposals: [proposal(P1, T1, ALEX, 'taught', { created_at: day(3), source: 'lesson_summary' }), proposal(P2, T1, ALEX, 'knows_it', { created_at: day(1) })] })
      const { body } = await request(`/${COURSE}/proposals/accept`, { method: 'POST', body: { ids: [P1, P2] } })
      expect(body.data).toEqual({ accepted: 1, skipped: [] })
      expect(statusRows()).toEqual([expect.objectContaining({ topic_id: T1, student_id: ALEX, status: 'knows_it', source: 'quiz' })])
      expect(eventRows()).toHaveLength(1)
      expect([stateOf(P1), stateOf(P2)]).toEqual(['withdrawn', 'accepted'])
    })

    it('lets a newer confirmed change win over an older one that was accepted before', async () => {
      withPlan({ topic_status_proposals: [proposal(P1, T1, ALEX, 'taught', { created_at: day(5), source: 'lesson_summary' })] })
      await request(`/${COURSE}/proposals/accept`, { method: 'POST', body: { ids: [P1] } })
      mocks.db.rows('topic_status_proposals').push(proposal(P2, T1, ALEX, 'needs_work', { created_at: day(1), source: 'homework' }))
      await request(`/${COURSE}/proposals/accept`, { method: 'POST', body: { ids: [P2] } })
      expect(statusRows()).toEqual([expect.objectContaining({ status: 'needs_work', source: 'homework' })])
      expect(eventRows().map((row) => [row.old_status, row.new_status])).toEqual([['none', 'taught'], ['taught', 'needs_work']])
    })

    it('replaces a hand choice only because the tutor saw and accepted it, and then the status is no longer "by hand"', async () => {
      withPlan({ topic_statuses: [status(T1, ALEX, 'needs_work', { changed_at: '2026-12-03T09:00:00.000Z' })], topic_status_proposals: [proposal(P1, T1, ALEX, 'knows_it')] })
      expect((await list()).data[0].replaces_hand_choice).toBe(true)
      await request(`/${COURSE}/proposals/accept`, { method: 'POST', body: { ids: [P1] } })
      expect(statusRows()[0]).toMatchObject({ status: 'knows_it', source: 'quiz' })
      expect(eventRows()[0]).toMatchObject({ old_status: 'needs_work', new_status: 'knows_it', source: 'quiz' })
    })

    it('a hand change made afterwards wins and is flagged on the next proposal', async () => {
      withPlan({ topic_status_proposals: [proposal(P1, T1, ALEX, 'knows_it')] })
      await request(`/${COURSE}/proposals/accept`, { method: 'POST', body: { ids: [P1] } })
      await request(`/${COURSE}/topics/${T1}/status`, { method: 'PUT', body: { student_id: ALEX, status: 'needs_work' } })
      mocks.db.rows('topic_status_proposals').push(proposal(P2, T1, ALEX, 'taught', { source: 'lesson_summary' }))
      expect(statusRows()[0]).toMatchObject({ status: 'needs_work', source: 'by_hand' })
      expect((await list()).data[0]).toMatchObject({ id: P2, replaces_hand_choice: true })
    })

    it('never changes a student who was absent, and reports it', async () => {
      withPlan({
        topic_status_proposals: [proposal(P1, T1, ALEX, 'taught', { source: 'lesson_summary', source_id: id(8, 1) }), proposal(P2, T1, CASEY, 'taught', { source: 'lesson_summary', source_id: id(8, 1) })],
        lesson_presence: [{ school_id: A, lesson_id: id(8, 1), person_id: ALEX, role: 'student' }],
      })
      const { body } = await request(`/${COURSE}/proposals/accept`, { method: 'POST', body: { ids: [P1, P2] } })
      expect(body.data).toEqual({ accepted: 1, skipped: [{ id: P2, reason: 'absent' }] })
      expect(statusRows().map((row) => row.student_id)).toEqual([ALEX])
      expect(stateOf(P2)).toBe('pending')
    })

    it('skips a proposal that is not waiting, belongs to another account or another course, or is unknown', async () => {
      withPlan({ topic_status_proposals: [proposal(P1, T1, ALEX, 'taught', { state: 'dismissed', decided_at: day(1) }), proposal(P2, T1, ALEX, 'taught', { school_id: OTHER }), proposal(P3, T1, ALEX, 'taught', { course_id: COURSE_2 })] })
      const { body } = await request(`/${COURSE}/proposals/accept`, { method: 'POST', body: { ids: [P1, P2, P3, P4] } })
      expect(body.data.accepted).toBe(0)
      expect(body.data.skipped.map((row: any) => row.reason)).toEqual(['not_pending', 'not_pending', 'not_pending', 'not_pending'])
      expect(statusRows()).toHaveLength(0)
      expect(stateOf(P2)).toBe('pending')
      expect(stateOf(P3)).toBe('pending')
    })

    it('does not accept an expired proposal', async () => {
      withPlan({ topic_status_proposals: [proposal(P1, T1, ALEX, 'taught', { created_at: day(45) })] })
      const { body } = await request(`/${COURSE}/proposals/accept`, { method: 'POST', body: { ids: [P1] } })
      expect(body.data).toEqual({ accepted: 0, skipped: [{ id: P1, reason: 'not_pending' }] })
      expect(statusRows()).toHaveLength(0)
    })

    it('needs at least one id, only UUIDs, and no extra fields', async () => {
      withPlan()
      for (const body of [{}, { ids: [] }, { ids: ['x'] }, { ids: [P1], extra: 1 }]) expect((await request(`/${COURSE}/proposals/accept`, { method: 'POST', body })).status).toBe(400)
    })

    it('does not accept on an archived course', async () => {
      mocks.db = seed({ ...planRows(ARCHIVED) })
      const response = await request(`/${ARCHIVED}/proposals/accept`, { method: 'POST', body: { ids: [P1] } })
      expect([response.status, response.body.code]).toEqual([409, 'COURSE_ARCHIVED'])
    })
  })

  describe('dismiss', () => {
    it('closes the rows without changing any status, and closes the superseded older one with its newest', async () => {
      withPlan({ topic_status_proposals: [proposal(P1, T1, ALEX, 'taught', { created_at: day(3) }), proposal(P2, T1, ALEX, 'knows_it'), proposal(P3, T2, CASEY, 'taught')] })
      as('tutor', TUTOR)
      const { status: code, body } = await request(`/${COURSE}/proposals/dismiss`, { method: 'POST', body: { ids: [P2] } })
      expect(code).toBe(200)
      expect(body.data).toEqual({ dismissed: 2 })
      expect([stateOf(P1), stateOf(P2), stateOf(P3)]).toEqual(['dismissed', 'dismissed', 'pending'])
      expect(mocks.db.rows('topic_status_proposals').find((row: any) => row.id === P2)).toMatchObject({ decided_by: TUTOR })
      expect(statusRows()).toHaveLength(0)
      expect(eventRows()).toHaveLength(0)
    })

    it('cannot dismiss another account\'s proposal', async () => {
      withPlan({ topic_status_proposals: [proposal(P1, T1, ALEX, 'taught', { school_id: OTHER })] })
      expect((await request(`/${COURSE}/proposals/dismiss`, { method: 'POST', body: { ids: [P1] } })).body.data).toEqual({ dismissed: 0 })
      expect(stateOf(P1)).toBe('pending')
    })

    it('has no call for "Not now": the sheet just closes and the rows wait', async () => {
      withPlan({ topic_status_proposals: [proposal(P1, T1, ALEX, 'taught')] })
      await list()
      expect(stateOf(P1)).toBe('pending')
      expect(mocks.db.rpcCalls.some((call: any) => call.name === 'apply_topic_status_changes')).toBe(false)
    })
  })

  describe('Kavi plan draft & untouched module replacement', () => {
    it('creates a draft plan from Kavi modules with why_this_order, marks draft used, and rejects duplicate', async () => {
      const draftId = id(9, 1)
      mocks.db = seed({
        kavi_drafts: [{ id: draftId, school_id: A, feature: 'course_plan', related_type: 'course', related_id: COURSE, status: 'ready' }],
      })

      const { status: code, body } = await request(`/${COURSE}/plan/from-kavi`, {
        method: 'POST',
        body: {
          draft_id: draftId,
          modules: [{
            title: 'Foundations',
            description: 'Core algebra concepts',
            why_this_order: 'Builds number fluency before equations.',
            topics: [{ title: 'Variables', objectives: ['Write expressions'] }],
          }],
        },
      })
      expect(code).toBe(201)
      expect(body.data.plan.status).toBe('draft')
      expect(body.data.modules[0]).toMatchObject({
        title: 'Foundations',
        why_this_order: 'Builds number fluency before equations.',
        is_edited: false,
      })
      expect(mocks.db.rows('kavi_drafts')[0].status).toBe('used')

      const dup = await request(`/${COURSE}/plan/from-kavi`, {
        method: 'POST',
        body: {
          draft_id: draftId,
          modules: [{ title: 'Extra', description: null, why_this_order: null, topics: [] }],
        },
      })
      expect([dup.status, dup.body.code]).toEqual([409, 'PLAN_EXISTS'])
    })

    it('applies explicit Replace/Keep module decisions and blocks modules that became in use', async () => {
      const draftId = id(9, 2)
      withPlan({
        topic_statuses: [status(T1, ALEX, 'taught')],
        kavi_drafts: [{
          id: draftId,
          school_id: A,
          feature: 'regenerate_untouched_modules',
          related_type: 'course',
          related_id: COURSE,
          status: 'ready',
          output: {
            kept_module_count: 1,
            modules: [{
              source_module_id: M2,
              original_title: 'Equations',
              replacement: {
                title: 'Algebraic Equations',
                description: 'Step-by-step solving',
                why_this_order: 'Connects arithmetic to balancing.',
                topics: [{ title: 'Balance method', objectives: ['Solve one-step equations'] }],
              },
            }],
          },
        }],
      })

      const conflict = await request(`/${COURSE}/plan/apply-kavi-replacements`, {
        method: 'POST',
        body: {
          draft_id: draftId,
          decisions: [{ source_module_id: M1, decision: 'replace' }],
        },
      })
      expect(conflict.status).toBe(409)

      const { status: code, body } = await request(`/${COURSE}/plan/apply-kavi-replacements`, {
        method: 'POST',
        body: {
          draft_id: draftId,
          decisions: [{ source_module_id: M2, decision: 'replace' }],
        },
      })
      expect(code).toBe(200)
      expect(body.replaced_count).toBe(1)
      expect(body.data.modules.map((m: any) => m.title)).toEqual(['Numbers', 'Algebraic Equations'])
      expect(body.data.modules[1].why_this_order).toBe('Connects arithmetic to balancing.')
      expect(mocks.db.rows('kavi_drafts')[0].status).toBe('used')
    })
  })

  describe('DELETE /:id/plan', () => {
    it('deletes the course plan and returns deleted: true, blocking sample/archived/empty courses', async () => {
      withPlan()
      const deleted = await request(`/${COURSE}/plan`, { method: 'DELETE' })
      expect(deleted.status).toBe(200)
      expect(deleted.body.data).toEqual({ deleted: true })
      expect(mocks.db.rows('course_plans')).toHaveLength(0)

      const missing = await request(`/${COURSE}/plan`, { method: 'DELETE' })
      expect(missing.status).toBe(404)

      mocks.db = createMemoryDb({
        courses: [course(ARCHIVED, { status: 'archived' }), course(SAMPLE, { is_sample: true })],
        course_plans: [{ id: PLAN, school_id: A, course_id: ARCHIVED, status: 'active', copied_from_plan_id: null, created_at: '2026-11-02T10:00:00Z' }],
      })
      expect((await request(`/${ARCHIVED}/plan`, { method: 'DELETE' })).status).toBe(409)
      expect((await request(`/${SAMPLE}/plan`, { method: 'DELETE' })).status).toBe(409)
    })
  })
})
