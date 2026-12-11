import { beforeEach, describe, expect, it, vi } from 'vitest'

const sentry = vi.hoisted(() => ({ captureException: vi.fn(), captureMessage: vi.fn(), addBreadcrumb: vi.fn() }))
vi.mock('@sentry/nextjs', () => sentry)

import { authenticatedFetch, isNetworkFailure, resetNetworkFailureReports } from './authenticated-fetch'
import { clearActiveAccountId } from './account-preference'
import { shouldRetryQuery } from '@/components/providers/query-provider'
import { ApiRequestError } from './api-request'

const supabase = { auth: { refreshSession: vi.fn() } } as unknown as Parameters<typeof authenticatedFetch>[0]

async function failOnce(path: string, error: unknown = new TypeError('Failed to fetch')) {
  vi.spyOn(globalThis, 'fetch').mockRejectedValueOnce(error)
  return authenticatedFetch(supabase, `https://api.example.test${path}`, 'token').catch((caught: unknown) => caught)
}

describe('authenticatedFetch network failures', () => {
  beforeEach(() => {
    vi.restoreAllMocks()
    sentry.captureException.mockReset()
    sentry.addBreadcrumb.mockReset()
    clearActiveAccountId()
    resetNetworkFailureReports()
  })

  it('reports a dropped connection once as a warning and still throws it', async () => {
    const caught = await failOnce('/dashboard/overview')

    expect(caught).toBeInstanceOf(TypeError)
    expect(isNetworkFailure(caught)).toBe(true)
    expect(sentry.captureException).toHaveBeenCalledOnce()
    expect(sentry.captureException).toHaveBeenCalledWith(caught, expect.objectContaining({
      level: 'warning',
      fingerprint: ['api-network-failure'],
      tags: expect.objectContaining({ api_path: '/dashboard/overview', failure_type: 'network' }),
    }))
  })

  it('sends one report for a burst of failures and keeps the rest as breadcrumbs', async () => {
    await failOnce('/dashboard/overview')
    await failOnce('/homework')
    await failOnce('/course-hub')

    expect(sentry.captureException).toHaveBeenCalledOnce()
    expect(sentry.addBreadcrumb).toHaveBeenCalledTimes(3)
  })

  it('reports again once a minute has passed', async () => {
    const now = vi.spyOn(Date, 'now').mockReturnValue(1_000_000)
    await failOnce('/dashboard/overview')
    now.mockReturnValue(1_000_000 + 61_000)
    await failOnce('/dashboard/overview')

    expect(sentry.captureException).toHaveBeenCalledTimes(2)
  })

  it('does not report a request that was cancelled', async () => {
    await failOnce('/dashboard/overview', new DOMException('The user aborted a request.', 'AbortError'))

    expect(sentry.captureException).not.toHaveBeenCalled()
    expect(sentry.addBreadcrumb).toHaveBeenCalledOnce()
  })

  it('does not report while the browser says it is offline', async () => {
    vi.spyOn(navigator, 'onLine', 'get').mockReturnValue(false)
    await failOnce('/dashboard/overview')

    expect(sentry.captureException).not.toHaveBeenCalled()
  })

  it('does not report while the tab is hidden', async () => {
    vi.spyOn(document, 'visibilityState', 'get').mockReturnValue('hidden')
    await failOnce('/dashboard/overview')

    expect(sentry.captureException).not.toHaveBeenCalled()
  })

  it('does not mark an error that came with a response', async () => {
    vi.spyOn(globalThis, 'fetch').mockResolvedValueOnce(new Response(null, { status: 500 }))
    const response = await authenticatedFetch(supabase, 'https://api.example.test/homework', 'token')

    expect(response.status).toBe(500)
    expect(sentry.captureException).not.toHaveBeenCalled()
  })
})

describe('shouldRetryQuery', () => {
  it('tries a dropped connection three more times', async () => {
    const caught = await failOnce('/dashboard/overview')

    expect(shouldRetryQuery(0, caught)).toBe(true)
    expect(shouldRetryQuery(2, caught)).toBe(true)
    expect(shouldRetryQuery(3, caught)).toBe(false)
  })

  it('treats an apiRequest failure with no response as a dropped connection', () => {
    const error = new ApiRequestError(0, 'Could not load.')

    expect(shouldRetryQuery(2, error)).toBe(true)
    expect(shouldRetryQuery(3, error)).toBe(false)
  })

  it('keeps one retry for server errors and other failures', () => {
    expect(shouldRetryQuery(0, new ApiRequestError(500, 'Could not load.'))).toBe(true)
    expect(shouldRetryQuery(1, new ApiRequestError(500, 'Could not load.'))).toBe(false)
    expect(shouldRetryQuery(1, new TypeError('x is undefined'))).toBe(false)
  })
})
