/*
 * Switch role (01 SH-06, 19 TM-10): an admin who also teaches can work in the
 * Admin or the Tutor view. The choice is remembered per account on this
 * device. Only the Tutor view is stored and sent: the Admin view is what the
 * API uses when no view is named. The API checks the view against the person's
 * membership and never grants a wider one (X-Kanvise-View).
 */

export const VIEW_HEADER = 'X-Kanvise-View'
export type WorkingView = 'admin' | 'tutor'

const KEY_PREFIX = 'kanvise:view:v1:'

function storage() {
  try {
    return typeof window === 'undefined' ? null : window.localStorage
  } catch {
    return null
  }
}

/** The view remembered for this account on this device. Null means the default (Admin). */
export function getStoredView(accountId: string | null | undefined): 'tutor' | null {
  if (!accountId) return null
  try {
    return storage()?.getItem(`${KEY_PREFIX}${accountId}`) === 'tutor' ? 'tutor' : null
  } catch {
    return null
  }
}

export function setStoredView(accountId: string, view: WorkingView) {
  try {
    if (view === 'tutor') storage()?.setItem(`${KEY_PREFIX}${accountId}`, 'tutor')
    else storage()?.removeItem(`${KEY_PREFIX}${accountId}`)
  } catch {
    // Storage can be unavailable (privacy mode); the choice then lasts until reload.
  }
}

export function clearStoredView(accountId: string | null | undefined) {
  if (accountId) setStoredView(accountId, 'admin')
}

/** Headers naming the remembered view, for requests in the selected account. */
export function viewHeadersFor(accountId: string | null | undefined): Record<string, string> {
  return getStoredView(accountId) === 'tutor' ? { [VIEW_HEADER]: 'tutor' } : {}
}
