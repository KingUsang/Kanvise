/**
 * Shared constants for the selected tutoring account. Used by browser code
 * (account-preference.ts) and server code (lib/server/server-account.ts), so it
 * must stay free of React and next/headers imports.
 */
export const ACCOUNT_CONTEXT_HEADER = 'X-Kanvise-Account-Id'

/**
 * First-party cookie holding the selected account id. It is deliberately not
 * HttpOnly: the Hono API runs on a different site, so browser code must read
 * the value to build the X-Kanvise-Account-Id header itself. The value is a
 * non-secret account id hint; the API verifies an active membership for it on
 * every request, so reading or forging it through XSS grants no access.
 */
export const ACCOUNT_COOKIE_NAME = 'kanvise_account'
export const ACCOUNT_COOKIE_MAX_AGE_SECONDS = 180 * 24 * 60 * 60

/**
 * Second first-party cookie: which app the selected account opens, `student`
 * for the student app or `staff` for /dashboard. A person can be a student in
 * one tutoring account and a tutor in another, so the single sign-in role claim
 * cannot decide this. Like kanvise_account it is a redirect hint only: the API
 * and page code enforce access from the membership, never from this value.
 */
export const ACCOUNT_APP_COOKIE_NAME = 'kanvise_account_app'

export type AccountApp = 'student' | 'staff'

export function parseAccountApp(value: unknown): AccountApp | null {
  return value === 'student' || value === 'staff' ? value : null
}

/** The app a membership role opens. `learner` is the membership word for a student. */
export function appForMembershipRole(role: string | null | undefined): AccountApp {
  return role === 'learner' || role === 'student' ? 'student' : 'staff'
}

/** Where the selected account's app starts. */
export function appHome(app: AccountApp) {
  return app === 'student' ? '/dashboard/student' : '/dashboard'
}

/** True when `pathname` belongs to the student app. */
export function isStudentAppPath(pathname: string) {
  return pathname === '/dashboard/student' || pathname.startsWith('/dashboard/student/')
}

/**
 * The role that decides the app. The hint wins when present; without it the
 * sign-in claim decides, as before. A staff hint for a person whose claim is
 * `student` means a tutor-level role (the real role comes from the membership).
 */
export function appRole<R extends string>(claimRole: R, hint: AccountApp | null): R | 'tutor' | 'student' {
  if (hint === 'student') return 'student'
  if (hint === 'staff') return claimRole === 'student' ? 'tutor' : claimRole
  return claimRole
}

/** API code returned when a person with several active memberships sends no account. */
export const ACCOUNT_SELECTION_REQUIRED = 'ACCOUNT_SELECTION_REQUIRED'
/** API code returned when the named account is not one of the caller's active memberships. */
export const ACCOUNT_ACCESS_DENIED = 'ACCOUNT_ACCESS_DENIED'
export const ACCOUNT_PICKER_PATH = '/account/select'

const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i

export function isValidAccountId(value: unknown): value is string {
  return typeof value === 'string' && UUID_PATTERN.test(value)
}

export function accountHeadersFor(accountId: string | null | undefined): Record<string, string> {
  return isValidAccountId(accountId) ? { [ACCOUNT_CONTEXT_HEADER]: accountId } : {}
}

/** Picker URL that returns to `returnPath` after a selection. The picker re-checks it with safeRedirectPath. */
export function accountPickerHref(returnPath?: string | null) {
  if (!returnPath || returnPath.startsWith(ACCOUNT_PICKER_PATH)) return ACCOUNT_PICKER_PATH
  return `${ACCOUNT_PICKER_PATH}?redirect=${encodeURIComponent(returnPath)}`
}
