import { beforeEach, describe, expect, it, vi } from 'vitest'

const ph = vi.hoisted(() => ({
  init: vi.fn(), register: vi.fn(), capture: vi.fn(), identify: vi.fn(), reset: vi.fn(), set_config: vi.fn(),
  setIdentity: vi.fn(), clearIdentity: vi.fn(), startSessionRecording: vi.fn(), stopSessionRecording: vi.fn(),
  conversations: { isAvailable: vi.fn(() => true), open: vi.fn(), hide: vi.fn() },
}))
vi.mock('posthog-js', () => ({ default: ph }))

async function load() {
  vi.resetModules()
  return import('./posthog-client')
}

describe('product analytics client', () => {
  beforeEach(() => {
    Object.values(ph).forEach((fn) => typeof fn === 'function' && fn.mockClear())
    Object.values(ph.conversations).forEach((fn) => fn.mockClear())
    window.localStorage.clear()
  })

  it('does nothing without a project key', async () => {
    const a = await load()
    a.startAnalytics({ NODE_ENV: 'test' } as NodeJS.ProcessEnv)
    a.track('signed_up', { flow: 'student' })
    a.identifyPerson('u1')
    a.resetPerson()
    expect(ph.init).not.toHaveBeenCalled()
    expect(ph.capture).not.toHaveBeenCalled()
    expect(ph.identify).not.toHaveBeenCalled()
    expect(ph.reset).not.toHaveBeenCalled()
  })

  it('starts privately, tags the environment, and identifies by id with role and email', async () => {
    const a = await load()
    a.startAnalytics({ NEXT_PUBLIC_POSTHOG_KEY: 'phc_x', NEXT_PUBLIC_POSTHOG_ENVIRONMENT: 'staging', NEXT_PUBLIC_SENTRY_RELEASE: 'abc123' } as unknown as NodeJS.ProcessEnv)
    a.startAnalytics({ NEXT_PUBLIC_POSTHOG_KEY: 'phc_x' } as unknown as NodeJS.ProcessEnv)
    expect(ph.init).toHaveBeenCalledTimes(1)
    const config = ph.init.mock.calls[0][1]
    expect(config).toMatchObject({ api_host: '/ingest', autocapture: false, capture_exceptions: false })
    expect(config.session_recording).toMatchObject({ maskAllInputs: true, recordBody: false, recordHeaders: false })
    expect(ph.register).toHaveBeenCalledWith({ environment: 'staging', release_sha: 'abc123' })

    a.track('signed_up', { flow: 'independent' })
    expect(ph.capture).toHaveBeenCalledWith('signed_up', { flow: 'independent' })
    a.identifyPerson('user-1', { role: 'tutor', email: 'a@b.test' })
    expect(ph.identify).toHaveBeenCalledWith('user-1', { role: 'tutor', email: 'a@b.test' })
    a.resetPerson()
    expect(ph.reset).toHaveBeenCalled()
  })

  it('keeps the Support widget off until analytics is allowed, then opens it', async () => {
    const env = { NEXT_PUBLIC_POSTHOG_KEY: 'phc_x' } as unknown as NodeJS.ProcessEnv
    const a = await load()
    a.startAnalytics(env)
    expect(ph.init.mock.calls[0][1]).toMatchObject({ disable_conversations: true })
    expect(a.openSupportChat()).toBe(false)
    expect(ph.conversations.open).not.toHaveBeenCalled()

    window.localStorage.setItem('kanvise-analytics-consent', 'granted')
    expect(a.openSupportChat()).toBe(true)
    expect(ph.conversations.open).toHaveBeenCalledTimes(1)
  })

  it('starts the widget for a returning visitor who already allowed analytics', async () => {
    window.localStorage.setItem('kanvise-analytics-consent', 'granted')
    const a = await load()
    a.startAnalytics({ NEXT_PUBLIC_POSTHOG_KEY: 'phc_x' } as unknown as NodeJS.ProcessEnv)
    expect(ph.init.mock.calls[0][1]).toMatchObject({ disable_conversations: false })
  })

  it('passes the server-signed identity to PostHog and clears it on sign-out', async () => {
    const a = await load()
    a.startAnalytics({ NEXT_PUBLIC_POSTHOG_KEY: 'phc_x' } as unknown as NodeJS.ProcessEnv)
    a.setSupportIdentity('user-1', 'abc')
    expect(ph.setIdentity).toHaveBeenCalledWith('user-1', 'abc')
    a.resetPerson()
    expect(ph.clearIdentity).toHaveBeenCalled()
  })
})
