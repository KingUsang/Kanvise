import { beforeEach, describe, expect, it, vi } from 'vitest'

const mocks = vi.hoisted(() => ({ apiRequest: vi.fn() }))
vi.mock('@/lib/api-request', () => ({ apiRequest: mocks.apiRequest, ApiRequestError: class extends Error {} }))
vi.mock('@/config/api', () => ({ getApiUrl: () => 'https://api.example.test' }))

import { fetchCourseOptions } from './students-api'

describe('students api', () => {
  beforeEach(() => vi.clearAllMocks())

  it('offers the account\'s running courses, not its programmes', async () => {
    mocks.apiRequest.mockResolvedValue({ data: [{ id: 'c1', name: 'Algebra 1', subject: 'Mathematics' }] })
    await expect(fetchCourseOptions()).resolves.toEqual([{ id: 'c1', name: 'Algebra 1' }])
    expect(mocks.apiRequest).toHaveBeenCalledWith('https://api.example.test/course-hub/options', "We couldn't load your courses.")
  })

  it('returns an empty list when there are no courses', async () => {
    mocks.apiRequest.mockResolvedValue({})
    await expect(fetchCourseOptions()).resolves.toEqual([])
  })
})
