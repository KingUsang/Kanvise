import { useSyncExternalStore } from 'react'
import {
  ACCOUNT_APP_COOKIE_NAME,
  ACCOUNT_CONTEXT_HEADER,
  ACCOUNT_COOKIE_MAX_AGE_SECONDS,
  ACCOUNT_COOKIE_NAME,
  accountHeadersFor,
  appForMembershipRole,
  isValidAccountId,
  parseAccountApp,
  type AccountApp,
} from './account-cookie'

export { ACCOUNT_CONTEXT_HEADER, isValidAccountId }

// Earlier releases kept the selection only in sessionStorage. It is still read
// once as a fallback so an open tab keeps its account after this release, and
// it is removed whenever the selection is written or cleared.
const LEGACY_SESSION_KEY = 'kanvise:active-account:v1'
export const ACTIVE_ACCOUNT_CHANGED_EVENT = 'kanvise:active-account-changed'

function browserDocument() {
  return typeof document === 'undefined' ? null : document
}

function legacySessionValue() {
  if (typeof window === 'undefined') return null
  try {
    return window.sessionStorage.getItem(LEGACY_SESSION_KEY)
  } catch {
    return null
  }
}

function removeLegacySessionValue() {
  if (typeof window === 'undefined') return
  try {
    window.sessionStorage.removeItem(LEGACY_SESSION_KEY)
  } catch {
    // Storage can be unavailable (privacy mode); the cookie is the source of truth.
  }
}

export function readAccountCookie(cookieHeader: string | null | undefined) {
  if (!cookieHeader) return null
  for (const part of cookieHeader.split(';')) {
    const [name, ...rest] = part.trim().split('=')
    if (name !== ACCOUNT_COOKIE_NAME) continue
    const value = decodeURIComponent(rest.join('='))
    return isValidAccountId(value) ? value : null
  }
  return null
}

function writeCookie(name: string, value: string, maxAge: number) {
  const doc = browserDocument()
  if (!doc) return
  const secure = typeof window !== 'undefined' && window.location.protocol === 'https:' ? '; Secure' : ''
  doc.cookie = `${name}=${encodeURIComponent(value)}; Path=/; Max-Age=${maxAge}; SameSite=Lax${secure}`
}

function writeAccountCookie(value: string, maxAge: number) {
  writeCookie(ACCOUNT_COOKIE_NAME, value, maxAge)
}

/** The app hint from a cookie header (`student`, `staff`, or null when absent or unrecognised). */
export function readAccountAppCookie(cookieHeader: string | null | undefined): AccountApp | null {
  if (!cookieHeader) return null
  for (const part of cookieHeader.split(';')) {
    const [name, ...rest] = part.trim().split('=')
    if (name !== ACCOUNT_APP_COOKIE_NAME) continue
    return parseAccountApp(decodeURIComponent(rest.join('=')))
  }
  return null
}

export function getActiveAccountApp(): AccountApp | null {
  const doc = browserDocument()
  return doc ? readAccountAppCookie(doc.cookie) : null
}

/**
 * The selected account lives in a first-party cookie so Server Components and
 * route handlers can send it too (see account-cookie.ts for why it is not
 * HttpOnly). It is a preference only; the API verifies membership every time.
 */
export function getActiveAccountId() {
  const doc = browserDocument()
  if (!doc) return null
  const fromCookie = readAccountCookie(doc.cookie)
  if (fromCookie) return fromCookie
  const legacy = legacySessionValue()
  return isValidAccountId(legacy) ? legacy : null
}

/** Headers naming the selected account, for raw fetch callers that cannot use authenticatedFetch. */
export function accountContextHeaders(): Record<string, string> {
  return accountHeadersFor(getActiveAccountId())
}

function clearAppHint() {
  if (getActiveAccountApp() !== null) writeCookie(ACCOUNT_APP_COOKIE_NAME, '', 0)
}

/**
 * Stores the selected account. `role` is the membership role there; it sets
 * the app hint (student or staff). Without a role the hint is removed, so it
 * can never describe a different account than the one just selected.
 */
export function setActiveAccountId(accountId: string, role?: string | null) {
  if (!isValidAccountId(accountId)) throw new Error('Invalid account identifier')
  if (!browserDocument()) return
  writeAccountCookie(accountId, ACCOUNT_COOKIE_MAX_AGE_SECONDS)
  if (role) writeCookie(ACCOUNT_APP_COOKIE_NAME, appForMembershipRole(role), ACCOUNT_COOKIE_MAX_AGE_SECONDS)
  else clearAppHint()
  removeLegacySessionValue()
  window.dispatchEvent(new CustomEvent(ACTIVE_ACCOUNT_CHANGED_EVENT, { detail: accountId }))
}

export function clearActiveAccountId() {
  if (!browserDocument()) return
  writeAccountCookie('', 0)
  clearAppHint()
  removeLegacySessionValue()
  window.dispatchEvent(new CustomEvent(ACTIVE_ACCOUNT_CHANGED_EVENT, { detail: null }))
}

const OWNER_KEY = 'kanvise:account-owner:v1'

/** The signed-in person's id from an access token, or null when it cannot be read. */
export function userIdFromAccessToken(token: string): string | null {
  try {
    const payload = token.split('.')[1]
    if (!payload) return null
    const json = atob(payload.replace(/-/g, '+').replace(/_/g, '/').padEnd(Math.ceil(payload.length / 4) * 4, '='))
    const sub = JSON.parse(json)?.sub
    return typeof sub === 'string' && sub ? sub : null
  } catch {
    return null
  }
}

/**
 * The selected account belongs to whoever selected it. When a different person
 * is now signed in (however the last session ended: another sign-out path, an
 * expired session, another tab), the old selection is dropped so it is never
 * sent as theirs. Called before every authenticated API request.
 */
export function bindAccountToUser(userId: string | null) {
  if (!userId || typeof window === 'undefined') return
  try {
    const owner = window.localStorage.getItem(OWNER_KEY)
    if (owner && owner !== userId) clearActiveAccountId()
    if (owner !== userId) window.localStorage.setItem(OWNER_KEY, userId)
  } catch {
    // Storage blocked: sign-in and sign-up still clear the selection themselves.
  }
}

export function subscribeToActiveAccount(listener: () => void) {
  if (typeof window === 'undefined') return () => undefined
  const handleChange = () => listener()
  window.addEventListener(ACTIVE_ACCOUNT_CHANGED_EVENT, handleChange)
  return () => window.removeEventListener(ACTIVE_ACCOUNT_CHANGED_EVENT, handleChange)
}

const getServerActiveAccountId = () => null

export function useActiveAccountId() {
  return useSyncExternalStore(subscribeToActiveAccount, getActiveAccountId, getServerActiveAccountId)
}
