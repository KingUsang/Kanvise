import { beforeEach, describe, expect, it, vi } from 'vitest'
import { createMemoryDb } from '../test/memory-db'

const A = 'account-1'
const ADMIN = '00000000-0000-4000-8000-000000000001'
const TUTOR = '00000000-0000-4000-8000-000000000002'
const TUTOR_2 = '00000000-0000-4000-8000-000000000003'
const CASEY = '00000000-0000-4000-8000-000000000012'
const SAM = '00000000-0000-4000-8000-000000000013'
const L1 = '20000000-0000-4000-8000-000000000001'
const L2 = '20000000-0000-4000-8000-000000000002'
const R1 = '50000000-0000-4000-8000-000000000001'

const mocks = vi.hoisted(() => ({
  db: null as any, user: { id: '' } as any,
  account: { id: 'account-1', membershipId: 'm', role: 'admin', membershipRole: 'admin', canTeach: false } as any,
  remove: vi.fn(async () => undefined), exists: vi.fn(async () => true), sign: vi.fn(async () => 'https://signed.example/file'),
}))
vi.mock('../lib/supabase', () => ({ supabase: { from: (table: string) => mocks.db.from(table), rpc: (name: string, args: unknown) => mocks.db.rpc(name, args) } }))
vi.mock('../storage/r2', () => ({ deletePrivateObject: mocks.remove, privateObjectExists: mocks.exists, createPresignedDownload: mocks.sign }))
vi.mock('../middleware/auth', () => ({
  jwtVerificationMiddleware: async (_c: any, next: () => Promise<void>) => { await next() },
  profileResolutionMiddleware: async (c: any, next: () => Promise<void>) => { c.set('user', mocks.user); await next() },
  accountContextMiddleware: async (c: any, next: () => Promise<void>) => { c.set('account', mocks.account); await next() },
  requireMembershipRole: (...roles: string[]) => async (c: any, next: () => Promise<void>) => {
    if (!roles.includes(c.get('account')?.role)) return c.json({ error: 'Insufficient role', code: 'INSUFFICIENT_ROLE' }, 403)
    await next()
  },
}))

import { notRecordedReason, recordingsRouter } from './recordings'

const lesson = (id: string, over: Record<string, unknown> = {}) => ({
  id, school_id: A, course_id: 'c1', tutor_id: TUTOR, title: 'Quadratics', scheduled_at: '2026-12-01T15:00:00Z', duration_minutes: 60, status: 'completed',
  timezone: 'Africa/Lagos', started_at: '2026-12-01T15:00:00Z', ended_at: '2026-12-01T16:00:00Z', access_mode: 'enrolled_learners', lesson_started_at: '2026-12-01T15:00:00Z',
  ended_automatically_at: null, restart_until: null, recording_decision: 'recorded', recording_missing_student_ids: [], students_managed: true, ...over,
})

function seed() {
  return createMemoryDb({
    schools: [{ id: A, students_can_watch_recordings: true }],
    user_profiles: [{ id: TUTOR, first_name: 'Michael', last_name: 'C' }, { id: CASEY, first_name: 'Casey', last_name: 'D' }, { id: SAM, first_name: 'Sam', last_name: 'E' }],
    account_memberships: [
      { school_id: A, person_id: TUTOR, role: 'tutor', status: 'active' },
      { school_id: A, person_id: CASEY, role: 'learner', status: 'active' },
      { school_id: A, person_id: SAM, role: 'learner', status: 'active' },
    ],
    live_classes: [lesson(L1), lesson(L2, { recording_decision: 'consent_missing', recording_missing_student_ids: [SAM], scheduled_at: '2026-11-30T15:00:00Z' })],
    lesson_students: [{ school_id: A, lesson_id: L1, student_id: CASEY, removed_at: null }, { school_id: A, lesson_id: L2, student_id: SAM, removed_at: null }],
    live_class_recordings: [{ id: R1, live_class_id: L1, status: 'ready', r2_file_key: 'k.mp4', version: 2, duration_seconds: 3500, delete_after: '2027-03-01T00:00:00Z', deleted_at: null, created_at: '2026-12-01T16:10:00Z', live_classes: { school_id: A } }],
    student_details: [{ school_id: A, student_id: CASEY, can_watch_recordings: true }],
    lesson_presence: [
      { lesson_id: L1, person_id: CASEY, role: 'student', joined_at: '2026-12-01T15:01:00Z', left_at: '2026-12-01T16:00:00Z' },
      { lesson_id: L1, person_id: TUTOR, role: 'tutor', joined_at: '2026-12-01T14:58:00Z', left_at: '2026-12-01T16:00:00Z' },
    ],
  })
}

async function call(path: string, method = 'GET') {
  const response = await recordingsRouter.request(path, { method })
  const text = await response.text()
  return { status: response.status, body: text ? JSON.parse(text) as any : null }
}
const as = (role: 'admin' | 'tutor' | 'learner', id = ADMIN) => {
  mocks.user = { id }
  mocks.account = { id: A, membershipId: 'm', role, membershipRole: role, canTeach: false }
}

beforeEach(() => { vi.clearAllMocks(); mocks.db = seed(); as('admin') })

describe('Recordings list (REC-01)', () => {
  it('lists ended lessons with the recording, the people line and why a lesson was not recorded', async () => {
    const { status, body } = await call('/')
    expect(status).toBe(200)
    const [first, second] = body.data.items
    expect(first).toMatchObject({ lesson_id: L1, recording: { id: R1, version: 2 }, not_recorded: null, people: { kind: 'all_joined', count: 1 } })
    expect(second).toMatchObject({ lesson_id: L2, recording: null, not_recorded: "Not recorded: Sam hasn't consented." })
  })
  it('a tutor sees only their own lessons', async () => {
    as('tutor', TUTOR_2)
    expect((await call('/')).body.data.items).toHaveLength(0)
    as('tutor', TUTOR)
    expect((await call('/')).body.data.items).toHaveLength(2)
  })
  it('turns a student away', async () => {
    as('learner', CASEY)
    expect((await call('/')).status).toBe(403)
  })
  it('wording for each reason', () => {
    expect(notRecordedReason('recording_off', [])).toBe('Recording was off.')
    expect(notRecordedReason('consent_missing', ['A', 'B'])).toBe("Not recorded: A and B haven't consented.")
    expect(notRecordedReason('recorded', [])).toBe('Not recorded.')
  })
})

describe('Play and delete', () => {
  it('staff play a ready recording', async () => {
    const { status, body } = await call(`/${R1}/play`)
    expect(status).toBe(200)
    expect(body.data.url).toBe('https://signed.example/file')
  })
  it("another tutor cannot reach it", async () => {
    as('tutor', TUTOR_2)
    expect((await call(`/${R1}/play`)).status).toBe(404)
    // Agency tutors cannot delete at all (17 REC-06), so this is a refusal, not a 404.
    expect((await call(`/${R1}`, 'DELETE')).status).toBe(403)
  })
  it('a student on the lesson plays it when allowed', async () => {
    as('learner', CASEY)
    expect((await call(`/${R1}/play`)).status).toBe(200)
  })
  it('download is for staff: a student who asks for it gets the inline link (REC-08)', async () => {
    expect((await call(`/${R1}/play?download=1`)).status).toBe(200)
    expect(mocks.sign).toHaveBeenLastCalledWith('k.mp4', A, expect.any(Number), { responseContentDisposition: expect.stringContaining('attachment') })
    as('learner', CASEY)
    expect((await call(`/${R1}/play?download=1`)).status).toBe(200)
    expect(mocks.sign).toHaveBeenLastCalledWith('k.mp4', A, expect.any(Number), undefined)
  })
  it('a student not on the lesson gets nothing', async () => {
    as('learner', SAM)
    expect((await call(`/${R1}/play`)).status).toBe(404)
  })
  it('a student cannot watch when the account or the student switched it off', async () => {
    as('learner', CASEY)
    mocks.db.tables.schools[0].students_can_watch_recordings = false
    expect((await call(`/${R1}/play`)).body.code).toBe('RECORDING_NOT_SHARED')
    mocks.db.tables.schools[0].students_can_watch_recordings = true
    mocks.db.tables.student_details[0].can_watch_recordings = false
    expect((await call(`/${R1}/play`)).body.code).toBe('RECORDING_NOT_SHARED')
  })
  it('a student cannot delete', async () => {
    as('learner', CASEY)
    expect((await call(`/${R1}`, 'DELETE')).status).toBe(403)
  })
  it('an agency tutor cannot delete their own lesson recording', async () => {
    as('tutor', TUTOR)
    expect((await call(`/${R1}`, 'DELETE')).status).toBe(403)
    expect(mocks.remove).not.toHaveBeenCalled()
  })
  it('an admin deletes: the file goes and the recording no longer plays', async () => {
    as('admin')
    expect((await call(`/${R1}`, 'DELETE')).status).toBe(200)
    expect(mocks.remove).toHaveBeenCalledWith('k.mp4', A)
    expect((await call(`/${R1}/play`)).status).toBe(404)
  })
})

describe('Recordings list states and filters (REC-01, REC-03)', () => {
  it('says what each lesson has: ready with its length, and the consent reason with the names', async () => {
    const { body } = await call('/')
    const [first, second] = body.data.items
    expect(first).toMatchObject({ course_name: null, tutor_name: 'Michael', length_seconds: 3600, state: { kind: 'ready', recording_id: R1, duration_seconds: 3500 } })
    expect(second.state).toEqual({ kind: 'not_recorded_consent', missing_names: ['Sam'] })
    expect(body.data.viewer).toEqual({ can_delete: true, can_filter_tutor: true })
  })
  it('shows processing, failed, deleted (with who and why) and recording off', async () => {
    const L3 = '20000000-0000-4000-8000-000000000003'
    const L4 = '20000000-0000-4000-8000-000000000004'
    const L5 = '20000000-0000-4000-8000-000000000005'
    const L6 = '20000000-0000-4000-8000-000000000006'
    mocks.db = createMemoryDb({
      schools: [{ id: A }], user_profiles: [{ id: TUTOR, first_name: 'Michael' }, { id: ADMIN, first_name: 'Chidi' }],
      live_classes: [lesson(L1), lesson(L3, { scheduled_at: '2026-11-29T15:00:00Z' }), lesson(L4, { scheduled_at: '2026-11-28T15:00:00Z' }), lesson(L5, { scheduled_at: '2026-11-27T15:00:00Z', recording_decision: 'recording_off' }), lesson(L6, { scheduled_at: '2026-11-26T15:00:00Z', status: 'live', ended_at: null })],
      live_class_recordings: [
        { id: 'a', live_class_id: L1, status: 'uploaded', deleted_at: null, version: 1, created_at: '2026-12-01T16:10:00Z' },
        { id: 'b', live_class_id: L3, status: 'failed', deleted_at: null, version: 1, created_at: '2026-11-29T16:10:00Z' },
        { id: 'c', live_class_id: L4, status: 'ready', deleted_at: '2026-12-03T10:00:00Z', deleted_by: ADMIN, deleted_reason: 'manual', version: 1, created_at: '2026-11-28T16:10:00Z' },
      ],
    })
    const kinds = (await call('/')).body.data.items.map((item: any) => [item.lesson_id, item.state.kind, item.state.deleted_by_name])
    expect(kinds).toEqual([[L1, 'processing', undefined], [L3, 'failed', undefined], [L4, 'deleted', 'Chidi'], [L5, 'not_recorded_off', undefined], [L6, 'running', undefined]])
  })
  it('sorts oldest first, filters by course and dates, and refuses a bad filter', async () => {
    expect((await call('/?sort=oldest')).body.data.items.map((item: any) => item.lesson_id)).toEqual([L2, L1])
    expect((await call('/?from=2026-12-01')).body.data.items.map((item: any) => item.lesson_id)).toEqual([L1])
    expect((await call('/?to=2026-11-30')).body.data.items.map((item: any) => item.lesson_id)).toEqual([L2])
    expect((await call('/?course_id=nope')).status).toBe(400)
    expect((await call('/?from=2026-12-02&to=2026-12-01')).status).toBe(400)
  })
  it('only an admin can filter by tutor; a tutor sees can_delete false', async () => {
    as('tutor', TUTOR)
    const { body } = await call(`/?tutor_id=${TUTOR_2}`)
    expect(body.data.items).toHaveLength(2)
    expect(body.data.viewer).toEqual({ can_delete: false, can_filter_tutor: false })
  })
})

describe('Lesson attendance and the student view (REC-02, REC-08)', () => {
  it('returns the rows, the recording state and the retention days', async () => {
    const { status, body } = await call(`/lessons/${L1}`)
    expect(status).toBe(200)
    expect(body.data.state.kind).toBe('ready')
    expect(body.data.keep_days).toBe(90)
    expect(body.data).toMatchObject({ started_at: '2026-12-01T15:00:00Z', ended_at: '2026-12-01T16:00:00Z' })
    expect(body.data.rows.map((row: any) => [row.role, row.status])).toEqual([['tutor', 'attended'], ['student', 'attended']])
  })
  it('hides a lesson from another tutor and from a student', async () => {
    as('tutor', TUTOR_2)
    expect((await call(`/lessons/${L1}`)).status).toBe(404)
    as('learner', CASEY)
    expect((await call(`/lessons/${L1}`)).status).toBe(403)
  })
  it('a student sees only their own attendance and the recording when allowed', async () => {
    as('learner', CASEY)
    const { body } = await call(`/mine/${L1}`)
    expect(body.data.recording).toEqual({ id: R1, duration_seconds: 3500 })
    expect(body.data.attendance).toMatchObject({ joined: true })
    expect(JSON.stringify(body)).not.toContain('Sam')
  })
  it('a student who may not watch gets no recording and no reason', async () => {
    as('learner', CASEY)
    mocks.db.tables.student_details[0].can_watch_recordings = false
    const { body } = await call(`/mine/${L1}`)
    expect(body.data.recording).toBeNull()
    expect(body.data.processing).toBe(false)
  })
  it('a student not on the lesson gets 404', async () => {
    as('learner', SAM)
    expect((await call(`/mine/${L1}`)).status).toBe(404)
  })
})
