import { beforeEach, describe, expect, it, vi } from 'vitest'

/*
 * A person who already has a Kanvise sign-in accepts invitations from other
 * accounts. These tests run the real jwt, profile and tenant middleware (only
 * the token verifier is replaced) so they also prove the accept route is
 * reachable by a person with no home account and that the person comes from
 * the verified token.
 */

const mocks = vi.hoisted(() => ({
  from: vi.fn(),
  rpc: vi.fn(),
  getUserById: vi.fn(),
  updateUserById: vi.fn(),
  generateLink: vi.fn(),
  ensureWelcomeEmail: vi.fn(),
  profile: null as any,
  invitation: null as any,
  tables: [] as Array<{ table: string; calls: Array<{ method: string; args: unknown[] }> }>,
}))

vi.mock('../lib/supabase', () => ({
  supabase: {
    from: mocks.from,
    rpc: mocks.rpc,
    auth: { admin: { getUserById: mocks.getUserById, updateUserById: mocks.updateUserById, generateLink: mocks.generateLink } },
  },
}))
vi.mock('../emails/ensure-welcome-email', () => ({ ensureWelcomeEmail: mocks.ensureWelcomeEmail }))
vi.mock('../middleware/jwt-verifier', () => ({
  createJwtVerifier: () => async (token: string) => {
    if (token !== 'good') throw Object.assign(new Error('bad'), { name: 'JwtInvalid' })
    return { sub: 'auth-person', email: 'person@example.com', app_metadata: { role: 'tutor', kanvise_role: 'tutor' } }
  },
}))

import { Hono } from 'hono'
import { authRouter } from './auth'

const app = new Hono()
app.route('/auth', authRouter)

const PERSON = '50000000-0000-4000-8000-000000000001'
const SCHOOL_A = '10000000-0000-4000-8000-0000000000aa'
const SCHOOL_B = '10000000-0000-4000-8000-0000000000bb'
const TOKEN = 'T'.repeat(43)
const INVITER = '60000000-0000-4000-8000-000000000001'
const COURSE = '70000000-0000-4000-8000-000000000001'

const profileRow = (over: Record<string, unknown> = {}) => ({
  id: PERSON, supabase_auth_id: 'auth-person', role: 'admin', school_id: SCHOOL_A, kanvise_user_id: 'KNV-ADM-00001',
  first_name: 'Ada', last_name: 'Obi', email: 'person@example.com', is_active: true, onboarding_status: 'active', ...over,
})
const invitationRow = (over: Record<string, unknown> = {}) => ({
  id: 'inv-1', role: 'tutor', email: 'person@example.com', school_id: SCHOOL_B, status: 'pending', invited_by: INVITER,
  expires_at: '2999-01-01T00:00:00.000Z', supabase_auth_id: null, student_profile_id: null, metadata: {},
  school: { name: 'Beta Agency' }, ...over,
})
const accepted = (over: Record<string, unknown> = {}) => ({
  status: 'accepted', role: 'tutor', school_id: SCHOOL_B, school_name: 'Beta Agency', membership_id: 'm-1',
  remaining_school_id: SCHOOL_A, invited_by: INVITER, metadata: {}, ...over,
})

/** One chainable stand-in for every table: awaiting it gives the table rows, maybeSingle the first. */
function table(name: string) {
  const record = { table: name, calls: [] as Array<{ method: string; args: unknown[] }> }
  mocks.tables.push(record)
  const rows = (): unknown[] => {
    if (name === 'user_profiles') return mocks.profile ? [mocks.profile] : []
    if (name === 'account_invitations') return mocks.invitation ? [mocks.invitation] : []
    if (name === 'courses') return [{ id: COURSE }]
    return []
  }
  const value: any = {
    then: (resolve: (v: any) => void, reject: (e: unknown) => void) => Promise.resolve({ data: rows(), error: null }).then(resolve, reject),
    maybeSingle: async () => ({ data: rows()[0] ?? null, error: null }),
    single: async () => ({ data: rows()[0] ?? null, error: null }),
  }
  for (const method of ['select', 'eq', 'in', 'ilike', 'limit', 'update', 'upsert', 'insert', 'delete']) {
    value[method] = (...args: unknown[]) => { record.calls.push({ method, args }); return value }
  }
  return value
}
const writes = (name: string, method: string) => mocks.tables.filter((entry) => entry.table === name).flatMap((entry) => entry.calls).filter((call) => call.method === method)

async function post(path: string, body: unknown, token: string | null = 'good') {
  const response = await app.request(`/auth${path}`, {
    method: 'POST',
    headers: { 'content-type': 'application/json', ...(token ? { Authorization: `Bearer ${token}` } : {}) },
    body: JSON.stringify(body),
  })
  return { status: response.status, body: (await response.json()) as any }
}

beforeEach(() => {
  vi.clearAllMocks()
  vi.spyOn(console, 'error').mockImplementation(() => {})
  vi.spyOn(console, 'info').mockImplementation(() => {})
  vi.stubEnv('FRONTEND_URL', 'https://kanvise.com')
  mocks.tables = []
  mocks.profile = profileRow()
  mocks.invitation = invitationRow()
  mocks.from.mockImplementation((name: string) => table(name))
  mocks.rpc.mockResolvedValue({ data: accepted(), error: null })
  mocks.getUserById.mockResolvedValue({ data: { user: { app_metadata: { role: 'tutor', kanvise_role: 'tutor', school_id: SCHOOL_A } } }, error: null })
  mocks.updateUserById.mockResolvedValue({ error: null })
  mocks.ensureWelcomeEmail.mockResolvedValue({ sent: true, id: 'mail-1', alreadySent: false })
})

describe('POST /auth/invitation/accept', () => {
  it.each([
    ['tutor', 'tutor'],
    ['team (admin)', 'admin'],
    ['student', 'student'],
  ])('lets a signed-in person accept a %s invitation from another account', async (_label, role) => {
    mocks.invitation = invitationRow({ role, student_profile_id: role === 'student' ? PERSON : null })
    mocks.rpc.mockResolvedValue({ data: accepted({ role }), error: null })

    const { status, body } = await post('/invitation/accept', { token: TOKEN })

    expect(status).toBe(200)
    expect(body).toEqual({ data: { status: 'accepted', role, school_id: SCHOOL_B, school_name: 'Beta Agency' } })
    expect(mocks.rpc).toHaveBeenCalledTimes(1)
    expect(mocks.rpc.mock.calls[0][0]).toBe('accept_account_invitation_for_person')
  })

  it('takes the person only from the verified sign-in, never from the request body', async () => {
    const { status } = await post('/invitation/accept', { token: TOKEN, person_id: 'someone-else', p_person_id: 'someone-else', id: 'someone-else' })

    expect(status).toBe(200)
    const args = mocks.rpc.mock.calls[0][1]
    expect(args.p_person_id).toBe(PERSON)
    expect(args.p_token_hash).toMatch(/^[0-9a-f]{64}$/)
    expect(JSON.stringify(mocks.rpc.mock.calls)).not.toContain('someone-else')
  })

  it('answers 401 without a sign-in and calls nothing', async () => {
    const { status } = await post('/invitation/accept', { token: TOKEN }, null)

    expect(status).toBe(401)
    expect(mocks.rpc).not.toHaveBeenCalled()
  })

  it('answers 401 for a token that does not verify', async () => {
    expect((await post('/invitation/accept', { token: TOKEN }, 'forged')).status).toBe(401)
    expect(mocks.rpc).not.toHaveBeenCalled()
  })

  it('does not need a home account: a person with no school_id can accept', async () => {
    mocks.profile = profileRow({ role: 'student', school_id: null })
    mocks.invitation = invitationRow({ role: 'student', student_profile_id: PERSON })
    mocks.rpc.mockResolvedValue({ data: accepted({ role: 'student' }), error: null })

    const { status } = await post('/invitation/accept', { token: TOKEN })

    expect(status).toBe(200)
    expect(mocks.rpc).toHaveBeenCalledTimes(1)
  })

  it('rejects a link that is not a valid token without calling the database function', async () => {
    mocks.invitation = null
    const { status, body } = await post('/invitation/accept', { token: 'short' })

    expect(status).toBe(404)
    expect(body.code).toBe('INVITATION_INVALID')
    expect(mocks.rpc).not.toHaveBeenCalled()
  })

  it('answers an unknown link as not found', async () => {
    mocks.invitation = null
    const { status, body } = await post('/invitation/accept', { token: TOKEN })

    expect(status).toBe(404)
    expect(body.code).toBe('INVITATION_INVALID')
    expect(mocks.rpc).not.toHaveBeenCalled()
  })

  it.each([
    ['INVITATION_EMAIL_MISMATCH', 403],
    ['INVITATION_AUTH_USER_MISMATCH', 409],
    ['INVITATION_PROFILE_MISMATCH', 409],
    ['INVITATION_NOT_PENDING', 409],
    ['INVITATION_ROLE_CONFLICT', 409],
    ['PERSON_NOT_FOUND', 403],
    ['MEMBERSHIP_SUSPENDED', 403],
    ['ACCOUNT_UNAVAILABLE', 409],
    ['INVITATION_NOT_FOUND', 404],
  ])('maps %s to %i with a stable code', async (code, status) => {
    mocks.rpc.mockResolvedValue({ data: null, error: { code: 'P0001', message: code } })

    const response = await post('/invitation/accept', { token: TOKEN })

    expect(response.status).toBe(status)
    expect(response.body.code).toBe(code)
    expect(updateCalls()).toBe(0)
  })

  it('answers an expired link with 410, and a declined or revoked link with 409', async () => {
    mocks.rpc.mockResolvedValue({ data: { status: 'expired' }, error: null })
    const expired = await post('/invitation/accept', { token: TOKEN })
    expect(expired.status).toBe(410)
    expect(expired.body.code).toBe('INVITATION_EXPIRED')

    for (const status of ['declined', 'revoked']) {
      mocks.rpc.mockResolvedValue({ data: { status }, error: null })
      const response = await post('/invitation/accept', { token: TOKEN })
      expect(response.status).toBe(409)
      expect(response.body.code).toBe('INVITATION_NOT_PENDING')
    }
    expect(updateCalls()).toBe(0)
  })

  it('reports a database outage as retryable and never echoes the detail', async () => {
    mocks.rpc.mockResolvedValue({ data: null, error: { code: '57P01', message: 'connection secret-detail' } })

    const response = await post('/invitation/accept', { token: TOKEN })

    expect(response.status).toBe(503)
    expect(response.body).toMatchObject({ code: 'INVITATION_UNAVAILABLE', retryable: true })
    expect(JSON.stringify(response.body)).not.toContain('secret-detail')
  })

  it('is a success when the same link is answered again, and does not hand the courses out twice', async () => {
    mocks.invitation = invitationRow({ status: 'accepted', supabase_auth_id: 'auth-person', metadata: { course_ids: [COURSE] } })
    mocks.rpc.mockResolvedValue({ data: accepted({ metadata: { course_ids: [COURSE] } }), error: null })

    const response = await post('/invitation/accept', { token: TOKEN })

    expect(response.status).toBe(200)
    expect(response.body.data.status).toBe('accepted')
    expect(writes('tutor_course_assignments', 'upsert')).toHaveLength(0)
  })

  it('gives an accepted tutor the courses for the inviting account only, and keeps their own timezone', async () => {
    mocks.rpc.mockResolvedValue({ data: accepted({ metadata: { course_ids: [COURSE], timezone: 'Pacific/Auckland' } }), error: null })

    const response = await post('/invitation/accept', { token: TOKEN })

    expect(response.status).toBe(200)
    const [assignment] = writes('tutor_course_assignments', 'upsert')
    expect(assignment.args[0]).toEqual([{ school_id: SCHOOL_B, course_id: COURSE, tutor_id: PERSON, assigned_by: INVITER }])
    const courseQuery = mocks.tables.find((entry) => entry.table === 'courses')!
    expect(courseQuery.calls).toContainEqual({ method: 'eq', args: ['school_id', SCHOOL_B] })
    // Only running product courses: not an older subject, an archived course or the sample.
    expect(courseQuery.calls).toContainEqual({ method: 'eq', args: ['kind', 'course'] })
    expect(courseQuery.calls).toContainEqual({ method: 'eq', args: ['status', 'active'] })
    expect(courseQuery.calls).toContainEqual({ method: 'eq', args: ['is_sample', false] })
    // The invited timezone is for new people only: a person's profile is never written.
    expect(writes('user_profiles', 'update')).toHaveLength(0)
  })

  it('does not assign courses for a team or student invitation', async () => {
    mocks.rpc.mockResolvedValue({ data: accepted({ role: 'admin', metadata: { course_ids: [COURSE] } }), error: null })

    await post('/invitation/accept', { token: TOKEN })

    expect(writes('tutor_course_assignments', 'upsert')).toHaveLength(0)
  })

  it('keeps the person on their current sign-in hint and the other app_metadata keys', async () => {
    await post('/invitation/accept', { token: TOKEN })

    // The claim already points at an account (A), so it is not moved to B.
    expect(mocks.updateUserById).not.toHaveBeenCalled()
  })

  it('fills an empty sign-in hint with the joined account and keeps the other app_metadata keys', async () => {
    mocks.getUserById.mockResolvedValue({ data: { user: { app_metadata: { role: 'student', kanvise_role: 'student', school_id: null } } }, error: null })

    const response = await post('/invitation/accept', { token: TOKEN })

    expect(response.status).toBe(200)
    expect(mocks.updateUserById).toHaveBeenCalledWith('auth-person', { app_metadata: { role: 'student', kanvise_role: 'student', school_id: SCHOOL_B } })
  })

  it('still answers success when the sign-in hint cannot be written', async () => {
    mocks.getUserById.mockResolvedValue({ data: { user: { app_metadata: {} } }, error: null })
    mocks.updateUserById.mockResolvedValue({ error: { message: 'Auth unavailable' } })

    const response = await post('/invitation/accept', { token: TOKEN })

    expect(response.status).toBe(200)
  })
})

function updateCalls() {
  return mocks.updateUserById.mock.calls.length + writes('tutor_course_assignments', 'upsert').length
}

describe('POST /auth/invitation/preview sign_in_required', () => {
  it('asks a person with a finished profile to sign in, without saying why', async () => {
    const { status, body } = await post('/invitation/preview', { token: TOKEN }, null)

    expect(status).toBe(200)
    expect(body.data.sign_in_required).toBe(true)
    expect(body.data).not.toHaveProperty('has_account')
    expect(JSON.stringify(body)).not.toMatch(/already (use|has)|existing account/i)
  })

  it('lets a new person set a password', async () => {
    mocks.profile = null

    expect((await post('/invitation/preview', { token: TOKEN }, null)).body.data.sign_in_required).toBe(false)
  })

  it('does not count a profile with no sign-in, an inactive profile, or a student who has not accepted yet', async () => {
    for (const over of [{ supabase_auth_id: null }, { is_active: false }, { role: 'student', onboarding_status: 'invited' }]) {
      mocks.profile = profileRow(over)
      expect((await post('/invitation/preview', { token: TOKEN }, null)).body.data.sign_in_required, JSON.stringify(over)).toBe(false)
    }
  })

  it('matches the invited address literally, ignoring case, with wildcard characters escaped', async () => {
    mocks.invitation = invitationRow({ email: 'a_b%c@example.com' })

    await post('/invitation/preview', { token: TOKEN }, null)

    const lookup = mocks.tables.find((entry) => entry.table === 'user_profiles')!
    expect(lookup.calls).toContainEqual({ method: 'ilike', args: ['email', 'a\\_b\\%c@example.com'] })
  })

  it('reports a profile lookup outage as retryable', async () => {
    mocks.from.mockImplementation((name: string) => {
      if (name !== 'user_profiles') return table(name)
      const failing: any = new Proxy({}, { get: (_t, prop) => prop === 'then' ? (resolve: (v: any) => void) => resolve({ data: null, error: { message: 'down' } }) : () => failing })
      return failing
    })

    const response = await post('/invitation/preview', { token: TOKEN }, null)

    expect(response.status).toBe(503)
    expect(response.body.code).toBe('INVITATION_LOOKUP_UNAVAILABLE')
  })
})

describe('POST /auth/invitation/start for a person who must sign in', () => {
  // Each test uses its own token so the in-memory attempt limiter does not interfere.
  const start = (letter: string) => post('/invitation/start', { token: letter.repeat(43) }, null)

  it('answers 409 INVITATION_SIGN_IN_REQUIRED and never creates a link or records a start', async () => {
    const response = await start('a')

    expect(response.status).toBe(409)
    expect(response.body).toEqual({ error: 'Sign in to accept this invitation.', code: 'INVITATION_SIGN_IN_REQUIRED' })
    expect(response.body.error).not.toMatch(/already|account/i)
    expect(mocks.generateLink).not.toHaveBeenCalled()
    expect(mocks.rpc).not.toHaveBeenCalled()
  })

  it('does the same for a student invitation sent to someone who already joined another account', async () => {
    mocks.invitation = invitationRow({ role: 'student', student_profile_id: PERSON })
    mocks.profile = profileRow({ role: 'student', onboarding_status: 'active' })

    const response = await start('b')

    expect(response.status).toBe(409)
    expect(response.body.code).toBe('INVITATION_SIGN_IN_REQUIRED')
    expect(mocks.generateLink).not.toHaveBeenCalled()
  })

  it('still sends a new person a link', async () => {
    mocks.profile = null
    mocks.generateLink.mockResolvedValue({ data: { properties: { action_link: 'https://project.supabase.co/auth/v1/verify?token=x' }, user: { id: 'auth-new' } }, error: null })
    mocks.rpc.mockResolvedValue({ data: { recorded: true }, error: null })

    const response = await start('c')

    expect(response.status).toBe(200)
    expect(response.body.data.action_url).toContain('verify')
    expect(mocks.generateLink).toHaveBeenCalledTimes(1)
    expect(mocks.rpc).toHaveBeenCalledWith('record_invitation_start', expect.anything())
  })

  it('still sends a roster student who has not joined yet a link', async () => {
    mocks.invitation = invitationRow({ role: 'student', student_profile_id: PERSON })
    mocks.profile = profileRow({ role: 'student', onboarding_status: 'invited', supabase_auth_id: null })
    mocks.generateLink.mockResolvedValue({ data: { properties: { action_link: 'https://project.supabase.co/auth/v1/verify?token=y' }, user: { id: 'auth-new' } }, error: null })
    mocks.rpc.mockResolvedValue({ data: { recorded: true }, error: null })

    expect((await start('d')).status).toBe(200)
  })

  it('does not look the person up for a link that is no longer pending', async () => {
    mocks.invitation = invitationRow({ status: 'revoked' })

    const response = await start('e')

    expect(response.status).toBe(409)
    expect(response.body.code).toBe('INVITATION_REVOKED')
    expect(mocks.tables.some((entry) => entry.table === 'user_profiles')).toBe(false)
  })
})

describe('POST /auth/profile/init for a person who already has a profile', () => {
  const init = (flow: string, extra: Record<string, unknown> = {}) =>
    post('/profile/init', { flow, first_name: 'Ada', last_name: 'Obi', account_invitation_token: TOKEN, ...extra })

  it('lets an admin of agency A accept a tutor invitation from agency B instead of answering 409', async () => {
    const response = await init('tutor')

    expect(response.status).toBe(200)
    expect(response.body).toMatchObject({ created: false, invitation: { status: 'accepted', role: 'tutor', school_id: SCHOOL_B }, welcome_email_sent: false })
    expect(response.body.profile).toMatchObject({ id: PERSON, role: 'admin', school_id: SCHOOL_A })
    expect(mocks.rpc).toHaveBeenCalledTimes(1)
    expect(mocks.rpc.mock.calls[0]).toEqual(['accept_account_invitation_for_person', { p_token_hash: expect.stringMatching(/^[0-9a-f]{64}$/), p_person_id: PERSON }])
    expect(mocks.ensureWelcomeEmail).not.toHaveBeenCalled()
    expect(writes('user_profiles', 'update')).toHaveLength(0)
  })

  it('lets an admin of agency A accept a team invitation from agency B', async () => {
    mocks.invitation = invitationRow({ role: 'admin' })
    mocks.rpc.mockResolvedValue({ data: accepted({ role: 'admin' }), error: null })

    const response = await init('team')

    expect(response.status).toBe(200)
    expect(response.body.invitation.role).toBe('admin')
  })

  it('lets a person who is a student elsewhere accept a tutor invitation', async () => {
    mocks.profile = profileRow({ role: 'student', school_id: SCHOOL_A, onboarding_status: 'active' })

    const response = await init('tutor')

    expect(response.status).toBe(200)
    expect(mocks.rpc.mock.calls[0][0]).toBe('accept_account_invitation_for_person')
  })

  it('lets a tutor accept a student invitation from a second tutor', async () => {
    mocks.profile = profileRow({ role: 'tutor' })
    mocks.invitation = invitationRow({ role: 'student', student_profile_id: PERSON })
    mocks.rpc.mockResolvedValue({ data: accepted({ role: 'student' }), error: null })

    const response = await init('student')

    expect(response.status).toBe(200)
    expect(response.body.invitation.role).toBe('student')
  })

  it('maps the database rejections the same way as the accept route', async () => {
    mocks.rpc.mockResolvedValue({ data: null, error: { code: 'P0001', message: 'INVITATION_ROLE_CONFLICT' } })

    const response = await init('tutor')

    expect(response.status).toBe(409)
    expect(response.body.code).toBe('INVITATION_ROLE_CONFLICT')
  })

  it('still refuses the self sign-up flows when the email already belongs to another kind of account', async () => {
    mocks.profile = profileRow({ role: 'tutor' })

    const response = await post('/profile/init', { flow: 'independent', first_name: 'Ada', last_name: 'Obi' })

    expect(response.status).toBe(409)
    expect(response.body.error).toBe('This email already belongs to a tutor account')
    expect(mocks.rpc).not.toHaveBeenCalled()
  })

  it('keeps the existing path for a roster student who has not accepted yet', async () => {
    mocks.profile = profileRow({ role: 'student', onboarding_status: 'invited' })
    mocks.invitation = invitationRow({ role: 'student', student_profile_id: PERSON })
    mocks.rpc.mockResolvedValue({ data: { status: 'accepted' }, error: null })

    const response = await init('student')

    expect(response.status).toBe(200)
    expect(mocks.rpc.mock.calls[0][0]).toBe('consume_account_invitation')
  })

  it('answers a mismatched email before touching the database', async () => {
    mocks.invitation = invitationRow({ email: 'other@example.com' })

    const response = await init('tutor')

    expect(response.status).toBe(403)
    expect(mocks.rpc).not.toHaveBeenCalled()
  })
})
