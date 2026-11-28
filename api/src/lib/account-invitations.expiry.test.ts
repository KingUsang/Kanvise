import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

const mocks = vi.hoisted(() => ({ rpc: vi.fn() }))
vi.mock('./supabase', () => ({ supabase: { rpc: mocks.rpc } }))

import { INVITATION_TTL_MS, createAccountInvitation } from './account-invitations'

const SEVEN_DAYS_MS = 7 * 24 * 60 * 60 * 1000
const NOW = new Date('2026-12-01T09:00:00.000Z')

describe('invitation expiry (06 STU-08, D-12)', () => {
  beforeEach(() => {
    vi.useFakeTimers()
    vi.setSystemTime(NOW)
    mocks.rpc.mockReset()
    mocks.rpc.mockResolvedValue({ data: { invitation_id: 'inv-1', tutor_invite_id: null }, error: null })
  })
  afterEach(() => vi.useRealTimers())

  it('keeps the shared invitation lifetime at 7 days', () => {
    expect(INVITATION_TTL_MS).toBe(SEVEN_DAYS_MS)
  })

  it.each(['student', 'tutor'] as const)('sends a %s invitation that expires in exactly 7 days', async (role) => {
    const result = await createAccountInvitation({ schoolId: 's-1', invitedBy: 'a-1', role, email: ' Ada@Example.test ' })

    const args = mocks.rpc.mock.calls[0][1]
    expect(mocks.rpc.mock.calls[0][0]).toBe('issue_account_invitation')
    expect(args.p_role).toBe(role)
    expect(new Date(args.p_expires_at).getTime()).toBe(NOW.getTime() + SEVEN_DAYS_MS)
    expect(result.expiresAt).toBe('2026-12-08T09:00:00.000Z')
  })
})
