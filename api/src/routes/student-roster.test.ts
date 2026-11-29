import { beforeEach, describe, expect, it, vi } from 'vitest'

type Call = { method: string; args: unknown[] }
type Recorded = { table: string; calls: Call[] }

const ADMIN_ID = '00000000-0000-4000-8000-000000000001'
const TUTOR_ID = '00000000-0000-4000-8000-000000000002'
const STUDENT_A = '10000000-0000-4000-8000-000000000001'
const STUDENT_B = '10000000-0000-4000-8000-000000000002'
const STUDENT_C = '10000000-0000-4000-8000-000000000003'
const WAITING = '10000000-0000-4000-8000-000000000009'
const STAFF_STUDENT = '10000000-0000-4000-8000-00000000000a'
const COURSE_ID = '20000000-0000-4000-8000-000000000001'
const NOTE_ID = '30000000-0000-4000-8000-000000000001'

const mocks = vi.hoisted(() => ({
  from: vi.fn(),
  rpc: vi.fn(),
  user: { id: '00000000-0000-4000-8000-000000000001', first_name: 'Michael', last_name: 'Chen' } as any,
  account: { id: 'account-1', membershipId: 'membership-1', role: 'admin' } as any,
  recorded: [] as Array<{ table: string; calls: Array<{ method: string; args: unknown[] }> }>,
  rows: {} as Record<string, (calls: Array<{ method: string; args: unknown[] }>) => unknown>,
  /** A table answers with this error instead of rows when the function returns one. */
  errors: {} as Record<string, (calls: Array<{ method: string; args: unknown[] }>) => unknown>,
  invitation: vi.fn(),
  hold: vi.fn(),
  email: vi.fn(),
  teaching: vi.fn(),
  teachingIds: vi.fn(),
  lastInvite: null as string | null,
  hint: vi.fn(),
}))

vi.mock('../lib/supabase', () => ({ supabase: { from: mocks.from, rpc: mocks.rpc } }))
vi.mock('../middleware/auth', () => ({
  jwtVerificationMiddleware: async (_c: any, next: () => Promise<void>) => { await next() },
  profileResolutionMiddleware: async (c: any, next: () => Promise<void>) => { c.set('user', mocks.user); await next() },
  accountContextMiddleware: async (c: any, next: () => Promise<void>) => { c.set('account', mocks.account); await next() },
  requireMembershipRole: (...roles: string[]) => async (c: any, next: () => Promise<void>) => {
    if (!roles.includes(c.get('account')?.role)) return c.json({ error: 'Insufficient role', code: 'INSUFFICIENT_ROLE' }, 403)
    await next()
  },
}))
vi.mock('../lib/account-invitations', async () => ({
  ...(await vi.importActual<typeof import('../lib/account-invitations')>('../lib/account-invitations')),
  createAccountInvitation: mocks.invitation,
  holdStudentInvitation: mocks.hold,
}))
vi.mock('../emails/send-student-invitation', () => ({ sendStudentInvitation: mocks.email }))
vi.mock('../lib/account-hint', () => ({ syncSignInHint: mocks.hint }))
vi.mock('../lib/global-search', () => ({ tutorTeaching: mocks.teaching, tutorStudentIds: mocks.teachingIds }))

import { studentRosterRouter } from './student-roster'

function person(id: string, over: Record<string, unknown> = {}) {
  return {
    id, school_id: 'account-1', kanvise_user_id: `KNV-${id.slice(-2)}`, first_name: 'Casey', last_name: 'Davis',
    email: 'casey@example.com', phone: null, timezone: null, onboarding_status: 'active', created_at: '2026-11-01T10:00:00Z', role: 'student', ...over,
  }
}

/** A chainable supabase-js stand-in that records filters and writes. */
function builder(table: string) {
  const record: Recorded = { table, calls: [] }
  mocks.recorded.push(record)
  const result = () => {
    const error = mocks.errors[table]?.(record.calls)
    if (error) return { data: null, error }
    const data = mocks.rows[table]?.(record.calls) ?? []
    return { data, error: null }
  }
  const value: any = {
    then: (resolve: (v: any) => void, reject: (e: unknown) => void) => Promise.resolve(result()).then(resolve, reject),
    maybeSingle: async () => { const data = result().data; return { data: Array.isArray(data) ? data[0] ?? null : data, error: null } },
    single: async () => { const data = result().data; return { data: Array.isArray(data) ? data[0] ?? null : data, error: null } },
  }
  for (const method of ['select', 'eq', 'neq', 'not', 'or', 'in', 'ilike', 'gte', 'order', 'limit', 'range', 'insert', 'update', 'upsert', 'delete']) {
    value[method] = (...args: unknown[]) => { record.calls.push({ method, args }); return value }
  }
  return value
}
const calls = (table: string) => mocks.recorded.filter((entry) => entry.table === table)
const wrote = (table: string, method: string) => calls(table).flatMap((entry) => entry.calls).filter((call) => call.method === method)

const base = '/'
async function request(path: string, init?: { method?: string; body?: unknown }) {
  const response = await studentRosterRouter.request(path, {
    method: init?.method || 'GET',
    headers: { 'Content-Type': 'application/json' },
    body: init?.body === undefined ? undefined : JSON.stringify(init.body),
  })
  const text = await response.text()
  return { status: response.status, body: text ? JSON.parse(text) as any : null }
}

describe('student roster API', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    vi.stubEnv('FRONTEND_URL', 'https://app.example.com')
    mocks.user = { id: ADMIN_ID, first_name: 'Michael', last_name: 'Chen' }
    mocks.account = { id: 'account-1', membershipId: 'membership-1', role: 'admin' }
    mocks.recorded = []
    mocks.errors = {}
    mocks.rows = {
      user_profiles: (c) => {
        const ids = c.find((call) => call.method === 'in' && call.args[0] === 'id')?.args[1] as string[] | undefined
        const all = [
          person(STUDENT_A),
          person(STUDENT_B, { first_name: 'Alex', last_name: 'Okoro', email: null, onboarding_status: 'not_invited', created_at: '2026-11-02T10:00:00Z' }),
          person(STUDENT_C, { first_name: 'Dana', last_name: 'Lee', email: 'dana@example.com', onboarding_status: 'invited', created_at: '2026-11-03T10:00:00Z' }),
        ]
        // The look-up for another profile with an address finds nobody here.
        if (c.some((call) => call.method === 'ilike')) return []
        // Honour the filters the roster relies on so a not-yet-joined student is not reported as joined.
        const joinedOnly = c.some((call) => call.method === 'eq' && call.args[0] === 'onboarding_status' && call.args[1] === 'active')
        const rows = joinedOnly ? all.filter((row) => row.onboarding_status === 'active') : all
        return ids ? rows.filter((row) => ids.includes(row.id)) : rows
      },
      account_memberships: () => [],
      schools: () => ({ name: 'Chen Tutoring' }),
      // The product course the Students pages put people on (kind = 'course', not the sample).
      courses: () => [{ id: COURSE_ID, name: 'Algebra 1' }],
    }
    mocks.from.mockImplementation((table: string) => builder(table))
    mocks.rpc.mockResolvedValue({ data: null, error: null })
    mocks.invitation.mockResolvedValue({ token: 'tok', expiresAt: '2026-12-08T00:00:00Z' })
    mocks.hold.mockResolvedValue(undefined)
    mocks.email.mockResolvedValue(undefined)
    mocks.teaching.mockResolvedValue({ subjectIds: ['s1'], programmeIds: [COURSE_ID], subProgrammeIds: [] })
    mocks.teachingIds.mockResolvedValue([STUDENT_A])
    mocks.hint.mockResolvedValue(true)
  })

  describe('who sees which students', () => {
    it('shows an admin every student, newest first, with the status of each', async () => {
      const { status, body } = await request(base)
      expect(status).toBe(200)
      expect(body.data.map((row: any) => row.id)).toEqual([STUDENT_C, STUDENT_B, STUDENT_A])
      expect(body.data.map((row: any) => row.status)).toEqual(['invited', 'no_email', 'joined'])
      expect(body.pagination).toMatchObject({ page: 1, page_size: 25, total: 3 })
      expect(mocks.teaching).not.toHaveBeenCalled()
    })

    it('shows an agency tutor only the students on their courses', async () => {
      mocks.account = { id: 'account-1', membershipId: 'membership-2', role: 'tutor' }
      mocks.user = { id: TUTOR_ID }
      const { status, body } = await request(base)
      expect(status).toBe(200)
      expect(body.data.map((row: any) => row.id)).toEqual([STUDENT_A])
      expect(mocks.teaching).toHaveBeenCalledWith(expect.objectContaining({ personId: TUTOR_ID, accountId: 'account-1', role: 'tutor' }))
    })

    it('shows a tutor with no courses an empty list', async () => {
      mocks.account = { id: 'account-1', membershipId: 'membership-2', role: 'tutor' }
      mocks.teachingIds.mockResolvedValue([])
      const { body } = await request(base)
      expect(body.data).toEqual([])
      expect(body.has_students).toBe(false)
    })

    it('hides a student who is not on the tutor courses', async () => {
      mocks.account = { id: 'account-1', membershipId: 'membership-2', role: 'tutor' }
      expect((await request(`/${STUDENT_B}`)).status).toBe(404)
      expect((await request(`/${STUDENT_A}`)).status).toBe(200)
    })

    it('does not show a student from another account to an admin', async () => {
      mocks.rows.user_profiles = () => [person(STUDENT_A, { school_id: 'other-account' })]
      expect((await request(`/${STUDENT_A}`)).status).toBe(404)
    })

    it('filters by status and search, keeping the page in range', async () => {
      const invited = await request('/?status=invited')
      expect(invited.body.data.map((row: any) => row.id)).toEqual([STUDENT_C])
      const searched = await request('/?q=okoro&page=9')
      expect(searched.body.data.map((row: any) => row.id)).toEqual([STUDENT_B])
      expect(searched.body.pagination.page).toBe(1)
      expect(searched.body.has_students).toBe(true)
    })

    it('rejects an unknown status', async () => {
      expect((await request('/?status=gone')).status).toBe(400)
    })
  })

  describe('what only admins can do', () => {
    it.each([
      ['POST', '/', { first_name: 'Sam' }],
      ['POST', '/import', { rows: [{ first_name: 'Sam' }] }],
      ['POST', '/import/check', { rows: [{ first_name: 'Sam' }] }],
      ['GET', '/export', undefined],
      ['PATCH', `/${STUDENT_A}`, { goal: 'x' }],
      ['PUT', `/${STUDENT_A}/recording-consent`, { given: true }],
      ['PUT', `/${STUDENT_A}/recording-access`, { allowed: false }],
      ['POST', `/${STUDENT_C}/resend-invite`, undefined],
      ['DELETE', `/${STUDENT_A}`, undefined],
      ['POST', `/${STUDENT_A}/courses`, { course_id: COURSE_ID }],
      ['DELETE', `/${STUDENT_A}/courses/${COURSE_ID}`, undefined],
    ])('refuses a tutor on %s %s', async (method, path, body) => {
      mocks.account = { id: 'account-1', membershipId: 'membership-2', role: 'tutor' }
      const result = await request(path, { method, body })
      expect(result.status).toBe(403)
      expect(mocks.rpc).not.toHaveBeenCalled()
      expect(wrote('user_profiles', 'update')).toHaveLength(0)
    })
  })

  describe('Add student (STU-03)', () => {
    it('adds a student with an email, sends the invitation and leaves consent unticked', async () => {
      mocks.rpc.mockResolvedValue({ data: [{ row: 1, ok: true, student_profile_id: STUDENT_C, created: true, onboarding_status: 'not_invited' }], error: null })
      mocks.rows.user_profiles = () => []
      const { status, body } = await request(base, { method: 'POST', body: { first_name: 'Sam', last_name: 'Ng', email: 'Sam@Example.com', course_id: COURSE_ID, timezone: 'Europe/London' } })
      expect(status).toBe(201)
      expect(body.data).toEqual({ id: STUDENT_C, created: true, invited: true, invitation_failed: false })
      expect(mocks.rpc).toHaveBeenCalledWith('import_roster_students', expect.objectContaining({
        p_school_id: 'account-1',
        p_rows: [expect.objectContaining({ email: 'sam@example.com' })],
      }))
      // The import no longer carries a programme; the course is attached by the database after the invitation exists.
      expect((mocks.rpc.mock.calls.find(([name]) => name === 'import_roster_students')![1] as any).p_rows[0]).not.toHaveProperty('programme_id')
      expect(mocks.rpc).toHaveBeenCalledWith('attach_students_to_course', { p_school_id: 'account-1', p_invited_by: ADMIN_ID, p_course_id: COURSE_ID, p_student_ids: [STUDENT_C] })
      expect(calls('courses')[0].calls).toContainEqual({ method: 'eq', args: ['kind', 'course'] })
      expect(calls('courses')[0].calls).toContainEqual({ method: 'eq', args: ['is_sample', false] })
      expect(wrote('user_profiles', 'update')[0].args[0]).toEqual({ timezone: 'Europe/London' })
      expect(wrote('student_details', 'upsert')).toHaveLength(0)
      expect(mocks.email).toHaveBeenCalledWith(expect.objectContaining({ to: 'sam@example.com', schoolName: 'Chen Tutoring', programmeName: 'Algebra 1' }))
    })

    it('records consent only when the box was ticked', async () => {
      mocks.rpc.mockResolvedValue({ data: [{ row: 1, ok: true, student_profile_id: STUDENT_C, created: true, onboarding_status: 'not_invited' }], error: null })
      mocks.rows.user_profiles = () => []
      await request(base, { method: 'POST', body: { first_name: 'Sam', email: 'sam@example.com', recording_consent: true } })
      expect(wrote('student_details', 'upsert')[0].args[0]).toMatchObject({ school_id: 'account-1', student_id: STUDENT_C, recording_consent: true, recording_consent_by: ADMIN_ID })
    })

    it('adds a student with no email: no invitation, and the database puts them on the course', async () => {
      mocks.rpc.mockImplementation(async (name: string) => (name === 'increment_user_sequence' ? { data: 12, error: null } : { data: null, error: null }))
      // Nobody called Sam yet, and the insert returns the new profile.
      mocks.rows.user_profiles = (c) => (c.some((call) => call.method === 'insert') ? { id: STUDENT_C } : [])
      const { status, body } = await request(base, { method: 'POST', body: { first_name: 'Sam', course_id: COURSE_ID } })
      expect(status).toBe(201)
      expect(body.data).toMatchObject({ id: STUDENT_C, invited: false })
      expect(wrote('user_profiles', 'insert')[0].args[0]).toMatchObject({ email: null, role: 'student', school_id: 'account-1', kanvise_user_id: 'KNV-STU-00012' })
      expect(mocks.rpc).toHaveBeenCalledWith('attach_students_to_course', { p_school_id: 'account-1', p_invited_by: ADMIN_ID, p_course_id: COURSE_ID, p_student_ids: [STUDENT_C] })
      expect(wrote('enrolments', 'insert')).toHaveLength(0)
      expect(mocks.email).not.toHaveBeenCalled()
      expect(mocks.rpc).not.toHaveBeenCalledWith('import_roster_students', expect.anything())
    })

    it.each([
      [{ email: 'sam@example.com' }, 'Add a first or last name.'],
      [{ first_name: 'Sam', email: 'nope' }, "That email doesn't look right."],
      [{ first_name: 'Sam', phone: '08012345678' }, "That phone number doesn't look right. Include the country code."],
    ])('rejects %j with the spec wording', async (payload, message) => {
      const { status, body } = await request(base, { method: 'POST', body: payload })
      expect(status).toBe(400)
      expect(body.error).toBe(message)
      expect(mocks.rpc).not.toHaveBeenCalled()
    })

    it('accepts a phone number with spaces and a country code', async () => {
      mocks.rpc.mockResolvedValue({ data: [{ row: 1, ok: true, student_profile_id: STUDENT_C, created: true, onboarding_status: 'not_invited' }], error: null })
      mocks.rows.user_profiles = () => []
      const { status } = await request(base, { method: 'POST', body: { first_name: 'Sam', email: 'sam@example.com', phone: '+234 801 234 5678' } })
      expect(status).toBe(201)
      expect(mocks.rpc).toHaveBeenCalledWith('import_roster_students', expect.objectContaining({ p_rows: [expect.objectContaining({ phone: '+2348012345678' })] }))
    })

    it('reports a duplicate email with the student to open', async () => {
      const { status, body } = await request(base, { method: 'POST', body: { first_name: 'Casey', last_name: 'Davis', email: 'CASEY@example.com' } })
      expect(status).toBe(409)
      expect(body).toMatchObject({ code: 'DUPLICATE_STUDENT', details: { student_id: STUDENT_A, name: 'Casey Davis' } })
      expect(mocks.rpc).not.toHaveBeenCalled()
    })

    it('treats the same full name with no email as a duplicate', async () => {
      const { status, body } = await request(base, { method: 'POST', body: { first_name: 'alex', last_name: 'OKORO' } })
      expect(status).toBe(409)
      expect(body.details.student_id).toBe(STUDENT_B)
    })

    it('refuses a course that is not in the account', async () => {
      mocks.rows.user_profiles = () => []
      mocks.rows.courses = () => []
      const { status, body } = await request(base, { method: 'POST', body: { first_name: 'Sam', email: 'sam@example.com', course_id: COURSE_ID } })
      expect(status).toBe(400)
      expect(body.code).toBe('COURSE_NOT_FOUND')
      expect(mocks.rpc).not.toHaveBeenCalled()
    })

    it('does not report success when the student could not be put on the course', async () => {
      vi.spyOn(console, 'error').mockImplementation(() => {})
      mocks.rpc.mockImplementation(async (name: string) => (name === 'attach_students_to_course'
        ? { data: { enrolled: 0, pending: 0, already: 0, skipped: 1 }, error: null }
        : { data: [{ row: 1, ok: true, student_profile_id: STUDENT_C, created: true, onboarding_status: 'not_invited' }], error: null }))
      mocks.rows.user_profiles = () => []
      const { status, body } = await request(base, { method: 'POST', body: { first_name: 'Sam', email: 'sam@example.com', course_id: COURSE_ID } })
      expect(status).toBe(503)
      expect(body.code).toBe('STUDENT_CREATE_FAILED')
    })
  })

  describe('Import a list (STU-04)', () => {
    const rows = [
      { first_name: 'New', last_name: 'One', email: 'one@example.com' },
      { first_name: '', last_name: '', email: 'two@example.com' },
      { first_name: 'Casey', last_name: 'Davis', email: 'casey@example.com' },
      { first_name: 'New', last_name: 'One', email: 'one@example.com' },
      { first_name: 'Bad', email: 'bad' },
      { first_name: 'Far', email: 'far@example.com', phone: '12' },
    ]

    it('marks each row: no name, already a student, repeated in the file, wrong email and phone', async () => {
      const { status, body } = await request('/import/check', { method: 'POST', body: { rows } })
      expect(status).toBe(200)
      expect(body.data.rows.map((row: any) => row.problems)).toEqual([
        [], ['Add a first or last name.'], [], [], ["That email doesn't look right."], ["That phone number doesn't look right. Include the country code."],
      ])
      expect(body.data.rows.map((row: any) => row.duplicate)).toEqual([false, false, true, true, false, false])
      expect(body.data).toMatchObject({ ready: 1, need_fixing: 3, already_added: 2 })
    })

    it('adds the ready rows, skips the rest and says why', async () => {
      mocks.rpc.mockResolvedValue({ data: [{ row: 1, ok: true, student_profile_id: STUDENT_C, created: true, onboarding_status: 'not_invited' }], error: null })
      const { status, body } = await request('/import', { method: 'POST', body: { rows, send_invitations: true } })
      expect(status).toBe(201)
      expect(body.data).toMatchObject({ added: 1, skipped: 5, invited: 1 })
      expect(body.data.skipped_rows).toContainEqual({ row: 3, reason: 'Already a student' })
      expect(body.data.skipped_rows).toContainEqual({ row: 2, reason: 'Add a first or last name.' })
      expect(mocks.rpc).toHaveBeenCalledTimes(1)
    })

    it('refuses the whole batch when problem rows are not to be skipped', async () => {
      const { status } = await request('/import', { method: 'POST', body: { rows, skip_problem_rows: false } })
      expect(status).toBe(400)
      expect(mocks.rpc).not.toHaveBeenCalled()
    })

    it('does not send invitations when the box is unticked', async () => {
      mocks.rpc.mockResolvedValue({ data: [{ row: 1, ok: true, student_profile_id: STUDENT_C, created: true, onboarding_status: 'not_invited' }], error: null })
      const { body } = await request('/import', { method: 'POST', body: { rows: [rows[0]], send_invitations: false } })
      expect(body.data).toMatchObject({ added: 1, invited: 0 })
      expect(mocks.email).not.toHaveBeenCalled()
    })

    it('takes at most 50 rows in a batch and 500 in a check', async () => {
      const many = Array.from({ length: 51 }, (_, index) => ({ first_name: `S${index}` }))
      expect((await request('/import', { method: 'POST', body: { rows: many } })).status).toBe(400)
      expect((await request('/import/check', { method: 'POST', body: { rows: many } })).status).toBe(200)
    })
  })

  describe('Student page, edit, consent and invitations', () => {
    it('returns the summary with consent and who recorded it', async () => {
      mocks.rows.student_details = () => [{ student_id: STUDENT_A, goal: 'Pass the test', recording_consent: true, recording_consent_by: ADMIN_ID, recording_consent_at: '2026-11-03T09:00:00Z', can_watch_recordings: false }]
      const { body } = await request(`/${STUDENT_A}`)
      expect(body.data).toMatchObject({ id: STUDENT_A, status: 'joined', goal: 'Pass the test', can_manage: true })
      expect(body.data.recording).toMatchObject({ consent: true, recorded_at: '2026-11-03T09:00:00Z', can_watch: false })
    })

    it('shows a tutor the page without management rights', async () => {
      mocks.account = { id: 'account-1', membershipId: 'membership-2', role: 'tutor' }
      const { body } = await request(`/${STUDENT_A}`)
      expect(body.data.can_manage).toBe(false)
      expect(body.data.recording.consent).toBe(false)
    })

    it('records and withdraws consent with who and when', async () => {
      const given = await request(`/${STUDENT_A}/recording-consent`, { method: 'PUT', body: { given: true } })
      expect(given.status).toBe(200)
      expect(wrote('student_details', 'upsert')[0].args[0]).toMatchObject({ student_id: STUDENT_A, recording_consent: true, recording_consent_by: ADMIN_ID })
      await request(`/${STUDENT_A}/recording-consent`, { method: 'PUT', body: { given: false } })
      expect(wrote('student_details', 'upsert')[1].args[0]).toMatchObject({ recording_consent: false })
    })

    it('adds an email to a student who had none and invites them', async () => {
      const { status, body } = await request(`/${STUDENT_B}`, { method: 'PATCH', body: { email: 'alex@example.com' } })
      expect(status).toBe(200)
      expect(body.invited).toBe(true)
      expect(wrote('user_profiles', 'update')[0].args[0]).toMatchObject({ email: 'alex@example.com', first_name: 'Alex', last_name: 'Okoro' })
      expect(mocks.email).toHaveBeenCalledWith(expect.objectContaining({ to: 'alex@example.com' }))
    })

    describe('a joined student keeps their own details (STU-07)', () => {
      const LOCKED_MESSAGE = "Casey keeps these details up to date on their own Me page, so they can't be changed here."
      const OTHER_HOME = '10000000-0000-4000-8000-0000000000ab'
      // Casey is joined here. In the second fixture Casey also belongs to a second
      // account. Nothing else differs, so any difference in the answer would be a leak.
      const fixtures = [
        ['no other account', []],
        ['another account', [{ id: 'm-b', person_id: STUDENT_A, school_id: 'account-2', role: 'learner', status: 'active' }]],
      ] as const

      function useFixture(elsewhere: readonly Record<string, unknown>[]) {
        mocks.rows.account_memberships = (c) => {
          const school = c.find((call) => call.method === 'eq' && call.args[0] === 'school_id')?.args[1]
          const all = [{ id: 'm-a', person_id: STUDENT_A, school_id: 'account-1', role: 'learner', status: 'active' }, ...elsewhere]
          return school ? all.filter((row) => row.school_id === school) : all
        }
      }
      function expectNothingSaved() {
        expect(wrote('user_profiles', 'update')).toHaveLength(0)
        expect(wrote('student_details', 'upsert')).toHaveLength(0)
        expect(wrote('account_invitations', 'update')).toHaveLength(0)
        expect(mocks.rpc).not.toHaveBeenCalled()
        expect(mocks.invitation).not.toHaveBeenCalled()
        expect(mocks.email).not.toHaveBeenCalled()
      }

      it.each([
        ['first name', { first_name: 'Kay' }],
        ['last name', { last_name: 'Jones' }],
        ['email', { email: 'new@example.com' }],
        ['email cleared', { email: '' }],
        ['phone', { phone: '+442071234567' }],
        ['timezone', { timezone: 'Africa/Lagos' }],
      ])('refuses a change to the %s, saves nothing and answers the same with or without another account', async (_label, change) => {
        const answers = []
        for (const [, elsewhere] of fixtures) {
          mocks.recorded = []
          vi.clearAllMocks()
          useFixture(elsewhere)
          answers.push(await request(`/${STUDENT_A}`, { method: 'PATCH', body: change }))
          expectNothingSaved()
        }
        expect(answers[0]).toEqual(answers[1])
        expect(answers[0].status).toBe(409)
        expect(answers[0].body).toEqual({ error: LOCKED_MESSAGE, code: 'STUDENT_DETAILS_LOCKED' })
      })

      it('refuses the whole request, goal included, when a locked field changes', async () => {
        const { status, body } = await request(`/${STUDENT_A}`, { method: 'PATCH', body: { phone: '+442071234567', goal: 'Ready for the end-of-term test' } })
        expect(status).toBe(409)
        expect(body.code).toBe('STUDENT_DETAILS_LOCKED')
        expectNothingSaved()
      })

      it('decides before any validation, so a bad value gets the same answer as a good one', async () => {
        for (const change of [{ phone: 'not a number' }, { email: 'nonsense' }, { timezone: 'Mars/Base' }, { first_name: '', last_name: '' }, { email: 'dana@example.com' }]) {
          mocks.recorded = []
          const { status, body } = await request(`/${STUDENT_A}`, { method: 'PATCH', body: change })
          expect(status).toBe(409)
          expect(body).toEqual({ error: LOCKED_MESSAGE, code: 'STUDENT_DETAILS_LOCKED' })
          expectNothingSaved()
        }
      })

      it('names a student with no first name as "This student"', async () => {
        const rows = mocks.rows.user_profiles
        mocks.rows.user_profiles = (c) => (rows(c) as any[]).map((row) => (row.id === STUDENT_A ? { ...row, first_name: '' } : row))
        const { status, body } = await request(`/${STUDENT_A}`, { method: 'PATCH', body: { last_name: 'Jones' } })
        expect(status).toBe(409)
        expect(body.error).toBe("This student keeps these details up to date on their own Me page, so they can't be changed here.")
      })

      it('accepts the stored values sent back unchanged, writes nothing to the profile and still saves the goal', async () => {
        const rows = mocks.rows.user_profiles
        mocks.rows.user_profiles = (c) => (rows(c) as any[]).map((row) => (row.id === STUDENT_A ? { ...row, phone: '+44 20 7123 4567', timezone: 'Europe/London' } : row))
        const answers = []
        for (const [, elsewhere] of fixtures) {
          mocks.recorded = []
          useFixture(elsewhere)
          // The dialog resends what it was given, with the case and spacing the person may have typed.
          answers.push(await request(`/${STUDENT_A}`, {
            method: 'PATCH',
            body: { first_name: 'Casey', last_name: 'Davis', email: 'Casey@Example.com ', phone: '+442071234567', timezone: 'Europe/London', goal: 'Pass the test' },
          }))
          expect(wrote('user_profiles', 'update')).toHaveLength(0)
          expect(wrote('student_details', 'upsert')[0].args[0]).toMatchObject({ student_id: STUDENT_A, goal: 'Pass the test' })
        }
        expect(answers[0]).toEqual(answers[1])
        expect(answers[0].status).toBe(200)
        expect(answers[0].body.invited).toBe(false)
      })

      it('saves a goal-only request for a joined student, the same with or without another account', async () => {
        const answers = []
        for (const [, elsewhere] of fixtures) {
          mocks.recorded = []
          useFixture(elsewhere)
          answers.push(await request(`/${STUDENT_A}`, { method: 'PATCH', body: { goal: 'Ready for the end-of-term test' } }))
          expect(wrote('student_details', 'upsert')[0].args[0]).toMatchObject({ school_id: 'account-1', student_id: STUDENT_A, goal: 'Ready for the end-of-term test' })
          expect(wrote('user_profiles', 'update')).toHaveLength(0)
        }
        expect(answers[0]).toEqual(answers[1])
        expect(answers[0].status).toBe(200)
      })

      it('locks a joined student whose profile has another account as home, with the same answer', async () => {
        const rows = mocks.rows.user_profiles
        mocks.rows.user_profiles = (c) => {
          const ids = c.find((call) => call.method === 'in' && call.args[0] === 'id')?.args[1] as string[] | undefined
          return ids && ids.includes(OTHER_HOME) ? [person(OTHER_HOME, { school_id: 'account-2' })] : rows(c)
        }
        mocks.rows.account_memberships = () => [{ id: 'm-x', person_id: OTHER_HOME, school_id: 'account-1', role: 'learner', status: 'active' }]
        const { status, body } = await request(`/${OTHER_HOME}`, { method: 'PATCH', body: { phone: '+442071234567' } })
        expect(status).toBe(409)
        expect(body).toEqual({ error: LOCKED_MESSAGE, code: 'STUDENT_DETAILS_LOCKED' })
        expectNothingSaved()
      })

      it('does not mention any other account in the answer', async () => {
        useFixture(fixtures[1][1])
        const { body } = await request(`/${STUDENT_A}`, { method: 'PATCH', body: { first_name: 'Kay' } })
        expect(JSON.stringify(body)).not.toMatch(/another account|other account|elsewhere|belongs to|NOT_YOURS/i)
      })
    })

    describe('a student who has not joined can still be edited', () => {
      it("never writes the profile of an unjoined student whose home is another account, answers like any edit, and saves the goal (known limit)", async () => {
        const OTHER = '10000000-0000-4000-8000-0000000000ac'
        const base = mocks.rows.user_profiles
        mocks.rows.user_profiles = (c) => {
          const rows = base(c) as any[]
          const ids = c.find((call) => call.method === 'in' && call.args[0] === 'id')?.args[1] as string[] | undefined
          return ids && ids.includes(OTHER) ? [person(OTHER, { school_id: 'account-2', onboarding_status: 'invited' })] : rows
        }
        mocks.rows.account_memberships = () => [{ id: 'm-x', person_id: OTHER, school_id: 'account-1', role: 'learner', status: 'active' }]
        // The edit answers like any other successful edit and writes nothing to the profile.
        const ignored = await request(`/${OTHER}`, { method: 'PATCH', body: { phone: '+442071234567' } })
        expect(ignored.status).toBe(200)
        expect(JSON.stringify(ignored.body)).not.toMatch(/another account|belongs to|NOT_YOURS/i)
        expect(wrote('user_profiles', 'update')).toHaveLength(0)
        const goal = await request(`/${OTHER}`, { method: 'PATCH', body: { goal: 'Pass maths' } })
        expect(goal.status).toBe(200)
        expect(wrote('user_profiles', 'update')).toHaveLength(0)
        expect(wrote('student_details', 'upsert')[0].args[0]).toMatchObject({ goal: 'Pass maths' })
      })

      it('changes the name, phone and timezone of an invited student this account owns', async () => {
        const { status, body } = await request(`/${STUDENT_C}`, { method: 'PATCH', body: { first_name: 'Dani', phone: '+442071234567', timezone: 'Europe/London' } })
        expect(status).toBe(200)
        expect(body.invited).toBe(false)
        expect(wrote('user_profiles', 'update')[0].args[0]).toMatchObject({ first_name: 'Dani', last_name: 'Lee', phone: '+442071234567', timezone: 'Europe/London', email: 'dana@example.com' })
      })

      it('changes the name of a student with no email', async () => {
        const { status } = await request(`/${STUDENT_B}`, { method: 'PATCH', body: { last_name: 'Okoye' } })
        expect(status).toBe(200)
        expect(wrote('user_profiles', 'update')[0].args[0]).toMatchObject({ first_name: 'Alex', last_name: 'Okoye' })
      })
    })

    it('rejects a rename that matches another student', async () => {
      const { status } = await request(`/${STUDENT_B}`, { method: 'PATCH', body: { first_name: 'Dana', last_name: 'Lee' } })
      // Dana Lee has an email, so only an email match is a duplicate.
      expect(status).toBe(200)
      const clash = await request(`/${STUDENT_B}`, { method: 'PATCH', body: { first_name: 'Alex', last_name: 'Okoro', email: 'dana@example.com' } })
      expect(clash.status).toBe(409)
    })

    it('resends an invitation and names the address', async () => {
      mocks.rows.account_invitations = () => [{ student_profile_id: STUDENT_C, created_at: new Date(Date.now() - 3 * 86_400_000).toISOString() }]
      const { status, body } = await request(`/${STUDENT_C}/resend-invite`, { method: 'POST' })
      expect(status).toBe(200)
      expect(body.data.email).toBe('dana@example.com')
      expect(mocks.email).toHaveBeenCalledTimes(1)
    })

    it('does not resend within an hour', async () => {
      mocks.rows.account_invitations = () => [{ student_profile_id: STUDENT_C, created_at: new Date(Date.now() - 10 * 60_000).toISOString() }]
      const { status, body } = await request(`/${STUDENT_C}/resend-invite`, { method: 'POST' })
      expect(status).toBe(429)
      expect(body).toMatchObject({ code: 'RECENTLY_SENT', error: 'Sent less than an hour ago.' })
      expect(mocks.email).not.toHaveBeenCalled()
    })

    it('does not resend to a joined student or one with no email', async () => {
      expect((await request(`/${STUDENT_A}/resend-invite`, { method: 'POST' })).status).toBe(409)
      expect((await request(`/${STUDENT_B}/resend-invite`, { method: 'POST' })).status).toBe(400)
    })

    it('removes a student through the account removal function', async () => {
      mocks.rpc.mockResolvedValue({ data: { found: true }, error: null })
      const { status } = await request(`/${STUDENT_A}`, { method: 'DELETE' })
      expect(status).toBe(200)
      expect(mocks.rpc).toHaveBeenCalledWith('remove_user_from_school', { p_target_user_id: STUDENT_A, p_school_id: 'account-1' })
    })

    it('revokes the membership of a student who joined from another account', async () => {
      mocks.rpc.mockResolvedValue({ data: { found: false }, error: null })
      const { status } = await request(`/${STUDENT_A}`, { method: 'DELETE' })
      expect(status).toBe(200)
      expect(wrote('student_centre_memberships', 'update')[0].args[0]).toMatchObject({ status: 'revoked' })
    })
  })


  describe('Courses card (STU-05)', () => {
    const attach = (id: string) => ({ p_school_id: 'account-1', p_invited_by: ADMIN_ID, p_course_id: COURSE_ID, p_student_ids: [id] })

    it('puts a student on a product course through the database, which decides who waits', async () => {
      mocks.rpc.mockResolvedValue({ data: { enrolled: 1, pending: 0, already: 0, skipped: 0 }, error: null })
      const { status } = await request(`/${STUDENT_A}/courses`, { method: 'POST', body: { course_id: COURSE_ID } })
      expect(status).toBe(201)
      expect(mocks.rpc).toHaveBeenCalledWith('attach_students_to_course', attach(STUDENT_A))
      // No direct writes: a joined student is enrolled and an invited one waits, both inside the function.
      expect(wrote('enrolments', 'insert')).toHaveLength(0)
      expect(wrote('pending_student_enrolments', 'upsert')).toHaveLength(0)
    })

    it('does the same for an invited student', async () => {
      await request(`/${STUDENT_C}/courses`, { method: 'POST', body: { course_id: COURSE_ID } })
      expect(mocks.rpc).toHaveBeenCalledWith('attach_students_to_course', attach(STUDENT_C))
    })

    it('is safe to repeat when the student is already on the course', async () => {
      mocks.rpc.mockResolvedValue({ data: { enrolled: 0, pending: 0, already: 1, skipped: 0 }, error: null })
      const { status } = await request(`/${STUDENT_A}/courses`, { method: 'POST', body: { course_id: COURSE_ID } })
      expect(status).toBe(201)
    })

    it('refuses a programme, a subject, the sample or a course from another account', async () => {
      mocks.rows.courses = () => []
      expect((await request(`/${STUDENT_A}/courses`, { method: 'POST', body: { course_id: COURSE_ID } })).status).toBe(400)
      expect(mocks.rpc).not.toHaveBeenCalled()
      const filters = calls('courses')[0].calls
      expect(filters).toContainEqual({ method: 'eq', args: ['kind', 'course'] })
      expect(filters).toContainEqual({ method: 'eq', args: ['is_sample', false] })
      expect(filters).toContainEqual({ method: 'eq', args: ['status', 'active'] })
      expect(filters).toContainEqual({ method: 'eq', args: ['school_id', 'account-1'] })
    })

    it('answers 400 when the database says the course cannot take students', async () => {
      mocks.rpc.mockResolvedValue({ data: null, error: { code: 'P0001', message: 'COURSE_NOT_AVAILABLE' } })
      expect((await request(`/${STUDENT_A}/courses`, { method: 'POST', body: { course_id: COURSE_ID } })).body.code).toBe('COURSE_NOT_FOUND')
    })

    it('takes a student off a course, enrolled or waiting, and keeps the student', async () => {
      const { status } = await request(`/${STUDENT_A}/courses/${COURSE_ID}`, { method: 'DELETE' })
      expect(status).toBe(200)
      for (const table of ['enrolments', 'pending_student_enrolments']) {
        expect(wrote(table, 'delete')).toHaveLength(1)
        expect(calls(table).find((entry) => entry.calls.some((call) => call.method === 'delete'))!.calls)
          .toContainEqual({ method: 'or', args: [`programme_id.eq.${COURSE_ID},course_id.eq.${COURSE_ID}`] })
      }
      expect(wrote('user_profiles', 'update')).toHaveLength(0)
    })

    it('shows a course waiting for an invited student, and an older programme link marked as one', async () => {
      mocks.rows.pending_student_enrolments = (filters) => (filters.some((call) => call.method === 'not' && call.args[0] === 'course_id')
        ? [{ student_profile_id: STUDENT_C, course: { id: COURSE_ID, name: 'Algebra 1', colour: 'rose' } }]
        : [{ student_profile_id: STUDENT_C, programme_id: 'p1', programmes: { id: 'p1', name: 'Old programme' } }])
      const { body } = await request(base)
      expect(body.data.find((row: any) => row.id === STUDENT_C).courses).toEqual([{ id: 'p1', name: 'Old programme', legacy: true }, { id: COURSE_ID, name: 'Algebra 1', colour: 'rose' }])
    })

    it('marks an enrolment on an older subject or programme, not on a product course', async () => {
      mocks.rows.enrolments = () => [
        { student_id: STUDENT_A, programme_id: null, sub_programme_id: null, course_id: COURSE_ID, programmes: null, sub_programmes: null, courses: { id: COURSE_ID, name: 'Algebra 1', programme_id: null, kind: 'course', colour: 'cyan' } },
        { student_id: STUDENT_A, programme_id: null, sub_programme_id: null, course_id: 's9', programmes: null, sub_programmes: null, courses: { id: 's9', name: 'Standalone subject', programme_id: null, kind: 'subject', colour: 'teal' } },
        { student_id: STUDENT_A, programme_id: 'p1', sub_programme_id: null, course_id: null, programmes: { id: 'p1', name: 'Old programme' }, sub_programmes: null, courses: null },
      ]
      const { body } = await request(base)
      // Only a product course carries its colour; an older link has no course page to match.
      expect(body.data.find((row: any) => row.id === STUDENT_A).courses).toEqual([
        { id: COURSE_ID, name: 'Algebra 1', colour: 'cyan' },
        { id: 's9', name: 'Standalone subject', legacy: true },
        { id: 'p1', name: 'Old programme', legacy: true },
      ])
    })

    it('filters the list by a product course: enrolled students and those waiting to accept', async () => {
      mocks.rows.enrolments = (filters) => (filters.some((call) => call.method === 'or') ? [{ student_id: STUDENT_A }] : [])
      mocks.rows.pending_student_enrolments = (filters) => (filters.some((call) => call.method === 'eq' && call.args[0] === 'course_id') ? [{ student_profile_id: STUDENT_C }] : [])
      const { status, body } = await request(`/?course_id=${COURSE_ID}`)
      expect(status).toBe(200)
      expect(body.data.map((row: any) => row.id).sort()).toEqual([STUDENT_A, STUDENT_C].sort())
      const enrolments = calls('enrolments').find((entry) => entry.calls.some((call) => call.method === 'or'))!
      expect(enrolments.calls).toContainEqual({ method: 'or', args: [`programme_id.eq.${COURSE_ID},course_id.eq.${COURSE_ID}`] })
    })
  })

  describe('Export (STU-10)', () => {
    it('gives an admin the template columns plus courses and status', async () => {
      const { status, body } = await request('/export?status=joined')
      expect(status).toBe(200)
      expect(body.data).toEqual([expect.objectContaining({ first_name: 'Casey', email: 'casey@example.com', recording_consent: 'no', status: 'joined', courses: '' })])
    })
  })

  describe('Student notes (STU-06)', () => {
    const note = (over: Record<string, unknown> = {}) => ({ id: NOTE_ID, author_id: TUTOR_ID, body: 'Prefers WhatsApp after 6 pm', pinned: false, edited_at: null, created_at: '2026-11-27T10:00:00Z', ...over })

    it('lets a tutor add a note about a student on their courses', async () => {
      mocks.account = { id: 'account-1', membershipId: 'membership-2', role: 'tutor' }
      mocks.user = { id: TUTOR_ID }
      mocks.rows.student_notes = () => note()
      const { status, body } = await request(`/${STUDENT_A}/notes`, { method: 'POST', body: { body: '  Prefers WhatsApp after 6 pm ' } })
      expect(status).toBe(201)
      expect(wrote('student_notes', 'insert')[0].args[0]).toMatchObject({ student_id: STUDENT_A, author_id: TUTOR_ID, body: 'Prefers WhatsApp after 6 pm' })
      expect(body.data.can_change).toBe(true)
    })

    it('does not let a tutor note a student who is not on their courses', async () => {
      mocks.account = { id: 'account-1', membershipId: 'membership-2', role: 'tutor' }
      const { status } = await request(`/${STUDENT_B}/notes`, { method: 'POST', body: { body: 'Hello' } })
      expect(status).toBe(404)
      expect(wrote('student_notes', 'insert')).toHaveLength(0)
    })

    it('limits a note to 2,000 characters', async () => {
      expect((await request(`/${STUDENT_A}/notes`, { method: 'POST', body: { body: 'x'.repeat(2001) } })).status).toBe(400)
      expect((await request(`/${STUDENT_A}/notes`, { method: 'POST', body: { body: '   ' } })).status).toBe(400)
    })

    it('marks an edited note and lets only the author or an admin change it', async () => {
      mocks.account = { id: 'account-1', membershipId: 'membership-2', role: 'tutor' }
      mocks.user = { id: '00000000-0000-4000-8000-000000000009' }
      mocks.rows.student_notes = () => note()
      const stranger = await request(`/${STUDENT_A}/notes/${NOTE_ID}`, { method: 'PATCH', body: { body: 'Changed' } })
      expect(stranger.status).toBe(403)
      expect((await request(`/${STUDENT_A}/notes/${NOTE_ID}`, { method: 'DELETE' })).status).toBe(403)

      mocks.user = { id: TUTOR_ID }
      const own = await request(`/${STUDENT_A}/notes/${NOTE_ID}`, { method: 'PATCH', body: { body: 'Changed' } })
      expect(own.status).toBe(200)
      const update = wrote('student_notes', 'update').find((call) => (call.args[0] as any).body)
      expect(update?.args[0]).toMatchObject({ body: 'Changed' })
      expect((update?.args[0] as any).edited_at).toBeTruthy()
    })

    it('lets an admin delete any note', async () => {
      mocks.rows.student_notes = () => note()
      expect((await request(`/${STUDENT_A}/notes/${NOTE_ID}`, { method: 'DELETE' })).status).toBe(200)
      expect(wrote('student_notes', 'delete')).toHaveLength(1)
    })

    it('keeps one pinned note by unpinning the others first', async () => {
      mocks.rows.student_notes = () => note()
      const { status } = await request(`/${STUDENT_A}/notes/${NOTE_ID}`, { method: 'PATCH', body: { pinned: true } })
      expect(status).toBe(200)
      const updates = wrote('student_notes', 'update').map((call) => call.args[0] as any)
      expect(updates[0]).toEqual({ pinned: false })
      expect(updates[1]).toMatchObject({ pinned: true })
      expect(updates[1].edited_at).toBeUndefined()
    })
  })
  /*
   * A person who already joined another account is never attached silently.
   * They are invited, shown here from the invitation alone, and join on accept.
   */
  describe('people who have not accepted yet (second invitations)', () => {
    let profileRead: boolean

    beforeEach(() => {
      profileRead = false
      const waitingInvitation = {
        student_profile_id: WAITING, email: 'wendy@example.com', status: 'pending',
        created_at: '2026-11-05T10:00:00Z', metadata: { first_name: 'Wendy', last_name: 'Typed' },
      }
      mocks.rows.account_invitations = (c) => {
        // A pending-invitation lookup returns the waiting person; the "when was it sent" lookup shares the row.
        const ids = c.find((call) => call.method === 'in' && call.args[0] === 'student_profile_id')?.args[1] as string[] | undefined
        return !ids || ids.includes(WAITING) ? [waitingInvitation] : []
      }
      mocks.rows.user_profiles = (c) => {
        const ids = c.find((call) => call.method === 'in' && call.args[0] === 'id')?.args[1] as string[] | undefined
        const select = c.find((call) => call.method === 'select')?.args[0]
        if (ids?.includes(WAITING)) {
          // The id-only joined check may see her; any read of her profile columns is a leak.
          if (select === 'id') return [{ id: WAITING }]
          profileRead = true
          return [person(WAITING, { school_id: 'account-2', first_name: 'Wendy', last_name: 'RealProfile', email: 'wendy@example.com', phone: '+2348000000000', timezone: 'Africa/Lagos' })]
        }
        return []
      }
    })

    it('lists a waiting person from the invitation alone, as Invited', async () => {
      const { status, body } = await request(base)
      expect(status).toBe(200)
      expect(body.data).toEqual([expect.objectContaining({ id: WAITING, first_name: 'Wendy', last_name: 'Typed', email: 'wendy@example.com', status: 'invited', invited_at: '2026-11-05T10:00:00Z' })])
      expect(JSON.stringify(body)).not.toContain('RealProfile')
      expect(JSON.stringify(body)).not.toContain('+2348000000000')
      expect(profileRead).toBe(false)
    })

    it('does not list a person who is already a member here as waiting', async () => {
      mocks.rows.account_memberships = () => [{ person_id: WAITING }]
      const { body } = await request(base)
      // A member is listed once, from their membership, not a second time from the invitation.
      const rows = body.data.filter((row: any) => row.id === WAITING)
      expect(rows).toHaveLength(1)
      expect(rows[0].last_name).toBe('RealProfile')
    })

    it('does not show waiting people to a tutor', async () => {
      mocks.account = { id: 'account-1', membershipId: 'm-2', role: 'tutor' }
      mocks.teachingIds.mockResolvedValue([])
      const { body } = await request(base)
      expect(body.data).toEqual([])
    })

    it('opens the student page for a waiting person without loading their profile', async () => {
      const { status, body } = await request(`/${WAITING}`)
      expect(status).toBe(200)
      expect(body.data).toMatchObject({ id: WAITING, first_name: 'Wendy', last_name: 'Typed', email: 'wendy@example.com', status: 'invited', phone: null, timezone: null, can_manage: true })
      expect(profileRead).toBe(false)
    })

    it('edits a waiting person like any other student, in this account\'s invitation only', async () => {
      const edit = await request(`/${WAITING}`, { method: 'PATCH', body: { first_name: 'Changed', phone: '+442071234567', timezone: 'Europe/London' } })
      expect(edit.status).toBe(200)
      expect(JSON.stringify(edit.body)).not.toMatch(/another account|belongs to|NOT_YOURS/i)
      // Only the invitation this account typed changes; the shared profile is never written or read.
      expect(wrote('user_profiles', 'update')).toHaveLength(0)
      const saved = wrote('account_invitations', 'update')[0].args[0] as any
      expect(saved.metadata).toMatchObject({ first_name: 'Changed', last_name: 'Typed', phone: '+442071234567', timezone: 'Europe/London' })
      expect(profileRead).toBe(false)

      const goal = await request(`/${WAITING}`, { method: 'PATCH', body: { goal: 'Grade 7' } })
      expect(goal.status).toBe(200)
      expect(goal.body.data.last_name).toBe('Typed')
      expect(wrote('student_details', 'upsert')[0].args[0]).toMatchObject({ school_id: 'account-1', student_id: WAITING, goal: 'Grade 7' })
      expect(profileRead).toBe(false)
    })

    /** The waiting person plus Dana, an invited student whose profile this account owns. */
    function withOwnedInvited() {
      const waitingRows = mocks.rows.user_profiles
      mocks.rows.user_profiles = (c) => {
        const ids = c.find((call) => call.method === 'in' && call.args[0] === 'id')?.args[1] as string[] | undefined
        if (ids?.includes(STUDENT_C)) return [person(STUDENT_C, { first_name: 'Dana', last_name: 'Lee', email: 'dana@example.com', onboarding_status: 'invited' })]
        return waitingRows(c)
      }
    }

    it('answers an edit of a waiting person with the same shape as an edit of a student this account owns', async () => {
      withOwnedInvited()
      const waiting = await request(`/${WAITING}`, { method: 'PATCH', body: { first_name: 'Kay', last_name: 'Typed' } })
      const owned = await request(`/${STUDENT_C}`, { method: 'PATCH', body: { first_name: 'Kay', last_name: 'Lee' } })
      expect(waiting.status).toBe(owned.status)
      expect(waiting.status).toBe(200)
      expect(Object.keys(waiting.body).sort()).toEqual(Object.keys(owned.body).sort())
      expect(Object.keys(waiting.body.data).sort()).toEqual(Object.keys(owned.body.data).sort())
      expect(waiting.body.invited).toBe(owned.body.invited)
    })

    it('shows the name, phone and timezone this account typed for a waiting person', async () => {
      mocks.rows.account_invitations = () => [{
        student_profile_id: WAITING, email: 'wendy@example.com', status: 'pending', created_at: '2026-11-05T10:00:00Z',
        metadata: { first_name: 'Wendy', last_name: 'Typed', phone: '+2348011111111', timezone: 'Africa/Lagos' },
      }]
      const { body } = await request(`/${WAITING}`)
      expect(body.data).toMatchObject({ phone: '+2348011111111', timezone: 'Africa/Lagos' })
      expect(JSON.stringify(body)).not.toContain('+2348000000000')
      expect(profileRead).toBe(false)
    })

    it('resends the invitation to the typed address', async () => {
      mocks.rows.account_invitations = () => [{ student_profile_id: WAITING, email: 'wendy@example.com', status: 'pending', created_at: new Date(Date.now() - 3 * 86_400_000).toISOString(), metadata: { first_name: 'Wendy', last_name: 'Typed' } }]
      const { status, body } = await request(`/${WAITING}/resend-invite`, { method: 'POST' })
      expect(status).toBe(200)
      expect(body.data.email).toBe('wendy@example.com')
      expect(mocks.invitation).toHaveBeenCalledWith(expect.objectContaining({ schoolId: 'account-1', role: 'student', email: 'wendy@example.com', studentProfileId: WAITING }))
      expect(profileRead).toBe(false)
    })

    it('removes a waiting person by cancelling this account\'s invitation, not by removing a member', async () => {
      mocks.rpc.mockResolvedValue({ data: { found: true, cancelled: true, status: 'waiting' }, error: null })
      const { status } = await request(`/${WAITING}`, { method: 'DELETE' })
      expect(status).toBe(200)
      expect(mocks.rpc).toHaveBeenCalledWith('cancel_student_invitation', { p_school_id: 'account-1', p_student_id: WAITING })
      expect(mocks.rpc).not.toHaveBeenCalledWith('remove_user_from_school', expect.anything())
      expect(mocks.hint).not.toHaveBeenCalled()
    })

    it('puts a waiting person on a course through the database, never as an enrolment from here', async () => {
      const { status } = await request(`/${WAITING}/courses`, { method: 'POST', body: { course_id: COURSE_ID } })
      expect(status).toBe(201)
      expect(mocks.rpc).toHaveBeenCalledWith('attach_students_to_course', { p_school_id: 'account-1', p_invited_by: ADMIN_ID, p_course_id: COURSE_ID, p_student_ids: [WAITING] })
      expect(wrote('pending_student_enrolments', 'upsert')).toHaveLength(0)
      expect(wrote('enrolments', 'insert')).toHaveLength(0)
    })

    it('keeps a person with no invitation here as not found', async () => {
      mocks.rows.account_invitations = () => []
      const { status } = await request(`/${WAITING}`)
      expect(status).toBe(404)
    })
  })

  describe('Add student: the same answer for everyone', () => {
    const newPerson = { row: 1, ok: true, student_profile_id: STUDENT_C, created: true, enrolled: false, pending: true, onboarding_status: 'not_invited', first_name: 'Wendy', last_name: 'Typed' }
    const joinedElsewhere = { row: 1, ok: true, student_profile_id: WAITING, created: false, enrolled: false, pending: true, needs_acceptance: true, onboarding_status: 'active' }
    const payload = { first_name: 'Wendy', last_name: 'Typed', email: 'wendy@example.com', course_id: COURSE_ID, timezone: 'Africa/Lagos' }

    async function add(result: Record<string, unknown>) {
      mocks.rpc.mockResolvedValue({ data: [result], error: null })
      mocks.rows.user_profiles = () => []
      mocks.invitation.mockClear()
      const out = await request(base, { method: 'POST', body: payload })
      return { ...out, invitations: mocks.invitation.mock.calls.length, emails: mocks.email.mock.calls.length }
    }

    it('returns the same status, keys, values and invitation steps for a new person and for one with a sign-in', async () => {
      const fresh = await add(newPerson)
      mocks.email.mockClear()
      const existing = await add(joinedElsewhere)
      expect(existing.status).toBe(fresh.status)
      expect(existing.status).toBe(201)
      expect(Object.keys(existing.body.data).sort()).toEqual(Object.keys(fresh.body.data).sort())
      expect(Object.keys(existing.body).sort()).toEqual(Object.keys(fresh.body).sort())
      expect({ ...existing.body.data, id: 'x' }).toEqual({ ...fresh.body.data, id: 'x' })
      expect(existing.body.data).toEqual({ id: WAITING, created: true, invited: true, invitation_failed: false })
      expect(JSON.stringify(existing.body)).not.toMatch(/needs_acceptance|has_account|already use|another account/i)
      // The same work happens in both paths: one invitation record and one email.
      expect(existing.invitations).toBe(fresh.invitations)
      expect(existing.emails).toBe(1)
      expect(fresh.invitations).toBe(1)
    })

    it('invites a person who joined another account instead of attaching them, and does not echo their profile', async () => {
      const { body } = await add(joinedElsewhere)
      expect(mocks.invitation).toHaveBeenCalledWith(expect.objectContaining({ role: 'student', email: 'wendy@example.com', studentProfileId: WAITING, schoolId: 'account-1' }))
      expect(mocks.email).toHaveBeenCalledTimes(1)
      expect(JSON.stringify(body)).not.toContain('RealProfile')
      expect(wrote('enrolments', 'insert')).toHaveLength(0)
      // The timezone typed here goes in this account's invitation, never onto the shared profile.
      expect(wrote('user_profiles', 'update')).toHaveLength(0)
    })

    it('keeps what this account typed in the invitation, so the person can be shown and edited later', async () => {
      await add(joinedElsewhere)
      expect(mocks.invitation).toHaveBeenCalledWith(expect.objectContaining({ metadata: expect.objectContaining({ first_name: 'Wendy', last_name: 'Typed', timezone: 'Africa/Lagos' }) }))
    })

    it('answers a failed invitation the same way for both', async () => {
      mocks.email.mockRejectedValue(new Error('smtp down'))
      const fresh = await add(newPerson)
      const existing = await add(joinedElsewhere)
      expect(existing.status).toBe(fresh.status)
      expect(Object.keys(existing.body.data).sort()).toEqual(Object.keys(fresh.body.data).sort())
      expect(existing.body.data).toMatchObject({ invited: false, invitation_failed: true, created: true })
      expect(fresh.body.data).toMatchObject({ invited: false, invitation_failed: true, created: true })
    })

    it('adds a list with the same result shape for every row', async () => {
      mocks.rows.user_profiles = () => []
      mocks.rpc.mockResolvedValueOnce({ data: [newPerson], error: null }).mockResolvedValueOnce({ data: [joinedElsewhere], error: null })
      const { status, body } = await request('/import', { method: 'POST', body: { rows: [
        { first_name: 'Wendy', last_name: 'Typed', email: 'wendy@example.com' },
        { first_name: 'Will', last_name: 'Other', email: 'will@example.com' },
      ] } })
      expect(status).toBe(201)
      expect(body.data).toEqual({ added: 2, skipped: 0, invited: 2, invitation_failed: 0, skipped_rows: [] })
      expect(JSON.stringify(body)).not.toMatch(/needs_acceptance|already use|another account/i)
    })

    it('does not invite a student who is already a member here', async () => {
      mocks.rpc.mockResolvedValue({ data: [{ row: 1, ok: true, student_profile_id: WAITING, created: false, enrolled: true, pending: false, onboarding_status: 'active' }], error: null })
      const { body } = await request(base, { method: 'POST', body: { first_name: 'Wendy', last_name: 'Typed', email: 'wendy@example.com' } })
      expect(body.data.invited).toBe(false)
      expect(body.data).not.toHaveProperty('needs_acceptance')
      expect(mocks.invitation).not.toHaveBeenCalled()
    })

    it('reports a staff member of this account as not addable', async () => {
      mocks.rpc.mockResolvedValue({ data: [{ row: 1, ok: false, error: 'NOT_ELIGIBLE' }], error: null })
      const { status } = await request(base, { method: 'POST', body: { first_name: 'Wendy', last_name: 'Typed', email: 'wendy@example.com' } })
      expect(status).toBe(503)
      expect(mocks.invitation).not.toHaveBeenCalled()
    })
  })

  /*
   * Invitations switched off. A person who has to accept must still be listed,
   * and must look exactly like a new person added the same way: the same
   * answers when adding, the same row in Students (Invited, no date), the same
   * Resend. Only a record that is never emailed (held) makes that possible.
   */
  describe('invitations switched off: the same answer and the same list row for everyone', () => {
    const newPerson = { row: 1, ok: true, student_profile_id: STUDENT_C, created: true, enrolled: false, pending: true, onboarding_status: 'not_invited', first_name: 'Wendy', last_name: 'Typed' }
    const joinedElsewhere = { row: 1, ok: true, student_profile_id: WAITING, created: false, enrolled: false, pending: true, needs_acceptance: true, onboarding_status: 'active' }
    const payload = { first_name: 'Wendy', last_name: 'Typed', email: 'wendy@example.com', phone: '+2348011111111', timezone: 'Africa/Lagos' }

    async function importOne(result: Record<string, unknown>) {
      mocks.rpc.mockResolvedValue({ data: [result], error: null })
      mocks.rows.user_profiles = () => []
      mocks.hold.mockClear()
      mocks.invitation.mockClear()
      mocks.email.mockClear()
      const out = await request('/import', { method: 'POST', body: { rows: [payload], send_invitations: false } })
      return { ...out, held: mocks.hold.mock.calls.map((call) => call[0] as any), sent: mocks.invitation.mock.calls.length, emails: mocks.email.mock.calls.length }
    }

    it('answers a list import with the same summary, and sends nothing, for a new person and for one who must accept', async () => {
      const fresh = await importOne(newPerson)
      const existing = await importOne(joinedElsewhere)
      expect(existing.status).toBe(fresh.status)
      expect(existing.status).toBe(201)
      expect(existing.body).toEqual(fresh.body)
      expect(existing.body.data).toEqual({ added: 1, skipped: 0, invited: 0, invitation_failed: 0, skipped_rows: [] })
      expect(existing.sent).toBe(0)
      expect(fresh.sent).toBe(0)
      expect(existing.emails).toBe(0)
      expect(fresh.emails).toBe(0)
      expect(JSON.stringify(existing.body)).not.toMatch(/needs_acceptance|has_account|already use|another account|held|not_sent/i)
    })

    it('keeps a record for the person who must accept, with what this account typed, and none for a new person', async () => {
      const fresh = await importOne(newPerson)
      expect(fresh.held).toEqual([])
      mocks.recorded = []
      const existing = await importOne(joinedElsewhere)
      expect(existing.held).toEqual([expect.objectContaining({
        schoolId: 'account-1', invitedBy: ADMIN_ID, email: 'wendy@example.com', studentProfileId: WAITING,
        metadata: expect.objectContaining({ first_name: 'Wendy', last_name: 'Typed', phone: '+2348011111111', timezone: 'Africa/Lagos' }),
      })])
      // The record is only held: no link is sent and the shared profile is not written.
      expect(wrote('user_profiles', 'update')).toHaveLength(0)
    })

    it('does not keep a record when invitations are on, and does not hold a person who is already a member', async () => {
      mocks.rpc.mockResolvedValue({ data: [joinedElsewhere], error: null })
      mocks.rows.user_profiles = () => []
      await request('/import', { method: 'POST', body: { rows: [payload], send_invitations: true } })
      expect(mocks.hold).not.toHaveBeenCalled()
      const member = await importOne({ row: 1, ok: true, student_profile_id: WAITING, created: false, enrolled: true, pending: false, onboarding_status: 'active' })
      expect(member.held).toEqual([])
    })

    it('reports the row as skipped when the record cannot be written, and a retry recovers the person', async () => {
      mocks.hold.mockRejectedValue(new Error('database down'))
      mocks.rpc.mockResolvedValue({ data: [joinedElsewhere], error: null })
      mocks.rows.user_profiles = () => []
      const { status, body } = await request('/import', { method: 'POST', body: { rows: [payload], send_invitations: false } })
      expect(status).toBe(201)
      expect(body.data).toMatchObject({ added: 0, skipped: 1, skipped_rows: [{ row: 1, reason: 'Could not add this student' }] })
    })

    describe('the Students list', () => {
      beforeEach(() => {
        // Wendy is new (a profile here, never invited). Winnie must accept: only a held record shows her.
        mocks.rows.user_profiles = (c) => {
          const ids = c.find((call) => call.method === 'in' && call.args[0] === 'id')?.args[1] as string[] | undefined
          const select = c.find((call) => call.method === 'select')?.args[0]
          if (ids?.includes(WAITING)) return select === 'id' ? [{ id: WAITING }] : [person(WAITING, { school_id: 'account-2', first_name: 'Winnie', last_name: 'RealProfile', email: 'winnie@example.com' })]
          const joinedOnly = c.some((call) => call.method === 'eq' && call.args[0] === 'onboarding_status' && call.args[1] === 'active')
          if (joinedOnly) return []
          const wendy = person(STUDENT_C, { first_name: 'Wendy', last_name: 'Typed', email: 'wendy@example.com', onboarding_status: 'not_invited', created_at: '2026-11-05T10:00:00Z' })
          return ids ? [wendy].filter((row) => ids.includes(row.id)) : [wendy]
        }
        mocks.rows.account_invitations = () => [{
          student_profile_id: WAITING, email: 'winnie@example.com', status: 'pending', created_at: '2026-11-05T10:00:00Z',
          metadata: { first_name: 'Winnie', last_name: 'Typed', phone: '', timezone: '', not_sent: true },
        }]
      })

      it('lists both with the same keys, the same status and no invitation date', async () => {
        const { status, body } = await request(base)
        expect(status).toBe(200)
        const wendy = body.data.find((row: any) => row.id === STUDENT_C)
        const winnie = body.data.find((row: any) => row.id === WAITING)
        expect(winnie).toBeDefined()
        expect(Object.keys(winnie).sort()).toEqual(Object.keys(wendy).sort())
        expect(winnie).toMatchObject({ first_name: 'Winnie', last_name: 'Typed', email: 'winnie@example.com', status: 'invited', invited_at: null })
        expect(wendy).toMatchObject({ status: 'invited', invited_at: null })
        expect(body.pagination.total).toBe(2)
        expect(JSON.stringify(body)).not.toMatch(/RealProfile|not_sent|held/)
      })

      it('shows both under the Invited filter', async () => {
        const { body } = await request('/?status=invited')
        expect(body.data.map((row: any) => row.id).sort()).toEqual([STUDENT_C, WAITING].sort())
      })

      it('opens both student pages with the same keys and no invitation date', async () => {
        const wendy = await request(`/${STUDENT_C}`)
        const winnie = await request(`/${WAITING}`)
        expect(winnie.status).toBe(wendy.status)
        expect(Object.keys(winnie.body.data).sort()).toEqual(Object.keys(wendy.body.data).sort())
        expect(winnie.body.data).toMatchObject({ status: 'invited', invited_at: null })
        expect(wendy.body.data).toMatchObject({ status: 'invited', invited_at: null })
      })

      it('lets the admin send the invitation straight away, as for a new person, and the new record is not held', async () => {
        const winnie = await request(`/${WAITING}/resend-invite`, { method: 'POST' })
        const wendy = await request(`/${STUDENT_C}/resend-invite`, { method: 'POST' })
        expect(winnie.status).toBe(200)
        expect(wendy.status).toBe(200)
        expect(Object.keys(winnie.body.data).sort()).toEqual(Object.keys(wendy.body.data).sort())
        expect(mocks.invitation).toHaveBeenCalledTimes(2)
        for (const [input] of mocks.invitation.mock.calls) expect((input as any).metadata).not.toHaveProperty('not_sent')
        expect(mocks.email).toHaveBeenCalledTimes(2)
      })

      it('removes a held person by cancelling this account\'s record', async () => {
        mocks.rpc.mockResolvedValue({ data: { found: true, cancelled: true, status: 'waiting' }, error: null })
        const { status, body } = await request(`/${WAITING}`, { method: 'DELETE' })
        expect(status).toBe(200)
        expect(body).toEqual({ message: 'Student removed' })
        expect(mocks.rpc).toHaveBeenCalledWith('cancel_student_invitation', { p_school_id: 'account-1', p_student_id: WAITING })
      })

      it('keeps the held marker when the admin edits the typed name', async () => {
        const { status } = await request(`/${WAITING}`, { method: 'PATCH', body: { first_name: 'Winifred' } })
        expect(status).toBe(200)
        expect((wrote('account_invitations', 'update')[0].args[0] as any).metadata).toMatchObject({ first_name: 'Winifred', not_sent: true })
      })
    })

    it('counts a sent invitation as the last send but a held record as none', async () => {
      mocks.rows.account_invitations = () => [
        { student_profile_id: WAITING, email: 'winnie@example.com', status: 'pending', created_at: new Date().toISOString(), metadata: { not_sent: true } },
      ]
      mocks.rows.user_profiles = (c) => {
        const ids = c.find((call) => call.method === 'in' && call.args[0] === 'id')?.args[1] as string[] | undefined
        const select = c.find((call) => call.method === 'select')?.args[0]
        if (ids?.includes(WAITING)) return select === 'id' ? [{ id: WAITING }] : []
        return []
      }
      // A record created a second ago would block a resend for an hour if it counted as a send.
      const held = await request(`/${WAITING}/resend-invite`, { method: 'POST' })
      expect(held.status).toBe(200)
      mocks.rows.account_invitations = () => [
        { student_profile_id: WAITING, email: 'winnie@example.com', status: 'pending', created_at: new Date().toISOString(), metadata: { first_name: 'Winnie' } },
      ]
      const sent = await request(`/${WAITING}/resend-invite`, { method: 'POST' })
      expect(sent.status).toBe(429)
    })
  })

  /*
   * Correcting the email of a student who has not joined (STU-07). The answer
   * (status, keys, message, what the page shows) must be the same whether the
   * new address is free (the row is edited in place) or belongs to a person who
   * already uses Kanvise (the student is added again for that address and the
   * old row is retired). Nothing here may tell the account which one happened.
   */
  describe('correcting the email of a student who has not joined', () => {
    const HOLDER = '10000000-0000-4000-8000-00000000000b'
    const NEW_ID = '10000000-0000-4000-8000-00000000000c'
    const COURSE_2 = '20000000-0000-4000-8000-000000000002'
    const FREE = 'free@example.com'
    const HELD = 'holder@example.com'
    const SENT_AT = '2026-11-04T10:00:00Z'
    const typed = { first_name: 'Dana', last_name: 'Lee', phone: '', timezone: '' }

    type Old = 'own' | 'waiting' | 'no-email'
    type Arrangement = {
      old: Old
      address: 'free' | 'held'
      sent?: boolean
      courses?: string[]
      details?: boolean
      newHasDetails?: boolean
      /** The look-up for the address finds nobody (someone took it a moment later). */
      lookupMisses?: boolean
    }
    const oldIds: Record<Old, string> = { own: STUDENT_C, waiting: WAITING, 'no-email': STUDENT_B }

    /** True once the add flow has run for the new address, so its records exist from then on. */
    let added = false

    /** Dana (or Wendy, or Alex) is the student being corrected; the address she is moved to is free or held by Hal, who has a sign-in elsewhere. */
    function arrange({ old, address, sent = true, courses = [], details = false, newHasDetails = false, lookupMisses = false }: Arrangement) {
      const oldId = oldIds[old]
      const invite = sent || old === 'no-email'
      const target = address === 'held' ? HOLDER : NEW_ID
      added = false
      mocks.invitation.mockImplementation(async () => { added = true; return { token: 'tok', expiresAt: '2026-12-08T00:00:00Z' } })
      const before = [
        ...(old === 'own' && sent ? [{ student_profile_id: STUDENT_C, email: 'dana@example.com', status: 'pending', created_at: SENT_AT, metadata: typed }] : []),
        ...(old === 'waiting' ? [{ student_profile_id: WAITING, email: 'wendy@example.com', status: 'pending', created_at: SENT_AT, metadata: sent ? typed : { ...typed, not_sent: true } }] : []),
      ]
      // What the add flow writes for the new address, once it has run.
      const after = address === 'held'
        ? [{ student_profile_id: HOLDER, email: HELD, status: 'pending', created_at: '2026-11-06T10:00:00Z', metadata: invite ? typed : { ...typed, not_sent: true } }]
        : invite ? [{ student_profile_id: old === 'waiting' ? NEW_ID : oldId, email: FREE, status: 'pending', created_at: '2026-11-06T10:00:00Z', metadata: typed }] : []
      const invitations = () => (added ? [...before, ...after] : before)
      const profiles = () => [
        person(STUDENT_A),
        ...(old === 'own' ? [person(STUDENT_C, { first_name: 'Dana', last_name: 'Lee', email: 'dana@example.com', onboarding_status: 'invited' })] : []),
        // The stand-in does not apply writes, so the address appears once the route has written it.
        ...(old === 'no-email' ? [person(STUDENT_B, { first_name: 'Dana', last_name: 'Lee', email: wrote('user_profiles', 'update').length ? FREE : null, onboarding_status: 'not_invited' })] : []),
        person(WAITING, { school_id: 'account-2', first_name: 'Wendy', last_name: 'RealProfile', email: 'wendy@example.com' }),
        person(HOLDER, { school_id: 'account-2', first_name: 'Hal', last_name: 'RealProfile', email: HELD }),
        person(NEW_ID, { first_name: 'Dana', last_name: 'Lee', email: FREE, onboarding_status: invite ? 'invited' : 'not_invited' }),
      ]
      mocks.rows.user_profiles = (c) => {
        const ids = c.find((call) => call.method === 'in' && call.args[0] === 'id')?.args[1] as string[] | undefined
        const select = c.find((call) => call.method === 'select')?.args[0]
        if (c.some((call) => call.method === 'ilike')) {
          return !lookupMisses && c.find((call) => call.method === 'ilike')?.args[1] === HELD ? [{ id: HOLDER, email: HELD }] : []
        }
        const joinedOnly = c.some((call) => call.method === 'eq' && call.args[0] === 'onboarding_status' && call.args[1] === 'active')
        if (!ids) return profiles().filter((row) => row.school_id === 'account-1' && row.id !== NEW_ID)
        const rows = profiles().filter((row) => ids.includes(row.id) && (!joinedOnly || row.onboarding_status === 'active'))
        return select === 'id' ? rows.map((row) => ({ id: row.id })) : rows
      }
      mocks.rows.account_invitations = (c) => {
        const ids = c.find((call) => call.method === 'in' && call.args[0] === 'student_profile_id')?.args[1] as string[] | undefined
        const wanted = c.find((call) => call.method === 'in' && call.args[0] === 'status')
        const rows = wanted ? invitations().filter((row) => (wanted.args[1] as string[]).includes(row.status)) : invitations()
        return ids ? rows.filter((row) => ids.includes(row.student_profile_id)) : rows
      }
      const programmes = [{ id: COURSE_ID, name: 'Algebra 1' }, { id: COURSE_2, name: 'Geometry' }]
      mocks.rows.programmes = (c) => {
        const ids = c.find((call) => call.method === 'in' && call.args[0] === 'id')?.args[1] as string[] | undefined
        const one = c.find((call) => call.method === 'eq' && call.args[0] === 'id')?.args[1]
        return ids ? programmes.filter((row) => ids.includes(row.id)) : one ? programmes.filter((row) => row.id === one) : programmes
      }
      // Waiting courses on a person who has not accepted, enrolments on one who has joined.
      const linked = courses.map((id) => ({ student_id: oldId, programme_id: null, sub_programme_id: null, course_id: id, programmes: null, sub_programmes: null, courses: { ...programmes.find((row) => row.id === id), programme_id: null, kind: 'course', colour: 'cyan' } }))
      mocks.rows.courses = (c) => {
        const ids = c.find((call) => call.method === 'in' && call.args[0] === 'id')?.args[1] as string[] | undefined
        return ids && c.some((call) => call.method === 'eq' && call.args[0] === 'kind') ? programmes.filter((row) => ids.includes(row.id)) : []
      }
      mocks.rows.enrolments = (c) => {
        const ids = c.find((call) => call.method === 'in' && call.args[0] === 'student_id')?.args[1] as string[] | undefined
        return ids?.includes(oldId) ? linked : []
      }
      mocks.rows.student_details = (c) => {
        const ids = c.find((call) => call.method === 'in' && call.args[0] === 'student_id')?.args[1] as string[] | undefined
        const mine = [
          ...(details ? [{ student_id: oldId, goal: 'Pass the test', recording_consent: true, recording_consent_by: ADMIN_ID, recording_consent_at: '2026-11-02T10:00:00Z', can_watch_recordings: true }] : []),
          ...(newHasDetails ? [{ student_id: target, goal: 'Their own goal', recording_consent: false, recording_consent_by: null, recording_consent_at: null, can_watch_recordings: true }] : []),
        ]
        return ids ? mine.filter((row) => ids.includes(row.student_id)) : mine
      }
      mocks.rpc.mockImplementation(async (name: string, args: any) => {
        if (name === 'import_roster_students') {
          added = true
          const result = address === 'held'
            ? { row: 1, ok: true, student_profile_id: HOLDER, created: false, enrolled: false, pending: true, needs_acceptance: true, onboarding_status: 'active' }
            : { row: 1, ok: true, student_profile_id: NEW_ID, created: true, enrolled: false, pending: Boolean(args.p_rows[0].programme_id), onboarding_status: 'not_invited', first_name: 'Dana', last_name: 'Lee' }
          return { data: [result], error: null }
        }
        if (name === 'cancel_student_invitation') return { data: { found: true, cancelled: true, status: 'waiting' }, error: null }
        if (name === 'remove_user_from_school') return { data: { found: true, supabase_auth_id: null, remaining_school_id: null }, error: null }
        return { data: null, error: null }
      })
    }

    /** One edit, with everything the route did to the database and to the inbox. */
    async function edit(arrangement: Arrangement, body?: Record<string, unknown>) {
      mocks.recorded = []
      vi.clearAllMocks()
      arrange(arrangement)
      const to = arrangement.address === 'held' ? HELD : FREE
      const out = await request(`/${oldIds[arrangement.old]}`, { method: 'PATCH', body: body ?? { email: to } })
      const rpcCalls = mocks.rpc.mock.calls.map((call) => call[0] as string)
      return {
        ...out,
        sent: mocks.invitation.mock.calls.map((call) => call[0] as any),
        emails: mocks.email.mock.calls.map((call) => call[0] as any),
        held: mocks.hold.mock.calls.map((call) => call[0] as any),
        rpcCalls,
        imported: mocks.rpc.mock.calls.filter((call) => call[0] === 'import_roster_students').map((call) => (call[1] as any).p_rows[0]),
      }
    }

    // ---- the same answer for a free address and an address someone else holds ----

    it.each([
      ['an invited student whose link was sent', { old: 'own', sent: true }],
      ['an invited student who was never sent a link', { old: 'own', sent: false }],
      ['a student with no email yet', { old: 'no-email' }],
      ['a person who has to accept, link sent', { old: 'waiting', sent: true }],
      ['a person who has to accept, link never sent', { old: 'waiting', sent: false }],
    ] as Array<[string, Omit<Arrangement, 'address'>]>)('answers the same status, keys and values for a free address and for one held by a person with a sign-in: %s', async (_label, setup) => {
      const free = await edit({ ...setup, address: 'free' })
      const held = await edit({ ...setup, address: 'held' })
      expect(free.status).toBe(200)
      expect(held.status).toBe(free.status)
      expect(Object.keys(held.body).sort()).toEqual(Object.keys(free.body).sort())
      expect(Object.keys(held.body.data).sort()).toEqual(Object.keys(free.body.data).sort())
      expect(Object.keys(held.body.data.recording).sort()).toEqual(Object.keys(free.body.data.recording).sort())
      expect(held.body.invited).toBe(free.body.invited)
      expect(typeof held.body.invited).toBe('boolean')
      for (const key of ['first_name', 'last_name', 'status', 'phone', 'timezone', 'goal', 'can_manage'] as const) {
        expect(held.body.data[key]).toEqual(free.body.data[key])
      }
      // The same work: one new link and one email when a link is due, none otherwise.
      expect(held.sent).toHaveLength(free.sent.length)
      expect(held.emails).toHaveLength(free.emails.length)
      expect(held.body.data.invited_at === null).toBe(free.body.data.invited_at === null)
      expect(JSON.stringify(held.body)).not.toMatch(/RealProfile|Hal|needs_acceptance|already use|another account|sign-in|EMAIL_IN_USE|not_sent/)
    })

    it('answers a failed email the same way for a free address and a held one', async () => {
      mocks.email.mockRejectedValue(new Error('smtp down'))
      const free = await edit({ old: 'own', address: 'free' })
      mocks.email.mockRejectedValue(new Error('smtp down'))
      const held = await edit({ old: 'own', address: 'held' })
      expect(free.status).toBe(200)
      expect(held.status).toBe(200)
      expect(held.body.invited).toBe(false)
      expect(free.body.invited).toBe(false)
      expect(Object.keys(held.body.data).sort()).toEqual(Object.keys(free.body.data).sort())
    })

    it('answers an unconfigured invitation service the same way for both, and saves nothing', async () => {
      vi.stubEnv('FRONTEND_URL', '')
      const free = await edit({ old: 'own', address: 'free' })
      expect(wrote('user_profiles', 'update')).toHaveLength(0)
      expect(wrote('account_invitations', 'update')).toHaveLength(0)
      const held = await edit({ old: 'own', address: 'held' })
      expect(free.status).toBe(503)
      expect(held.status).toBe(503)
      expect(held.body).toEqual(free.body)
      expect(free.body).toEqual({ error: 'Student invitations are not configured', code: 'INVITATIONS_UNAVAILABLE' })
      for (const out of [free, held]) {
        expect(out.rpcCalls).toEqual([])
        expect(out.sent).toEqual([])
      }
      expect(wrote('user_profiles', 'update')).toHaveLength(0)
      expect(wrote('account_invitations', 'update')).toHaveLength(0)
    })

    it('needs no invitation service when no link is due', async () => {
      vi.stubEnv('FRONTEND_URL', '')
      const free = await edit({ old: 'own', address: 'free', sent: false })
      const held = await edit({ old: 'own', address: 'held', sent: false })
      expect(free.status).toBe(200)
      expect(held.status).toBe(200)
      expect(held.body.invited).toBe(false)
      expect(free.body.invited).toBe(false)
    })

    it('refuses an address another student of this account has, with the same answer for every kind of row and nothing saved', async () => {
      // Casey is a joined student here and has casey@example.com.
      const answers = []
      for (const old of ['own', 'waiting', 'no-email'] as const) {
        const out = await edit({ old, address: 'free' }, { email: 'Casey@Example.com' })
        expect(out.status).toBe(409)
        expect(out.body).toEqual({ error: 'Dana Lee is already a student', code: 'DUPLICATE_STUDENT', details: { student_id: STUDENT_A, name: 'Dana Lee' } })
        expect(wrote('user_profiles', 'update')).toHaveLength(0)
        expect(wrote('account_invitations', 'update')).toHaveLength(0)
        expect(out.rpcCalls).toEqual([])
        expect(out.sent).toEqual([])
        answers.push(out.body)
      }
      expect(answers[1]).toEqual(answers[0])
    })

    // ---- in place ----

    it('edits an invited student in place: same id, old link revoked, one new link and email to the new address', async () => {
      const out = await edit({ old: 'own', address: 'free', sent: true })
      expect(out.status).toBe(200)
      expect(out.body.invited).toBe(true)
      expect(out.body.data.id).toBe(STUDENT_C)
      expect(wrote('user_profiles', 'update')[0].args[0]).toMatchObject({ email: FREE, first_name: 'Dana', last_name: 'Lee' })
      const revoke = calls('account_invitations').find((entry) => entry.calls.some((call) => call.method === 'update'))
      expect(revoke?.calls).toEqual(expect.arrayContaining([
        { method: 'update', args: [expect.objectContaining({ status: 'revoked' })] },
        { method: 'eq', args: ['student_profile_id', STUDENT_C] },
        { method: 'eq', args: ['school_id', 'account-1'] },
        { method: 'eq', args: ['status', 'pending'] },
      ]))
      expect(out.sent).toEqual([expect.objectContaining({ schoolId: 'account-1', role: 'student', email: FREE, studentProfileId: STUDENT_C })])
      expect(out.emails).toEqual([expect.objectContaining({ to: FREE })])
      expect(out.rpcCalls).toEqual([])
    })

    it('revokes the old link before it writes the new address', async () => {
      const order: string[] = []
      mocks.from.mockImplementation((table: string) => {
        const value = builder(table)
        for (const method of ['update']) {
          const original = value[method]
          value[method] = (...args: unknown[]) => { order.push(table); return original(...args) }
        }
        return value
      })
      arrange({ old: 'own', address: 'free' })
      await request(`/${STUDENT_C}`, { method: 'PATCH', body: { email: FREE } })
      expect(order.indexOf('account_invitations')).toBeGreaterThanOrEqual(0)
      expect(order.indexOf('account_invitations')).toBeLessThan(order.indexOf('user_profiles'))
    })

    it('sends nothing when no link had been sent, and still revokes what is pending', async () => {
      const out = await edit({ old: 'own', address: 'free', sent: false })
      expect(out.status).toBe(200)
      expect(out.body.invited).toBe(false)
      expect(out.sent).toEqual([])
      expect(out.emails).toEqual([])
      expect(wrote('user_profiles', 'update')[0].args[0]).toMatchObject({ email: FREE })
      expect(wrote('account_invitations', 'update')).toHaveLength(1)
    })

    it('invites a student with no email when an address is first given, in place or not', async () => {
      const free = await edit({ old: 'no-email', address: 'free' })
      expect(free.body.invited).toBe(true)
      expect(free.sent).toEqual([expect.objectContaining({ email: FREE, studentProfileId: STUDENT_B })])
      const held = await edit({ old: 'no-email', address: 'held' })
      expect(held.body.invited).toBe(true)
      expect(held.sent).toEqual([expect.objectContaining({ email: HELD, studentProfileId: HOLDER })])
    })

    it('does not use the one-hour wait for a new address', async () => {
      const out = await edit({ old: 'own', address: 'free', sent: true })
      expect(out.status).toBe(200)
      expect(out.sent).toHaveLength(1)
    })

    it('never answers EMAIL_IN_USE: an address taken after the check is handled as a held address', async () => {
      mocks.errors.user_profiles = (c) => (c.some((call) => call.method === 'update') ? { code: '23505', message: 'duplicate key' } : null)
      const out = await edit({ old: 'own', address: 'held', lookupMisses: true })
      expect(out.status).toBe(200)
      expect(out.body.invited).toBe(true)
      expect(out.body.data.id).toBe(HOLDER)
      expect(JSON.stringify(out.body)).not.toMatch(/EMAIL_IN_USE|look right/)
      expect(out.rpcCalls).toEqual(expect.arrayContaining(['import_roster_students', 'remove_user_from_school']))
    })

    it('answers a failed save of a plain edit as a save failure, never as a known address', async () => {
      mocks.errors.user_profiles = (c) => (c.some((call) => call.method === 'update') ? { code: '23505', message: 'duplicate key' } : null)
      const out = await edit({ old: 'own', address: 'free' }, { first_name: 'Dani' })
      expect(out.status).toBe(503)
      expect(out.body).toEqual({ error: "We couldn't save these changes. Try again.", code: 'STUDENT_UPDATE_FAILED' })
    })

    it('refuses to clear the address of a student who was invited, the same for everyone', async () => {
      for (const old of ['own', 'waiting'] as const) {
        const out = await edit({ old, address: 'free' }, { email: '' })
        expect(out.status).toBe(400)
        expect(out.body).toEqual({ error: 'Enter an email address, or remove them and add them again without one.', code: 'VALIDATION_ERROR' })
        expect(wrote('user_profiles', 'update')).toHaveLength(0)
        expect(out.rpcCalls).toEqual([])
      }
    })

    // ---- replaced ----

    it('adds the student again for an address someone else holds, then retires the old row last', async () => {
      const out = await edit({ old: 'own', address: 'held', sent: true, courses: [COURSE_ID, COURSE_2], details: true })
      expect(out.status).toBe(200)
      expect(out.body.data.id).toBe(HOLDER)
      expect(out.body.invited).toBe(true)
      // The shared profile of the person who has a sign-in is never written.
      expect(wrote('user_profiles', 'update')).toHaveLength(0)
      expect(out.imported).toEqual([expect.objectContaining({ email: HELD, first_name: 'Dana', last_name: 'Lee' })])
      expect(out.imported[0]).not.toHaveProperty('programme_id')
      expect(out.sent).toEqual([expect.objectContaining({ email: HELD, studentProfileId: HOLDER, role: 'student' })])
      expect(out.emails).toEqual([expect.objectContaining({ to: HELD })])
      expect(out.rpcCalls).toEqual(['import_roster_students', 'attach_students_to_course', 'attach_students_to_course', 'remove_user_from_school'])
      expect(mocks.rpc).toHaveBeenLastCalledWith('remove_user_from_school', { p_target_user_id: STUDENT_C, p_school_id: 'account-1' })
    })

    it('adds the student again for a free address when the student is waiting on this account', async () => {
      const out = await edit({ old: 'waiting', address: 'free', sent: true })
      expect(out.status).toBe(200)
      expect(out.body.data.id).toBe(NEW_ID)
      expect(out.imported[0]).toMatchObject({ email: FREE })
      expect(out.sent).toEqual([expect.objectContaining({ email: FREE, studentProfileId: NEW_ID })])
      expect(out.rpcCalls).toEqual(['import_roster_students', 'cancel_student_invitation'])
      expect(mocks.rpc).toHaveBeenLastCalledWith('cancel_student_invitation', { p_school_id: 'account-1', p_student_id: WAITING })
      // The waiting person's own profile is neither written nor removed.
      expect(wrote('user_profiles', 'update')).toHaveLength(0)
      expect(out.rpcCalls).not.toContain('remove_user_from_school')
    })

    it('carries the other courses, as waiting courses for a person who must accept', async () => {
      const out = await edit({ old: 'own', address: 'held', courses: [COURSE_ID, COURSE_2] })
      expect(out.status).toBe(200)
      expect(out.imported[0]).not.toHaveProperty('programme_id')
      const attached = mocks.rpc.mock.calls.filter((call) => call[0] === 'attach_students_to_course').map((call) => call[1])
      expect(attached).toEqual([
        { p_school_id: 'account-1', p_invited_by: ADMIN_ID, p_course_id: COURSE_ID, p_student_ids: [HOLDER] },
        { p_school_id: 'account-1', p_invited_by: ADMIN_ID, p_course_id: COURSE_2, p_student_ids: [HOLDER] },
      ])
      expect(wrote('enrolments', 'insert')).toHaveLength(0)
    })

    it('carries notes, and moves the goal and consent to the new row', async () => {
      const out = await edit({ old: 'own', address: 'held', details: true })
      expect(out.status).toBe(200)
      expect(wrote('student_notes', 'update')[0].args[0]).toMatchObject({ student_id: HOLDER })
      expect(calls('student_notes').flatMap((entry) => entry.calls)).toEqual(expect.arrayContaining([
        { method: 'eq', args: ['school_id', 'account-1'] }, { method: 'eq', args: ['student_id', STUDENT_C] },
      ]))
      expect(wrote('student_details', 'update')[0].args[0]).toMatchObject({ student_id: HOLDER })
      expect(wrote('student_details', 'delete')).toHaveLength(0)
      expect(out.body.data.goal).toBeNull()
    })

    it('keeps the details the new student already has here and drops the old row', async () => {
      const out = await edit({ old: 'own', address: 'held', details: true, newHasDetails: true })
      expect(out.status).toBe(200)
      expect(wrote('student_details', 'update')).toHaveLength(0)
      expect(wrote('student_details', 'delete')).toHaveLength(1)
    })

    it('saves a goal sent with the new address on the new row', async () => {
      mocks.recorded = []
      const out = await edit({ old: 'own', address: 'held' }, { email: HELD, goal: 'Grade 7' })
      expect(out.status).toBe(200)
      expect(wrote('student_details', 'upsert')[0].args[0]).toMatchObject({ school_id: 'account-1', student_id: HOLDER, goal: 'Grade 7' })
    })

    it('keeps a person who must accept listed as held when no link was sent', async () => {
      const out = await edit({ old: 'waiting', address: 'held', sent: false })
      expect(out.status).toBe(200)
      expect(out.body.invited).toBe(false)
      expect(out.sent).toEqual([])
      expect(out.emails).toEqual([])
      expect(out.held).toEqual([expect.objectContaining({ schoolId: 'account-1', email: HELD, studentProfileId: HOLDER })])
      // A free address in the same case writes no record, as when adding with links off.
      const free = await edit({ old: 'waiting', address: 'free', sent: false })
      expect(free.held).toEqual([])
      expect(free.body.invited).toBe(false)
    })

    it('does not count a held record as a send when deciding whether to invite', async () => {
      const out = await edit({ old: 'waiting', address: 'free', sent: false })
      expect(out.sent).toEqual([])
      expect(out.imported[0]).toMatchObject({ email: FREE })
    })

    it('leaves the old row alone when the new student cannot be added', async () => {
      mocks.rpc.mockReset()
      arrange({ old: 'own', address: 'held' })
      mocks.rpc.mockImplementation(async (name: string) => (name === 'import_roster_students' ? { data: [{ row: 1, ok: false, error: 'NOT_ELIGIBLE' }], error: null } : { data: null, error: null }))
      const out = await request(`/${STUDENT_C}`, { method: 'PATCH', body: { email: HELD } })
      expect(out.status).toBe(503)
      expect(out.body).toEqual({ error: "We couldn't save these changes. Try again.", code: 'STUDENT_UPDATE_FAILED' })
      expect(mocks.rpc).not.toHaveBeenCalledWith('remove_user_from_school', expect.anything())
      expect(wrote('student_notes', 'update')).toHaveLength(0)
    })

    it('never retires the row it has just added', async () => {
      mocks.recorded = []
      arrange({ old: 'own', address: 'held' })
      mocks.rpc.mockImplementation(async (name: string) => (name === 'import_roster_students'
        ? { data: [{ row: 1, ok: true, student_profile_id: STUDENT_C, created: false, onboarding_status: 'invited' }], error: null }
        : { data: null, error: null }))
      const out = await request(`/${STUDENT_C}`, { method: 'PATCH', body: { email: HELD } })
      expect(out.status).toBe(503)
      expect(mocks.rpc).not.toHaveBeenCalledWith('remove_user_from_school', expect.anything())
    })

    it('does not retire the old row when its notes cannot be moved', async () => {
      mocks.errors.student_notes = (c) => (c.some((call) => call.method === 'update') ? { message: 'down' } : null)
      const out = await edit({ old: 'own', address: 'held' })
      expect(out.status).toBe(503)
      expect(out.rpcCalls).toEqual(['import_roster_students'])
    })

    it('does not report success when the new student is not listed afterwards', async () => {
      const out = await edit({ old: 'own', address: 'held' })
      expect(out.status).toBe(200)
      mocks.rows.account_invitations = () => []
      mocks.rpc.mockClear()
      const missing = await request(`/${STUDENT_C}`, { method: 'PATCH', body: { email: HELD } })
      expect(missing.status).toBe(503)
      expect(mocks.rpc).not.toHaveBeenCalledWith('remove_user_from_school', expect.anything())
    })

    it('never mentions whether the new address is known, in any answer', async () => {
      for (const address of ['free', 'held'] as const) {
        const out = await edit({ old: 'own', address })
        expect(JSON.stringify(out.body)).not.toMatch(/already (has|use)|known|another account|elsewhere|exists|EMAIL_IN_USE|look right/i)
      }
    })

    it('keeps Remove working the same way for the row it retires', async () => {
      arrange({ old: 'waiting', address: 'free' })
      const { status } = await request(`/${WAITING}`, { method: 'DELETE' })
      expect(status).toBe(200)
      expect(mocks.rpc).toHaveBeenCalledWith('cancel_student_invitation', { p_school_id: 'account-1', p_student_id: WAITING })
    })
  })

  describe('students whose profile role is not student', () => {
    beforeEach(() => {
      mocks.rows.account_memberships = (c) => {
        const person = c.find((call) => call.method === 'in' && call.args[0] === 'person_id')?.args[1] as string[] | undefined
        const learners = [{ person_id: STAFF_STUDENT }]
        return person ? learners.filter((row) => person.includes(row.person_id)) : learners
      }
      mocks.rows.user_profiles = (c) => {
        const ids = c.find((call) => call.method === 'in' && call.args[0] === 'id')?.args[1] as string[] | undefined
        const staff = person(STAFF_STUDENT, { school_id: 'account-2', role: 'tutor', first_name: 'Tola', last_name: 'Tutor', email: 'tola@example.com' })
        const admin = person(STUDENT_B, { school_id: 'account-1', role: 'admin', first_name: 'Ada', last_name: 'Admin' })
        return ids ? [staff, admin].filter((row) => ids.includes(row.id)) : []
      }
    })

    it('lists a tutor of another account as a student through their learner membership', async () => {
      const { body } = await request(base)
      expect(body.data.map((row: any) => row.id)).toEqual([STAFF_STUDENT])
      expect(body.data[0]).toMatchObject({ first_name: 'Tola', last_name: 'Tutor', status: 'joined' })
    })

    it('opens the student page for them', async () => {
      const { status, body } = await request(`/${STAFF_STUDENT}`)
      expect(status).toBe(200)
      expect(body.data.first_name).toBe('Tola')
    })

    it('does not open a staff member who is not a learner here, even when this is their home account', async () => {
      const { status } = await request(`/${STUDENT_B}`)
      expect(status).toBe(404)
    })

    it('shows a tutor the staff member who is enrolled on their course', async () => {
      mocks.account = { id: 'account-1', membershipId: 'm-2', role: 'tutor' }
      mocks.teachingIds.mockResolvedValue([STAFF_STUDENT])
      const { body } = await request(base)
      expect(body.data.map((row: any) => row.id)).toEqual([STAFF_STUDENT])
    })
  })

  describe('removing a student keeps their other accounts', () => {
    it('moves the sign-in hint to the earliest remaining account', async () => {
      mocks.rpc.mockResolvedValue({ data: { found: true, supabase_auth_id: 'auth-a', remaining_school_id: 'account-2' }, error: null })
      const { status } = await request(`/${STUDENT_A}`, { method: 'DELETE' })
      expect(status).toBe(200)
      expect(mocks.hint).toHaveBeenCalledWith('student-roster', 'auth-a', 'account-2')
    })

    it('clears the sign-in hint when no account remains', async () => {
      mocks.rpc.mockResolvedValue({ data: { found: true, supabase_auth_id: 'auth-a', remaining_school_id: null }, error: null })
      await request(`/${STUDENT_A}`, { method: 'DELETE' })
      expect(mocks.hint).toHaveBeenCalledWith('student-roster', 'auth-a', null)
    })
  })
})
