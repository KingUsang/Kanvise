import { afterEach, describe, expect, it, vi } from 'vitest'

const ph = vi.hoisted(() => ({ capture: vi.fn(), shutdown: vi.fn(async () => undefined), on: vi.fn() }))
vi.mock('posthog-node', () => ({ PostHog: vi.fn(function () { return ph }) }))
vi.mock('./supabase', () => ({ supabase: {} }))

import { deleteAnalyticsPerson, eventUuid, resetAnalyticsForTests, trackServerEvent } from './analytics'

describe('server analytics', () => {
  afterEach(() => {
    delete process.env.POSTHOG_KEY
    ph.capture.mockClear()
    resetAnalyticsForTests()
  })

  it('does nothing without a key', () => {
    trackServerEvent('lesson_started', 'u1', { account_id: 'a', course_id: null, lesson_id: 'l', role: 'tutor' })
    expect(ph.capture).not.toHaveBeenCalled()
  })

  it('sends shared properties and an idempotent uuid', () => {
    process.env.POSTHOG_KEY = 'phc_x'
    process.env.POSTHOG_ENVIRONMENT = 'staging'
    trackServerEvent('lesson_started', 'u1', { account_id: 'a', course_id: null, lesson_id: 'l', role: 'tutor' }, { uuid: eventUuid('lesson_started', 'l') })
    const call = ph.capture.mock.calls[0][0]
    expect(call.distinctId).toBe('u1')
    expect(call.properties).toMatchObject({ environment: 'staging', platform: 'api', lesson_id: 'l' })
    expect(call.uuid).toMatch(/^[0-9a-f]{8}-[0-9a-f]{4}-5[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/)
    expect(eventUuid('lesson_started', 'l')).toBe(call.uuid)
    expect(eventUuid('lesson_ended', 'l')).not.toBe(call.uuid)
  })

  it('counts anonymous events without creating a person', () => {
    process.env.POSTHOG_KEY = 'phc_x'
    trackServerEvent('invitation_declined', 'anon:invitation:i1', { account_id: 'a', invitation_type: 'tutor' })
    expect(ph.capture.mock.calls[0][0].properties.$process_person_profile).toBe(false)
  })

  it('person deletion reports skipped, ok and failed', async () => {
    expect(await deleteAnalyticsPerson('u1', {} as NodeJS.ProcessEnv)).toBe('skipped')
    const env = { POSTHOG_PERSONAL_API_KEY: 'k', POSTHOG_PROJECT_ID: '1' } as unknown as NodeJS.ProcessEnv
    const ok = vi.fn(async () => ({ ok: true }) as Response)
    expect(await deleteAnalyticsPerson('u1', env, ok as unknown as typeof fetch)).toBe('ok')
    expect(JSON.parse((ok.mock.calls[0] as any)[1].body)).toEqual({ distinct_ids: ['u1'], delete_events: true, delete_recordings: true })
    const bad = vi.fn(async () => ({ ok: false }) as Response)
    expect(await deleteAnalyticsPerson('u1', env, bad as unknown as typeof fetch)).toBe('failed')
    const boom = vi.fn(async () => { throw new Error('x') })
    expect(await deleteAnalyticsPerson('u1', env, boom as unknown as typeof fetch)).toBe('failed')
  })
})
