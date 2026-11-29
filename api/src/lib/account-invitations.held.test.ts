import { beforeEach, describe, expect, it, vi } from 'vitest'

const mocks = vi.hoisted(() => ({ rpc: vi.fn() }))
vi.mock('./supabase', () => ({ supabase: { rpc: mocks.rpc } }))

import { holdStudentInvitation, isHeldInvitation } from './account-invitations'

describe('held student invitations (invitations switched off)', () => {
  beforeEach(() => {
    mocks.rpc.mockReset()
    mocks.rpc.mockResolvedValue({ data: { invitation_id: 'inv-1', tutor_invite_id: null }, error: null })
  })

  it('writes one student invitation marked not_sent, with a link nobody receives', async () => {
    const result = await holdStudentInvitation({
      schoolId: 's-1', invitedBy: 'a-1', email: ' Wendy@Example.test ', studentProfileId: 'p-1',
      metadata: { first_name: 'Wendy', last_name: 'Typed' },
    })
    expect(result).toBeUndefined()
    expect(mocks.rpc).toHaveBeenCalledTimes(1)
    const [name, args] = mocks.rpc.mock.calls[0]
    expect(name).toBe('issue_account_invitation')
    expect(args).toMatchObject({ p_school_id: 's-1', p_role: 'student', p_email: 'wendy@example.test', p_student_profile_id: 'p-1' })
    expect(args.p_metadata).toEqual({ first_name: 'Wendy', last_name: 'Typed', not_sent: true })
    expect(args.p_token_hash).toMatch(/^[a-f0-9]{64}$/)
  })

  it('does not let typed metadata switch the marker off', async () => {
    await holdStudentInvitation({ schoolId: 's-1', invitedBy: 'a-1', email: 'w@example.test', studentProfileId: 'p-1', metadata: { not_sent: false } })
    expect(mocks.rpc.mock.calls[0][1].p_metadata.not_sent).toBe(true)
  })

  it('uses a different link every time, so none can be guessed from another', async () => {
    const input = { schoolId: 's-1', invitedBy: 'a-1', email: 'w@example.test', studentProfileId: 'p-1' }
    await holdStudentInvitation(input)
    await holdStudentInvitation(input)
    expect(mocks.rpc.mock.calls[0][1].p_token_hash).not.toBe(mocks.rpc.mock.calls[1][1].p_token_hash)
  })

  it('reports the database failure to the caller', async () => {
    mocks.rpc.mockResolvedValue({ data: null, error: new Error('down') })
    await expect(holdStudentInvitation({ schoolId: 's-1', invitedBy: 'a-1', email: 'w@example.test', studentProfileId: 'p-1' })).rejects.toThrow('down')
  })

  it('tells a held record from a sent one by its metadata', () => {
    expect(isHeldInvitation({ metadata: { not_sent: true } })).toBe(true)
    expect(isHeldInvitation({ metadata: { not_sent: false } })).toBe(false)
    expect(isHeldInvitation({ metadata: { first_name: 'Wendy' } })).toBe(false)
    expect(isHeldInvitation({ metadata: null })).toBe(false)
    expect(isHeldInvitation({})).toBe(false)
  })
})
