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
    expect(config).toMatchObject({ persistence: 'localStorage+cookie', person_profiles: 'identified_only', disable_session_recording: false, disable_surveys: true })
    expect(ph.register).toHaveBeenCalledWith({ environment: 'staging', release_sha: 'abc123' })

    a.track('signed_up', { flow: 'independent' })
    expect(ph.capture).toHaveBeenCalledWith('signed_up', { flow: 'independent' })
    a.identifyPerson('user-1', { role: 'tutor', email: 'a@b.test' })
    expect(ph.set_config).toHaveBeenCalledWith({ persistence: 'localStorage+cookie', disable_session_recording: false, disable_surveys: false })
    expect(ph.identify).toHaveBeenCalledWith('user-1', { role: 'tutor', email: 'a@b.test' })
    expect(ph.register).toHaveBeenLastCalledWith({ signed_in: true })
    expect(ph.startSessionRecording).toHaveBeenCalled()
    ph.startSessionRecording.mockClear()
    a.resetPerson()
    expect(ph.reset).toHaveBeenCalled()
    // reset() wipes super properties, so environment must be put back.
    expect(ph.register).toHaveBeenCalledWith({ environment: 'staging', release_sha: 'abc123', signed_in: false })
    expect(ph.set_config).toHaveBeenLastCalledWith({ persistence: 'localStorage+cookie', disable_session_recording: false, disable_surveys: true })
    // Recording is on for everyone, so it carries on after sign-out.
    expect(ph.startSessionRecording).toHaveBeenCalled()
  })

  it('themes the Support widget and opens it once PostHog has loaded it', async () => {
    const a = await load()
    a.startAnalytics({ NEXT_PUBLIC_POSTHOG_KEY: 'phc_x' } as unknown as NodeJS.ProcessEnv)
    expect(ph.init.mock.calls[0][1].conversations.theme).toMatchObject({ primary: '#2e2877', colorScheme: 'light' })
    for (const value of Object.values(a.SUPPORT_WIDGET_THEME)) expect(value).not.toMatch(/[{};<>]/)
    ph.conversations.isAvailable.mockReturnValueOnce(false)
    expect(a.openSupportChat()).toBe(false)
    expect(a.openSupportChat()).toBe(true)
    expect(ph.conversations.open).toHaveBeenCalledTimes(1)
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
