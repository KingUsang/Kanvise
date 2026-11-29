import { beforeEach, describe, expect, it, vi } from 'vitest'

type Call = { method: string; args: unknown[] }

const ADMIN = '00000000-0000-4000-8000-000000000001'
const ADMIN_2 = '00000000-0000-4000-8000-000000000002'
const TUTOR = '00000000-0000-4000-8000-000000000003'
const TUTOR_2 = '00000000-0000-4000-8000-000000000004'
const GONE = '00000000-0000-4000-8000-000000000005'
const STUDENT = '00000000-0000-4000-8000-000000000006'
const INVITE = '40000000-0000-4000-8000-000000000001'
const DECLINED = '40000000-0000-4000-8000-000000000002'
const COURSE = '20000000-0000-4000-8000-000000000001'
const COURSE_2 = '20000000-0000-4000-8000-000000000002'
const COURSE_ARCHIVED = '20000000-0000-4000-8000-000000000003'
const COURSE_SAMPLE = '20000000-0000-4000-8000-000000000004'
const COURSE_LEGACY = '20000000-0000-4000-8000-000000000005'

const mocks = vi.hoisted(() => ({
  from: vi.fn(),
  rpc: vi.fn(),
  updateAuth: vi.fn(),
  getAuth: vi.fn(),
  user: { id: '', first_name: 'Michael', last_name: 'Chen' } as any,
  account: { id: 'account-1', membershipId: 'm-1', role: 'admin' } as any,
  recorded: [] as Array<{ table: string; calls: Call[] }>,
  rows: {} as Record<string, (calls: Call[]) => unknown>,
  invitation: vi.fn(),
  email: vi.fn(),
  accountType: 'centre',
  invitesLastHour: 0,
  /** When set, the invitation count is worked out from these rows and the filters the route applied. */
  invitationRows: null as null | Array<{ metadata: Record<string, unknown> }>,
}))

vi.mock('../lib/supabase', () => ({ supabase: { from: mocks.from, rpc: mocks.rpc, auth: { admin: { updateUserById: mocks.updateAuth, getUserById: mocks.getAuth } } } }))
vi.mock('../middleware/auth', () => ({
  jwtVerificationMiddleware: async (_c: any, next: () => Promise<void>) => { await next() },
  profileResolutionMiddleware: async (c: any, next: () => Promise<void>) => { c.set('user', mocks.user); await next() },
  accountContextMiddleware: async (c: any, next: () => Promise<void>) => { c.set('account', mocks.account); await next() },
  requireMembershipRole: (...roles: string[]) => async (c: any, next: () => Promise<void>) => {
    if (!roles.includes(c.get('account')?.role)) return c.json({ error: 'Insufficient role', code: 'INSUFFICIENT_ROLE' }, 403)
    await next()
  },
}))
vi.mock('../lib/account-invitations', async () => {
  const actual = await vi.importActual<typeof import('../lib/account-invitations')>('../lib/account-invitations')
  return { accountInvitationStatus: actual.accountInvitationStatus, createAccountInvitation: mocks.invitation, HELD_INVITATION_JSON: actual.HELD_INVITATION_JSON }
})
vi.mock('../emails/send-tutor-invitation', () => ({ sendTutorInvitation: mocks.email }))

import { teamRosterRouter } from './team-roster'

const profile = (id: string, over: Record<string, unknown> = {}) => ({
  id, school_id: 'account-1', kanvise_user_id: `KNV-${id.slice(-1)}`, first_name: 'Priya', last_name: 'Shah', email: `p${id.slice(-1)}@example.com`,
  timezone: null, role: 'tutor', is_active: true, created_at: '2026-11-01T10:00:00Z', ...over,
})
const member = (person_id: string, role: string, over: Record<string, unknown> = {}) => ({ person_id, role, status: 'active', can_teach: false, ...over })
const filterValue = (calls: Call[], method: string, column: string) => calls.find((call) => call.method === method && call.args[0] === column)?.args[1]

function builder(table: string) {
  const record = { table, calls: [] as Call[] }
  mocks.recorded.push(record)
  const result = () => {
    if (table === 'account_invitations' && record.calls.some((call) => call.method === 'select' && (call.args[1] as any)?.head)) {
      if (mocks.invitationRows) {
        // `.not(column, 'cs', json)` leaves out the rows whose jsonb contains that object.
        let rows = mocks.invitationRows
        for (const call of record.calls.filter((entry) => entry.method === 'not' && entry.args[0] === 'metadata' && entry.args[1] === 'cs')) {
          const wanted = JSON.parse(String(call.args[2])) as Record<string, unknown>
          rows = rows.filter((row) => !Object.entries(wanted).every(([key, value]) => row.metadata[key] === value))
        }
        return { data: null, error: null, count: rows.length }
      }
      return { data: null, error: null, count: mocks.invitesLastHour }
    }
    return { data: mocks.rows[table]?.(record.calls) ?? [], error: null }
  }
  const value: any = {
    then: (resolve: (v: any) => void, reject: (e: unknown) => void) => Promise.resolve(result()).then(resolve, reject),
    maybeSingle: async () => { const data = result().data as any; return { data: Array.isArray(data) ? data[0] ?? null : data, error: null } },
  }
  for (const method of ['select', 'eq', 'neq', 'not', 'in', 'ilike', 'gte', 'order', 'limit', 'insert', 'update', 'upsert', 'delete']) {
    value[method] = (...args: unknown[]) => { record.calls.push({ method, args }); return value }
  }
  return value
}
const wrote = (table: string, method: string) => mocks.recorded.filter((entry) => entry.table === table).flatMap((entry) => entry.calls).filter((call) => call.method === method)

async function request(path: string, init?: { method?: string; body?: unknown }) {
  const response = await teamRosterRouter.request(path, {
    method: init?.method || 'GET',
    headers: { 'Content-Type': 'application/json' },
    body: init?.body === undefined ? undefined : JSON.stringify(init.body),
  })
  const text = await response.text()
  return { status: response.status, body: text ? JSON.parse(text) as any : null }
}

const invite = (id: string, over: Record<string, unknown> = {}) => ({
  id, role: 'tutor', email: 'new@example.com', status: 'pending', expires_at: new Date(Date.now() + 86_400_000).toISOString(),
  created_at: new Date(Date.now() - 2 * 3_600_000).toISOString(), metadata: { first_name: 'Nia', last_name: 'Obi' }, ...over,
})

describe('tutors and team API', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    vi.stubEnv('FRONTEND_URL', 'https://app.example.com')
    mocks.user = { id: ADMIN, first_name: 'Michael', last_name: 'Chen' }
    mocks.account = { id: 'account-1', membershipId: 'm-1', role: 'admin' }
    mocks.accountType = 'centre'
    mocks.invitesLastHour = 0
    mocks.invitationRows = null
    mocks.recorded = []
    mocks.rows = {
      schools: () => ({ account_type: mocks.accountType, name: 'Chen Tutoring' }),
      account_memberships: (calls) => {
        const person = filterValue(calls, 'eq', 'person_id')
        const roles = filterValue(calls, 'in', 'role') as string[] | undefined
        const all = [
          member(ADMIN, 'admin', { can_teach: true }),
          member(ADMIN_2, 'admin'),
          member(TUTOR, 'tutor'),
          member(TUTOR_2, 'tutor'),
          member(GONE, 'tutor', { status: 'revoked' }),
          member(STUDENT, 'learner'),
        ]
        return all.filter((row) => (!person || row.person_id === person) && (!roles || roles.includes(row.role)))
      },
      user_profiles: (calls) => {
        const ids = filterValue(calls, 'in', 'id') as string[] | undefined
        const email = filterValue(calls, 'ilike', 'email')
        const all = [
          profile(ADMIN, { role: 'admin', first_name: 'Michael', last_name: 'Chen', email: 'michael@example.com' }),
          profile(ADMIN_2, { role: 'admin', first_name: 'Ada', last_name: 'Obi', email: 'ada@example.com' }),
          profile(TUTOR, { first_name: 'Priya', last_name: 'Shah', email: 'priya@example.com' }),
          // Sam signed up in another agency (his home account) and is also a tutor here.
          profile(TUTOR_2, { school_id: 'account-9', first_name: 'Sam', last_name: 'Lee', email: 'sam@example.com' }),
          profile(GONE, { first_name: 'Old', last_name: 'Tutor', email: 'old@example.com', is_active: true }),
          profile(STUDENT, { role: 'student', first_name: 'Casey', last_name: 'Davis', email: 'casey@example.com' }),
        ]
        if (ids) return all.filter((row) => ids.includes(row.id))
        if (email) return all.filter((row) => row.email === email)
        return all
      },
      tutor_course_assignments: () => [{ tutor_id: TUTOR, course_id: COURSE }, { tutor_id: TUTOR_2, course_id: COURSE }],
      courses: (calls) => {
        const ids = filterValue(calls, 'in', 'id') as string[] | undefined
        const all: Array<Record<string, unknown>> = [
          { id: COURSE, name: 'Algebra 1', kind: 'course', status: 'active', is_sample: false, colour: 'rose' },
          { id: COURSE_2, name: 'Biology', kind: 'course', status: 'active', is_sample: false },
          { id: COURSE_ARCHIVED, name: 'Old course', kind: 'course', status: 'archived', is_sample: false },
          { id: COURSE_SAMPLE, name: 'Algebra 1 Small Group', kind: 'course', status: 'active', is_sample: true },
          { id: COURSE_LEGACY, name: 'Legacy subject', kind: 'subject', status: 'active', is_sample: false },
        ]
        // The rows answer to the equality filters the route sends, so a missing filter shows in the result.
        const equals = calls.filter((call) => call.method === 'eq' && ['kind', 'status', 'is_sample'].includes(call.args[0] as string))
        return all.filter((row) => (!ids || ids.includes(row.id as string)) && equals.every((call) => row[call.args[0] as string] === call.args[1]))
      },
      account_invitations: (calls) => {
        const id = filterValue(calls, 'eq', 'id')
        const all = [invite(INVITE), invite(DECLINED, { email: 'late@example.com', status: 'declined', metadata: { first_name: 'Lee', last_name: 'Late' } })]
        return id ? all.filter((row) => row.id === id) : all
      },
      live_classes: () => [],
    }
    mocks.from.mockImplementation((table: string) => builder(table))
    mocks.rpc.mockResolvedValue({ data: { found: true, supabase_auth_id: 'auth-1' }, error: null })
    mocks.updateAuth.mockResolvedValue({ error: null })
    mocks.getAuth.mockResolvedValue({ data: { user: { app_metadata: { school_id: 'account-1', role: 'tutor' } } }, error: null })
    mocks.invitation.mockResolvedValue({ invitation: { id: INVITE }, token: 'tok', expiresAt: '2026-12-09T00:00:00Z' })
    mocks.email.mockResolvedValue({ id: 'email-1' })
  })

  describe('who can open it', () => {
    it('turns an independent tutor away', async () => {
      mocks.accountType = 'independent'
      const { status, body } = await request('/tutors')
      expect(status).toBe(403)
      expect(body.code).toBe('NOT_AVAILABLE')
    })

    it('turns an agency tutor away from Tutors and Team', async () => {
      mocks.account = { id: 'account-1', membershipId: 'm-2', role: 'tutor' }
      expect((await request('/tutors')).status).toBe(403)
      expect((await request('/team')).status).toBe(403)
      expect((await request('/tutors', { method: 'POST', body: { last_name: 'X', email: 'x@example.com' } })).status).toBe(403)
    })

    it('turns an admin in the Tutor view away (the view is narrowed in the account role)', async () => {
      mocks.account = { id: 'account-1', membershipId: 'm-1', role: 'tutor', membershipRole: 'admin', canTeach: true }
      expect((await request('/tutors')).status).toBe(403)
    })
  })

  describe('Tutors list (TM-01)', () => {
    it('lists tutors, the admin who teaches, removed tutors and invitations with chip counts', async () => {
      const { status, body } = await request('/tutors')
      expect(status).toBe(200)
      const byEmail = Object.fromEntries(body.data.map((row: any) => [row.email, row]))
      expect(byEmail['michael@example.com']).toMatchObject({ is_admin: true, is_you: true, status: 'active' })
      expect(byEmail['ada@example.com']).toBeUndefined()
      expect(byEmail['priya@example.com'].courses).toEqual([{ id: COURSE, name: 'Algebra 1', colour: 'rose' }])
      expect(byEmail['old@example.com'].status).toBe('removed')
      expect(byEmail['new@example.com']).toMatchObject({ kind: 'invitation', status: 'invited', first_name: 'Nia' })
      expect(byEmail['late@example.com'].status).toBe('declined')
      expect(body.counts).toEqual({ all: 6, active: 3, invited: 2, removed: 1 })
      expect(body.you_teach).toBe(true)
    })

    it('filters by status chip and by search', async () => {
      expect((await request('/tutors?status=removed')).body.data.map((row: any) => row.email)).toEqual(['old@example.com'])
      expect((await request('/tutors?status=invited')).body.data).toHaveLength(2)
      expect((await request('/tutors?q=pri')).body.data.map((row: any) => row.email)).toEqual(['priya@example.com'])
    })

    it('reports an empty list as has_tutors false', async () => {
      mocks.rows.account_memberships = () => []
      mocks.rows.account_invitations = () => []
      const { body } = await request('/tutors')
      expect(body.has_tutors).toBe(false)
      expect(body.you_teach).toBe(false)
    })
  })

  describe('Add tutor (TM-03, TM-10)', () => {
    it('asks to confirm when the email is your own and sends nothing', async () => {
      mocks.rows.account_memberships = (calls) => (filterValue(calls, 'eq', 'person_id') === ADMIN ? [member(ADMIN, 'admin')] : [])
      const { status, body } = await request('/tutors', { method: 'POST', body: { last_name: 'Chen', email: 'Michael@Example.com' } })
      expect(status).toBe(409)
      expect(body.code).toBe('ADMIN_CONFIRM_REQUIRED')
      expect(body.details).toMatchObject({ is_self: true, id: ADMIN })
      expect(mocks.invitation).not.toHaveBeenCalled()
    })

    it('adds the teaching flag with no invitation after the confirm (own email)', async () => {
      mocks.rows.account_memberships = (calls) => {
        const person = filterValue(calls, 'eq', 'person_id')
        return person === ADMIN ? [member(ADMIN, 'admin', { can_teach: false })] : []
      }
      const { status, body } = await request('/tutors', { method: 'POST', body: { last_name: 'Chen', email: 'michael@example.com', confirm_admin: true } })
      expect(status).toBe(201)
      expect(body.data).toMatchObject({ id: ADMIN, invited: false, is_self: true })
      expect(mocks.invitation).not.toHaveBeenCalled()
      expect(mocks.email).not.toHaveBeenCalled()
      expect(wrote('account_memberships', 'update')[0].args[0]).toMatchObject({ can_teach: true })
      expect(wrote('user_profiles', 'insert')).toHaveLength(0)
    })

    it('asks and then adds another admin as a tutor the same way', async () => {
      const first = await request('/tutors', { method: 'POST', body: { last_name: 'Obi', email: 'ada@example.com' } })
      expect(first.body).toMatchObject({ code: 'ADMIN_CONFIRM_REQUIRED', error: 'Ada Obi is already an admin here. Add them as a tutor too?' })
      const second = await request('/tutors', { method: 'POST', body: { last_name: 'Obi', email: 'ada@example.com', confirm_admin: true } })
      expect(second.status).toBe(201)
      expect(second.body.data).toMatchObject({ id: ADMIN_2, invited: false, is_self: false })
      expect(mocks.invitation).not.toHaveBeenCalled()
    })

    it('refuses a student email, an existing tutor and bad input with the spec wording', async () => {
      const student = await request('/tutors', { method: 'POST', body: { last_name: 'D', email: 'casey@example.com' } })
      expect(student).toMatchObject({ status: 409, body: { code: 'EMAIL_IS_STUDENT', error: 'This email belongs to a student in your agency. Use a different email for teaching.' } })
      const tutor = await request('/tutors', { method: 'POST', body: { last_name: 'S', email: 'priya@example.com' } })
      expect(tutor).toMatchObject({ status: 409, body: { code: 'ALREADY_IN_AGENCY', error: 'Priya Shah is already in your agency.', details: { id: TUTOR } } })
      expect((await request('/tutors', { method: 'POST', body: { last_name: '', email: 'x@example.com' } })).body.error).toBe('Add a last name.')
      expect((await request('/tutors', { method: 'POST', body: { last_name: 'X', email: 'nope' } })).body.error).toBe('Check the email address.')
    })

    it('invites a new tutor with their name, timezone and courses kept for acceptance', async () => {
      const { status, body } = await request('/tutors', { method: 'POST', body: { first_name: 'Nia', last_name: 'Obi', email: 'NIA@example.com', timezone: 'Africa/Lagos', course_ids: [COURSE] } })
      expect(status).toBe(201)
      expect(body.data).toMatchObject({ id: INVITE, kind: 'invitation', invited: true, email_sent: true })
      expect(mocks.invitation).toHaveBeenCalledWith(expect.objectContaining({
        schoolId: 'account-1', role: 'tutor', email: 'nia@example.com',
        metadata: expect.objectContaining({ first_name: 'Nia', last_name: 'Obi', timezone: 'Africa/Lagos', course_ids: [COURSE] }),
      }))
      expect(mocks.email).toHaveBeenCalledWith(expect.objectContaining({ to: 'nia@example.com', role: 'tutor' }))
    })

    it('adds a tutor only to running product courses', async () => {
      for (const id of [COURSE_ARCHIVED, COURSE_SAMPLE, COURSE_LEGACY]) {
        const { status, body } = await request('/tutors', { method: 'POST', body: { last_name: 'Obi', email: 'nia@example.com', course_ids: [id] } })
        expect(status, id).toBe(400)
        expect(body.code).toBe('COURSE_NOT_FOUND')
      }
      expect(mocks.invitation).not.toHaveBeenCalled()
    })

    it('does not add a course that is not in the agency', async () => {
      mocks.rows.courses = () => []
      const { status, body } = await request('/tutors', { method: 'POST', body: { last_name: 'Obi', email: 'nia@example.com', course_ids: [COURSE] } })
      expect(status).toBe(400)
      expect(body.code).toBe('COURSE_NOT_FOUND')
      expect(mocks.invitation).not.toHaveBeenCalled()
    })

    it('stops at 50 invitations an hour and keeps the dialog values', async () => {
      mocks.invitesLastHour = 50
      const { status, body } = await request('/tutors', { method: 'POST', body: { last_name: 'Obi', email: 'nia@example.com' } })
      expect(status).toBe(429)
      expect(body.error).toBe("You've sent a lot of invitations. Try again in an hour.")
      expect(mocks.invitation).not.toHaveBeenCalled()
    })

    describe('records that were never emailed do not count toward the limit', () => {
      const held = (count: number) => Array.from({ length: count }, () => ({ metadata: { first_name: 'Sam', not_sent: true } }))
      const sent = (count: number) => Array.from({ length: count }, () => ({ metadata: { first_name: 'Sam' } }))
      const addTutor = () => request('/tutors', { method: 'POST', body: { last_name: 'Obi', email: 'nia@example.com' } })
      const addMember = () => request('/team', { method: 'POST', body: { last_name: 'Obi', email: 'nia@example.com' } })

      it('lets Add tutor and Add team member through after a batch of held records', async () => {
        mocks.invitationRows = held(60)
        expect((await addTutor()).status).toBe(201)
        expect((await addMember()).status).toBe(201)
        expect(mocks.invitation).toHaveBeenCalledTimes(2)
      })

      it('still stops at 50 when the same batch was really sent', async () => {
        mocks.invitationRows = sent(50)
        expect((await addTutor()).status).toBe(429)
        expect((await addMember()).status).toBe(429)
        expect(mocks.invitation).not.toHaveBeenCalled()
      })

      it('counts only the sent ones when held and sent records are mixed', async () => {
        mocks.invitationRows = [...held(40), ...sent(49)]
        expect((await addTutor()).status).toBe(201)
        mocks.invitationRows = [...held(40), ...sent(50)]
        expect((await addTutor()).status).toBe(429)
      })
    })
  })

  describe('Stop teaching and Remove (TM-06, TM-10)', () => {
    it('stops an admin teaching without removing them from the agency', async () => {
      const { status, body } = await request(`/tutors/${ADMIN}/remove`, { method: 'POST', body: {} })
      expect(status).toBe(200)
      expect(body.data).toMatchObject({ removed: false, stopped_teaching: true })
      expect(mocks.rpc).not.toHaveBeenCalled()
      expect(wrote('account_memberships', 'update')[0].args[0]).toMatchObject({ can_teach: false })
    })

    it('asks for a new tutor on each course before removing a tutor', async () => {
      const { status, body } = await request(`/tutors/${TUTOR}/remove`, { method: 'POST', body: {} })
      expect(status).toBe(409)
      expect(body).toMatchObject({ code: 'REASSIGN_REQUIRED', details: { courses: [{ id: COURSE, name: 'Algebra 1', colour: 'rose' }] } })
      expect(mocks.rpc).not.toHaveBeenCalled()
    })

    it('asks about an older subject too, but not about an archived course', async () => {
      mocks.rows.tutor_course_assignments = () => [
        { tutor_id: TUTOR, course_id: COURSE }, { tutor_id: TUTOR, course_id: COURSE_LEGACY }, { tutor_id: TUTOR, course_id: COURSE_ARCHIVED },
      ]
      const asked = await request(`/tutors/${TUTOR}/remove`, { method: 'POST', body: {} })
      expect(asked.status).toBe(409)
      expect(asked.body.details.courses.map((course: { id: string }) => course.id).sort()).toEqual([COURSE, COURSE_LEGACY].sort())

      const moved = await request(`/tutors/${TUTOR}/remove`, { method: 'POST', body: { reassign: { [COURSE]: TUTOR_2, [COURSE_LEGACY]: TUTOR_2 } } })
      expect(moved.status).toBe(200)
      expect(moved.body.data.moved.map((item: { course_id: string }) => item.course_id).sort()).toEqual([COURSE, COURSE_LEGACY].sort())
      // The archived course is not handed over; its assignment goes with the rest.
      expect(wrote('tutor_course_assignments', 'upsert').map((call) => (call.args[0] as { course_id: string }).course_id)).not.toContain(COURSE_ARCHIVED)
      expect(wrote('tutor_course_assignments', 'delete')).toHaveLength(1)
    })

    it('removes a tutor whose only course is archived without asking for a new tutor', async () => {
      mocks.rows.tutor_course_assignments = () => [{ tutor_id: TUTOR, course_id: COURSE_ARCHIVED }]
      const { status, body } = await request(`/tutors/${TUTOR}/remove`, { method: 'POST', body: {} })
      expect(status).toBe(200)
      expect(body.data).toMatchObject({ removed: true, moved: [] })
      expect(wrote('tutor_course_assignments', 'delete')).toHaveLength(1)
    })

    it('moves the courses and lessons to the chosen tutor, then removes access', async () => {
      const { status, body } = await request(`/tutors/${TUTOR}/remove`, { method: 'POST', body: { reassign: { [COURSE]: TUTOR_2 } } })
      expect(status).toBe(200)
      expect(body.data).toMatchObject({ removed: true, moved: [{ course_id: COURSE, course_name: 'Algebra 1', tutor_id: TUTOR_2, tutor_name: 'Sam Lee' }] })
      expect(wrote('tutor_course_assignments', 'upsert')[0].args[0]).toMatchObject({ course_id: COURSE, tutor_id: TUTOR_2 })
      expect(wrote('tutor_course_assignments', 'delete')).toHaveLength(1)
      expect(wrote('live_classes', 'update')[0].args[0]).toEqual({ tutor_id: TUTOR_2 })
      expect(mocks.rpc).toHaveBeenCalledWith('remove_user_from_school', { p_target_user_id: TUTOR, p_school_id: 'account-1' })
      // The person has no other account here, so the sign-in hint clears and the other app_metadata keys stay.
      expect(mocks.updateAuth).toHaveBeenCalledWith('auth-1', { app_metadata: { school_id: null, role: 'tutor' } })
    })

    it('does not accept the removed tutor, or someone outside the agency, as the new tutor', async () => {
      const self = await request(`/tutors/${TUTOR}/remove`, { method: 'POST', body: { reassign: { [COURSE]: TUTOR } } })
      expect(self.body.code).toBe('TUTOR_NOT_FOUND')
      const stranger = await request(`/tutors/${TUTOR}/remove`, { method: 'POST', body: { reassign: { [COURSE]: STUDENT } } })
      expect(stranger.body.code).toBe('TUTOR_NOT_FOUND')
      expect(mocks.rpc).not.toHaveBeenCalled()
    })

    it('blocks removal while the tutor is teaching a lesson', async () => {
      mocks.rows.live_classes = () => [{ id: 'live-1' }]
      const { status, body } = await request(`/tutors/${TUTOR}/remove`, { method: 'POST', body: { reassign: { [COURSE]: TUTOR_2 } } })
      expect(status).toBe(409)
      expect(body.error).toBe('Priya is teaching a lesson now. Remove them after it ends.')
    })

    it('withdraws an invitation that was never accepted', async () => {
      const { status, body } = await request(`/tutors/${INVITE}/remove`, { method: 'POST', body: {} })
      expect(status).toBe(200)
      expect(body.data.removed).toBe(true)
      expect(wrote('account_invitations', 'update')[0].args[0]).toMatchObject({ status: 'revoked' })
      expect(mocks.rpc).not.toHaveBeenCalled()
    })
  })

  describe('Edit, resend and invite again (TM-05, TM-11)', () => {
    it('edits a joined tutor but keeps their email', async () => {
      const ok = await request(`/tutors/${TUTOR}`, { method: 'PATCH', body: { first_name: 'Priyanka', timezone: 'Africa/Lagos' } })
      expect(ok.status).toBe(200)
      expect(wrote('user_profiles', 'update')[0].args[0]).toMatchObject({ first_name: 'Priyanka', timezone: 'Africa/Lagos' })
      const locked = await request(`/tutors/${TUTOR}`, { method: 'PATCH', body: { email: 'other@example.com' } })
      expect(locked).toMatchObject({ status: 409, body: { code: 'EMAIL_LOCKED', error: 'Priya manages their own email now.' } })
    })

    it('sends the invitation to a new address while it is not accepted', async () => {
      const { status } = await request(`/tutors/${INVITE}`, { method: 'PATCH', body: { email: 'nia.new@example.com' } })
      expect(status).toBe(200)
      expect(wrote('account_invitations', 'update')[0].args[0]).toMatchObject({ status: 'revoked' })
      expect(mocks.invitation).toHaveBeenCalledWith(expect.objectContaining({ email: 'nia.new@example.com', role: 'tutor' }))
    })

    it('resends an open invitation that is more than an hour old and makes a new link', async () => {
      const { status, body } = await request(`/tutors/${INVITE}/resend`, { method: 'POST' })
      expect(status).toBe(200)
      expect(body.data.email).toBe('new@example.com')
      expect(mocks.invitation).toHaveBeenCalledTimes(1)
    })

    it('limits resending to once an hour', async () => {
      mocks.rows.account_invitations = () => [invite(INVITE, { created_at: new Date().toISOString() })]
      const { status, body } = await request(`/tutors/${INVITE}/resend`, { method: 'POST' })
      expect(status).toBe(429)
      expect(body.code).toBe('RECENTLY_SENT')
    })

    it('invites a declined person again, and a removed tutor again', async () => {
      const declined = await request(`/tutors/${DECLINED}/invite-again`, { method: 'POST' })
      expect(declined.status).toBe(200)
      expect(mocks.invitation).toHaveBeenLastCalledWith(expect.objectContaining({ email: 'late@example.com' }))
      const removed = await request(`/tutors/${GONE}/invite-again`, { method: 'POST' })
      expect(removed.status).toBe(201)
      expect(mocks.invitation).toHaveBeenLastCalledWith(expect.objectContaining({ email: 'old@example.com' }))
    })

    it('does not resend to a tutor who has joined', async () => {
      const { status, body } = await request(`/tutors/${TUTOR}/resend`, { method: 'POST' })
      expect(status).toBe(409)
      expect(body.code).toBe('ALREADY_ACCEPTED')
    })
  })

  describe('Team (TM-07 to TM-09)', () => {
    it('lists admins with You first, Teaches too, and open invitations', async () => {
      mocks.rows.account_invitations = (calls) => (filterValue(calls, 'eq', 'role') === 'admin' ? [invite(INVITE, { role: 'admin', email: 'new.admin@example.com' })] : [])
      mocks.rows.tutor_course_assignments = () => []
      const { body } = await request('/team')
      expect(body.data.map((row: any) => row.email)).toEqual(['michael@example.com', 'ada@example.com', 'new.admin@example.com'])
      expect(body.data[0]).toMatchObject({ is_you: true, teaches: true })
      expect(body.data[1]).toMatchObject({ is_you: false, teaches: false })
      expect(body.data[2]).toMatchObject({ kind: 'invitation', status: 'invited' })
    })

    it('adds a team member as an admin invitation', async () => {
      const { status } = await request('/team', { method: 'POST', body: { first_name: 'Ada', last_name: 'Obi', email: 'ada.new@example.com' } })
      expect(status).toBe(201)
      expect(mocks.invitation).toHaveBeenCalledWith(expect.objectContaining({ role: 'admin', email: 'ada.new@example.com' }))
      expect(mocks.email).toHaveBeenCalledWith(expect.objectContaining({ role: 'admin' }))
    })

    it('refuses a team member who is already in the agency or is a student', async () => {
      expect((await request('/team', { method: 'POST', body: { last_name: 'Shah', email: 'priya@example.com' } })).body.code).toBe('ALREADY_IN_AGENCY')
      expect((await request('/team', { method: 'POST', body: { last_name: 'D', email: 'casey@example.com' } })).body.code).toBe('EMAIL_IS_STUDENT')
    })

    it('looks an address up literally, so an underscore does not match a different address', async () => {
      const found = await request('/team', { method: 'POST', body: { last_name: 'Shah', email: 'pri_ya@example.com' } })
      expect(found.body.code).not.toBe('ALREADY_IN_AGENCY')
      const lookups = mocks.recorded.filter((entry) => entry.table === 'user_profiles').flatMap((entry) => entry.calls).filter((call) => call.method === 'ilike')
      expect(lookups[0].args).toEqual(['email', 'pri\\_ya@example.com'])
    })

    it('does not let you remove yourself, or the last admin', async () => {
      const self = await request(`/team/${ADMIN}/remove`, { method: 'POST', body: {} })
      expect(self).toMatchObject({ status: 403, body: { code: 'CANNOT_REMOVE_SELF' } })
      mocks.rows.account_memberships = (calls) => (filterValue(calls, 'eq', 'person_id') ? [] : [member(ADMIN, 'admin')])
      const last = await request(`/team/${ADMIN_2}/remove`, { method: 'POST', body: {} })
      expect(last.status === 403 || last.status === 404).toBe(true)
      expect(mocks.rpc).not.toHaveBeenCalled()
    })

    it('removes another admin and revokes their access', async () => {
      const { status, body } = await request(`/team/${ADMIN_2}/remove`, { method: 'POST', body: {} })
      expect(status).toBe(200)
      expect(body.data.removed).toBe(true)
      expect(mocks.rpc).toHaveBeenCalledWith('remove_user_from_school', { p_target_user_id: ADMIN_2, p_school_id: 'account-1' })
    })

    it('asks for new tutors when an admin who teaches is removed from the team', async () => {
      mocks.rows.account_memberships = (calls) => {
        const roles = filterValue(calls, 'in', 'role') as string[] | undefined
        const all = [member(ADMIN, 'admin', { can_teach: true }), member(ADMIN_2, 'admin', { can_teach: true }), member(TUTOR, 'tutor')]
        return all.filter((row) => !roles || roles.includes(row.role))
      }
      mocks.rows.tutor_course_assignments = () => [{ tutor_id: ADMIN_2, course_id: COURSE }]
      const { status, body } = await request(`/team/${ADMIN_2}/remove`, { method: 'POST', body: {} })
      expect(status).toBe(409)
      expect(body.code).toBe('REASSIGN_REQUIRED')
    })
  })

  describe('Add me as a tutor (TM-10)', () => {
    it('turns on the teaching flag for the signed-in admin only', async () => {
      const { status, body } = await request('/me/teaching', { method: 'POST' })
      expect(status).toBe(200)
      expect(body.data.can_teach).toBe(true)
      const update = mocks.recorded.filter((entry) => entry.table === 'account_memberships').flatMap((entry) => entry.calls)
      expect(update).toContainEqual({ method: 'eq', args: ['person_id', ADMIN] })
      expect(mocks.invitation).not.toHaveBeenCalled()
    })
  })
  describe('a person who belongs to more than one account', () => {
    it('never writes the name or timezone of a tutor whose home is another account, and answers like any other edit', async () => {
      const other = await request(`/tutors/${TUTOR_2}`, { method: 'PATCH', body: { first_name: 'Samuel', timezone: 'Africa/Lagos' } })
      expect(other.status).toBe(200)
      expect(JSON.stringify(other.body)).not.toMatch(/another account|manages their own|NOT_YOURS/i)
      expect(wrote('user_profiles', 'update')).toHaveLength(0)
      // The same request for a tutor this account owns has the same status and the same keys.
      const own = await request(`/tutors/${TUTOR}`, { method: 'PATCH', body: { first_name: 'Priyanka', timezone: 'Africa/Lagos' } })
      expect(own.status).toBe(other.status)
      expect(Object.keys(own.body).sort()).toEqual(Object.keys(other.body).sort())
      expect(Object.keys(own.body.data).sort()).toEqual(Object.keys(other.body.data).sort())
      expect(wrote('user_profiles', 'update')).toHaveLength(1)
    })

    it('removes a tutor whose home is another account and points the sign-in hint at their remaining account', async () => {
      mocks.rpc.mockResolvedValue({ data: { found: true, supabase_auth_id: 'auth-sam', remaining_school_id: 'account-9' }, error: null })
      mocks.getAuth.mockResolvedValue({ data: { user: { app_metadata: { school_id: 'account-1', kanvise_role: 'tutor' } } }, error: null })
      const { status, body } = await request(`/tutors/${TUTOR_2}/remove`, { method: 'POST', body: { reassign: { } } })
      // Sam teaches Algebra 1 here, so a new tutor is asked for first.
      expect(status).toBe(409)
      expect(body.code).toBe('REASSIGN_REQUIRED')
      const moved = await request(`/tutors/${TUTOR_2}/remove`, { method: 'POST', body: { reassign: { [COURSE]: TUTOR } } })
      expect(moved.status).toBe(200)
      expect(mocks.rpc).toHaveBeenCalledWith('remove_user_from_school', { p_target_user_id: TUTOR_2, p_school_id: 'account-1' })
      expect(mocks.updateAuth).toHaveBeenCalledWith('auth-sam', { app_metadata: { school_id: 'account-9', kanvise_role: 'tutor' } })
    })

    it('answers success and leaves the sign-in hint alone when the removal result names no sign-in', async () => {
      mocks.rpc.mockResolvedValue({ data: { found: true, supabase_auth_id: null, remaining_school_id: null }, error: null })
      const { status } = await request(`/tutors/${TUTOR_2}/remove`, { method: 'POST', body: { reassign: { [COURSE]: TUTOR } } })
      expect(status).toBe(200)
      expect(mocks.updateAuth).not.toHaveBeenCalled()
    })

    it('still answers success when the sign-in hint cannot be updated', async () => {
      mocks.rpc.mockResolvedValue({ data: { found: true, supabase_auth_id: 'auth-1', remaining_school_id: null }, error: null })
      mocks.updateAuth.mockResolvedValue({ error: { message: 'Auth unavailable' } })
      const { status } = await request(`/tutors/${TUTOR}/remove`, { method: 'POST', body: { reassign: { [COURSE]: TUTOR_2 } } })
      expect(status).toBe(200)
    })

    it('decides "is a student here" from the learner membership, not the profile role', async () => {
      // Casey's profile says tutor (their sign-up account) but they are a student in this agency.
      const base = mocks.rows.user_profiles
      mocks.rows.user_profiles = (calls) => (filterValue(calls, 'ilike', 'email') === 'casey@example.com'
        ? [profile(STUDENT, { role: 'tutor', school_id: 'account-9', first_name: 'Casey', last_name: 'Davis', email: 'casey@example.com' })]
        : base(calls))
      const asTutor = await request('/tutors', { method: 'POST', body: { last_name: 'Davis', email: 'casey@example.com' } })
      expect(asTutor).toMatchObject({ status: 409, body: { code: 'EMAIL_IS_STUDENT' } })
      const asAdmin = await request('/team', { method: 'POST', body: { last_name: 'Davis', email: 'casey@example.com' } })
      expect(asAdmin).toMatchObject({ status: 409, body: { code: 'EMAIL_IS_STUDENT' } })
      expect(mocks.invitation).not.toHaveBeenCalled()
    })

    it('treats a person whose profile says student but who is a tutor here as already in the agency', async () => {
      const base = mocks.rows.user_profiles
      mocks.rows.user_profiles = (calls) => (filterValue(calls, 'ilike', 'email') === 'priya@example.com'
        ? [profile(TUTOR, { role: 'student', school_id: 'account-9', first_name: 'Priya', last_name: 'Shah', email: 'priya@example.com' })]
        : base(calls))
      const { status, body } = await request('/tutors', { method: 'POST', body: { last_name: 'Shah', email: 'priya@example.com' } })
      expect(status).toBe(409)
      expect(body.code).toBe('ALREADY_IN_AGENCY')
    })

    it('answers a tutor invite the same way for a person with a sign-in elsewhere and a new person', async () => {
      const base = mocks.rows.user_profiles
      mocks.rows.user_profiles = (calls) => (filterValue(calls, 'ilike', 'email') === 'visitor@example.com'
        ? [profile('00000000-0000-4000-8000-0000000000aa', { role: 'admin', school_id: 'account-9', email: 'visitor@example.com' })]
        : base(calls))
      const existing = await request('/tutors', { method: 'POST', body: { first_name: 'Vi', last_name: 'Visitor', email: 'visitor@example.com' } })
      const fresh = await request('/tutors', { method: 'POST', body: { first_name: 'Vi', last_name: 'Visitor', email: 'brand.new@example.com' } })
      expect(existing.status).toBe(fresh.status)
      expect(existing.status).toBe(201)
      expect(Object.keys(existing.body).sort()).toEqual(Object.keys(fresh.body).sort())
      expect(Object.keys(existing.body.data).sort()).toEqual(Object.keys(fresh.body.data).sort())
      expect({ ...existing.body.data, expires_at: 'x' }).toEqual({ ...fresh.body.data, expires_at: 'x' })
      expect(JSON.stringify(existing.body)).not.toMatch(/already use|another account|has_account|needs_acceptance/i)
    })

    it('answers a team invite the same way for a person with a sign-in elsewhere and a new person', async () => {
      const base = mocks.rows.user_profiles
      mocks.rows.user_profiles = (calls) => (filterValue(calls, 'ilike', 'email') === 'visitor@example.com'
        ? [profile('00000000-0000-4000-8000-0000000000aa', { role: 'admin', school_id: 'account-9', email: 'visitor@example.com' })]
        : base(calls))
      const existing = await request('/team', { method: 'POST', body: { first_name: 'Vi', last_name: 'Visitor', email: 'visitor@example.com' } })
      const fresh = await request('/team', { method: 'POST', body: { first_name: 'Vi', last_name: 'Visitor', email: 'brand.new@example.com' } })
      expect(existing.status).toBe(fresh.status)
      expect(existing.status).toBe(201)
      expect(Object.keys(existing.body.data).sort()).toEqual(Object.keys(fresh.body.data).sort())
      expect({ ...existing.body.data, expires_at: 'x' }).toEqual({ ...fresh.body.data, expires_at: 'x' })
      expect(mocks.email).toHaveBeenCalledTimes(2)
    })

    it('invites a person who has a profile but no membership here', async () => {
      const base = mocks.rows.user_profiles
      mocks.rows.user_profiles = (calls) => (filterValue(calls, 'ilike', 'email') === 'visitor@example.com'
        ? [profile('00000000-0000-4000-8000-0000000000aa', { role: 'admin', school_id: 'account-9', email: 'visitor@example.com' })]
        : base(calls))
      const { status, body } = await request('/tutors', { method: 'POST', body: { last_name: 'Visitor', email: 'visitor@example.com' } })
      expect(status).toBe(201)
      expect(body.data.invited).toBe(true)
      expect(mocks.invitation).toHaveBeenCalledWith(expect.objectContaining({ role: 'tutor', email: 'visitor@example.com', schoolId: 'account-1' }))
    })
  })
})
