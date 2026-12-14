import { beforeEach, describe, expect, it, vi } from 'vitest'
import { createMemoryDb } from '../test/memory-db'
import { hashToken, linkToken } from '../lib/join-links'

const A = 'account-1'
const ADMIN = '00000000-0000-4000-8000-000000000001'
const ADMIN_2 = '00000000-0000-4000-8000-000000000004'
const TUTOR = '00000000-0000-4000-8000-000000000002'
const TUTOR_2 = '00000000-0000-4000-8000-000000000003'
const CASEY = '00000000-0000-4000-8000-000000000012'
const LESSON = '20000000-0000-4000-8000-000000000001'
const LINK = '30000000-0000-4000-8000-000000000001'

const mocks = vi.hoisted(() => ({
  db: null as any,
  user: { id: '' } as any,
  account: { id: 'account-1', membershipId: 'm-1', role: 'admin', membershipRole: 'admin', canTeach: false } as any,
  started: vi.fn(async () => ({ failures: [] })),
  waiting: vi.fn(async () => ({ failures: [] })),
  remind: vi.fn(async () => ({ failures: [] })),
  config: vi.fn(async () => ({ token: 'room-token', server_url: 'https://mock.example' })),
  ready: vi.fn(async () => ({ state: 'ready' })),
  testRoom: vi.fn(async () => ({ providerRoomId: 'x' })),
  endRoom: vi.fn(async () => undefined),
  sendEmail: vi.fn(async () => ({ ok: true })),
  saveZone: vi.fn(async () => true),
}))
vi.mock('../lib/person-timezone', async (original) => ({ ...(await original<typeof import('../lib/person-timezone')>()), saveBrowserTimezone: mocks.saveZone }))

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
vi.mock('../notifications/triggers', () => ({
  notifyLessonStarted: mocks.started,
  notifyStudentWaiting: mocks.waiting,
  notifyLessonRemind: mocks.remind,
}))
vi.mock('../plugnmeet/classroom-lifecycle', () => ({ ensurePlugNmeetReady: mocks.ready }))
vi.mock('../plugnmeet/provider', () => ({ getPlugNmeetClientConfig: mocks.config, createTestRoom: mocks.testRoom }))
vi.mock('../emails/provider-router', () => ({ sendEmail: mocks.sendEmail }))
vi.mock('../emails/config', () => ({ getEmailConfig: () => ({ from: 'Kanvise <no-reply@example.com>' }) }))
vi.mock('../plugnmeet/client', () => ({ plugNmeet: { endRoom: mocks.endRoom } }))

import { lessonClassroomRouter, publicLessonLinksRouter, resetConcernLimitForTests } from './lesson-classroom'

process.env.LESSON_LINK_SECRET = 'test-secret-with-enough-length'
process.env.FRONTEND_URL = 'https://app.example'
const TOKEN = linkToken(LINK)

const lesson = (over: Record<string, unknown> = {}) => ({
  id: LESSON, school_id: A, course_id: 'c1', tutor_id: TUTOR, title: 'Quadratics', scheduled_at: new Date(Date.now() + 3_600_000).toISOString(),
  duration_minutes: 60, status: 'scheduled', timezone: 'Africa/Lagos', started_at: null, ended_at: null, access_mode: 'enrolled_learners',
  lesson_started_at: null, ended_automatically_at: null, restart_until: null, recording_decision: null, recording_missing_student_ids: [], students_managed: true,
  provider_room_id: null, ...over,
})

function seed(over: Record<string, any[]> = {}) {
  const db = createMemoryDb({
    schools: [{ id: A, timezone: 'Africa/Lagos', classroom_opens_minutes: 15 }],
    user_profiles: [
      { id: ADMIN, first_name: 'Ada', last_name: 'Admin' }, { id: ADMIN_2, first_name: 'Alex', last_name: 'Admin' }, { id: TUTOR, first_name: 'Michael', last_name: 'Chen' },
      { id: CASEY, first_name: 'Casey', last_name: 'Davis', email: 'casey@example.com', phone: '+234 801 234 5678' },
    ],
    account_memberships: [
      { school_id: A, person_id: ADMIN, role: 'admin', status: 'active', joined_at: '2026-01-01T00:00:00Z' },
      { school_id: A, person_id: ADMIN_2, role: 'admin', status: 'active', joined_at: '2026-02-01T00:00:00Z' },
      { school_id: A, person_id: CASEY, role: 'learner', status: 'active', joined_at: '2026-03-01T00:00:00Z' },
    ],
    live_classes: [lesson()],
    lesson_students: [{ school_id: A, lesson_id: LESSON, student_id: CASEY, removed_at: null }],
    lesson_join_links: [], lesson_waiting: [], lesson_presence: [], attendance_records: [],
    ...over,
  })
  db.rpcHandlers.issue_lesson_join_link = (args) => {
    const rows = db.tables.lesson_join_links
    for (const row of rows) if (row.lesson_id === args.p_lesson_id && row.person_id === args.p_person_id && row.role === args.p_role && !row.revoked_at) row.revoked_at = new Date().toISOString()
    rows.push({ id: args.p_link_id, school_id: args.p_school_id, lesson_id: args.p_lesson_id, person_id: args.p_person_id, role: args.p_role, token_hash: args.p_token_hash, revoked_at: null, created_at: new Date().toISOString() })
    return { data: args.p_link_id }
  }
  db.rpcHandlers.ensure_lesson_join_link = (args) => db.rpcHandlers.issue_lesson_join_link(args)
  db.rpcHandlers.lesson_open_link_state = () => ({ data: { valid: false, reason: 'unknown' } })
  db.rpcHandlers.decide_lesson_recording = () => ({ data: { decision: 'consent_missing', missing_student_ids: [CASEY] } })
  db.rpcHandlers.lesson_link_state = (args) => {
    const row = db.tables.lesson_links_override ?? null
    return { data: row ?? { valid: args.p_token_hash === hashToken(TOKEN), reason: args.p_token_hash === hashToken(TOKEN) ? null : 'unknown', link_id: LINK, lesson_id: LESSON, school_id: A, person_id: CASEY, role: 'student' } }
  }
  db.rpcHandlers.claim_lesson_connection = () => ({ data: { claimed: true, held: false } })
  db.rpcHandlers.start_lesson = () => ({ data: { first_start: true, started_at: '2026-12-01T16:00:00Z' } })
  return db
}

async function call(router: any, path: string, init?: { method?: string; body?: unknown }) {
  const response = await router.request(path, {
    method: init?.method || 'GET', headers: { 'Content-Type': 'application/json' }, body: init?.body === undefined ? undefined : JSON.stringify(init.body),
  })
  const text = await response.text()
  return { status: response.status, body: text ? JSON.parse(text) as any : null }
}
const staff = (path: string, init?: { method?: string; body?: unknown }) => call(lessonClassroomRouter, path, init)
const link = (path: string, init?: { method?: string; body?: unknown }) => call(publicLessonLinksRouter, path, init)
const as = (role: 'admin' | 'tutor' | 'learner', id = ADMIN) => {
  mocks.user = { id }
  mocks.account = { id: A, membershipId: 'm-1', role, membershipRole: role, canTeach: false }
}

beforeEach(() => {
  vi.clearAllMocks()
  resetConcernLimitForTests()
  mocks.db = seed()
  as('admin')
})

describe('staff access', () => {
  it('turns a student away', async () => {
    as('learner', CASEY)
    expect((await staff(`/${LESSON}/state`)).status).toBe(403)
  })
  it("answers 404 for another tutor's lesson", async () => {
    as('tutor', TUTOR_2)
    expect((await staff(`/${LESSON}/state`)).status).toBe(404)
    expect((await staff(`/${LESSON}/start`, { method: 'POST' })).status).toBe(404)
  })
})

describe('pre-entry state and the consent rule', () => {
  it('says a lesson with a non-consenting student will not be recorded, and names the student', async () => {
    mocks.db.tables.live_classes[0].recording_decision = null
    mocks.db.rpcHandlers.decide_lesson_recording = (args: any) => {
      mocks.db.tables.live_classes[0].recording_decision = 'consent_missing'
      mocks.db.tables.live_classes[0].recording_missing_student_ids = [CASEY]
      return { data: { decision: 'consent_missing', missing_student_ids: [CASEY] } }
    }
    as('tutor', TUTOR)
    const { status, body } = await staff(`/${LESSON}/state`)
    expect(status).toBe(200)
    expect(body.data.recording).toMatchObject({ decision: 'consent_missing', missing_names: ['Casey'] })
    expect(body.data.recording.message).toBe("This lesson won't be recorded: Casey hasn't consented.")
  })
  it('start decides the recording again and reports that nothing is recorded', async () => {
    as('tutor', TUTOR)
    const { status, body } = await staff(`/${LESSON}/start`, { method: 'POST' })
    expect(status).toBe(200)
    expect(body.data.recording).toMatchObject({ recordingAllowed: false, decision: 'consent_missing' })
  })
})

describe('the consent rule once a room exists (CR-01)', () => {
  const withRoom = (decision: string | null) => {
    Object.assign(mocks.db.tables.live_classes[0], { status: 'ready', provider_room_id: `${LESSON}-g1`, provider_generation: 1, recording_decision: decision })
    mocks.db.rpcHandlers.decide_lesson_recording = vi.fn(() => ({ data: { decision: 'recorded', missing_student_ids: [] } }))
  }
  it('consent withdrawn after the room opened closes the room and refuses Start lesson, so nothing is recorded', async () => {
    withRoom('recorded')
    mocks.db.rpcHandlers.lesson_recording_decision = () => ({ data: { decision: 'consent_missing', missing_student_ids: [CASEY] } })
    as('tutor', TUTOR)
    const { status, body } = await staff(`/${LESSON}/start`, { method: 'POST' })
    expect(status).toBe(409)
    expect(body.code).toBe('RECORDING_CHANGED')
    expect(mocks.endRoom).toHaveBeenCalledWith(`${LESSON}-g1`)
    expect(mocks.db.tables.live_classes[0]).toMatchObject({ status: 'scheduled', provider_room_id: null, provider_generation: 2 })
    expect(mocks.db.rpcCalls.some((call: any) => call.name === 'start_lesson')).toBe(false)
  })
  it('a repeated Start on a lesson that already started leaves the room alone even if consent was withdrawn', async () => {
    withRoom('recorded')
    mocks.db.tables.live_classes[0].status = 'live'
    mocks.db.tables.live_classes[0].lesson_started_at = '2037-03-02T16:00:00Z'
    mocks.db.rpcHandlers.lesson_recording_decision = () => ({ data: { decision: 'consent_missing', missing_student_ids: [CASEY] } })
    as('tutor', TUTOR)
    const { status, body } = await staff(`/${LESSON}/start`, { method: 'POST' })
    expect(status).toBe(200)
    expect(body.data.first_start).toBeDefined()
    expect(mocks.endRoom).not.toHaveBeenCalled()
    expect(mocks.db.tables.live_classes[0]).toMatchObject({ status: 'live', provider_room_id: `${LESSON}-g1`, provider_generation: 1 })
  })
  it('consent added after a room opened without recording does not change the room or what is shown', async () => {
    withRoom('consent_missing')
    mocks.db.rpcHandlers.lesson_recording_decision = () => ({ data: { decision: 'recorded', missing_student_ids: [] } })
    as('tutor', TUTOR)
    const state = await staff(`/${LESSON}/state`)
    expect(state.body.data.recording).toMatchObject({ decision: 'consent_missing' })
    const { status, body } = await staff(`/${LESSON}/start`, { method: 'POST' })
    expect(status).toBe(200)
    expect(body.data.recording).toMatchObject({ recordingAllowed: false, decision: 'consent_missing' })
    expect(mocks.db.rpcCalls.some((call: any) => call.name === 'decide_lesson_recording')).toBe(false)
    expect(mocks.endRoom).not.toHaveBeenCalled()
    expect(mocks.db.tables.live_classes[0].recording_decision).toBe('consent_missing')
  })
  it('an unchanged consent starts the lesson without touching the room', async () => {
    withRoom('recorded')
    mocks.db.rpcHandlers.lesson_recording_decision = () => ({ data: { decision: 'recorded', missing_student_ids: [] } })
    as('tutor', TUTOR)
    const { status, body } = await staff(`/${LESSON}/start`, { method: 'POST' })
    expect(status).toBe(200)
    expect(body.data.recording).toMatchObject({ recordingAllowed: true })
    expect(mocks.endRoom).not.toHaveBeenCalled()
  })
})

describe('links', () => {
  it('gives each student a link with Copy, WhatsApp and Email, and keeps it the same on the next read', async () => {
    as('tutor', TUTOR)
    const first = (await staff(`/${LESSON}/links`)).body.data.items[0]
    expect(first.url).toMatch(/^https:\/\/app\.example\/join\/lesson\/[A-Za-z0-9_-]{43}$/)
    expect(first.message).toContain("here's your link for")
    expect(first.whatsapp_url).toContain('https://wa.me/2348012345678?text=')
    expect(first.email_url).toContain('mailto:casey@example.com')
    const second = (await staff(`/${LESSON}/links`)).body.data.items[0]
    expect(second.url).toBe(first.url)
    expect(mocks.db.rpcCalls.filter((call: any) => call.name === 'ensure_lesson_join_link')).toHaveLength(1)
  })
  it('Get a new link makes a different link', async () => {
    as('tutor', TUTOR)
    const before = (await staff(`/${LESSON}/links`)).body.data.items[0].url
    const renewed = await staff(`/${LESSON}/links/${CASEY}/new`, { method: 'POST' })
    expect(renewed.status).toBe(200)
    expect(renewed.body.data.url).not.toBe(before)
  })
  it('maps a person who is not on the lesson to a plain answer', async () => {
    as('tutor', TUTOR)
    mocks.db.rpcHandlers.issue_lesson_join_link = () => ({ error: { message: 'LINK_PERSON_NOT_ON_LESSON' } })
    const { status, body } = await staff(`/${LESSON}/links/${CASEY}/new`, { method: 'POST' })
    expect(status).toBe(400)
    expect(body.code).toBe('LINK_PERSON_NOT_ON_LESSON')
  })
})

describe('start, end and restart', () => {
  it('Start lesson tells students who are not in yet, and skips the ones waiting', async () => {
    as('tutor', TUTOR)
    mocks.db.tables.lesson_waiting.push({ lesson_id: LESSON, student_id: CASEY, last_seen_at: new Date().toISOString(), first_seen_at: new Date().toISOString() })
    expect((await staff(`/${LESSON}/start`, { method: 'POST' })).status).toBe(200)
    await new Promise((resolve) => setTimeout(resolve, 0))
    expect(mocks.started).not.toHaveBeenCalled()
    mocks.db.tables.lesson_waiting.length = 0
    await staff(`/${LESSON}/start`, { method: 'POST' })
    await new Promise((resolve) => setTimeout(resolve, 0))
    expect(mocks.started).toHaveBeenCalledWith(expect.objectContaining({ studentIds: [CASEY], tutorFirstName: 'Michael' }))
  })
  it('a restart after the time is refused', async () => {
    as('tutor', TUTOR)
    mocks.db.rpcHandlers.restart_lesson = () => ({ error: { message: 'RESTART_EXPIRED' } })
    const { status, body } = await staff(`/${LESSON}/restart`, { method: 'POST' })
    expect(status).toBe(409)
    expect(body.code).toBe('RESTART_EXPIRED')
  })
  it('End lesson asks the room to close', async () => {
    as('tutor', TUTOR)
    mocks.db.rpcHandlers.end_lesson = () => ({ data: { ending: true } })
    expect((await staff(`/${LESSON}/end`, { method: 'POST' })).status).toBe(202)
    expect(mocks.endRoom).toHaveBeenCalled()
  })
  it('an admin who chose Watch can neither start nor end', async () => {
    as('admin', ADMIN)
    expect((await staff(`/${LESSON}/admin-mode`, { method: 'POST', body: { mode: 'watch' } })).status).toBe(200)
    expect((await staff(`/${LESSON}/start`, { method: 'POST' })).body.code).toBe('WATCH_ONLY')
    expect((await staff(`/${LESSON}/end`, { method: 'POST' })).body.code).toBe('WATCH_ONLY')
    expect((await staff(`/${LESSON}/admin-mode`, { method: 'POST', body: { mode: 'lead' } })).status).toBe(200)
    expect((await staff(`/${LESSON}/start`, { method: 'POST' })).status).toBe(200)
  })
})

describe('the admin choice', () => {
  it('a failed revoke of the other mode is an error, not a silent success', async () => {
    as('admin', ADMIN)
    mocks.db.failures.set('lesson_join_links', { code: 'XX000', message: 'boom' })
    const { status, body } = await staff(`/${LESSON}/admin-mode`, { method: 'POST', body: { mode: 'watch' } })
    expect(status).toBe(503)
    expect(body.code).toBe('CLASSROOM_UNAVAILABLE')
  })
})

describe('No summary needed (SM-07)', () => {
  it('passes the reason and the note to the database', async () => {
    as('tutor', TUTOR)
    mocks.db.rpcHandlers.close_lesson_without_summary = (args: any) => ({ data: { closed: true, reason: args.p_reason } })
    const { status, body } = await staff(`/${LESSON}/no-summary-needed`, { method: 'POST', body: { reason: 'other', note: 'Fire drill' } })
    expect(status).toBe(200)
    expect(body.data.reason).toBe('other')
    expect(mocks.db.rpcCalls.at(-1).args).toMatchObject({ p_reason: 'other', p_note: 'Fire drill' })
  })
  it('refuses a reason that is not in the list', async () => {
    as('tutor', TUTOR)
    expect((await staff(`/${LESSON}/no-summary-needed`, { method: 'POST', body: { reason: 'bored' } })).status).toBe(400)
  })
})

describe('the link a student opens', () => {
  it('shows when the classroom opens, then waiting, then go in', async () => {
    expect((await link(`/${TOKEN}`)).body.data.state).toBe('opens_later')
    mocks.db.tables.live_classes[0].scheduled_at = new Date(Date.now() - 60_000).toISOString()
    expect((await link(`/${TOKEN}`)).body.data).toMatchObject({ state: 'waiting', running_late: false, tutor_first_name: 'Michael' })
    mocks.db.tables.live_classes[0].lesson_started_at = new Date().toISOString()
    mocks.db.tables.live_classes[0].status = 'live'
    expect((await link(`/${TOKEN}`)).body.data.state).toBe('go_in')
  })
  it('says the tutor is running late 10 minutes after the start time', async () => {
    mocks.db.tables.live_classes[0].scheduled_at = new Date(Date.now() - 11 * 60_000).toISOString()
    expect((await link(`/${TOKEN}`)).body.data).toMatchObject({ state: 'waiting', running_late: true })
  })
  it('refuses an unknown or malformed link without saying more', async () => {
    const bad = await link('/not-a-token')
    expect(bad.status).toBe(404)
    expect(bad.body.error).toBe("This link doesn't work. Ask your tutor for a new one.")
  })
  it('the waiting heartbeat records the student, and alerts the tutor once the start time has passed', async () => {
    mocks.db.tables.live_classes[0].scheduled_at = new Date(Date.now() - 60_000).toISOString()
    expect((await link(`/${TOKEN}/waiting`, { method: 'POST' })).status).toBe(200)
    expect(mocks.db.tables.lesson_waiting).toHaveLength(1)
    await new Promise((resolve) => setTimeout(resolve, 0))
    expect(mocks.waiting).toHaveBeenCalledWith(expect.objectContaining({ tutorId: TUTOR, studentFirstName: 'Casey' }))
  })
  it('gives the page an analytics id for a student with no sign-in (item 11)', async () => {
    expect((await link(`/${TOKEN}`)).body.data.analytics_id).toBe(CASEY)
  })
  it('saves the browser time zone the waiting page and the room ask send, and ignores a made-up one', async () => {
    await link(`/${TOKEN}/waiting`, { method: 'POST', body: { timezone: 'Europe/London' } })
    expect(mocks.saveZone).toHaveBeenLastCalledWith(CASEY, 'Europe/London')
    await link(`/${TOKEN}/waiting`, { method: 'POST', body: { timezone: 'Mars/Olympus' } })
    expect(mocks.saveZone).toHaveBeenLastCalledWith(CASEY, undefined)
    mocks.db.tables.live_classes[0].lesson_started_at = new Date().toISOString()
    mocks.db.tables.live_classes[0].status = 'live'
    await link(`/${TOKEN}/connect`, { method: 'POST', body: { connection_id: '40000000-0000-4000-8000-000000000009', timezone: 'Asia/Tokyo' } })
    expect(mocks.saveZone).toHaveBeenLastCalledWith(CASEY, 'Asia/Tokyo')
  })
  it('does not alert the tutor before the start time', async () => {
    mocks.db.tables.live_classes[0].scheduled_at = new Date(Date.now() + 5 * 60_000).toISOString()
    await link(`/${TOKEN}/waiting`, { method: 'POST' })
    await new Promise((resolve) => setTimeout(resolve, 0))
    expect(mocks.waiting).not.toHaveBeenCalled()
  })
  it('gives the room token only once the lesson has started (mock PlugNMeet)', async () => {
    const body = { connection_id: '40000000-0000-4000-8000-000000000001' }
    expect((await link(`/${TOKEN}/connect`, { method: 'POST', body })).status).toBe(409)
    expect(mocks.config).not.toHaveBeenCalled()
    mocks.db.tables.live_classes[0].lesson_started_at = new Date().toISOString()
    mocks.db.tables.live_classes[0].status = 'live'
    const ok = await link(`/${TOKEN}/connect`, { method: 'POST', body })
    expect(ok.status).toBe(200)
    expect(ok.body.data.token).toBe('room-token')
    expect(mocks.config).toHaveBeenCalledWith(expect.objectContaining({ userId: CASEY, isHost: false, isModerator: false }))
  })
  it('a link opened on another device is held out until it asks to take over', async () => {
    mocks.db.tables.live_classes[0].lesson_started_at = new Date().toISOString()
    mocks.db.tables.live_classes[0].status = 'live'
    mocks.db.rpcHandlers.claim_lesson_connection = (args: any) => (args.p_replace ? { data: { claimed: true, held: true } } : { data: { claimed: false, held: true } })
    const body = { connection_id: '40000000-0000-4000-8000-000000000002' }
    const held = await link(`/${TOKEN}/connect`, { method: 'POST', body })
    expect(held.status).toBe(409)
    expect(held.body.data.state).toBe('open_elsewhere')
    const taken = await link(`/${TOKEN}/connect`, { method: 'POST', body: { ...body, replace: true } })
    expect(taken.status).toBe(200)
    expect(taken.body.data.took_over).toBe(true)
  })
  it('the open room keeps its hold with a keep-alive, and a replaced device is told', async () => {
    const seen: any[] = []
    mocks.db.rpcHandlers.touch_lesson_connection = (args: any) => { seen.push(args); return { data: args.p_connection_id === '40000000-0000-4000-8000-000000000001' } }
    const mine = await link(`/${TOKEN}/keepalive`, { method: 'POST', body: { connection_id: '40000000-0000-4000-8000-000000000001' } })
    expect(mine.body.data.held).toBe(true)
    expect(seen[0]).toMatchObject({ p_link_id: LINK })
    const other = await link(`/${TOKEN}/keepalive`, { method: 'POST', body: { connection_id: '40000000-0000-4000-8000-000000000002' } })
    expect(other.body.data.held).toBe(false)
    expect((await link(`/${TOKEN}/keepalive`, { method: 'POST', body: { connection_id: 'x' } })).status).toBe(400)
  })
  it('a replaced link never works', async () => {
    mocks.db.rpcHandlers.lesson_link_state = () => ({ data: { valid: false, reason: 'replaced' } })
    const { status, body } = await link(`/${TOKEN}`)
    expect(status).toBe(410)
    expect(body.code).toBe('LINK_REPLACED')
  })
})

describe('who is looking (CR-09) and the Lesson tools extras', () => {
  it('tells the page whether the viewer teaches the lesson or is an admin, and the admin choice', async () => {
    as('tutor', TUTOR)
    expect((await staff(`/${LESSON}/state`)).body.data).toMatchObject({ viewer: 'tutor', admin_mode: null })
    as('admin')
    mocks.db.tables.lesson_join_links.push({ id: LINK, lesson_id: LESSON, person_id: ADMIN, role: 'admin_watch', revoked_at: null, created_at: new Date().toISOString() })
    expect((await staff(`/${LESSON}/state`)).body.data).toMatchObject({ viewer: 'admin', admin_mode: 'watch' })
  })
  it('Last lesson gives the earlier lesson, with its summary text when one was published', async () => {
    as('tutor', TUTOR)
    expect((await staff(`/${LESSON}/last-lesson`)).body.data).toEqual({ lesson: null, summary: null })
    const before = new Date(Date.now() - 86_400_000).toISOString()
    mocks.db.tables.live_classes.push(lesson({ id: '20000000-0000-4000-8000-000000000002', status: 'completed', scheduled_at: before, title: 'Factorising' }))
    mocks.db.tables.lesson_summaries = [{ lesson_id: '20000000-0000-4000-8000-000000000002', status: 'draft', went_well: 'Draft only.', work_on: '' }]
    expect((await staff(`/${LESSON}/last-lesson`)).body.data.summary).toBeNull()
    mocks.db.tables.lesson_summaries = [{ lesson_id: '20000000-0000-4000-8000-000000000002', status: 'complete', went_well: 'Good on factors.', work_on: 'Signs.' }]
    mocks.db.tables.lesson_notes = [{ school_id: A, lesson_id: '20000000-0000-4000-8000-000000000002', body: 'PRIVATE note' }]
    const body = (await staff(`/${LESSON}/last-lesson`)).body.data
    expect(body.lesson.title).toBe('Factorising')
    expect(body.summary).toEqual({ text: 'What went well: Good on factors.\n\nWhat to work on: Signs.' })
    expect(JSON.stringify(body)).not.toContain('PRIVATE')
  })
  it('keeps the objectives ticked in the lesson, for the summary to start from', async () => {
    as('tutor', TUTOR)
    mocks.db.tables.lesson_objective_ticks = [{ school_id: A, lesson_id: LESSON, objective_id: '60000000-0000-4000-8000-000000000001' }]
    expect((await staff(`/${LESSON}/objective-ticks`)).body.data).toEqual({ objective_ids: ['60000000-0000-4000-8000-000000000001'] })
    mocks.db.rpcHandlers.save_objective_ticks = () => ({ data: 2 })
    const saved = await staff(`/${LESSON}/objective-ticks`, { method: 'PUT', body: { objective_ids: ['60000000-0000-4000-8000-000000000001', '60000000-0000-4000-8000-000000000002'] } })
    expect(saved.body.data).toEqual({ count: 2 })
    expect(mocks.db.rpcCalls.find((entry: any) => entry.name === 'save_objective_ticks').args).toMatchObject({ p_lesson_id: LESSON, p_actor_id: TUTOR })
    expect((await staff(`/${LESSON}/objective-ticks`, { method: 'PUT', body: { objective_ids: ['nope'] } })).status).toBe(400)
  })
  it('undoes No summary needed through the database rule', async () => {
    as('tutor', TUTOR)
    mocks.db.rpcHandlers.undo_close_lesson_without_summary = () => ({ data: { reopened: true } })
    expect((await staff(`/${LESSON}/no-summary-needed/undo`, { method: 'POST' })).body.data).toEqual({ reopened: true })
    mocks.db.rpcHandlers.undo_close_lesson_without_summary = () => ({ error: { message: 'UNDO_EXPIRED' } })
    expect((await staff(`/${LESSON}/no-summary-needed/undo`, { method: 'POST' })).status).toBe(409)
  })
})

describe('Report a concern (CR-13)', () => {
  const text = { what_happened: 'Someone shared a private number in chat.' }
  it('goes to the support address for an independent tutor, with the lesson and who sent it', async () => {
    as('tutor', TUTOR)
    mocks.db.tables.account_memberships = []
    const { status, body } = await staff(`/${LESSON}/concern`, { method: 'POST', body: { ...text, send_to: 'admins' } })
    expect(status).toBe(201)
    expect(body.data.sent_to).toBe('support')
    const sent = (mocks.sendEmail.mock.calls as any[][])[0][0]
    expect(sent.subject).toContain('Quadratics')
    expect(sent.text).toContain('Sent by: Michael (tutor)')
  })
  it('goes to the agency admins, but not to the sender', async () => {
    as('tutor', TUTOR)
    mocks.db.tables.user_profiles.push({ id: 'admin-2', first_name: 'Bo', last_name: 'Boss', email: 'bo@example.com' })
    mocks.db.tables.account_memberships = [{ school_id: A, person_id: 'admin-2', role: 'admin', status: 'active' }, { school_id: A, person_id: TUTOR, role: 'admin', status: 'active' }]
    const { body } = await staff(`/${LESSON}/concern`, { method: 'POST', body: { ...text, send_to: 'admins' } })
    expect(body.data.sent_to).toBe('admins')
    expect((mocks.sendEmail.mock.calls as any[][])[0][0].to).toEqual(['bo@example.com'])
  })
  it("never sends a student's concern to the tutor", async () => {
    mocks.db.tables.user_profiles[1].email = 'michael@example.com'
    mocks.db.tables.account_memberships = [{ school_id: A, person_id: TUTOR, role: 'admin', status: 'active' }]
    const { body } = await link(`/${TOKEN}/concern`, { method: 'POST', body: { ...text, send_to: 'admins' } })
    expect(body.data.sent_to).toBe('support')
    expect((mocks.sendEmail.mock.calls as any[][])[0][0].to).not.toContain('michael@example.com')
  })
  it('needs words, and refuses a student who is not on the lesson', async () => {
    as('tutor', TUTOR)
    expect((await staff(`/${LESSON}/concern`, { method: 'POST', body: { what_happened: ' ', send_to: 'support' } })).status).toBe(400)
    as('learner', '00000000-0000-4000-8000-000000000099')
    expect((await staff(`/${LESSON}/concern`, { method: 'POST', body: { ...text, send_to: 'support' } })).status).toBe(404)
  })
})

describe('Remind (NTF-210)', () => {
  const running = () => { Object.assign(mocks.db.tables.live_classes[0], { status: 'live', lesson_started_at: new Date().toISOString() }) }
  it('reminds a student who is not here yet', async () => {
    as('tutor', TUTOR)
    running()
    const { status } = await staff(`/${LESSON}/remind/${CASEY}`, { method: 'POST' })
    expect(status).toBe(200)
    expect(mocks.remind).toHaveBeenCalledWith(expect.objectContaining({ studentId: CASEY, tutorFirstName: 'Michael' }))
  })
  it('does not remind a student who is already in, or before the lesson has started', async () => {
    as('tutor', TUTOR)
    expect((await staff(`/${LESSON}/remind/${CASEY}`, { method: 'POST' })).status).toBe(409)
    running()
    mocks.db.tables.attendance_records.push({ live_class_id: LESSON, student_id: CASEY, joined_at: new Date().toISOString(), left_at: null })
    expect((await staff(`/${LESSON}/remind/${CASEY}`, { method: 'POST' })).body.code).toBe('ALREADY_HERE')
    expect(mocks.remind).not.toHaveBeenCalled()
  })
})

describe('a signed-in student', () => {
  it('sees the waiting state for their own lesson and nothing for another', async () => {
    as('learner', CASEY)
    const { status, body } = await staff(`/${LESSON}/student-state`)
    expect(status).toBe(200)
    expect(body.data).toMatchObject({ role: 'student', title: 'Quadratics', tutor_first_name: 'Michael' })
    as('learner', '00000000-0000-4000-8000-000000000099')
    expect((await staff(`/${LESSON}/student-state`)).status).toBe(404)
    as('tutor', TUTOR)
    expect((await staff(`/${LESSON}/student-state`)).status).toBe(403)
  })
})

describe('Links to send and Live lessons (03 DB-05, DB-09)', () => {
  it('remembers that a link was copied or sent, and a new link starts unsent', async () => {
    as('tutor', TUTOR)
    await staff(`/${LESSON}/links`)
    expect((await staff(`/${LESSON}/links`)).body.data.items[0].shared_at).toBeNull()
    expect((await staff(`/${LESSON}/links/${CASEY}/shared`, { method: 'POST' })).status).toBe(200)
    expect((await staff(`/${LESSON}/links`)).body.data.items[0].shared_at).not.toBeNull()
    await staff(`/${LESSON}/links/${CASEY}/new`, { method: 'POST' })
    expect((await staff(`/${LESSON}/links`)).body.data.items[0].shared_at).toBeNull()
  })
  it('another tutor cannot mark a link as sent', async () => {
    as('tutor', TUTOR_2)
    expect((await staff(`/${LESSON}/links/${CASEY}/shared`, { method: 'POST' })).status).toBe(404)
  })
  it('lists running lessons for admins with who has joined, and nobody else', async () => {
    const started = '2026-12-01T16:00:00Z'
    mocks.db.tables.live_classes[0] = lesson({ status: 'live', lesson_started_at: started, started_at: started })
    mocks.db.tables.lesson_presence.push({ lesson_id: LESSON, person_id: TUTOR, role: 'tutor', joined_at: started, left_at: null })
    const { status, body } = await staff('/live')
    expect(status).toBe(200)
    expect(body.data.items).toHaveLength(1)
    expect(body.data.items[0]).toMatchObject({ lesson_id: LESSON, tutor_name: 'Michael', started_at: started })
    expect(body.data.items[0].people).toEqual(expect.arrayContaining([expect.objectContaining({ name: 'Casey', joined: false })]))
    expect(typeof body.data.updated_at).toBe('string')
    as('tutor', TUTOR)
    expect((await staff('/live')).status).toBe(403)
  })
  it('lists nothing when no lesson is running', async () => {
    expect((await staff('/live')).body.data.items).toEqual([])
  })
})

describe('Test classroom (CR-10)', () => {
  it('opens a private room with no lesson record, attendance or notification, and ticks the setup row once', async () => {
    mocks.db = seed({ account_onboarding_answers: [{ school_id: A, classroom_checked_at: null }] })
    const lessonsBefore = JSON.stringify(mocks.db.tables.live_classes)
    const first = await staff('/test-room', { method: 'POST' })
    expect(first.status).toBe(200)
    expect(first.body.data.class_title).toBe('Classroom check')
    expect(mocks.testRoom).toHaveBeenCalledTimes(1)
    expect(mocks.testRoom.mock.calls[0][0].roomId).toMatch(/^check-/)
    expect(JSON.stringify(mocks.db.tables.live_classes)).toBe(lessonsBefore)
    expect(mocks.db.tables.lesson_presence).toEqual([])
    expect(mocks.db.tables.attendance_records).toEqual([])
    expect(mocks.started).not.toHaveBeenCalled()
    const ticked = mocks.db.tables.account_onboarding_answers[0].classroom_checked_at
    expect(ticked).toEqual(expect.any(String))
    await staff('/test-room', { method: 'POST' })
    expect(mocks.db.tables.account_onboarding_answers[0].classroom_checked_at).toBe(ticked)
  })
  it('turns a student away', async () => {
    as('learner', CASEY)
    expect((await staff('/test-room', { method: 'POST' })).status).toBe(403)
    expect(mocks.testRoom).not.toHaveBeenCalled()
  })
  it('lets a secondary admin open the room without ticking the owner\'s setup state', async () => {
    mocks.db = seed({ account_onboarding_answers: [{ school_id: A, classroom_checked_at: null }] })
    as('admin', ADMIN_2)
    const response = await staff('/test-room', { method: 'POST' })
    expect(response.status).toBe(200)
    expect(mocks.db.tables.account_onboarding_answers[0].classroom_checked_at).toBeNull()
  })
  it('answers 503 and ticks nothing when the room is not ready', async () => {
    mocks.db = seed({ account_onboarding_answers: [{ school_id: A, classroom_checked_at: null }] })
    mocks.ready.mockResolvedValueOnce({ state: 'starting' } as any)
    expect((await staff('/test-room', { method: 'POST' })).status).toBe(503)
    expect(mocks.db.tables.account_onboarding_answers[0].classroom_checked_at).toBeNull()
  })
})

describe('the shared link of a lesson with nobody on it', () => {
  const OPEN = 'o'.repeat(43)
  beforeEach(() => {
    mocks.db.rpcHandlers.lesson_link_state = () => ({ data: { valid: false, reason: 'unknown' } })
    mocks.db.rpcHandlers.lesson_open_link_state = () => ({ data: { valid: true, reason: null, lesson_id: LESSON, school_id: A } })
  })

  it('asks the visitor for a name', async () => {
    const { status, body } = await call(publicLessonLinksRouter, `/${OPEN}`)
    expect(status).toBe(200)
    expect(body.data).toMatchObject({ state: 'name_needed', tutor_first_name: 'Michael', first_name: null })
  })

  it('splits the name and answers with a personal link of their own', async () => {
    mocks.db.rpcHandlers.join_lesson_by_open_link = () => ({ data: { ok: true } })
    const { status, body } = await call(publicLessonLinksRouter, `/${OPEN}/join`, { method: 'POST', body: { name: '  Ada Ngozi Obi ' } })
    expect(status).toBe(201)
    expect(body.data.token).toMatch(/^[A-Za-z0-9_-]{43}$/)
    expect(mocks.db.rpcCalls.find((item: any) => item.name === 'join_lesson_by_open_link').args).toMatchObject({ p_first_name: 'Ada', p_last_name: 'Ngozi Obi', p_token_hash: hashToken(OPEN) })
  })

  it('needs a name, and says why a paid lesson cannot be joined', async () => {
    expect((await call(publicLessonLinksRouter, `/${OPEN}/join`, { method: 'POST', body: { name: ' ' } })).status).toBe(400)
    mocks.db.rpcHandlers.join_lesson_by_open_link = () => ({ data: { ok: false, reason: 'paid' } })
    const { status, body } = await call(publicLessonLinksRouter, `/${OPEN}/join`, { method: 'POST', body: { name: 'Ada' } })
    expect(status).toBe(410)
    expect(body.code).toBe('LINK_PAID')
  })

  it('gives staff the link, or null for a lesson that has none', async () => {
    mocks.db.rpcHandlers.create_lesson_open_link = (args: any) => ({ data: args.p_link_id })
    expect((await staff(`/${LESSON}/open-link`)).body.data.url).toContain('/join/lesson/')
    mocks.db.rpcHandlers.create_lesson_open_link = () => ({ data: null })
    expect((await staff(`/${LESSON}/open-link`)).body.data.url).toBeNull()
  })

  it('says the lesson is recorded and passes the consent tick on', async () => {
    mocks.db.rpcHandlers.lesson_open_link_state = () => ({ data: { valid: true, reason: null, lesson_id: LESSON, school_id: A, record: true } })
    expect((await call(publicLessonLinksRouter, `/${OPEN}`)).body.data.recording).toBe(true)
    mocks.db.rpcHandlers.join_lesson_by_open_link = () => ({ data: { ok: true } })
    await call(publicLessonLinksRouter, `/${OPEN}/join`, { method: 'POST', body: { name: 'Ada', consent: true } })
    expect(mocks.db.rpcCalls.filter((item: any) => item.name === 'join_lesson_by_open_link').at(-1).args.p_consent).toBe(true)
  })
})
