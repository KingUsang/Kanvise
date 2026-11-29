import { beforeEach, describe, expect, it, vi } from 'vitest'

const mocks = vi.hoisted(() => ({ from: vi.fn() }))

vi.mock('../lib/supabase', () => ({ supabase: { from: mocks.from } }))
vi.mock('../storage/r2', () => ({ publicFileUrl: (key: string) => `https://media.test/${key}` }))

import { publicRouter } from './public'

function query(result: unknown) {
  const chain: any = {
    select: vi.fn(() => chain),
    eq: vi.fn(() => chain),
    is: vi.fn(() => chain),
    in: vi.fn(() => chain),
    single: async () => result,
    maybeSingle: async () => result,
    then: (resolve: (value: unknown) => unknown, reject?: (reason: unknown) => unknown) => Promise.resolve(result).then(resolve, reject),
  }
  return chain
}

describe('public tutoring-account people projections', () => {
  beforeEach(() => vi.clearAllMocks())

  it('does not present inactive Tutors as current public instructors', async () => {
    let profileQuery: any
    mocks.from.mockImplementation((table: string) => {
      if (table === 'schools') return query({ data: { id: 'school-1', name: 'Bright Future', slug: 'bright-future', is_active: true }, error: null })
      if (table === 'programmes' || table === 'courses') return query({ data: [], error: null })
      if (table === 'user_profiles') return (profileQuery = query({ data: [{ id: 'tutor-active', first_name: 'Ada', last_name: 'Okafor', bio: null, role: 'tutor' }], error: null }))
      throw new Error(`Unexpected table: ${table}`)
    })

    const response = await publicRouter.request('/schools/bright-future')

    expect(response.status).toBe(200)
    expect((await response.json()).data.tutors).toEqual([{ id: 'tutor-active', first_name: 'Ada', last_name: 'Okafor', bio: null, role: 'tutor' }])
    expect(profileQuery.eq).toHaveBeenCalledWith('is_active', true)
  })

  it('serializes a reviewed public Subject projection without the tenant id (DEV-PUB-013)', async () => {
    mocks.from.mockImplementation((table: string) => {
      if (table === 'courses') return query({ data: { id: 'c1', name: 'Maths', slug: 'maths', description: null, price: 0, school_id: 'school-1' }, error: null })
      if (table === 'schools') return query({ data: { id: 'school-1', name: 'Bright', slug: 'bright' }, error: null })
      throw new Error(`Unexpected table: ${table}`)
    })
    const response = await publicRouter.request('/courses/maths')
    expect(response.status).toBe(200)
    const body = await response.json()
    expect(body.data.course).toEqual({ id: 'c1', name: 'Maths', slug: 'maths', description: null, price: 0 })
    expect(body.data.course).not.toHaveProperty('school_id')
  })

  it('never serves a product course on the public pages', async () => {
    const queries: any[] = []
    mocks.from.mockImplementation((table: string) => {
      if (table === 'schools') return query({ data: { id: 'school-1', name: 'Bright', slug: 'bright', is_active: true }, error: null })
      if (table === 'courses') { const q = query({ data: [{ id: 'c1', name: 'Maths', slug: 'maths', description: null, price: 0, school_id: 'school-1' }], error: null }); queries.push(q); return q }
      return query({ data: [], error: null })
    })
    await publicRouter.request('/schools/bright')
    await publicRouter.request('/courses/maths')
    expect(queries.length).toBeGreaterThanOrEqual(2)
    for (const q of queries) expect(q.eq).toHaveBeenCalledWith('kind', 'subject')
  })
})
