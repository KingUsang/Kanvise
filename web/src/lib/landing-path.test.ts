import { afterEach, describe, expect, it, vi } from 'vitest'
import { signInLandingPath } from './landing-path'

const base = { destination: '/dashboard', role: 'admin', accessToken: 'token', apiUrl: 'https://api.kanvise.test' }
const api = (needsOnboarding: boolean) => {
  const fetchMock = vi.fn(async () => new Response(JSON.stringify({ data: { needs_onboarding: needsOnboarding } })))
  vi.stubGlobal('fetch', fetchMock)
  return fetchMock
}

describe('signInLandingPath', () => {
  afterEach(() => vi.unstubAllGlobals())

  it('brings an owner who never answered back to the questions', async () => {
    api(true)
    expect(await signInLandingPath(base)).toBe('/onboarding')
  })

  it('opens the dashboard once the questions are answered', async () => {
    api(false)
    expect(await signInLandingPath(base)).toBe('/dashboard')
  })

  it('keeps the link the person came from, and does not ask about tutors', async () => {
    const fetchMock = api(true)
    expect(await signInLandingPath({ ...base, destination: '/dashboard/lessons', redirect: '/dashboard/lessons' })).toBe('/dashboard/lessons')
    expect(await signInLandingPath({ ...base, role: 'tutor' })).toBe('/dashboard')
    expect(fetchMock).not.toHaveBeenCalled()
  })

  it('never blocks sign-in when the API cannot be reached', async () => {
    vi.stubGlobal('fetch', vi.fn().mockRejectedValue(new Error('offline')))
    expect(await signInLandingPath(base)).toBe('/dashboard')
  })
})
