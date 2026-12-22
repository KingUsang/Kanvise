import { beforeEach, describe, expect, it, vi } from 'vitest'

const mocks = vi.hoisted(() => ({
  from: vi.fn(),
  user: { id: 'admin-1', school_id: 'account-1', role: 'admin' } as any,
}))

vi.mock('../lib/supabase', () => ({ supabase: { from: mocks.from } }))
vi.mock('../middleware/auth', () => ({
  jwtVerificationMiddleware: async (_c: any, next: () => Promise<void>) => next(),
  profileResolutionMiddleware: async (c: any, next: () => Promise<void>) => { c.set('user', mocks.user); await next() },
  accountContextMiddleware: async (_c: any, next: () => Promise<void>) => next(),
  requireRole: () => async (_c: any, next: () => Promise<void>) => next(),
}))
vi.mock('../middleware/account-projection', () => ({
  accountUserProjection: async (_c: any, next: () => Promise<void>) => next(),
}))

import { attendanceRouter } from './attendance'

const PROGRAMME = '00000000-0000-4000-8000-0000000000a1'
const SUB = '00000000-0000-4000-8000-0000000000b1'

type Call = { table: string; filters: any[] }

function install(tables: Record<string, { data?: any; error?: any }>) {
  const calls: Call[] = []
  mocks.from.mockImplementation((table: string) => {
    const call: Call = { table, filters: [] }
    calls.push(call)
    const builder: any = new Proxy({}, {
      get(_t, prop: string) {
        if (prop === 'then') {
          const result = tables[table] || { data: [] }
          return (resolve: any, reject: any) => Promise.resolve({ data: null, error: null, ...result }).then(resolve, reject)
        }
        return (...args: any[]) => { call.filters.push([prop, ...args]); return builder }
      },
    })
    return builder
  })
  return calls
}

describe('attendance reports', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    mocks.user = { id: 'admin-1', school_id: 'account-1', role: 'admin' }
  })

  it('rejects malformed and inverted filters before any query', async () => {
    for (const qs of [
      'page=0', 'limit=1000', 'page=abc', 'class_id=nope', 'programme_id=1',
      'start_date=yesterday', 'start_date=2026-02-01&end_date=2026-01-01',
    ]) {
      for (const path of ['/metrics', '/records']) {
        const response = await attendanceRouter.request(`${path}?${qs}`)
        expect(response.status, `${path}?${qs}`).toBe(400)
        expect(await response.json()).toMatchObject({ code: 'VALIDATION_ERROR' })
      }
    }
    expect(mocks.from).not.toHaveBeenCalled()
  })

  it('accepts the date shapes the dashboard sends', async () => {
    install({ live_classes: { data: [] } })
    const response = await attendanceRouter.request('/records?start_date=2026-01-01&end_date=2026-01-31T23:59:59.999&page=2')
    expect(response.status).toBe(200)
    expect(await response.json()).toEqual({ data: [], meta: { total: 0, page: 2, limit: 20 } })
  })

  it('fails instead of reporting zero metrics when enrolments cannot be read', async () => {
    install({
      live_classes: { data: [{ id: 'lc1', course_id: 'c1', scheduled_at: '2026-01-01T09:00:00Z' }] },
      courses: { data: [{ id: 'c1', sub_programme_id: null, programme_id: PROGRAMME }] },
      enrolments: { error: { message: 'relation secret_table missing' } },
    })
    const response = await attendanceRouter.request('/metrics')
    expect(response.status).toBe(500)
    const body = await response.json()
    expect(body).toEqual({ error: 'Attendance data is temporarily unavailable', code: 'ATTENDANCE_UNAVAILABLE' })
  })

  it('fails instead of reporting absences when attendance records cannot be read', async () => {
    install({
      live_classes: { data: [{ id: 'lc1', course_id: 'c1', scheduled_at: '2026-01-01T09:00:00Z' }] },
      courses: { data: [{ id: 'c1', sub_programme_id: null, programme_id: PROGRAMME }] },
      enrolments: { data: [{ student_id: 'u1', programme_id: PROGRAMME }] },
      attendance_records: { error: { message: 'timeout' } },
    })
    const response = await attendanceRouter.request('/records')
    expect(response.status).toBe(500)
  })

  it('counts Programme-level enrolments on Subjects nested under a Sub-programme', async () => {
    const calls = install({
      live_classes: { data: [{ id: 'lc1', course_id: 'c1', scheduled_at: '2026-01-01T09:00:00Z', title: 'T' }] },
      courses: { data: [{ id: 'c1', sub_programme_id: SUB, programme_id: null }] },
      sub_programmes: { data: [{ id: SUB, programme_id: PROGRAMME }] },
      enrolments: { data: [{ student_id: 'u1', course_id: null, sub_programme_id: null, programme_id: PROGRAMME, user_profiles: { first_name: 'Ada', last_name: 'L' } }] },
      account_memberships: { data: [{ person_id: 'u1' }] },
      attendance_records: { data: [] },
    })
    const response = await attendanceRouter.request('/records')
    expect(response.status).toBe(200)
    const body = await response.json()
    expect(body.data).toHaveLength(1)
    expect(body.data[0]).toMatchObject({ student_id: 'u1', status: 'Absent' })
    const enrolmentCall = calls.find((call) => call.table === 'enrolments')!
    expect(JSON.stringify(enrolmentCall.filters)).toContain(`programme_id.in.(${PROGRAMME})`)
  })

  it('omits revoked Learners from the expected roster (DEV-ATD-006)', async () => {
    install({
      live_classes: { data: [{ id: 'lc1', course_id: 'c1', scheduled_at: '2026-01-01T09:00:00Z', title: 'T' }] },
      courses: { data: [{ id: 'c1', sub_programme_id: null, programme_id: null }] },
      enrolments: { data: [{ student_id: 'gone', course_id: 'c1', sub_programme_id: null, programme_id: null, user_profiles: { first_name: 'X', last_name: 'Y' } }] },
      account_memberships: { data: [] },
      attendance_records: { data: [] },
    })
    const response = await attendanceRouter.request('/records')
    expect(response.status).toBe(200)
    expect((await response.json()).data).toHaveLength(0)
  })

  it('rejects a Programme with too many Subjects instead of building an oversized filter', async () => {
    install({
      sub_programmes: { data: [] },
      courses: { data: Array.from({ length: 151 }, (_, i) => ({ id: `c${i}` })) },
    })
    const response = await attendanceRouter.request(`/metrics?programme_id=${PROGRAMME}`)
    expect(response.status).toBe(500)
    expect(await response.json()).toMatchObject({ code: 'ATTENDANCE_UNAVAILABLE' })
  })

  it('resolves a Programme filter through its Sub-programmes', async () => {
    const calls = install({
      sub_programmes: { data: [{ id: SUB }] },
      courses: { data: [] },
      live_classes: { data: [] },
    })
    const response = await attendanceRouter.request(`/metrics?programme_id=${PROGRAMME}`)
    expect(response.status).toBe(200)
    expect(await response.json()).toMatchObject({ data: { total_sessions: 0 } })
    const courseCall = calls.find((call) => call.table === 'courses')!
    expect(JSON.stringify(courseCall.filters)).toContain(`sub_programme_id.in.(${SUB})`)
  })
  describe('deleted students (06 STU-11, PR #84 question 3)', () => {
    const lesson = { id: 'lc1', course_id: 'c1', scheduled_at: '2026-01-01T09:00:00Z', title: 'T' }
    const base = {
      live_classes: { data: [lesson] },
      courses: { data: [{ id: 'c1', sub_programme_id: null, programme_id: null }] },
      enrolments: { data: [] as any[] },
      account_memberships: { data: [] as any[] },
    }
    // One person kept a profile (another account), one had it cleared. The
    // stored rows look the same: marked, never joined to a name.
    const anonymised = [
      { id: 'rec-kept', student_id: 'kept-person', live_class_id: 'lc1', joined_at: '2026-01-01T09:05:00Z', duration_seconds: 1800, student_anonymised_at: '2026-02-01T00:00:00Z' },
      { id: 'rec-cleared', student_id: 'cleared-person', live_class_id: 'lc1', joined_at: '2026-01-01T09:30:00Z', duration_seconds: 600, student_anonymised_at: '2026-02-01T00:00:00Z' },
    ]

    it('lists both kinds of deleted student as "Deleted student", with the same shape and no person id', async () => {
      install({ ...base, attendance_records: { data: anonymised } })
      const response = await attendanceRouter.request('/records')
      expect(response.status).toBe(200)
      const rows = (await response.json()).data
      expect(rows).toHaveLength(2)
      for (const row of rows) expect(row.student_name).toBe('Deleted student')
      expect(rows.map((row: any) => Object.keys(row).sort())[0]).toEqual(rows.map((row: any) => Object.keys(row).sort())[1])
      expect(rows.map((row: any) => row.status).sort()).toEqual(['Late', 'Present'])
      expect(rows.map((row: any) => row.duration).sort()).toEqual(['10m', '30m'])
      const text = JSON.stringify(rows)
      expect(text).not.toContain('kept-person')
      expect(text).not.toContain('cleared-person')
    })

    it('does not match a deleted row to a person who is enrolled again', async () => {
      install({
        ...base,
        enrolments: { data: [{ student_id: 'kept-person', course_id: 'c1', sub_programme_id: null, programme_id: null, user_profiles: { first_name: 'Pia', last_name: 'Prior' } }] },
        account_memberships: { data: [{ person_id: 'kept-person' }] },
        attendance_records: { data: [anonymised[0]] },
      })
      const rows = (await (await attendanceRouter.request('/records')).json()).data
      expect(rows).toHaveLength(2)
      expect(rows.find((row: any) => row.student_name === 'Pia Prior')).toMatchObject({ status: 'Absent' })
      expect(rows.find((row: any) => row.student_name === 'Deleted student')).toMatchObject({ status: 'Present' })
    })

    it('keeps a deleted row in the session total and out of an enrolled person\'s rate', async () => {
      install({
        ...base,
        enrolments: { data: [{ student_id: 'kept-person', course_id: 'c1', sub_programme_id: null, programme_id: null }] },
        account_memberships: { data: [{ person_id: 'kept-person' }] },
        attendance_records: { data: [anonymised[0]] },
      })
      const body = await (await attendanceRouter.request('/metrics')).json()
      // The enrolled person attended nothing in this account since the delete.
      expect(body.data.at_risk_students).toBe(1)
      // The deleted row still counts as an attendance that happened.
      expect(body.data.average_attendance).toBe(100)
    })
  })

  describe('a one-off lesson, which has no course', () => {
    const tables = () => ({
      live_classes: { data: [{ id: 'lc1', course_id: null, students_managed: true, title: 'Trial', scheduled_at: '2026-01-01T09:00:00Z' }] },
      courses: { data: [] },
      enrolments: { data: [{ student_id: 'u9', course_id: null, sub_programme_id: null, programme_id: PROGRAMME }] },
      lesson_students: { data: [{ lesson_id: 'lc1', student_id: 'u1' }, { lesson_id: 'lc1', student_id: 'u2' }] },
      user_profiles: { data: [{ id: 'u1', first_name: 'Ade', last_name: 'One' }, { id: 'u2', first_name: 'Bisi', last_name: 'Two' }] },
      account_memberships: { data: [{ person_id: 'u1' }, { person_id: 'u2' }, { person_id: 'u9' }] },
      attendance_records: { data: [{ id: 'r1', live_class_id: 'lc1', student_id: 'u1', joined_at: '2026-01-01T09:01:00Z', left_at: '2026-01-01T09:31:00Z' }] },
    })

    it('expects the students seated on it, not anyone enrolled elsewhere', async () => {
      install(tables())
      const response = await attendanceRouter.request('/metrics')
      expect(response.status).toBe(200)
      const body = await response.json()
      expect(body.data.average_attendance).toBe(50)
    })

    it('lists its students as One lesson', async () => {
      install(tables())
      const response = await attendanceRouter.request('/records')
      expect(response.status).toBe(200)
      const body = await response.json()
      const rows = body.data.map((row: any) => [row.student_id, row.course_name, row.status])
      expect(rows).toEqual(expect.arrayContaining([['u1', 'One lesson', 'Present'], ['u2', 'One lesson', 'Absent']]))
      expect(rows.some((row: any[]) => row[0] === 'u9')).toBe(false)
    })
  })
})
