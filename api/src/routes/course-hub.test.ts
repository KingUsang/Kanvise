import { beforeEach, describe, expect, it, vi } from 'vitest'
import { createMemoryDb, type MemoryDb } from '../test/memory-db'
import { installPlanRpc } from '../test/plan-rpc'

const A = 'account-1'
const OTHER = 'account-2'
const ADMIN = '00000000-0000-4000-8000-000000000001'
const TUTOR = '00000000-0000-4000-8000-000000000002'
const TUTOR_2 = '00000000-0000-4000-8000-000000000003'
const ALEX = '00000000-0000-4000-8000-000000000011'
const CASEY = '00000000-0000-4000-8000-000000000012'
const WAITING = '00000000-0000-4000-8000-000000000013'
const OUTSIDER = '00000000-0000-4000-8000-000000000014'
const COURSE = '10000000-0000-4000-8000-000000000001'
const COURSE_2 = '10000000-0000-4000-8000-000000000002'
const TRIAL = '10000000-0000-4000-8000-000000000003'
const ARCHIVED = '10000000-0000-4000-8000-000000000004'
const SAMPLE = '10000000-0000-4000-8000-000000000005'
const LEGACY = '10000000-0000-4000-8000-000000000006'
const FOREIGN = '10000000-0000-4000-8000-000000000007'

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

import { courseHubRouter } from './course-hub'

const course = (id: string, over: Record<string, unknown> = {}) => ({
  id, school_id: A, kind: 'course', name: `Course ${id.slice(-1)}`, subject: 'Mathematics', level: null, colour: 'indigo', description: null,
  is_trial: false, status: 'active', is_sample: false, archived_at: null, created_at: `2026-11-0${id.slice(-1)}T10:00:00Z`, created_by: ADMIN, ...over,
})
const profile = (id: string, first: string, last: string, over: Record<string, unknown> = {}) => ({
  id, school_id: A, role: 'student', first_name: first, last_name: last, email: `${first.toLowerCase()}@example.com`, is_active: true, ...over,
})

function seed(over: Record<string, any[]> = {}, options: Parameters<typeof createMemoryDb>[1] = {}) {
  const db = createMemoryDb({
    schools: [{ id: A, account_type: 'centre' }, { id: OTHER, account_type: 'centre' }],
    user_profiles: [
      profile(ADMIN, 'Ada', 'Admin', { role: 'admin' }),
      profile(TUTOR, 'Tess', 'Tutor', { role: 'tutor' }),
      profile(TUTOR_2, 'Tim', 'Tutor', { role: 'tutor' }),
      profile(ALEX, 'Alex', 'Thompson', { email: null }),
      profile(CASEY, 'Casey', 'Davis'),
      // Joined in another account and invited here: known to this account only through the invitation.
      profile(WAITING, 'Wendy', 'Elsewhere', { school_id: OTHER, onboarding_status: 'active' }),
      // A student of another account, never invited here.
      profile(OUTSIDER, 'Olga', 'Outsider', { school_id: OTHER }),
    ],
    account_memberships: [
      { person_id: CASEY, school_id: A, role: 'learner', status: 'active' },
      { person_id: ALEX, school_id: A, role: 'learner', status: 'active' },
    ],
    account_invitations: [
      { school_id: A, role: 'student', student_profile_id: WAITING, email: 'wendy@example.com', status: 'pending', created_at: '2026-11-01T00:00:00Z', metadata: { first_name: 'Wendy', last_name: 'Typed' } },
    ],
    courses: [
      course(COURSE, { name: 'Algebra 1', colour: 'indigo' }),
      course(COURSE_2, { name: 'Biology', subject: 'Science', colour: 'teal' }),
      course(TRIAL, { name: 'Trial: Casey Davis', is_trial: true, colour: 'pink' }),
      course(ARCHIVED, { name: 'Old course', status: 'archived', archived_at: '2026-11-04T00:00:00Z' }),
      course(SAMPLE, { name: 'Algebra 1 Small Group', is_sample: true }),
      { ...course(LEGACY, { name: 'Legacy subject' }), kind: 'subject' },
      course(FOREIGN, { name: 'Other account course', school_id: OTHER }),
    ],
    tutor_course_assignments: [
      { school_id: A, tutor_id: TUTOR, course_id: COURSE },
      { school_id: A, tutor_id: TUTOR_2, course_id: COURSE_2 },
      { school_id: A, tutor_id: TUTOR, course_id: ARCHIVED },
    ],
    enrolments: [
      { school_id: A, student_id: CASEY, course_id: COURSE },
      { school_id: A, student_id: ALEX, course_id: COURSE },
      { school_id: A, student_id: CASEY, course_id: TRIAL },
      { school_id: OTHER, student_id: OUTSIDER, course_id: FOREIGN },
    ],
    pending_student_enrolments: [{ school_id: A, student_profile_id: WAITING, course_id: COURSE }],
    live_classes: [],
    live_class_recaps: [],
    account_onboarding_answers: [{ school_id: A, has_students: true, sample_dismissed_at: null }],
    ...over,
  }, options)
  return installPlanRpc(db)
}

async function request(path: string, init?: { method?: string; body?: unknown }) {
  const response = await courseHubRouter.request(path, {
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

describe('course list (CRS-01)', () => {
  it('lists the account\'s product courses and leaves out the sample, subjects and other accounts', async () => {
    const { status, body } = await request('/')
    expect(status).toBe(200)
    expect(body.data.map((row: any) => row.id).sort()).toEqual([COURSE, COURSE_2, TRIAL].sort())
    expect(body.pagination).toEqual({ page: 1, page_size: 50, total: 3, page_count: 1 })
  })

  it('shows up to four students with names, the real count and who has not accepted', async () => {
    const { body } = await request('/')
    const algebra = body.data.find((row: any) => row.id === COURSE)
    expect(algebra.student_count).toBe(3)
    expect(algebra.students).toEqual([
      expect.objectContaining({ first_name: 'Alex', state: 'enrolled', has_email: false }),
      expect.objectContaining({ first_name: 'Casey', state: 'enrolled' }),
      // Shown from what this account typed into the invitation, not from the person's own profile.
      expect.objectContaining({ first_name: 'Wendy', last_name: 'Typed', state: 'invite_not_accepted' }),
    ])
    expect(algebra.tutors).toEqual([expect.objectContaining({ first_name: 'Tess' })])
    expect(algebra.next_lesson).toBeNull()
    expect(algebra.plan).toBeNull()
  })

  it('caps the students shown at four', async () => {
    const extra = ['21', '22', '23'].map((suffix) => profile(`00000000-0000-4000-8000-0000000000${suffix}`, `Extra${suffix}`, 'Student'))
    mocks.db = seed({
      user_profiles: [...mocks.db.rows('user_profiles'), ...extra],
      account_memberships: [...mocks.db.rows('account_memberships'), ...extra.map((row) => ({ person_id: row.id, school_id: A, role: 'learner', status: 'active' }))],
      enrolments: [...mocks.db.rows('enrolments'), ...extra.map((row) => ({ school_id: A, student_id: row.id, course_id: COURSE }))],
    })
    const { body } = await request('/')
    const algebra = body.data.find((row: any) => row.id === COURSE)
    expect(algebra.students).toHaveLength(4)
    expect(algebra.student_count).toBe(6)
  })

  it('an agency tutor sees only the courses they teach', async () => {
    as('tutor', TUTOR)
    const { status, body } = await request('/')
    expect(status).toBe(200)
    expect(body.data.map((row: any) => row.id)).toEqual([COURSE])
    expect(body.sample_course_id).toBeNull()
  })

  it('filters by status: active, trial and archived', async () => {
    expect((await request('/?status=active')).body.data.map((row: any) => row.id).sort()).toEqual([COURSE, COURSE_2].sort())
    expect((await request('/?status=trial')).body.data.map((row: any) => row.id)).toEqual([TRIAL])
    expect((await request('/?status=archived')).body.data.map((row: any) => row.id)).toEqual([ARCHIVED])
  })

  it('filters by subject, tutor, student and search, and sorts by course', async () => {
    expect((await request('/?subject=Science')).body.data.map((row: any) => row.id)).toEqual([COURSE_2])
    expect((await request(`/?tutor_id=${TUTOR_2}`)).body.data.map((row: any) => row.id)).toEqual([COURSE_2])
    expect((await request(`/?student_id=${WAITING}`)).body.data.map((row: any) => row.id)).toEqual([COURSE])
    expect((await request('/?q=bio')).body.data.map((row: any) => row.id)).toEqual([COURSE_2])
    expect((await request('/?sort=course')).body.data.map((row: any) => row.name)).toEqual(['Algebra 1', 'Biology', 'Trial: Casey Davis'])
    expect((await request('/?sort=-course')).body.data.map((row: any) => row.name)).toEqual(['Trial: Casey Davis', 'Biology', 'Algebra 1'])
  })

  it('offers the subjects to filter by and says whether any course exists', async () => {
    const { body } = await request('/')
    expect(body.subjects).toEqual(['Mathematics', 'Science'])
    expect(body.has_courses).toBe(true)
    mocks.db = seed({ courses: [course(SAMPLE, { is_sample: true })] })
    expect((await request('/')).body.has_courses).toBe(false)
  })

  it('rejects a filter that is not a valid value', async () => {
    const { status, body } = await request('/?tutor_id=not-a-uuid')
    expect(status).toBe(400)
    expect(body).toMatchObject({ code: 'VALIDATION_ERROR', details: { field: 'tutor_id' } })
    expect((await request('/?status=paused')).status).toBe(400)
  })

  it('is closed to students', async () => {
    as('learner', CASEY)
    expect((await request('/')).status).toBe(403)
  })

  it('answers with a safe message when the database fails', async () => {
    mocks.db.failures.set('courses', { code: 'XX000', message: 'relation "private" exploded' })
    const { status, body } = await request('/')
    expect(status).toBe(503)
    expect(body.code).toBe('COURSES_UNAVAILABLE')
    expect(JSON.stringify(body)).not.toContain('exploded')
  })
})

describe('the sample course in the list', () => {
  it('is created for an owner who has no students yet and is named once, never listed', async () => {
    mocks.db = seed({ courses: [], account_onboarding_answers: [{ school_id: A, has_students: false, sample_dismissed_at: null }] })
    const first = await request('/')
    expect(first.body.data).toEqual([])
    expect(first.body.sample_course_id).toEqual(expect.any(String))
    expect(mocks.db.wrote('courses', 'insert')).toHaveLength(1)
    expect(mocks.db.wrote('courses', 'insert')[0].payload).toMatchObject({ kind: 'course', is_sample: true, name: 'Algebra 1 Small Group', school_id: A })
    const second = await request('/')
    expect(second.body.sample_course_id).toBe(first.body.sample_course_id)
    expect(mocks.db.wrote('courses', 'insert')).toHaveLength(1)
  })

  it('is not created when the owner said they have students', async () => {
    mocks.db = seed({ courses: [] })
    expect((await request('/')).body.sample_course_id).toBeNull()
    expect(mocks.db.wrote('courses', 'insert')).toHaveLength(0)
  })

  it('is not created again after it was deleted', async () => {
    mocks.db = seed({ courses: [], account_onboarding_answers: [{ school_id: A, has_students: false, sample_dismissed_at: '2026-11-05T00:00:00Z' }] })
    expect((await request('/')).body.sample_course_id).toBeNull()
    expect(mocks.db.wrote('courses', 'insert')).toHaveLength(0)
  })
})

describe('course options', () => {
  it('lists active courses for pickers with their tutors, never the sample, subjects or archived ones', async () => {
    const { status, body } = await request('/options')
    expect(status).toBe(200)
    expect(body.data.map((row: any) => row.id).sort()).toEqual([COURSE, COURSE_2, TRIAL].sort())
    expect(body.data.find((row: any) => row.id === COURSE).tutors).toEqual([expect.objectContaining({ id: TUTOR })])
    expect(body.meta.suggested_colour).toBe('purple')
  })

  it('shows a tutor only the courses they teach', async () => {
    as('tutor', TUTOR_2)
    expect((await request('/options')).body.data.map((row: any) => row.id)).toEqual([COURSE_2])
  })
})

describe('creating a course (CW-3)', () => {
  const body = (over: Record<string, unknown> = {}) => ({
    name: 'Chemistry', subject: 'Science', student_ids: [CASEY], tutor_ids: [TUTOR], ...over,
  })
  let created: any[]

  beforeEach(() => {
    created = []
    mocks.db.rpcHandlers.create_product_course = (args: any) => {
      created.push(args)
      return { data: { course_id: '10000000-0000-4000-8000-0000000000aa', enrolled: args.p_student_ids.length, pending: 0 } }
    }
  })

  it('creates the course with its tutors and students in one call', async () => {
    const response = await request('/', { method: 'POST', body: body({ level: 'High School', description: 'Atoms', colour: 'rose' }) })
    expect(response.status).toBe(201)
    expect(response.body.data).toMatchObject({ id: '10000000-0000-4000-8000-0000000000aa', name: 'Chemistry', colour: 'rose', enrolled: 1 })
    expect(created).toHaveLength(1)
    expect(created[0]).toMatchObject({
      p_school_id: A, p_created_by: ADMIN, p_name: 'Chemistry', p_subject: 'Science', p_level: 'High School', p_description: 'Atoms',
      p_colour: 'rose', p_is_trial: false, p_tutor_ids: [TUTOR], p_student_ids: [CASEY],
    })
    expect(created[0].p_slug).toMatch(/^chemistry-[0-9a-f]{6}$/)
  })

  it('lets a paid course start with no students, with a seat limit', async () => {
    const response = await request('/', { method: 'POST', body: body({ student_ids: [], paid: true, seat_limit: 1 }) })
    expect(response.status).toBe(201)
    expect(created[0]).toMatchObject({ p_student_ids: [], p_allow_empty: true, p_seat_limit: 1 })
  })

  it('still needs a student for a free course, and refuses fewer seats than students', async () => {
    expect((await request('/', { method: 'POST', body: body({ student_ids: [] }) })).status).toBe(400)
    expect((await request('/', { method: 'POST', body: body({ student_ids: [CASEY], paid: true, seat_limit: 0 }) })).status).toBe(400)
    expect(created).toHaveLength(0)
    const crowded = await request('/', { method: 'POST', body: body({ student_ids: [CASEY, ALEX], paid: true, seat_limit: 1 }) })
    expect(crowded.status).toBe(400)
    expect(crowded.body.error).toMatch(/already on this course/)
  })

  it('ignores seats on a free course', async () => {
    await request('/', { method: 'POST', body: body({ seat_limit: 3 }) })
    expect(created[0]).toMatchObject({ p_allow_empty: false, p_seat_limit: null })
  })

  it('picks the colour fewest courses use when none is chosen', async () => {
    await request('/', { method: 'POST', body: body() })
    expect(created[0].p_colour).toBe('purple')
  })

  it('makes the independent tutor the tutor and ignores any tutor sent', async () => {
    mocks.db.tables.schools[0].account_type = 'independent'
    as('admin', ADMIN)
    const response = await request('/', { method: 'POST', body: body({ tutor_ids: [TUTOR] }) })
    expect(response.status).toBe(201)
    expect(created[0].p_tutor_ids).toEqual([ADMIN])
  })

  it('asks an agency admin for at least one tutor', async () => {
    const response = await request('/', { method: 'POST', body: body({ tutor_ids: [] }) })
    expect(response.status).toBe(400)
    expect(response.body).toMatchObject({ error: 'Choose at least one tutor.', code: 'VALIDATION_ERROR', details: { field: 'tutor_ids' } })
    expect(created).toHaveLength(0)
  })

  it('checks the details before saving anything', async () => {
    const cases: Array<[Record<string, unknown>, string, string]> = [
      [{ name: 'A' }, 'name', 'Add a course name.'],
      [{ name: '' }, 'name', 'Add a course name.'],
      [{ name: 'x'.repeat(81) }, 'name', 'Add a course name.'],
      [{ subject: '' }, 'subject', 'Choose a subject.'],
      [{ student_ids: [] }, 'student_ids', 'Choose at least one student.'],
      [{ description: 'd'.repeat(501) }, 'description', 'Keep the description to 500 characters.'],
      [{ colour: 'orange' }, 'colour', 'Check the course details and try again.'],
      [{ admin_only: true }, 'body', 'Check the course details and try again.'],
    ]
    for (const [over, field, message] of cases) {
      const response = await request('/', { method: 'POST', body: body(over) })
      expect(response.status, JSON.stringify(over)).toBe(400)
      expect(response.body).toMatchObject({ error: message, code: 'VALIDATION_ERROR', details: { field } })
    }
    expect(created).toHaveLength(0)
  })

  it('names a trial after its first student when no name is given', async () => {
    const response = await request('/', { method: 'POST', body: body({ name: '', is_trial: true, student_ids: [CASEY] }) })
    expect(response.status).toBe(201)
    expect(created[0]).toMatchObject({ p_name: 'Trial: Casey Davis', p_is_trial: true })
  })

  it('keeps a name typed for a trial', async () => {
    await request('/', { method: 'POST', body: body({ name: 'First lesson', is_trial: true }) })
    expect(created[0].p_name).toBe('First lesson')
  })

  it('refuses a student who belongs to another account', async () => {
    const response = await request('/', { method: 'POST', body: body({ student_ids: [CASEY, OUTSIDER] }) })
    expect(response.status).toBe(400)
    expect(response.body).toMatchObject({ code: 'STUDENT_NOT_FOUND' })
    expect(created).toHaveLength(0)
  })

  it('accepts a person invited here who has not joined this account yet', async () => {
    const response = await request('/', { method: 'POST', body: body({ student_ids: [WAITING] }) })
    expect(response.status).toBe(201)
    expect(created[0].p_student_ids).toEqual([WAITING])
  })

  it('is for admins only', async () => {
    as('tutor', TUTOR)
    expect((await request('/', { method: 'POST', body: body() })).status).toBe(403)
    as('learner', CASEY)
    expect((await request('/', { method: 'POST', body: body() })).status).toBe(403)
    expect(created).toHaveLength(0)
  })

  it('tries a new slug when the first is taken, and stops after three', async () => {
    const slugs: string[] = []
    mocks.db.rpcHandlers.create_product_course = (args: any) => {
      slugs.push(args.p_slug)
      return slugs.length < 2 ? { error: { code: '23505', message: 'duplicate key' } } : { data: { course_id: COURSE, enrolled: 1, pending: 0 } }
    }
    expect((await request('/', { method: 'POST', body: body() })).status).toBe(201)
    expect(slugs).toHaveLength(2)
    expect(new Set(slugs).size).toBe(2)

    slugs.length = 0
    mocks.db.rpcHandlers.create_product_course = (args: any) => { slugs.push(args.p_slug); return { error: { code: '23505', message: 'duplicate key' } } }
    const failed = await request('/', { method: 'POST', body: body() })
    expect(failed.status).toBe(503)
    expect(slugs).toHaveLength(3)
  })

  it('maps the database\'s own refusals to clear answers', async () => {
    mocks.db.rpcHandlers.create_product_course = () => ({ error: { code: 'P0001', message: 'TUTOR_NOT_ELIGIBLE' } })
    const agency = await request('/', { method: 'POST', body: body() })
    expect(agency.status).toBe(400)
    expect(agency.body).toMatchObject({ code: 'TUTOR_NOT_FOUND' })

    mocks.db.tables.schools[0].account_type = 'independent'
    const independent = await request('/', { method: 'POST', body: body() })
    expect(independent.status).toBe(409)
    expect(independent.body).toMatchObject({ code: 'TEACHING_OFF' })

    mocks.db.rpcHandlers.create_product_course = () => ({ error: { code: 'P0001', message: 'STUDENT_NOT_FOUND' } })
    expect((await request('/', { method: 'POST', body: body() })).body).toMatchObject({ code: 'STUDENT_NOT_FOUND' })
  })

  it('does not show the database message when saving fails', async () => {
    mocks.db.rpcHandlers.create_product_course = () => ({ error: { code: 'XX000', message: 'secret table detail' } })
    const response = await request('/', { method: 'POST', body: body() })
    expect(response.status).toBe(503)
    expect(response.body).toEqual({ error: "We couldn't create this course. Try again.", code: 'COURSES_UNAVAILABLE' })
  })
})

describe('one course', () => {
  it('shows facts, students with their invite state, tutors and what blocks Delete', async () => {
    const { status, body } = await request(`/${COURSE}`)
    expect(status).toBe(200)
    expect(body.data).toMatchObject({ id: COURSE, name: 'Algebra 1', status: 'active', counts: { students: 3, tutors: 1 }, future_lessons: 0, has_taught_lessons: false })
    expect(body.data.students.map((s: any) => [s.first_name, s.state])).toEqual([['Alex', 'enrolled'], ['Casey', 'enrolled'], ['Wendy', 'invite_not_accepted']])
    expect(body.data.permissions).toMatchObject({ can_edit: true, can_manage_students: true, can_manage_tutors: true, can_archive: true, can_delete: true })
  })

  it('reports taught lessons so Delete can be refused up front', async () => {
    mocks.db = seed({ live_classes: [{ id: 'l1', school_id: A, course_id: COURSE, status: 'completed', scheduled_at: '2026-11-01T10:00:00Z' }] })
    expect((await request(`/${COURSE}`)).body.data.has_taught_lessons).toBe(true)
  })

  it('answers 404 for a course in another account, a subject, or something that is not an id', async () => {
    for (const id of [FOREIGN, LEGACY, 'not-an-id', '10000000-0000-4000-8000-0000000000ff']) {
      expect((await request(`/${id}`)).status, id).toBe(404)
    }
  })

  it('lets an agency tutor open a course they teach, with only the tutor\'s permissions', async () => {
    as('tutor', TUTOR)
    const { status, body } = await request(`/${COURSE}`)
    expect(status).toBe(200)
    expect(body.data.permissions).toMatchObject({ can_edit: true, can_manage_students: false, can_manage_tutors: false, can_archive: false, can_delete: false })
  })

  it('answers 404 to an agency tutor for a course they do not teach, and for the sample', async () => {
    as('tutor', TUTOR)
    expect((await request(`/${COURSE_2}`)).status).toBe(404)
    expect((await request(`/${SAMPLE}`)).status).toBe(404)
  })

  it('builds the sample course\'s people from the fixture and stores none', async () => {
    const { status, body } = await request(`/${SAMPLE}`)
    expect(status).toBe(200)
    expect(body.data.is_sample).toBe(true)
    expect(body.data.students.map((s: any) => [s.id, s.first_name, s.is_demo])).toEqual([['sample-alex', 'Alex', true], ['sample-casey', 'Casey', true]])
    expect(body.data.tutors).toEqual([expect.objectContaining({ id: 'sample-tutor', first_name: 'Michael', is_demo: true })])
    expect(body.data.plan_outline).toMatchObject({ modules: 8, topics: 32, objectives: 96, covered: 12 })
    expect(body.data.permissions).toMatchObject({ can_edit: false, can_manage_students: false, can_archive: false, can_delete: true })
  })
})

describe('editing a course', () => {
  it('saves the fields an admin changes', async () => {
    const { status, body } = await request(`/${COURSE}`, { method: 'PATCH', body: { name: 'Algebra 2', level: 'Grade 9', description: 'New text', colour: 'lime' } })
    expect(status).toBe(200)
    expect(body.data).toMatchObject({ name: 'Algebra 2', level: 'Grade 9', description: 'New text', colour: 'lime' })
    expect(mocks.db.rows('courses').find((row: any) => row.id === COURSE)).toMatchObject({ name: 'Algebra 2', colour: 'lime' })
  })

  it('lets a tutor edit a course they teach and not another', async () => {
    as('tutor', TUTOR)
    expect((await request(`/${COURSE}`, { method: 'PATCH', body: { level: 'Grade 10' } })).status).toBe(200)
    expect((await request(`/${COURSE_2}`, { method: 'PATCH', body: { level: 'Grade 10' } })).status).toBe(404)
    expect(mocks.db.rows('courses').find((row: any) => row.id === COURSE_2).level).toBeNull()
  })

  it('turns a trial into a full course but never a course into a trial', async () => {
    await request(`/${TRIAL}`, { method: 'PATCH', body: { is_trial: false, name: 'Casey Algebra' } })
    expect(mocks.db.rows('courses').find((row: any) => row.id === TRIAL)).toMatchObject({ is_trial: false, name: 'Casey Algebra' })
    await request(`/${COURSE}`, { method: 'PATCH', body: { is_trial: true, level: 'x' } })
    expect(mocks.db.rows('courses').find((row: any) => row.id === COURSE).is_trial).toBe(false)
  })

  it('refuses edits to the sample and to an archived course', async () => {
    expect((await request(`/${SAMPLE}`, { method: 'PATCH', body: { name: 'Mine' } })).body).toMatchObject({ code: 'SAMPLE_COURSE' })
    expect((await request(`/${ARCHIVED}`, { method: 'PATCH', body: { name: 'Mine' } })).body).toMatchObject({ code: 'COURSE_ARCHIVED' })
  })

  it('rejects empty, unknown and invalid fields without touching the course', async () => {
    for (const body of [{}, { school_id: OTHER }, { name: 'A' }, { colour: 'orange' }, { description: 'd'.repeat(501) }, { status: 'archived' }]) {
      expect((await request(`/${COURSE}`, { method: 'PATCH', body })).status, JSON.stringify(body)).toBe(400)
    }
    expect(mocks.db.wrote('courses', 'update')).toHaveLength(0)
  })

  it('cannot reach a course of another account', async () => {
    expect((await request(`/${FOREIGN}`, { method: 'PATCH', body: { name: 'Mine' } })).status).toBe(404)
    expect(mocks.db.rows('courses').find((row: any) => row.id === FOREIGN).name).toBe('Other account course')
  })
})

describe('archive, restore and delete', () => {
  it('archives a course and restores it', async () => {
    const archived = await request(`/${COURSE}/archive`, { method: 'POST' })
    expect(archived.status).toBe(200)
    expect(archived.body.data.status).toBe('archived')
    expect(mocks.db.rows('courses').find((row: any) => row.id === COURSE)).toMatchObject({ status: 'archived', archived_at: expect.any(String) })
    const restored = await request(`/${COURSE}/restore`, { method: 'POST' })
    expect(restored.body.data.status).toBe('active')
    expect(mocks.db.rows('courses').find((row: any) => row.id === COURSE).archived_at).toBeNull()
  })

  it('does not archive while lessons are still scheduled, and says how many', async () => {
    const future = new Date(Date.now() + 86_400_000).toISOString()
    mocks.db = seed({ live_classes: [
      { id: 'l1', school_id: A, course_id: COURSE, status: 'scheduled', scheduled_at: future },
      { id: 'l2', school_id: A, course_id: COURSE, status: 'scheduled', scheduled_at: future },
      { id: 'l3', school_id: A, course_id: COURSE, status: 'cancelled', scheduled_at: future },
      { id: 'l4', school_id: A, course_id: COURSE, status: 'scheduled', scheduled_at: '2020-01-01T00:00:00Z' },
    ] })
    const response = await request(`/${COURSE}/archive`, { method: 'POST' })
    expect(response.status).toBe(409)
    expect(response.body).toMatchObject({ code: 'FUTURE_LESSONS', details: { count: 2 } })
    expect(mocks.db.rows('courses').find((row: any) => row.id === COURSE).status).toBe('active')
  })

  it('cancels the lessons still to come first when asked (Cancel them and archive), then archives', async () => {
    const future = new Date(Date.now() + 86_400_000).toISOString()
    mocks.db = seed({ live_classes: [{ id: 'l1', school_id: A, course_id: COURSE, status: 'scheduled', scheduled_at: future }] })
    mocks.db.rpcHandlers.cancel_course_lessons = (_args: any, db: any) => {
      db.rows('live_classes').forEach((row: any) => { row.status = 'cancelled' })
      return { data: { lesson_ids: ['l1'] } }
    }
    const response = await request(`/${COURSE}/archive`, { method: 'POST', body: { cancel_lessons: true } })
    expect(response.status).toBe(200)
    expect(response.body.data.status).toBe('archived')
    expect(mocks.db.rpcCalls[0]).toMatchObject({ name: 'cancel_course_lessons', args: { p_school_id: A, p_actor_id: ADMIN, p_course_id: COURSE } })
  })

  it('does not archive when cancelling the lessons fails', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => {})
    mocks.db.rpcHandlers.cancel_course_lessons = () => ({ error: { code: 'XX000', message: 'boom' } })
    const response = await request(`/${COURSE}/archive`, { method: 'POST', body: { cancel_lessons: true } })
    expect(response.status).toBe(503)
    expect(mocks.db.rows('courses').find((row: any) => row.id === COURSE).status).toBe('active')
  })

  it('never calls the cancel function unless asked, and rejects other fields', async () => {
    await request(`/${COURSE}/archive`, { method: 'POST' })
    expect(mocks.db.rpcCalls.some((call: any) => call.name === 'cancel_course_lessons')).toBe(false)
    expect((await request(`/${COURSE_2}/archive`, { method: 'POST', body: { cancel_lessons: 'yes' } })).status).toBe(400)
  })

  it('shows the next lesson of a course in the list and on the course page', async () => {
    const soon = new Date(Date.now() + 86_400_000).toISOString()
    const later = new Date(Date.now() + 5 * 86_400_000).toISOString()
    mocks.db = seed({ live_classes: [
      { id: 'l-later', school_id: A, course_id: COURSE, status: 'scheduled', scheduled_at: later, title: 'Later', timezone: null },
      { id: 'l-soon', school_id: A, course_id: COURSE, status: 'scheduled', scheduled_at: soon, title: 'Soon', timezone: 'Africa/Lagos' },
      { id: 'l-cancelled', school_id: A, course_id: COURSE_2, status: 'cancelled', scheduled_at: soon, title: 'Called off', timezone: null },
    ] })
    const list = await request('/')
    expect(list.body.data.find((row: any) => row.id === COURSE).next_lesson).toEqual({ id: 'l-soon', title: 'Soon', scheduled_at: soon, timezone: 'Africa/Lagos' })
    expect(list.body.data.find((row: any) => row.id === COURSE_2).next_lesson).toBeNull()
    expect((await request(`/${COURSE}`)).body.data.next_lesson).toMatchObject({ id: 'l-soon' })
  })

  it('is for admins; a tutor cannot archive, restore or delete', async () => {
    as('tutor', TUTOR)
    for (const [method, path] of [['POST', `/${COURSE}/archive`], ['POST', `/${ARCHIVED}/restore`], ['DELETE', `/${COURSE}`]]) {
      expect((await request(path, { method })).status, path).toBe(403)
    }
    expect(mocks.db.rpcCalls).toHaveLength(0)
    expect(mocks.db.wrote('courses', 'update')).toHaveLength(0)
  })

  it('does not archive the sample course', async () => {
    expect((await request(`/${SAMPLE}/archive`, { method: 'POST' })).body).toMatchObject({ code: 'SAMPLE_COURSE' })
  })

  it('deletes through the database command and refuses a course that has been taught', async () => {
    mocks.db.rpcHandlers.delete_product_course = () => ({ data: 'deleted' })
    const ok = await request(`/${COURSE}`, { method: 'DELETE' })
    expect(ok.status).toBe(200)
    expect(mocks.db.rpcCalls[0]).toEqual({ name: 'delete_product_course', args: { p_school_id: A, p_course_id: COURSE } })

    mocks.db.rpcHandlers.delete_product_course = () => ({ data: 'taught' })
    const blocked = await request(`/${COURSE}`, { method: 'DELETE' })
    expect(blocked.status).toBe(409)
    expect(blocked.body).toMatchObject({ code: 'COURSE_HAS_TAUGHT_LESSONS', error: 'Archive it instead. Lessons on this course have been taught.' })
  })

  it('answers 404 when the course is not in the account', async () => {
    mocks.db.rpcHandlers.delete_product_course = () => ({ data: 'not_found' })
    expect((await request(`/${FOREIGN}`, { method: 'DELETE' })).status).toBe(404)
    expect(mocks.db.rpcCalls).toHaveLength(0)
  })

  it('deleting the sample course through its id keeps it from coming back', async () => {
    const response = await request(`/${SAMPLE}`, { method: 'DELETE' })
    expect(response.status).toBe(200)
    expect(mocks.db.rows('courses').some((row: any) => row.id === SAMPLE)).toBe(false)
    expect(mocks.db.rows('account_onboarding_answers')[0].sample_dismissed_at).toEqual(expect.any(String))
  })
})

describe('students on a course', () => {
  beforeEach(() => {
    mocks.db.rpcHandlers.attach_students_to_course = () => ({ data: { enrolled: 1, pending: 0, already: 0, skipped: 0 } })
  })

  it('adds students through the database command', async () => {
    const response = await request(`/${COURSE_2}/students`, { method: 'POST', body: { student_ids: [CASEY, CASEY, WAITING] } })
    expect(response.status).toBe(201)
    expect(mocks.db.rpcCalls.filter((call: any) => call.name === 'attach_students_to_course')).toEqual([{ name: 'attach_students_to_course', args: { p_school_id: A, p_invited_by: ADMIN, p_course_id: COURSE_2, p_student_ids: [CASEY, WAITING] } }])
  })

  it('refuses a student from another account and sends nothing', async () => {
    const response = await request(`/${COURSE_2}/students`, { method: 'POST', body: { student_ids: [OUTSIDER] } })
    expect(response.status).toBe(400)
    expect(response.body).toMatchObject({ code: 'STUDENT_NOT_FOUND' })
    expect(mocks.db.rpcCalls).toHaveLength(0)
  })

  it('refuses the sample, an archived course, a missing list, and tutors', async () => {
    expect((await request(`/${SAMPLE}/students`, { method: 'POST', body: { student_ids: [CASEY] } })).body).toMatchObject({ code: 'SAMPLE_COURSE' })
    expect((await request(`/${ARCHIVED}/students`, { method: 'POST', body: { student_ids: [CASEY] } })).body).toMatchObject({ code: 'COURSE_ARCHIVED' })
    expect((await request(`/${COURSE}/students`, { method: 'POST', body: { student_ids: [] } })).status).toBe(400)
    as('tutor', TUTOR)
    expect((await request(`/${COURSE}/students`, { method: 'POST', body: { student_ids: [CASEY] } })).status).toBe(403)
    expect(mocks.db.rpcCalls).toHaveLength(0)
  })

  it('maps a course the database will not fill to a clear answer', async () => {
    mocks.db.rpcHandlers.attach_students_to_course = () => ({ error: { code: 'P0001', message: 'COURSE_NOT_AVAILABLE' } })
    expect((await request(`/${COURSE}/students`, { method: 'POST', body: { student_ids: [CASEY] } })).body).toMatchObject({ code: 'COURSE_NOT_AVAILABLE' })
  })

  it('removes a student, enrolled or waiting, from this course only', async () => {
    const waiting = await request(`/${COURSE}/students/${WAITING}`, { method: 'DELETE' })
    expect(waiting.status).toBe(200)
    expect(mocks.db.rows('pending_student_enrolments')).toHaveLength(0)
    const enrolled = await request(`/${COURSE}/students/${ALEX}`, { method: 'DELETE' })
    expect(enrolled.status).toBe(200)
    expect(mocks.db.rows('enrolments').filter((row: any) => row.course_id === COURSE).map((row: any) => row.student_id)).toEqual([CASEY])
    // Casey's place on the trial and the other account's enrolment are untouched.
    expect(mocks.db.rows('enrolments')).toHaveLength(3)
  })

  it('cannot remove a student of the sample', async () => {
    expect((await request(`/${SAMPLE}/students/${ALEX}`, { method: 'DELETE' })).body).toMatchObject({ code: 'SAMPLE_COURSE' })
  })
})

describe('tutors on a course', () => {
  it('adds tutors through the database command', async () => {
    mocks.db.rpcHandlers.add_course_tutors = () => ({ data: 2 })
    const response = await request(`/${COURSE}/tutors`, { method: 'POST', body: { tutor_ids: [TUTOR, TUTOR_2] } })
    expect(response.status).toBe(201)
    expect(mocks.db.rpcCalls[0]).toEqual({ name: 'add_course_tutors', args: { p_school_id: A, p_course_id: COURSE, p_assigned_by: ADMIN, p_tutor_ids: [TUTOR, TUTOR_2] } })
  })

  it('answers clearly when someone is not a tutor of the account', async () => {
    mocks.db.rpcHandlers.add_course_tutors = () => ({ error: { code: 'P0001', message: 'TUTOR_NOT_ELIGIBLE' } })
    const response = await request(`/${COURSE}/tutors`, { method: 'POST', body: { tutor_ids: [TUTOR] } })
    expect(response.status).toBe(400)
    expect(response.body).toMatchObject({ code: 'TUTOR_NOT_FOUND' })
  })

  it('is for admins and not for the sample or an archived course', async () => {
    expect((await request(`/${SAMPLE}/tutors`, { method: 'POST', body: { tutor_ids: [TUTOR] } })).body).toMatchObject({ code: 'SAMPLE_COURSE' })
    expect((await request(`/${ARCHIVED}/tutors`, { method: 'POST', body: { tutor_ids: [TUTOR] } })).body).toMatchObject({ code: 'COURSE_ARCHIVED' })
    as('tutor', TUTOR)
    expect((await request(`/${COURSE}/tutors`, { method: 'POST', body: { tutor_ids: [TUTOR] } })).status).toBe(403)
    expect(mocks.db.rpcCalls).toHaveLength(0)
  })

  it('removes a tutor, but a course keeps its last tutor and a tutor with lessons ahead stays', async () => {
    const results: Record<string, string> = { removed: 'removed', last_tutor: 'last_tutor', has_lessons: 'has_lessons', not_found: 'not_found' }
    const answer = async (result: string) => {
      mocks.db.rpcHandlers.remove_course_tutor = () => ({ data: results[result] })
      return request(`/${COURSE}/tutors/${TUTOR}`, { method: 'DELETE' })
    }
    expect((await answer('removed')).status).toBe(200)
    expect(await answer('last_tutor')).toMatchObject({ status: 409, body: { code: 'LAST_TUTOR' } })
    expect(await answer('has_lessons')).toMatchObject({ status: 409, body: { code: 'TUTOR_HAS_LESSONS' } })
    expect((await answer('not_found')).status).toBe(404)
  })

  it('cannot remove a tutor from the sample', async () => {
    expect((await request(`/${SAMPLE}/tutors/${TUTOR}`, { method: 'DELETE' })).body).toMatchObject({ code: 'SAMPLE_COURSE' })
  })
})

describe('the sample course routes', () => {
  beforeEach(() => {
    mocks.db = seed({ courses: [], account_onboarding_answers: [{ school_id: A, has_students: false, sample_dismissed_at: null }] })
  })

  it('creates the sample the first time an owner with no students asks, and then returns the same one', async () => {
    const before = { enrolments: mocks.db.rows('enrolments').length, pending: mocks.db.rows('pending_student_enrolments').length, tutors: mocks.db.rows('tutor_course_assignments').length, people: mocks.db.rows('user_profiles').length }
    const first = await request('/sample')
    expect(first.status).toBe(200)
    expect(first.body.data).toMatchObject({ name: 'Algebra 1 Small Group', is_sample: true, subject: 'Mathematics', level: 'High School' })
    const second = await request('/sample')
    expect(second.body.data.id).toBe(first.body.data.id)
    expect(mocks.db.rows('courses')).toHaveLength(1)
    // Nothing about its people is stored.
    expect({ enrolments: mocks.db.rows('enrolments').length, pending: mocks.db.rows('pending_student_enrolments').length, tutors: mocks.db.rows('tutor_course_assignments').length, people: mocks.db.rows('user_profiles').length }).toEqual(before)
  })

  it('returns nothing for an owner who said they have students', async () => {
    mocks.db.rows('account_onboarding_answers')[0].has_students = true
    expect((await request('/sample')).body).toEqual({ data: null })
  })

  it('deletes the sample and keeps it from coming back', async () => {
    await request('/sample')
    const deleted = await request('/sample', { method: 'DELETE' })
    expect(deleted.status).toBe(200)
    expect(mocks.db.rows('courses')).toHaveLength(0)
    expect((await request('/sample')).body).toEqual({ data: null })
    expect(mocks.db.rows('courses')).toHaveLength(0)
  })

  it('is closed to tutors', async () => {
    as('tutor', TUTOR)
    expect((await request('/sample')).status).toBe(403)
    expect((await request('/sample', { method: 'DELETE' })).status).toBe(403)
  })

  it('does not appear in the list or the pickers', async () => {
    await request('/sample')
    expect((await request('/')).body.data).toEqual([])
    expect((await request('/options')).body.data).toEqual([])
  })
})

describe('course plan numbers on the list and the Summary card', () => {
  const PLAN_1 = '20000000-0000-4000-8000-000000000001'
  const topic = (n: number, courseId = COURSE) => ({ id: `30000000-0000-4000-8000-00000000000${n}`, school_id: A, module_id: 'm1', course_id: courseId, title: `Topic ${n}`, position: n, seed_key: null })
  const covered = (n: number, student: string, value = 'taught', courseId = COURSE) => ({ topic_id: topic(n).id, student_id: student, school_id: A, course_id: courseId, status: value, source: 'by_hand', next_position: null })
  const planOf = (courseId: string, planStatus = 'active') => ({ id: `plan-${courseId.slice(-1)}`, school_id: A, course_id: courseId, status: planStatus })

  function withPlans(extra: Record<string, any[]> = {}) {
    mocks.db = seed({
      course_plans: [planOf(COURSE), planOf(COURSE_2, 'draft'), planOf(TRIAL), planOf(ARCHIVED)],
      plan_modules: [{ id: 'm1', school_id: A, plan_id: 'plan-1', title: 'Module', description: null, position: 1 }],
      plan_topics: [topic(1), topic(2), topic(3), topic(4), topic(5, COURSE_2)],
      plan_objectives: [{ id: 'o1', school_id: A, topic_id: topic(1).id, text: 'One', position: 1 }, { id: 'o2', school_id: A, topic_id: topic(2).id, text: 'Two', position: 1 }],
      topic_statuses: [covered(1, CASEY), covered(2, CASEY, 'knows_it'), covered(3, CASEY, 'needs_work'), covered(1, ALEX, 'next'), covered(2, ALEX, 'taught')],
      ...extra,
    })
  }
  const row = (body: any, courseId: string) => body.data.find((item: any) => item.id === courseId)

  it('shows topics covered of topics on each list row, as the average of the students', async () => {
    withPlans()
    const { body } = await request('/')
    // Casey covered 2 (Taught, Knows it; Needs work does not count), Alex covered 1 (Next does not count): average 1.5, shown as 2.
    expect(row(body, COURSE)).toMatchObject({ plan: { covered: 2, total: 4 }, plan_status: 'active' })
  })

  it('shows nothing for a course with no plan, an empty plan or a draft, and says which it is', async () => {
    withPlans({ course_plans: [planOf(COURSE), planOf(COURSE_2, 'draft'), planOf(TRIAL)] })
    const { body } = await request('/')
    expect(row(body, COURSE_2)).toMatchObject({ plan: null, plan_status: 'draft' })
    expect(row(body, TRIAL)).toMatchObject({ plan: null, plan_status: 'active' })
    mocks.db = seed()
    expect(row((await request('/')).body, COURSE)).toMatchObject({ plan: null, plan_status: 'none' })
  })

  it('reads the plan of an archived course as archived, with its progress kept', async () => {
    withPlans({ plan_topics: [topic(1, ARCHIVED), topic(2, ARCHIVED)], topic_statuses: [{ ...covered(1, ALEX, 'taught', ARCHIVED) }] })
    mocks.db.rows('enrolments').push({ school_id: A, student_id: ALEX, course_id: ARCHIVED })
    const { body } = await request('/?status=archived')
    expect(row(body, ARCHIVED)).toMatchObject({ plan: { covered: 1, total: 2 }, plan_status: 'archived' })
  })

  it('does not count another account\'s plans or another course\'s statuses', async () => {
    withPlans({ course_plans: [planOf(COURSE), { ...planOf(COURSE_2), school_id: OTHER }] })
    const { body } = await request('/')
    expect(row(body, COURSE_2)).toMatchObject({ plan: null, plan_status: 'none' })
  })

  it('gives the Summary card its counts and progress, and the plan status', async () => {
    withPlans()
    const { body } = await request(`/${COURSE}`)
    expect(body.data.plan_status).toBe('active')
    expect(body.data.plan_outline).toEqual({ modules: 1, topics: 4, objectives: 2, covered: 2, students: 2, average: true })
  })

  it('has no outline and says "none" for a course without a plan, and "draft" for a draft', async () => {
    withPlans()
    expect((await request(`/${TRIAL}`)).body.data).toMatchObject({ plan_status: 'active', plan_outline: { topics: 0, covered: 0 } })
    expect((await request(`/${COURSE_2}`)).body.data).toMatchObject({ plan_status: 'draft', plan_outline: null })
    mocks.db = seed()
    expect((await request(`/${COURSE}`)).body.data).toMatchObject({ plan_status: 'none', plan_outline: null })
  })

  it('reads an archived course\'s plan as archived on the Summary card', async () => {
    withPlans()
    expect((await request(`/${ARCHIVED}`)).body.data.plan_status).toBe('archived')
  })

  it('counts the sample\'s plan from its own rows: removing a topic lowers the numbers', async () => {
    const first = (await request(`/${SAMPLE}`)).body.data.plan_outline
    expect(first).toEqual({ modules: 8, topics: 32, objectives: 96, covered: 12, students: 2, average: true })
    const removed = mocks.db.rows('plan_topics').find((t: any) => t.seed_key === 'm1t1')
    mocks.db.tables.plan_topics = mocks.db.rows('plan_topics').filter((t: any) => t !== removed)
    const after = (await request(`/${SAMPLE}`)).body.data.plan_outline
    expect(after).toMatchObject({ topics: 31, covered: 11 })
  })

  it('answers 503 and not "no plan" when the numbers cannot be read', async () => {
    withPlans()
    mocks.db.rpcHandlers.course_plan_stats = () => ({ error: { code: 'XX000', message: 'boom' } })
    expect((await request('/')).status).toBe(503)
    expect((await request(`/${COURSE}`)).status).toBe(503)
  })
})
