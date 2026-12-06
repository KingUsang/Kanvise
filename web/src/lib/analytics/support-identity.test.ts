import { beforeEach, describe, expect, it, vi } from 'vitest'

const mocks = vi.hoisted(() => ({ fetch: vi.fn(), set: vi.fn() }))
vi.mock('@/lib/authenticated-fetch', () => ({ authenticatedApiFetch: mocks.fetch }))
vi.mock('@/config/api', () => ({ getApiUrl: () => 'https://api.test' }))
vi.mock('./posthog-client', () => ({ setSupportIdentity: mocks.set }))

import { syncSupportIdentity } from './support-identity'

describe('syncSupportIdentity', () => {
  beforeEach(() => {
    mocks.fetch.mockReset()
    mocks.set.mockReset()
    window.localStorage.clear()
  })

  it('does not call the API without analytics consent', async () => {
    await syncSupportIdentity()
    expect(mocks.fetch).not.toHaveBeenCalled()
  })

  it('hands the signed id to PostHog once allowed', async () => {
    window.localStorage.setItem('kanvise-analytics-consent', 'granted')
    mocks.fetch.mockResolvedValue(new Response(JSON.stringify({ distinct_id: 'u1', hash: 'h1' })))
    await syncSupportIdentity()
    expect(mocks.fetch).toHaveBeenCalledWith('https://api.test/support/identity', { cache: 'no-store' })
    expect(mocks.set).toHaveBeenCalledWith('u1', 'h1')
  })

  it('stays anonymous when the API has no secret or fails', async () => {
    window.localStorage.setItem('kanvise-analytics-consent', 'granted')
    mocks.fetch.mockResolvedValueOnce(new Response('{}', { status: 503 }))
    await syncSupportIdentity()
    mocks.fetch.mockRejectedValueOnce(new Error('offline'))
    await syncSupportIdentity()
    expect(mocks.set).not.toHaveBeenCalled()
  })
})
