import { beforeEach, describe, expect, it, vi } from 'vitest'
import { emptyRecordingFilters, fetchRecordings } from './recordings-api'

const { apiRequestMock } = vi.hoisted(() => ({
  apiRequestMock: vi.fn(),
}))

vi.mock('@/config/api', () => ({
  getApiUrl: () => 'https://api.example.test',
}))

vi.mock('@/lib/api-request', () => ({
  apiRequest: apiRequestMock,
}))

describe('fetchRecordings', () => {
  beforeEach(() => {
    apiRequestMock.mockReset()
    apiRequestMock.mockResolvedValue({ data: { items: [], page: 1, page_size: 20, total: 0, viewer: { can_delete: false, can_filter_tutor: false } } })
  })

  it('requests /recordings without a trailing slash when no filters are active', async () => {
    await fetchRecordings(emptyRecordingFilters)
    expect(apiRequestMock).toHaveBeenCalledWith(
      'https://api.example.test/recordings',
      "We couldn't load recordings.",
      undefined,
    )
  })

  it('appends query parameters directly onto /recordings', async () => {
    await fetchRecordings({ ...emptyRecordingFilters, sort: 'oldest', page: 2 })
    expect(apiRequestMock).toHaveBeenCalledWith(
      'https://api.example.test/recordings?sort=oldest&page=2',
      "We couldn't load recordings.",
      undefined,
    )
  })
})
