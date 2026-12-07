import { beforeEach, describe, expect, it, vi } from 'vitest'
import { createOAuthContext } from '@/lib/auth/oauth-context'

const mocks = vi.hoisted(() => ({ cookie: '' }))

vi.mock('next/headers', () => ({ cookies: async () => ({ get: () => ({ value: mocks.cookie }) }) }))
vi.mock('@/lib/supabase/server', () => ({
  createClient: async () => ({ auth: {
    getUser: async () => ({ data: { user: { id: 'u' } } }),
    getSession: async () => ({ data: { session: { access_token: 'tok' } } }),
    refreshSession: async () => ({ data: { session: { access_token: 'tok', user: { app_metadata: { school_id: 's' } } } } }),
  } }),
}))
vi.mock('@/config/api', () => ({ getApiUrl: () => 'https://api.kanvise.test' }))

import { POST } from './route'

describe('Google sign-up completion', () => {
  beforeEach(() => {
    process.env.AUTH_CONTEXT_SECRET = 'a-secure-test-secret-that-is-long-enough'
    mocks.cookie = createOAuthContext({ intent: 'educator' })
  })

  it('sends a new tutor account to onboarding', async () => {
    vi.stubGlobal('fetch', vi.fn(async (url: string) => url.endsWith('/auth/me')
      ? new Response('{}', { status: 404 })
      : new Response(JSON.stringify({ profile: {} }))))

    const response = await POST(new Request('https://kanvise.test/api/auth/oauth-complete', { method: 'POST', body: JSON.stringify({ first_name: 'Ada', last_name: 'Obi' }) }))

    expect(await response.json()).toEqual({ destination: '/onboarding' })
  })
})
