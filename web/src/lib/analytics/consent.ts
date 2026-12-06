/**
 * The visitor's analytics choice. Stored on the device because it is the record
 * of the choice itself (a preference), not tracking. Until it says "granted",
 * PostHog keeps its identity in memory only and records nothing.
 */
export type AnalyticsConsent = 'granted' | 'declined'

const KEY = 'kanvise-analytics-consent'
/** Fired on `window` whenever the choice is saved. */
export const CONSENT_CHANGED_EVENT = 'kanvise:analytics-consent-changed'
/** Fired on `window` to open the banner again (the "Analytics choices" menu item). */
export const CONSENT_REOPEN_EVENT = 'kanvise:analytics-consent-reopen'

export function readConsent(): AnalyticsConsent | null {
  if (typeof window === 'undefined') return null
  try {
    const value = window.localStorage.getItem(KEY)
    return value === 'granted' || value === 'declined' ? value : null
  } catch {
    return null
  }
}

export function writeConsent(consent: AnalyticsConsent) {
  try {
    window.localStorage.setItem(KEY, consent)
  } catch {
    // Storage blocked: the choice still applies for this page load below.
  }
  window.dispatchEvent(new CustomEvent<AnalyticsConsent>(CONSENT_CHANGED_EVENT, { detail: consent }))
}

export function reopenConsent() {
  if (typeof window !== 'undefined') window.dispatchEvent(new Event(CONSENT_REOPEN_EVENT))
}
