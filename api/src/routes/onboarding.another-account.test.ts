import { beforeEach, describe, expect, it, vi } from 'vitest'

const mocks = vi.hoisted(() => ({
  rpc: vi.fn(),
  user: { id: 'person-1', first_name: 'Ada', last_name: 'Obi' } as any,
  account: { id: 'account-1', membershipId: 'm-1', role: 'admin', membershipRole: 'admin' } as any,
}))

vi.mock('../lib/supabase', () => ({ supabase: { rpc: mocks.rpc, from: vi.fn() } }))
vi.mock('../middleware/auth', () => ({
  jwtVerificationMiddleware: async (_c: any, next: () => Promise<void>) => next(),
  profileResolutionMiddleware: async (c: any, next: () => Promise<void>) => { c.set('user', mocks.user); await next() },
  accountContextMiddleware: async (c: any, next: () => Promise<void>) => { c.set('account', mocks.account); await next() },
}))

import { onboardingRouter } from './onboarding'

const post = (body: unknown) => onboardingRouter.request('/another-account', {
  method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body),
})

describe('Create another account (ONB-12)', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    vi.spyOn(console, 'error').mockImplementation(() => {})
    mocks.account = { id: 'account-1', membershipId: 'm-1', role: 'admin', membershipRole: 'admin' }
    mocks.rpc.mockResolvedValue({ data: { school: { id: 'school-2', name: 'Ada Obi' } }, error: null })
  })

  it('creates an independent account named after the person from "On my own"', async () => {
    const response = await post({ teaching_mode: 'solo', audience: 'adults', class_format: 'both', subjects: ['Physics'], has_students: true })
    expect(response.status).toBe(201)
    expect(await response.json()).toEqual({ data: { school: { id: 'school-2', name: 'Ada Obi' } } })
    expect(mocks.rpc).toHaveBeenCalledWith('create_additional_account', expect.objectContaining({
      p_person_id: 'person-1', p_name: 'Ada Obi', p_account_type: 'independent', p_slug: 'ada-obi',
      p_answers: expect.objectContaining({ teaching_mode: 'solo', audience: 'adults', subjects: ['Physics'], has_students: true }),
    }))
  })

  it('creates an agency named from ONB-07 for "With a team" and needs that name', async () => {
    const missing = await post({ teaching_mode: 'team' })
    expect(missing.status).toBe(400)
    expect((await missing.json() as any).code).toBe('INVALID_AGENCY_NAME')
    expect(mocks.rpc).not.toHaveBeenCalled()
    const ok = await post({ teaching_mode: 'team', agency_name: 'Science Students Academy' })
    expect(ok.status).toBe(201)
    expect(mocks.rpc).toHaveBeenCalledWith('create_additional_account', expect.objectContaining({ p_name: 'Science Students Academy', p_account_type: 'centre' }))
  })

  it('applies the ONB-09 defaults for Skip setup', async () => {
    const response = await post({ use_defaults: true })
    expect(response.status).toBe(201)
    expect(mocks.rpc).toHaveBeenCalledWith('create_additional_account', expect.objectContaining({
      p_account_type: 'independent', p_answers: expect.objectContaining({ teaching_mode: 'solo', used_defaults: true }),
    }))
  })

  it('tries the next slug when the first is taken', async () => {
    mocks.rpc.mockResolvedValueOnce({ data: null, error: { code: '23505' } })
    const response = await post({ teaching_mode: 'solo' })
    expect(response.status).toBe(201)
    expect(mocks.rpc).toHaveBeenCalledTimes(2)
    expect(mocks.rpc.mock.calls[1][1].p_slug).toBe('ada-obi-2')
  })

  it('does not let a student create an account', async () => {
    mocks.account = { id: 'account-1', membershipId: 'm-1', role: 'learner', membershipRole: 'learner' }
    expect((await post({ teaching_mode: 'solo' })).status).toBe(403)
    expect(mocks.rpc).not.toHaveBeenCalled()
  })

  it('answers 503 and creates nothing the caller can see when the database fails', async () => {
    mocks.rpc.mockResolvedValue({ data: null, error: { code: 'XX000' } })
    const response = await post({ teaching_mode: 'solo' })
    expect(response.status).toBe(503)
    expect((await response.json() as any).code).toBe('ACCOUNT_CREATE_UNAVAILABLE')
  })
})
