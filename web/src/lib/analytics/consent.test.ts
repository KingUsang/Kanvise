import { afterEach, describe, expect, it, vi } from 'vitest'
import { CONSENT_CHANGED_EVENT, readConsent, writeConsent } from './consent'

afterEach(() => window.localStorage.clear())

describe('analytics consent', () => {
  it('is undecided until a choice is saved', () => {
    expect(readConsent()).toBeNull()
  })

  it('remembers a choice and announces it', () => {
    const heard = vi.fn()
    window.addEventListener(CONSENT_CHANGED_EVENT, heard)
    writeConsent('declined')
    expect(readConsent()).toBe('declined')
    expect(heard).toHaveBeenCalledTimes(1)
    writeConsent('granted')
    expect(readConsent()).toBe('granted')
    window.removeEventListener(CONSENT_CHANGED_EVENT, heard)
  })

  it('treats anything else in storage as undecided', () => {
    window.localStorage.setItem('kanvise-analytics-consent', 'maybe')
    expect(readConsent()).toBeNull()
  })
})
