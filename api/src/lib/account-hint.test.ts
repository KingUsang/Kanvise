import { beforeEach, describe, expect, it, vi } from 'vitest'

const mocks = vi.hoisted(() => ({ getUserById: vi.fn(), updateUserById: vi.fn() }))
vi.mock('./supabase', () => ({ supabase: { auth: { admin: { getUserById: mocks.getUserById, updateUserById: mocks.updateUserById } } } }))

import { syncSignInHint } from './account-hint'

const user = (app_metadata: Record<string, unknown>) => ({ data: { user: { app_metadata } }, error: null })

describe('syncSignInHint', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    vi.spyOn(console, 'error').mockImplementation(() => {})
    mocks.updateUserById.mockResolvedValue({ error: null })
  })

  it('sets the earliest remaining account and keeps every other app_metadata key', async () => {
    mocks.getUserById.mockResolvedValue(user({ school_id: 'a', role: 'tutor', kanvise_role: 'tutor', profile_id: 'p1' }))

    await expect(syncSignInHint('test', 'auth-1', 'b')).resolves.toBe(true)

    expect(mocks.updateUserById).toHaveBeenCalledWith('auth-1', { app_metadata: { school_id: 'b', role: 'tutor', kanvise_role: 'tutor', profile_id: 'p1' } })
  })

  it('clears the hint when no account remains', async () => {
    mocks.getUserById.mockResolvedValue(user({ school_id: 'a', role: 'admin' }))

    await syncSignInHint('test', 'auth-1', null)

    expect(mocks.updateUserById).toHaveBeenCalledWith('auth-1', { app_metadata: { school_id: null, role: 'admin' } })
  })

  it('only fills an empty hint when asked to', async () => {
    mocks.getUserById.mockResolvedValue(user({ school_id: 'a' }))
    await syncSignInHint('test', 'auth-1', 'b', { onlyIfEmpty: true })
    expect(mocks.updateUserById).not.toHaveBeenCalled()

    mocks.getUserById.mockResolvedValue(user({}))
    await syncSignInHint('test', 'auth-1', 'b', { onlyIfEmpty: true })
    expect(mocks.updateUserById).toHaveBeenCalledWith('auth-1', { app_metadata: { school_id: 'b' } })
  })

  it('writes nothing when the hint is already right', async () => {
    mocks.getUserById.mockResolvedValue(user({ school_id: 'b' }))
    await expect(syncSignInHint('test', 'auth-1', 'b')).resolves.toBe(true)
    expect(mocks.updateUserById).not.toHaveBeenCalled()
  })

  it('does nothing for a person with no sign-in', async () => {
    await expect(syncSignInHint('test', null, 'b')).resolves.toBe(true)
    expect(mocks.getUserById).not.toHaveBeenCalled()
  })

  it('reports failure without throwing when the user cannot be read or written', async () => {
    mocks.getUserById.mockResolvedValue({ data: { user: null }, error: { message: 'missing' } })
    await expect(syncSignInHint('test', 'auth-1', 'b')).resolves.toBe(false)
    expect(mocks.updateUserById).not.toHaveBeenCalled()

    mocks.getUserById.mockResolvedValue(user({}))
    mocks.updateUserById.mockResolvedValue({ error: { message: 'down' } })
    await expect(syncSignInHint('test', 'auth-1', 'b')).resolves.toBe(false)

    mocks.getUserById.mockRejectedValue(new Error('network'))
    await expect(syncSignInHint('test', 'auth-1', 'b')).resolves.toBe(false)
  })
})
