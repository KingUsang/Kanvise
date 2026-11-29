import { renderHook } from '@testing-library/react'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { accountAppRedirect, useAccountAppGuard } from './use-account-app-guard'
import { clearActiveAccountId, getActiveAccountApp, getActiveAccountId } from '@/lib/account-preference'

const mocks = vi.hoisted(() => ({ assign: vi.fn() }))
const accountId = '11111111-1111-4111-8111-111111111111'

beforeEach(() => {
  vi.restoreAllMocks()
  vi.clearAllMocks()
  clearActiveAccountId()
  vi.spyOn(window, 'location', 'get').mockReturnValue({ ...window.location, assign: mocks.assign } as unknown as Location)
})

describe('accountAppRedirect', () => {
  it('sends a student account to the student app and a staff account to /dashboard', () => {
    expect(accountAppRedirect({ role: 'learner' }, 'staff')).toBe('/dashboard/student')
    expect(accountAppRedirect({ role: 'tutor' }, 'student')).toBe('/dashboard')
    expect(accountAppRedirect({ role: 'admin' }, 'student')).toBe('/dashboard')
  })

  it('does nothing in the right app or before an account is selected', () => {
    expect(accountAppRedirect({ role: 'learner' }, 'student')).toBeNull()
    expect(accountAppRedirect({ role: 'tutor' }, 'staff')).toBeNull()
    expect(accountAppRedirect(null, 'staff')).toBeNull()
  })
})

describe('useAccountAppGuard (a stale or missing app hint)', () => {
  it('fixes the hint and loads the other app when the selected account belongs to it', () => {
    renderHook(() => useAccountAppGuard({ school_id: accountId, role: 'learner' }, 'staff'))
    expect(mocks.assign).toHaveBeenCalledWith('/dashboard/student')
    expect(getActiveAccountApp()).toBe('student')
    expect(getActiveAccountId()).toBe(accountId)
  })

  it('does not move anyone who is already in the right app', () => {
    renderHook(() => useAccountAppGuard({ school_id: accountId, role: 'tutor' }, 'staff'))
    expect(mocks.assign).not.toHaveBeenCalled()
  })

  it('does nothing while disabled', () => {
    renderHook(() => useAccountAppGuard({ school_id: accountId, role: 'learner' }, 'staff', false))
    expect(mocks.assign).not.toHaveBeenCalled()
  })
})
