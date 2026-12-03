import { beforeEach, describe, expect, it } from 'vitest'
import { clearStoredView, getStoredView, setStoredView, viewHeadersFor } from './view-preference'

const account = '11111111-1111-4111-8111-111111111111'
const other = '22222222-2222-4222-8222-222222222222'

describe('view preference (SH-06)', () => {
  beforeEach(() => window.localStorage.clear())

  it('remembers the Tutor view per account on this device', () => {
    expect(getStoredView(account)).toBeNull()
    setStoredView(account, 'tutor')
    expect(getStoredView(account)).toBe('tutor')
    expect(getStoredView(other)).toBeNull()
    expect(viewHeadersFor(account)).toEqual({ 'X-Kanvise-View': 'tutor' })
    expect(viewHeadersFor(other)).toEqual({})
  })

  it('treats the Admin view as the default, so nothing is stored or sent', () => {
    setStoredView(account, 'tutor')
    setStoredView(account, 'admin')
    expect(getStoredView(account)).toBeNull()
    setStoredView(account, 'tutor')
    clearStoredView(account)
    expect(viewHeadersFor(account)).toEqual({})
    expect(viewHeadersFor(null)).toEqual({})
  })
})
