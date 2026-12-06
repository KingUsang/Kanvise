import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { readConsent, reopenConsent, writeConsent } from '@/lib/analytics/consent'
import { AnalyticsConsentBanner } from './analytics-consent-banner'

let pathname = '/dashboard'
vi.mock('next/navigation', () => ({ usePathname: () => pathname }))

beforeEach(() => {
  pathname = '/dashboard'
  vi.stubEnv('NEXT_PUBLIC_POSTHOG_KEY', 'phc_test')
})
afterEach(() => {
  cleanup()
  window.localStorage.clear()
  vi.unstubAllEnvs()
})

describe('analytics consent banner', () => {
  it('asks when nothing is decided and stores "Allow"', () => {
    render(<AnalyticsConsentBanner />)
    fireEvent.click(screen.getByRole('button', { name: 'Allow' }))
    expect(readConsent()).toBe('granted')
    expect(screen.queryByRole('complementary')).toBeNull()
  })

  it('stores "No thanks" just as easily', () => {
    render(<AnalyticsConsentBanner />)
    fireEvent.click(screen.getByRole('button', { name: 'No thanks' }))
    expect(readConsent()).toBe('declined')
  })

  it('stays away once a choice exists, until it is reopened', () => {
    writeConsent('declined')
    render(<AnalyticsConsentBanner />)
    expect(screen.queryByRole('button', { name: 'Allow' })).toBeNull()
    reopenConsent()
    return screen.findByRole('button', { name: 'Allow' })
  })

  it('does not show when analytics is not configured', () => {
    vi.stubEnv('NEXT_PUBLIC_POSTHOG_KEY', '')
    render(<AnalyticsConsentBanner />)
    expect(screen.queryByRole('button', { name: 'Allow' })).toBeNull()
  })

  it('never covers a live classroom', () => {
    pathname = '/class/abc'
    render(<AnalyticsConsentBanner />)
    expect(screen.queryByRole('button', { name: 'Allow' })).toBeNull()
  })
})
