import { beforeEach, describe, expect, it, vi } from 'vitest'

type Call = { method: string; args: unknown[] }
const ADMIN = '00000000-0000-4000-8000-000000000001'
const STUDENT = '00000000-0000-4000-8000-000000000006'
const OTHER = '00000000-0000-4000-8000-000000000007'

const mocks = vi.hoisted(() => ({
  from: vi.fn(),
  rpc: vi.fn(),
  deleteUser: vi.fn(),
  hint: vi.fn(),
  signIn: vi.fn(),
  updateUser: vi.fn(),
  signOut: vi.fn(),
  notice: vi.fn(),
  forget: vi.fn(async () => 'ok'),
  user: { id: '', school_id: 'account-1' } as any,
  account: { id: 'account-1', membershipId: 'm-1', role: 'admin' } as any,
  recorded: [] as Array<{ table: string; calls: Call[] }>,
  rows: {} as Record<string, (calls: Call[]) => unknown>,
  errors: {} as Record<string, { code: string }>,
}))

vi.mock('../lib/supabase', () => ({ supabase: { from: mocks.from, rpc: mocks.rpc, auth: { admin: { deleteUser: mocks.deleteUser } } } }))
vi.mock('@supabase/supabase-js', () => ({
  createClient: () => ({ auth: { signInWithPassword: mocks.signIn, updateUser: mocks.updateUser, signOut: mocks.signOut } }),
}))
vi.mock('../lib/account-hint', () => ({ syncSignInHint: mocks.hint }))
vi.mock('../lib/analytics', async (original) => ({ ...(await original<typeof import('../lib/analytics')>()), deleteAnalyticsPerson: mocks.forget }))
vi.mock('../emails/send-email-change-notice', () => ({ sendEmailChangeNotice: mocks.notice }))
vi.mock('../middleware/auth', () => ({
  jwtVerificationMiddleware: async (_c: any, next: () => Promise<void>) => { await next() },
  profileResolutionMiddleware: async (c: any, next: () => Promise<void>) => { c.set('user', mocks.user); await next() },
  accountContextMiddleware: async (c: any, next: () => Promise<void>) => { c.set('account', mocks.account); await next() },
  requireMembershipRole: (...roles: string[]) => async (c: any, next: () => Promise<void>) => {
    if (!roles.includes(c.get('account')?.role)) return c.json({ error: 'Insufficient role', code: 'INSUFFICIENT_ROLE' }, 403)
    await next()
  },
}))

import { settingsRouter } from './settings'

function builder(table: string) {
  const record = { table, calls: [] as Call[] }
  mocks.recorded.push(record)
  const result = () => ({ data: mocks.rows[table]?.(record.calls) ?? [], error: mocks.errors[table] ?? null, count: 3 })
  const value: any = {
    then: (resolve: (v: any) => void, reject: (e: unknown) => void) => Promise.resolve(result()).then(resolve, reject),
    maybeSingle: async () => { const data = result().data as any; return { data: Array.isArray(data) ? data[0] ?? null : data, error: null } },
  }
  for (const method of ['select', 'eq', 'neq', 'in', 'or', 'ilike', 'order', 'limit', 'insert', 'update', 'upsert']) {
    value[method] = (...args: unknown[]) => { record.calls.push({ method, args }); return value }
  }
  return value
}
const wrote = (table: string, method: string) => mocks.recorded.filter((entry) => entry.table === table).flatMap((entry) => entry.calls).filter((call) => call.method === method)

async function request(path: string, init?: { method?: string; body?: unknown }) {
  const response = await settingsRouter.request(path, {
    method: init?.method || 'GET',
    headers: { 'Content-Type': 'application/json' },
    body: init?.body === undefined ? undefined : JSON.stringify(init.body),
  })
  const text = await response.text()
  return { status: response.status, body: text ? JSON.parse(text) as any : null }
}

describe('settings API', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    vi.stubEnv('FRONTEND_URL', 'https://app.example.com')
    vi.stubEnv('SUPABASE_URL', 'https://x.supabase.co')
    vi.stubEnv('SUPABASE_SERVICE_ROLE_KEY', 'service')
    mocks.user = { id: ADMIN, school_id: 'account-1' }
    mocks.account = { id: 'account-1', membershipId: 'm-1', role: 'admin' }
    mocks.recorded = []
    mocks.errors = {}
    mocks.rows = {
      schools: () => ({ account_type: 'independent', name: 'Alex Thompson Tutoring', classroom_opens_minutes: 30 }),
      account_onboarding_answers: () => ({ audience: 'children_teens', class_format: 'one_to_one', subjects: ['Maths'] }),
      user_profiles: (calls) => (calls.some((call) => call.method === 'or')
        ? [{ id: STUDENT, first_name: 'Casey', last_name: 'Lee', email: 'casey@example.com' }]
        : { id: STUDENT, first_name: 'Casey', last_name: 'Lee', email: 'old@example.com', phone: '+2348012345678', timezone: 'Africa/Lagos', created_at: '2026-01-01T00:00:00Z', supabase_auth_id: 'auth-1', school_id: 'account-1', role: 'student' }),
    }
    mocks.from.mockImplementation((table: string) => builder(table))
    mocks.signIn.mockResolvedValue({ data: { session: { access_token: 't' } }, error: null })
    mocks.updateUser.mockResolvedValue({ data: {}, error: null })
    mocks.signOut.mockResolvedValue({ error: null })
    mocks.notice.mockResolvedValue({ id: 'n', provider: 'resend' })
    mocks.rpc.mockResolvedValue({ data: { found: true, supabase_auth_id: 'auth-1', counts: { student_notes: 2 } }, error: null })
    mocks.deleteUser.mockResolvedValue({ error: null })
    mocks.hint.mockResolvedValue(true)
  })

  it('returns the same settings for an independent tutor and an agency admin, with spec defaults', async () => {
    const independent = await request('/account')
    expect(independent.status).toBe(200)
    expect(independent.body.data.settings).toMatchObject({ name: 'Alex Thompson Tutoring', classroom_opens_minutes: 30, keep_recordings_days: 90, default_lesson_minutes: 45 })
    mocks.rows.schools = () => ({ account_type: 'centre', name: 'Science Academy' })
    const agency = await request('/account')
    expect(Object.keys(agency.body.data.settings)).toEqual(Object.keys(independent.body.data.settings))
    expect(agency.body.data.settings.classroom_opens_minutes).toBe(15)
  })

  it('keeps account settings away from agency tutors', async () => {
    mocks.account = { id: 'account-1', membershipId: 'm-1', role: 'tutor' }
    expect((await request('/account')).status).toBe(403)
    expect((await request('/account', { method: 'PATCH', body: { record_lessons: false } })).status).toBe(403)
    expect((await request('/data/students?q=ca')).status).toBe(403)
  })

  it('saves valid settings and rejects unlisted choices', async () => {
    const saved = await request('/account', { method: 'PATCH', body: { classroom_opens_minutes: 10, record_lessons: false } })
    expect(saved.status).toBe(200)
    expect(wrote('schools', 'update')[0].args[0]).toMatchObject({ classroom_opens_minutes: 10, record_lessons: false })
    expect((await request('/account', { method: 'PATCH', body: { classroom_opens_minutes: 11 } })).status).toBe(400)
    expect((await request('/account', { method: 'PATCH', body: {} })).status).toBe(400)
  })

  describe('staff notification preferences (CFG-N)', () => {
    it('returns only rows allowed by the active membership view with catalogue defaults', async () => {
      mocks.account = { id: 'account-1', membershipId: 'm-1', role: 'tutor', membershipRole: 'tutor', canTeach: false }
      mocks.rows.notification_preferences = () => [{ row_key: 'my_lesson_reminders', push_on: false, email_on: null }]
      const response = await request('/notifications')
      expect(response.status).toBe(200)
      expect(response.body.data.rows).toHaveLength(12)
      expect(response.body.data.rows.find((row: any) => row.key === 'my_lesson_reminders')).toMatchObject({ push: false, email: true })
      expect(response.body.data.rows.find((row: any) => row.key === 'lesson_not_held')).toMatchObject({ title: "My lesson didn't take place", push: true, email: null })
      expect(response.body.data.rows.find((row: any) => row.key === 'recording_failed')).toMatchObject({ title: "A recording didn't save", push: true, email: null })
      expect(response.body.data.rows.some((row: any) => row.key === 'daily_summary')).toBe(false)
      expect(wrote('notification_preferences', 'eq').map((call) => call.args)).toEqual(expect.arrayContaining([
        ['person_id', ADMIN], ['school_id', 'account-1'],
      ]))
    })

    it('updates only a visible channel and rejects hidden or unsupported rows', async () => {
      mocks.account = { id: 'account-1', membershipId: 'm-1', role: 'tutor', membershipRole: 'tutor', canTeach: false }
      const saved = await request('/notifications', { method: 'PATCH', body: { row_key: 'student_waiting', channel: 'email', value: true } })
      expect(saved).toMatchObject({ status: 200, body: { data: { saved: true } } })
      expect(wrote('notification_preferences', 'upsert')[0].args[0]).toMatchObject({ person_id: ADMIN, school_id: 'account-1', row_key: 'student_waiting', email_on: true })
      expect((await request('/notifications', { method: 'PATCH', body: { row_key: 'daily_summary', channel: 'email', value: false } })).status).toBe(400)
      expect((await request('/notifications', { method: 'PATCH', body: { row_key: 'student_waiting', channel: 'sms', value: false } })).status).toBe(400)
    })
  })

  it('saves How you teach without touching the account type', async () => {
    const saved = await request('/teaching', { method: 'PATCH', body: { audience: 'adults', subjects: ['Maths', 'maths', 'Physics'] } })
    expect(saved.status).toBe(200)
    const update = wrote('account_onboarding_answers', 'update')[0].args[0] as any
    expect(update).toMatchObject({ audience: 'adults', subjects: ['Maths', 'Physics'] })
    expect(update.teaching_mode).toBeUndefined()
    expect((await request('/teaching', { method: 'PATCH', body: { teaching_mode: 'team' } })).status).toBe(400)
  })

  describe('change email', () => {
    const body = { new_email: 'New@Example.com', current_password: 'secret-pass' }

    it('checks the password, asks for a link to the new address and sends the old-address notice', async () => {
      const response = await request('/email-change', { method: 'POST', body })
      expect(response).toMatchObject({ status: 200, body: { data: { requested: true } } })
      expect(mocks.signIn).toHaveBeenCalledWith({ email: 'old@example.com', password: 'secret-pass' })
      expect(mocks.updateUser).toHaveBeenCalledWith({ email: 'new@example.com' }, { emailRedirectTo: 'https://app.example.com/dashboard/settings?section=security&email=confirmed' })
      expect(mocks.notice).toHaveBeenCalledWith(expect.objectContaining({ oldEmail: 'old@example.com' }))
    })

    it('refuses a wrong password without asking for a link or sending a notice', async () => {
      mocks.signIn.mockResolvedValue({ data: { session: null }, error: { status: 400, message: 'Invalid login credentials' } })
      const response = await request('/email-change', { method: 'POST', body })
      expect(response.status).toBe(400)
      expect(response.body.code).toBe('WRONG_PASSWORD')
      expect(mocks.updateUser).not.toHaveBeenCalled()
      expect(mocks.notice).not.toHaveBeenCalled()
    })

    it('answers the same when the new address already has an account', async () => {
      const fresh = await request('/email-change', { method: 'POST', body })
      mocks.updateUser.mockResolvedValue({ data: {}, error: { code: 'email_exists', message: 'A user with this email address has already been registered' } })
      const taken = await request('/email-change', { method: 'POST', body: { ...body, new_email: 'taken@example.com' } })
      expect(taken).toEqual({ status: fresh.status, body: fresh.body })
    })

    it('lets a student change their own email: same answer for a taken address, notice to the old address, link back to Me', async () => {
      mocks.account = { id: 'account-1', membershipId: 'm-2', role: 'learner' }
      const fresh = await request('/email-change', { method: 'POST', body })
      expect(fresh).toMatchObject({ status: 200, body: { data: { requested: true } } })
      expect(mocks.updateUser).toHaveBeenCalledWith({ email: 'new@example.com' }, { emailRedirectTo: 'https://app.example.com/dashboard/student/me?email=confirmed' })
      expect(mocks.notice).toHaveBeenCalledWith(expect.objectContaining({ oldEmail: 'old@example.com' }))
      mocks.updateUser.mockResolvedValue({ data: {}, error: { code: 'email_exists', message: 'already been registered' } })
      const taken = await request('/email-change', { method: 'POST', body: { ...body, new_email: 'taken@example.com' } })
      expect(taken).toEqual({ status: fresh.status, body: fresh.body })
      expect(mocks.notice).toHaveBeenCalledTimes(2)
    })

    it('refuses the current address and a malformed one', async () => {
      expect((await request('/email-change', { method: 'POST', body: { ...body, new_email: 'OLD@example.com' } })).body.code).toBe('SAME_EMAIL')
      expect((await request('/email-change', { method: 'POST', body: { ...body, new_email: 'nope' } })).status).toBe(400)
    })

    it('still succeeds when the notice cannot be sent, and says so only in the log', async () => {
      vi.spyOn(console, 'error').mockImplementation(() => undefined)
      mocks.notice.mockRejectedValue(new Error('provider down'))
      expect((await request('/email-change', { method: 'POST', body })).status).toBe(200)
    })
  })

  describe('data and privacy', () => {
    it('finds students by name and gives counts before deleting', async () => {
      const found = await request('/data/students?q=casey')
      expect(found.body.data.students).toEqual([{ id: STUDENT, name: 'Casey Lee', email: 'casey@example.com' }])
      expect((await request('/data/students?q=c')).body.data.students).toEqual([])
      const preview = await request(`/data/students/${STUDENT}/preview`)
      expect(preview.body.data.student.name).toBe('Casey Lee')
      expect(preview.body.data.counts).toMatchObject({ notes: 3, homework: 3 })
    })

    it('finds a student who belongs to this account through a membership, even when their home is another account', async () => {
      mocks.rows.user_profiles = () => []
      mocks.rows.account_memberships = () => [{ person: { id: OTHER, first_name: 'Dara', last_name: 'Obi', email: 'dara@example.com' } }]
      const found = await request('/data/students?q=dara')
      expect(found.body.data.students).toEqual([{ id: OTHER, name: 'Dara Obi', email: 'dara@example.com' }])
      const calls = wrote('account_memberships', 'eq').map((call) => call.args)
      expect(calls).toContainEqual(['school_id', 'account-1'])
      expect(calls).toContainEqual(['role', 'learner'])
      expect(calls).toContainEqual(['person.is_active', true])
      expect(wrote('account_memberships', 'in').map((call) => call.args)).toContainEqual(['status', ['active', 'suspended']])
      expect(wrote('account_memberships', 'ilike').map((call) => call.args[0]).sort()).toEqual(['person.email', 'person.first_name', 'person.last_name'])
    })

    it('lists a student once when both searches find them, in name order, at most eight', async () => {
      mocks.rows.user_profiles = () => [{ id: STUDENT, first_name: 'Casey', last_name: 'Lee', email: 'casey@example.com' }]
      mocks.rows.account_memberships = () => [
        { person: { id: STUDENT, first_name: 'Casey', last_name: 'Lee', email: 'casey@example.com' } },
        ...Array.from({ length: 10 }, (_, index) => ({ person: { id: `00000000-0000-4000-8000-0000000000${20 + index}`, first_name: `Ann${index}`, last_name: 'Kay', email: null } })),
      ]
      const found = await request('/data/students?q=ay')
      expect(found.body.data.students).toHaveLength(8)
      expect(found.body.data.students.filter((student: any) => student.id === STUDENT).length).toBeLessThanOrEqual(1)
      const names = found.body.data.students.map((student: any) => student.name)
      expect(names).toEqual([...names].sort((left: string, right: string) => left.localeCompare(right)))
    })

    it('cuts each membership search at a stable order and a limit well above the eight shown', async () => {
      mocks.rows.user_profiles = () => []
      mocks.rows.account_memberships = () => []
      await request('/data/students?q=dara')
      const members = mocks.recorded.filter((entry) => entry.table === 'account_memberships')
      expect(members).toHaveLength(3)
      for (const query of members) {
        expect(query.calls.filter((call) => call.method === 'order').map((call) => call.args)).toEqual([
          ['joined_at', { ascending: false }],
          ['person_id', { ascending: true }],
        ])
        const limit = query.calls.find((call) => call.method === 'limit')?.args[0] as number
        expect(limit).toBeGreaterThanOrEqual(100)
      }
    })

    it('answers the preview for a membership-only student with the same shape and no blocked key', async () => {
      const home = await request(`/data/students/${STUDENT}/preview`)
      mocks.rows.user_profiles = () => ({ id: STUDENT, first_name: 'Casey', last_name: 'Lee', email: 'old@example.com', supabase_auth_id: 'auth-1', school_id: 'account-2', role: 'student' })
      mocks.rows.account_memberships = () => [{ id: 'membership-here' }]
      const member = await request(`/data/students/${STUDENT}/preview`)
      expect(member.status).toBe(200)
      expect(member.body).toEqual(home.body)
      expect(member.body.data).not.toHaveProperty('blocked')
      expect(JSON.stringify(member.body)).not.toMatch(/blocked|not_deletable|other account|another account/i)
      const lookup = wrote('account_memberships', 'eq').map((call) => call.args)
      expect(lookup).toContainEqual(['person_id', STUDENT])
      expect(lookup).toContainEqual(['school_id', 'account-1'])
      expect(lookup).toContainEqual(['role', 'learner'])
      expect(wrote('account_memberships', 'in').map((call) => call.args)).toContainEqual(['status', ['active', 'suspended']])
    })

    it('does not find someone whose home is another account and who has no learner membership here, or a staff member of this account', async () => {
      mocks.rows.user_profiles = () => ({ id: STUDENT, first_name: 'Casey', last_name: 'Lee', email: 'old@example.com', supabase_auth_id: 'auth-1', school_id: 'account-2', role: 'student' })
      mocks.rows.account_memberships = () => []
      expect((await request(`/data/students/${STUDENT}/preview`)).status).toBe(404)
      expect((await request(`/data/students/${STUDENT}/export`)).status).toBe(404)
      expect((await request(`/data/students/${STUDENT}/delete`, { method: 'POST', body: { confirm_name: 'Casey Lee' } })).status).toBe(404)
      mocks.rows.user_profiles = () => ({ id: STUDENT, first_name: 'Casey', last_name: 'Lee', email: 'old@example.com', supabase_auth_id: 'auth-1', school_id: 'account-1', role: 'admin' })
      expect((await request(`/data/students/${STUDENT}/delete`, { method: 'POST', body: { confirm_name: 'Casey Lee' } })).status).toBe(404)
      expect(mocks.rpc).not.toHaveBeenCalled()
    })

    it('needs the student\'s name typed before it deletes anything', async () => {
      const wrong = await request(`/data/students/${STUDENT}/delete`, { method: 'POST', body: { confirm_name: 'Casey' } })
      expect(wrong.status).toBe(400)
      expect(wrong.body.code).toBe('NAME_MISMATCH')
      expect(mocks.rpc).not.toHaveBeenCalled()
    })

    it('deletes through one database function, then removes the sign-in', async () => {
      const done = await request(`/data/students/${STUDENT}/delete`, { method: 'POST', body: { confirm_name: 'casey lee' } })
      expect(done).toMatchObject({ status: 200, body: { data: { deleted: true } } })
      expect(mocks.rpc).toHaveBeenCalledWith('erase_student_data', { p_school_id: 'account-1', p_student_id: STUDENT, p_deleted_by: ADMIN })
      expect(mocks.deleteUser).toHaveBeenCalledWith('auth-1')
    })

    it('forgets the analytics person: by sign-in id, or by profile id for a student with no sign-in (item 11)', async () => {
      await request(`/data/students/${STUDENT}/delete`, { method: 'POST', body: { confirm_name: 'Casey Lee' } })
      expect(mocks.forget).toHaveBeenLastCalledWith('auth-1')
      mocks.forget.mockClear()
      mocks.rows.user_profiles = () => ({ id: STUDENT, first_name: 'Casey', last_name: 'Lee', email: null, supabase_auth_id: null, school_id: 'account-1', role: 'student' })
      mocks.rpc.mockResolvedValueOnce({ data: { found: true, supabase_auth_id: null, counts: {} }, error: null })
      const done = await request(`/data/students/${STUDENT}/delete`, { method: 'POST', body: { confirm_name: 'Casey Lee' } })
      expect(done.status).toBe(200)
      expect(mocks.forget).toHaveBeenCalledWith(STUDENT)
    })

    it('also erases the student\'s course plan statuses, history and proposals', async () => {
      const done = await request(`/data/students/${STUDENT}/delete`, { method: 'POST', body: { confirm_name: 'Casey Lee' } })
      expect(done.status).toBe(200)
      expect(mocks.rpc).toHaveBeenCalledWith('erase_student_course_data', { p_school_id: 'account-1', p_student_id: STUDENT })
    })

    it('also takes the student off every lesson', async () => {
      const done = await request(`/data/students/${STUDENT}/delete`, { method: 'POST', body: { confirm_name: 'Casey Lee' } })
      expect(done.status).toBe(200)
      expect(mocks.rpc).toHaveBeenCalledWith('erase_student_lesson_data', { p_school_id: 'account-1', p_student_id: STUDENT })
    })

    it('reports a failed lesson erase and keeps the sign-in', async () => {
      mocks.rpc.mockReset()
      mocks.rpc.mockResolvedValueOnce({ data: { found: true, supabase_auth_id: 'auth-1', counts: {} }, error: null })
        .mockResolvedValueOnce({ data: {}, error: null })
        .mockResolvedValueOnce({ data: null, error: { code: 'XX000' } })
      const failed = await request(`/data/students/${STUDENT}/delete`, { method: 'POST', body: { confirm_name: 'Casey Lee' } })
      expect(failed).toMatchObject({ status: 503, body: { code: 'SETTINGS_SAVE_FAILED' } })
      expect(mocks.deleteUser).not.toHaveBeenCalled()
    })

    it('reports a failed course erase and keeps the sign-in', async () => {
      mocks.rpc.mockReset()
      mocks.rpc.mockResolvedValueOnce({ data: { found: true, supabase_auth_id: 'auth-1', counts: {} }, error: null })
        .mockResolvedValueOnce({ data: null, error: { code: 'XX000' } })
      const failed = await request(`/data/students/${STUDENT}/delete`, { method: 'POST', body: { confirm_name: 'Casey Lee' } })
      expect(failed).toMatchObject({ status: 503, body: { code: 'SETTINGS_SAVE_FAILED' } })
      expect(mocks.deleteUser).not.toHaveBeenCalled()
    })

    it('does not touch course plan data when nothing was erased', async () => {
      mocks.rpc.mockResolvedValue({ data: { found: true }, error: null })
      await request(`/data/students/${STUDENT}/delete`, { method: 'POST', body: { confirm_name: 'Casey Lee' } })
      expect(mocks.rpc).not.toHaveBeenCalledWith('erase_student_course_data', expect.anything())
      expect(mocks.rpc).not.toHaveBeenCalledWith('erase_student_lesson_data', expect.anything())
    })

    it('deletes a membership-only student the same way', async () => {
      mocks.rows.user_profiles = () => ({ id: STUDENT, first_name: 'Casey', last_name: 'Lee', email: 'old@example.com', supabase_auth_id: 'auth-1', school_id: 'account-2', role: 'student' })
      mocks.rows.account_memberships = () => [{ id: 'membership-here' }]
      const done = await request(`/data/students/${STUDENT}/delete`, { method: 'POST', body: { confirm_name: 'Casey Lee' } })
      expect(done).toMatchObject({ status: 200, body: { data: { deleted: true } } })
      expect(mocks.rpc).toHaveBeenCalledWith('erase_student_data', { p_school_id: 'account-1', p_student_id: STUDENT, p_deleted_by: ADMIN })
    })

    it('answers the same for a person with and without another account, and never refuses', async () => {
      const del = () => request(`/data/students/${STUDENT}/delete`, { method: 'POST', body: { confirm_name: 'Casey Lee' } })
      mocks.rpc.mockResolvedValue({ data: { found: true, supabase_auth_id: 'auth-1', remaining_school_id: null, counts: { student_notes: 2 } }, error: null })
      const alone = await del()
      mocks.rpc.mockResolvedValue({ data: { found: true, supabase_auth_id: null, remaining_school_id: 'account-2', counts: { student_notes: 2 } }, error: null })
      const shared = await del()
      expect(alone.status).toBe(200)
      expect(shared.status).toBe(200)
      expect(shared.body).toEqual(alone.body)
      expect(shared.body).toEqual({ data: { deleted: true, counts: { student_notes: 2 } } })
      expect(JSON.stringify(shared.body)).not.toMatch(/blocked|STUDENT_NOT_DELETABLE|other account|another account|can't be deleted/i)
    })

    it('returns the same counts, value for value, whether or not the person is in another account, even from a function that counts the shared avatar only when the profile is cleared', async () => {
      const del = () => request(`/data/students/${STUDENT}/delete`, { method: 'POST', body: { confirm_name: 'Casey Lee' } })
      const counts = { student_notes: 2, enrolments: 1 }
      mocks.rpc.mockResolvedValue({ data: { found: true, supabase_auth_id: 'auth-1', remaining_school_id: null, counts: { ...counts, avatar_configs: 1 } }, error: null })
      const alone = await del()
      mocks.rpc.mockResolvedValue({ data: { found: true, supabase_auth_id: null, remaining_school_id: 'account-2', counts: { ...counts, avatar_configs: 0 } }, error: null })
      const shared = await del()
      expect(shared.body).toEqual(alone.body)
      expect(JSON.stringify(shared.body)).toBe(JSON.stringify(alone.body))
      expect(alone.body).toEqual({ data: { deleted: true, counts } })
      expect(JSON.stringify(alone.body)).not.toContain('avatar')
    })

    it('removes the sign-in only when the function says nothing else depends on it', async () => {
      mocks.rpc.mockResolvedValue({ data: { found: true, supabase_auth_id: 'auth-1', remaining_school_id: null, counts: {} }, error: null })
      await request(`/data/students/${STUDENT}/delete`, { method: 'POST', body: { confirm_name: 'Casey Lee' } })
      expect(mocks.deleteUser).toHaveBeenCalledWith('auth-1')
      expect(mocks.hint).not.toHaveBeenCalled()
    })

    it('keeps the sign-in and points its account hint at the remaining account when the person is still in another account', async () => {
      mocks.rpc.mockResolvedValue({ data: { found: true, supabase_auth_id: null, remaining_school_id: 'account-2', counts: {} }, error: null })
      const done = await request(`/data/students/${STUDENT}/delete`, { method: 'POST', body: { confirm_name: 'Casey Lee' } })
      expect(done.status).toBe(200)
      expect(mocks.deleteUser).not.toHaveBeenCalled()
      expect(mocks.hint).toHaveBeenCalledWith('settings', 'auth-1', 'account-2')
    })

    it('clears the account hint when no active account is left and the sign-in stays', async () => {
      mocks.rpc.mockResolvedValue({ data: { found: true, supabase_auth_id: null, counts: {} }, error: null })
      expect((await request(`/data/students/${STUDENT}/delete`, { method: 'POST', body: { confirm_name: 'Casey Lee' } })).status).toBe(200)
      expect(mocks.hint).toHaveBeenCalledWith('settings', 'auth-1', null)
    })

    it('never reports a delete as done when the function answers without counts, as an older refusing version would', async () => {
      vi.spyOn(console, 'error').mockImplementation(() => undefined)
      mocks.rpc.mockResolvedValue({ data: { found: true, blocked: 'other_accounts' }, error: null })
      const refused = await request(`/data/students/${STUDENT}/delete`, { method: 'POST', body: { confirm_name: 'Casey Lee' } })
      expect(refused.status).toBe(503)
      expect(refused.body).not.toHaveProperty('data')
      expect(mocks.deleteUser).not.toHaveBeenCalled()
      expect(mocks.hint).not.toHaveBeenCalled()
    })

    it('does not touch the sign-in or the hint when the function fails or finds nobody', async () => {
      vi.spyOn(console, 'error').mockImplementation(() => undefined)
      mocks.rpc.mockResolvedValue({ data: { found: false }, error: null })
      expect((await request(`/data/students/${STUDENT}/delete`, { method: 'POST', body: { confirm_name: 'Casey Lee' } })).status).toBe(503)
      expect(mocks.deleteUser).not.toHaveBeenCalled()
      expect(mocks.hint).not.toHaveBeenCalled()
    })

    it('logs the sign-in id when the sign-in cannot be removed, so it can be cleaned up', async () => {
      const log = vi.spyOn(console, 'error').mockImplementation(() => undefined)
      mocks.deleteUser.mockResolvedValue({ error: { code: 'unexpected_failure', status: 500 } })
      expect((await request(`/data/students/${STUDENT}/delete`, { method: 'POST', body: { confirm_name: 'Casey Lee' } })).status).toBe(200)
      expect(log).toHaveBeenCalledWith('settings.student_sign_in_delete_failed', expect.objectContaining({ auth_user_id: 'auth-1' }))
    })

    it('counts only what is deleted, and only in this account', async () => {
      const preview = await request(`/data/students/${STUDENT}/preview`)
      expect(preview.body.data.counts).not.toHaveProperty('lessons')
      const notes = mocks.recorded.filter((entry) => entry.table === 'student_notes').flatMap((entry) => entry.calls)
      expect(notes).toContainEqual({ method: 'eq', args: ['school_id', 'account-1'] })
    })

    it('exports every table erasure deletes, limited to this account', async () => {
      const exported = await request(`/data/students/${STUDENT}/export`)
      expect(exported.status).toBe(200)
      for (const table of ['student_details', 'student_notes', 'reviews', 'mock_attempt_grants', 'telegram_identities', 'push_subscriptions', 'avatar_configs']) {
        expect(exported.body).toHaveProperty(table)
        const calls = mocks.recorded.filter((entry) => entry.table === table).flatMap((entry) => entry.calls)
        expect(calls).toContainEqual({ method: 'eq', args: ['school_id', 'account-1'] })
      }
    })

    it('exports a membership-only student with the same shape, without the sign-in id or account pointers', async () => {
      const home = await request(`/data/students/${STUDENT}/export`)
      mocks.rows.user_profiles = () => ({ id: STUDENT, first_name: 'Casey', last_name: 'Lee', email: 'old@example.com', phone: '+2348012345678', timezone: 'Africa/Lagos', created_at: '2026-01-01T00:00:00Z', supabase_auth_id: 'auth-1', school_id: 'account-2', role: 'student' })
      mocks.rows.account_memberships = () => [{ id: 'membership-here' }]
      const member = await request(`/data/students/${STUDENT}/export`)
      expect(member.status).toBe(200)
      expect(Object.keys(member.body).sort()).toEqual(Object.keys(home.body).sort())
      expect(member.body.student).toEqual(home.body.student)
      expect(Object.keys(member.body.student).sort()).toEqual(['created_at', 'email', 'first_name', 'id', 'last_name', 'phone', 'timezone'])
    })

    it('fails the export when one table cannot be read, instead of leaving it out', async () => {
      vi.spyOn(console, 'error').mockImplementation(() => undefined)
      mocks.errors.reviews = { code: '500' }
      const exported = await request(`/data/students/${STUDENT}/export`)
      expect(exported.status).toBe(503)
      expect(exported.body).not.toHaveProperty('student_notes')
    })

    it('keeps the data and says so when the function fails', async () => {
      vi.spyOn(console, 'error').mockImplementation(() => undefined)
      mocks.rpc.mockResolvedValue({ data: null, error: { code: '500' } })
      const failed = await request(`/data/students/${STUDENT}/delete`, { method: 'POST', body: { confirm_name: 'Casey Lee' } })
      expect(failed.status).toBe(503)
      expect(mocks.deleteUser).not.toHaveBeenCalled()
    })

    it('does not find a student outside the account or a malformed id', async () => {
      mocks.rows.user_profiles = () => null
      expect((await request(`/data/students/${STUDENT}/preview`)).status).toBe(404)
      expect((await request('/data/students/not-an-id/preview')).status).toBe(404)
    })
  })
})
