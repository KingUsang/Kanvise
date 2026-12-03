import { beforeEach, describe, expect, it, vi } from 'vitest'

const mocks = vi.hoisted(() => ({
  from: vi.fn(),
  user: { id: 'admin-1', school_id: 'school-1', role: 'admin' },
}))

vi.mock('../lib/supabase', () => ({ supabase: { from: mocks.from } }))
vi.mock('../middleware/auth', () => ({
  jwtVerificationMiddleware: async (_c: any, next: () => Promise<void>) => next(),
  profileResolutionMiddleware: async (c: any, next: () => Promise<void>) => { c.set('user', mocks.user); await next() },
  accountContextMiddleware: async (c: any, next: () => Promise<void>) => {
    c.set('account', { id: 'school-1', membershipId: 'membership-1', role: mocks.user.role === 'student' ? 'learner' : mocks.user.role })
    await next()
  },
}))

import { coursesRouter } from './courses'

function query(result: any) {
  const builder: any = {
    select: () => builder,
    eq: vi.fn(() => builder),
    or: () => builder,
    in: () => builder,
    order: () => builder,
    range: () => builder,
    single: async () => result,
    then: (resolve: (value: any) => void) => Promise.resolve(result).then(resolve),
  }
  return builder
}

describe('course tutor management', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    mocks.user = { id: 'admin-1', school_id: 'school-1', role: 'admin' }
  })

  it('uses the profile UUID when loading courses for a tutor', async () => {
    mocks.user = { id: 'profile-tutor-1', school_id: 'school-1', role: 'tutor', kanvise_user_id: 'KNV-TUT-1' }
    const assignmentQuery = query({ data: [{ course_id: 'course-1' }], error: null })
    mocks.from.mockImplementation((table: string) => {
      if (table === 'tutor_course_assignments') return assignmentQuery
      if (table === 'courses') return query({ data: [{ id: 'course-1', name: 'Chemistry' }], error: null })
      throw new Error(`Unexpected table: ${table}`)
    })

    const response = await coursesRouter.request('/')

    expect(response.status).toBe(200)
    expect(assignmentQuery.eq).toHaveBeenCalledWith('tutor_id', 'profile-tutor-1')
    expect(assignmentQuery.eq).not.toHaveBeenCalledWith('tutor_id', 'KNV-TUT-1')
  })

  it('returns a school-wide assignment overview without per-course queries', async () => {
    mocks.from.mockImplementation((table: string) => {
      if (table === 'courses') return query({ data: [{ id: 'course-1', name: 'Chemistry', is_published: true }], error: null })
      if (table === 'tutor_course_assignments') return query({ data: [{ course_id: 'course-1', tutor_id: 'tutor-1' }], error: null })
      if (table === 'user_profiles') return query({ data: [{ id: 'tutor-1', first_name: 'Ada', last_name: 'Okafor', role: 'tutor' }], error: null })
      throw new Error(`Unexpected table: ${table}`)
    })

    const response = await coursesRouter.request('/assignment-overview')
    const body = await response.json() as any

    expect(response.status).toBe(200)
    expect(body.data[0].tutors).toEqual([expect.objectContaining({ id: 'tutor-1' })])
    expect(mocks.from).toHaveBeenCalledTimes(3)
  })

  it('rejects assignment when the course is outside the admin school', async () => {
    mocks.from.mockImplementation((table: string) => {
      if (table === 'courses') return query({ data: null, error: { code: 'PGRST116' } })
      throw new Error(`Unexpected table: ${table}`)
    })

    const response = await coursesRouter.request('/course-other/tutors', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ tutor_id: 'KNV-TUT-1' }),
    })

    expect(response.status).toBe(404)
    expect(await response.json()).toMatchObject({ code: 'COURSE_NOT_FOUND' })
    expect(mocks.from).toHaveBeenCalledTimes(1)
  })
})

describe('product courses keep their tutors on the course page', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    mocks.user = { id: 'admin-1', school_id: 'school-1', role: 'admin' }
  })

  it('refuses to assign a tutor to a product course here', async () => {
    const writes = vi.fn()
    mocks.from.mockImplementation((table: string) => {
      const b = query({ data: { id: 'course-1', kind: 'course' }, error: null })
      b.insert = writes
      if (table !== 'courses') throw new Error(`Unexpected table: ${table}`)
      return b
    })
    const response = await coursesRouter.request('/course-1/tutors', {
      method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ tutor_id: 'tutor-1' }),
    })
    expect(response.status).toBe(409)
    expect(await response.json()).toMatchObject({ code: 'USE_COURSE_PAGE' })
    expect(writes).not.toHaveBeenCalled()
  })

  it('refuses to remove a tutor from a product course here', async () => {
    const writes = vi.fn()
    mocks.from.mockImplementation(() => {
      const b = query({ data: { is_published: false, kind: 'course' }, error: null })
      b.delete = writes
      return b
    })
    const response = await coursesRouter.request('/course-1/tutors/tutor-1', { method: 'DELETE' })
    expect(response.status).toBe(409)
    expect(await response.json()).toMatchObject({ code: 'USE_COURSE_PAGE' })
    expect(writes).not.toHaveBeenCalled()
  })
})
