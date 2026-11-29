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
    live_classes: [lesson(L1), lesson(L2, { recording_decision: 'consent_missing', recording_missing_student_ids: [SAM], scheduled_at: '2026-11-30T15:00:00Z' })],
    lesson_students: [{ school_id: A, lesson_id: L1, student_id: CASEY, removed_at: null }, { school_id: A, lesson_id: L2, student_id: SAM, removed_at: null }],
    live_class_recordings: [{ id: R1, live_class_id: L1, status: 'ready', r2_file_key: 'k.mp4', version: 2, duration_seconds: 3500, delete_after: '2027-03-01T00:00:00Z', deleted_at: null, created_at: '2026-12-01T16:10:00Z', live_classes: { school_id: A } }],
    student_details: [{ school_id: A, student_id: CASEY, can_watch_recordings: true }],
    attendance_records: [{ live_class_id: L1, student_id: CASEY, joined_at: '2026-12-01T15:01:00Z', left_at: '2026-12-01T16:00:00Z' }],
    lesson_presence: [{ lesson_id: L1, person_id: TUTOR, role: 'tutor', joined_at: '2026-12-01T14:58:00Z', left_at: '2026-12-01T16:00:00Z' }],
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
    expect((await call(`/${R1}`, 'DELETE')).status).toBe(404)
  })
  it('a student on the lesson plays it when allowed', async () => {
    as('learner', CASEY)
    expect((await call(`/${R1}/play`)).status).toBe(200)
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
  it('the tutor deletes: the file goes and the recording no longer plays', async () => {
    as('tutor', TUTOR)
    expect((await call(`/${R1}`, 'DELETE')).status).toBe(200)
    expect(mocks.remove).toHaveBeenCalledWith('k.mp4', A)
    expect((await call(`/${R1}/play`)).status).toBe(404)
  })
})
