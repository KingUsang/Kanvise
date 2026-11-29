import { beforeEach, describe, expect, it, vi } from 'vitest'

const mocks = vi.hoisted(() => ({
  from: vi.fn(),
  user: { id: 'student-1', school_id: 'school-1', role: 'student' } as any,
  account: { id: 'school-1', membershipId: 'membership-1', role: 'learner' } as any,
}))

vi.mock('../lib/supabase', () => ({ supabase: { from: mocks.from } }))
vi.mock('../storage/r2', () => ({ publicFileUrl: (key: string) => `https://media.test/${key}` }))
vi.mock('../middleware/auth', () => ({
  jwtVerificationMiddleware: async (_c: any, next: () => Promise<void>) => next(),
  profileResolutionMiddleware: async (c: any, next: () => Promise<void>) => { c.set('user', mocks.user); await next() },
  accountContextMiddleware: async (c: any, next: () => Promise<void>) => { c.set('account', mocks.account); await next() },
  requireMembershipRole: (...roles: string[]) => async (c: any, next: () => Promise<void>) => {
    if (!roles.includes(c.get('account').role)) return c.json({ code: 'INSUFFICIENT_ROLE' }, 403)
    await next()
  },
  
  requireRole: (...roles: string[]) => async (_c: any, next: () => Promise<void>) => next(),
}))

import { studentSettingsRouter } from './student-settings'

function updateQuery(result: any, eqSpy: ReturnType<typeof vi.fn>) {
  const value: any = {
    update: (payload: unknown) => { value.payload = payload; return value },
    eq: (...args: unknown[]) => { eqSpy(...args); return value },
    select: (columns?: string) => { value.selected = columns; return value },
    maybeSingle: async () => result,
  }
  return value
}

describe('student settings security', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    mocks.user = { id: 'student-1', school_id: 'school-1', role: 'student' }
    mocks.account = { id: 'school-1', membershipId: 'membership-1', role: 'learner' }
  })

  it('rejects non-students before reading profile data', async () => {
    mocks.account.role = 'tutor'
    const response = await studentSettingsRouter.request('/students/me/settings')
    expect(response.status).toBe(403)
    expect(mocks.from).not.toHaveBeenCalled()
  })

  it('does not apply student middleware to unrelated routes', async () => {
    mocks.user.role = 'admin'
    const response = await studentSettingsRouter.request('/programmes/setup', { method: 'POST' })
    expect(response.status).toBe(404)
    expect(mocks.from).not.toHaveBeenCalled()
  })

  it('ignores role, school and email supplied by the browser', async () => {
    const eqSpy = vi.fn()
    const builder = updateQuery({ data: {
      id: 'student-1', kanvise_user_id: 'KV-1', first_name: 'Ada', last_name: 'Okafor',
      email: 'ada@example.test', bio: null, profile_photo_key: null,
    }, error: null }, eqSpy)
    mocks.from.mockReturnValue(builder)

    const response = await studentSettingsRouter.request('/students/me/settings', {
      method: 'PATCH', headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ first_name: 'Ada', role: 'admin', school_id: 'school-2', email: 'hijack@example.test' }),
    })

    expect(response.status).toBe(200)
    expect(builder.payload).toEqual({ first_name: 'Ada' })
    expect(eqSpy).toHaveBeenCalledWith('id', 'student-1')
    expect(eqSpy).not.toHaveBeenCalledWith('school_id', 'school-1')
    expect(eqSpy).not.toHaveBeenCalledWith('role', 'student')
  })

  it('saves the phone number the student types, cleaned the way the roster cleans it, and returns it', async () => {
    const eqSpy = vi.fn()
    const builder = updateQuery({ data: {
      id: 'student-1', kanvise_user_id: 'KV-1', first_name: 'Ada', last_name: 'Okafor',
      email: 'ada@example.test', phone: '+2348012345678', bio: null, timezone: null, profile_photo_key: null,
    }, error: null }, eqSpy)
    mocks.from.mockReturnValue(builder)

    const response = await studentSettingsRouter.request('/students/me/settings', {
      method: 'PATCH', headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ phone: '+234 801 234 5678' }),
    })

    expect(response.status).toBe(200)
    expect(builder.payload).toEqual({ phone: '+2348012345678' })
    expect(builder.selected).toContain('phone')
    expect(eqSpy).toHaveBeenCalledWith('id', 'student-1')
    await expect(response.json()).resolves.toMatchObject({ data: { phone: '+2348012345678' } })
  })

  it('clears the phone number when the student empties the field', async () => {
    const builder = updateQuery({ data: { id: 'student-1', first_name: 'Ada', phone: null, profile_photo_key: null }, error: null }, vi.fn())
    mocks.from.mockReturnValue(builder)
    const response = await studentSettingsRouter.request('/students/me/settings', {
      method: 'PATCH', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ phone: '  ' }),
    })
    expect(response.status).toBe(200)
    expect(builder.payload).toEqual({ phone: null })
  })

  it('refuses a phone number without a country code before writing', async () => {
    const response = await studentSettingsRouter.request('/students/me/settings', {
      method: 'PATCH', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ phone: '08012345678' }),
    })
    expect(response.status).toBe(400)
    await expect(response.json()).resolves.toMatchObject({ code: 'VALIDATION_ERROR', details: ["That phone number doesn't look right. Include the country code."] })
    expect(mocks.from).not.toHaveBeenCalled()
  })

  it('returns the phone number with the settings', async () => {
    const profile = { id: 'student-1', kanvise_user_id: 'KV-1', first_name: 'Ada', last_name: 'Okafor', email: 'ada@example.test', phone: '+2348012345678', bio: null, timezone: null, profile_photo_key: null }
    const selected: string[] = []
    mocks.from.mockImplementation((table: string) => {
      const value: any = {
        select: (columns: string) => { if (table === 'user_profiles') selected.push(columns); return value },
        eq: () => value,
        maybeSingle: async () => ({ data: table === 'user_profiles' ? profile : { id: 'school-1', name: 'Chen Tutoring' }, error: null }),
      }
      return value
    })
    const response = await studentSettingsRouter.request('/students/me/settings')
    expect(response.status).toBe(200)
    await expect(response.json()).resolves.toMatchObject({ data: { profile: { phone: '+2348012345678' } } })
    expect(selected[0]).toContain('phone')
  })

  it('rejects a malformed GET programme UUID before querying', async () => {
    const response = await studentSettingsRouter.request('/students/me/subject-combination?programme_id=not-a-uuid')
    expect(response.status).toBe(400)
    await expect(response.json()).resolves.toMatchObject({ code: 'VALIDATION_ERROR' })
    expect(mocks.from).not.toHaveBeenCalled()
  })

  it('rejects malformed PUT programme and subject UUIDs before querying', async () => {
    const response = await studentSettingsRouter.request('/students/me/subject-combination', {
      method: 'PUT', headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ programme_id: 'not-a-uuid', course_ids: ['not-a-uuid', '2', '3', '4'] }),
    })
    expect(response.status).toBe(400)
    await expect(response.json()).resolves.toMatchObject({ code: 'VALIDATION_ERROR' })
    expect(mocks.from).not.toHaveBeenCalled()
  })

  it('rejects malformed course UUIDs before querying', async () => {
    const response = await studentSettingsRouter.request('/students/me/subject-combination', {
      method: 'PUT', headers: { 'content-type': 'application/json' },
      body: JSON.stringify({
        programme_id: '11111111-1111-4111-8111-111111111111',
        course_ids: ['22222222-2222-4222-8222-222222222222', 'not-a-uuid', '33333333-3333-4333-8333-333333333333', '44444444-4444-4444-8444-444444444444'],
      }),
    })
    expect(response.status).toBe(400)
    await expect(response.json()).resolves.toMatchObject({ code: 'VALIDATION_ERROR' })
    expect(mocks.from).not.toHaveBeenCalled()
  })

  it('keeps valid UUID GET selection behavior', async () => {
    const programmeId = '11111111-1111-4111-8111-111111111111'
    const courseId = '22222222-2222-4222-8222-222222222222'
    const builder = (result: any) => {
      const value: any = {
        select: () => value,
        eq: () => value,
        order: () => value,
        maybeSingle: async () => result,
        then: (resolve: (value: any) => void) => Promise.resolve(result).then(resolve),
      }
      return value
    }
    mocks.from.mockImplementation((table: string) => table === 'enrolments'
      ? builder({ data: { id: 'enrolment-1' }, error: null })
      : builder({ data: [{ course_id: courseId, course: { id: courseId, name: 'Physics' } }], error: null }))

    const response = await studentSettingsRouter.request(`/students/me/subject-combination?programme_id=${programmeId}`)
    expect(response.status).toBe(200)
    expect((await response.json() as any).data).toMatchObject({ programme_id: programmeId, course_ids: [courseId] })
    expect(mocks.from).toHaveBeenCalledWith('enrolments')
    expect(mocks.from).toHaveBeenCalledWith('student_programme_subjects')
  })
})

function recordingQuery(result: any, calls: Array<[string, unknown[]]>) {
  const value: any = { then: (resolve: (value: any) => void) => Promise.resolve(result).then(resolve) }
  for (const method of ['select', 'eq', 'in', 'order', 'limit', 'update', 'upsert']) {
    value[method] = (...args: unknown[]) => { calls.push([method, args]); return value }
  }
  return value
}

describe('student notifications and switches (09 SA-09, SA-10)', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    mocks.user = { id: 'student-1', school_id: 'school-1', role: 'student' }
    mocks.account = { id: 'school-1', membershipId: 'membership-1', role: 'learner' }
  })
  const json = (body: unknown) => ({ method: 'PATCH', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) })

  it('shows the defaults when nothing is saved and the saved values otherwise', async () => {
    const calls: Array<[string, unknown[]]> = []
    mocks.from.mockReturnValue(recordingQuery({ data: [], error: null }, calls))
    const defaults = await studentSettingsRouter.request('/students/me/notification-settings')
    expect((await defaults.json() as any).data).toEqual({ push: true, email_reminders: true })
    expect(calls).toContainEqual(['eq', ['person_id', 'student-1']])
    expect(calls).toContainEqual(['eq', ['school_id', 'school-1']])
    mocks.from.mockReturnValue(recordingQuery({ data: [{ row_key: 'student_push', push_on: false, email_on: null }, { row_key: 'lesson_reminders', push_on: null, email_on: false }], error: null }, []))
    const saved = await studentSettingsRouter.request('/students/me/notification-settings')
    expect((await saved.json() as any).data).toEqual({ push: false, email_reminders: false })
  })

  it('saves each switch on the student own row for this account and nothing else', async () => {
    const calls: Array<[string, unknown[]]> = []
    mocks.from.mockReturnValue(recordingQuery({ error: null }, calls))
    const response = await studentSettingsRouter.request('/students/me/notification-settings', json({ push: false, email_reminders: true, person_id: 'someone-else' }))
    expect(response.status).toBe(200)
    const upsert = calls.find(([method]) => method === 'upsert')!
    expect(upsert[1][0]).toEqual([
      expect.objectContaining({ person_id: 'student-1', school_id: 'school-1', row_key: 'student_push', push_on: false }),
      expect.objectContaining({ person_id: 'student-1', school_id: 'school-1', row_key: 'lesson_reminders', email_on: true }),
    ])
    expect((await studentSettingsRouter.request('/students/me/notification-settings', json({ push: 'yes' }))).status).toBe(400)
  })

  it('keeps the switches and the bell away from tutors', async () => {
    mocks.account.role = 'tutor'
    expect((await studentSettingsRouter.request('/students/me/notification-settings')).status).toBe(403)
    expect((await studentSettingsRouter.request('/students/me/notifications')).status).toBe(403)
    expect(mocks.from).not.toHaveBeenCalled()
  })

  it('lists only the student own notifications for this account, newest first, with the unread count', async () => {
    const calls: Array<[string, unknown[]]> = []
    mocks.from.mockImplementation(() => recordingQuery({ data: [{ id: 'n1', type: 'class_cancelled', title: 'Lesson cancelled', body: 'Mon', is_read: false, created_at: '2026-12-01T10:00:00Z' }], count: 2, error: null }, calls))
    const response = await studentSettingsRouter.request('/students/me/notifications')
    expect(response.status).toBe(200)
    expect((await response.json() as any).data).toEqual({ items: [expect.objectContaining({ id: 'n1', title: 'Lesson cancelled' })], unread_count: 2 })
    expect(calls).toContainEqual(['eq', ['user_id', 'student-1']])
    expect(calls).toContainEqual(['eq', ['school_id', 'school-1']])
    expect(calls).toContainEqual(['order', ['created_at', { ascending: false }]])
  })

  it('marks only the student own unread notifications as read', async () => {
    const calls: Array<[string, unknown[]]> = []
    mocks.from.mockReturnValue(recordingQuery({ error: null }, calls))
    const response = await studentSettingsRouter.request('/students/me/notifications/read', { method: 'POST' })
    expect(response.status).toBe(200)
    expect(calls).toContainEqual(['update', [{ is_read: true }]])
    expect(calls).toContainEqual(['eq', ['user_id', 'student-1']])
    expect(calls).toContainEqual(['eq', ['school_id', 'school-1']])
  })
})
