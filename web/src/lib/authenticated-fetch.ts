import type { SupabaseClient } from '@supabase/supabase-js'
import * as Sentry from '@sentry/nextjs'
import { getCurrentAccessToken, refreshAccessToken } from './auth-session'
import { ACCOUNT_CONTEXT_HEADER, bindAccountToUser, getActiveAccountId, userIdFromAccessToken } from './account-preference'
import { ACCOUNT_PICKER_PATH, ACCOUNT_SELECTION_REQUIRED, accountPickerHref } from './account-cookie'
import { createClient } from './supabase/client'
import { clearStoredView, getStoredView, VIEW_HEADER, viewHeadersFor } from './view-preference'

const refreshes = new WeakMap<SupabaseClient, Promise<string | null>>()

/** Errors thrown by fetch itself: the request never reached the API. */
const networkFailures = new WeakSet<object>()

/** True when the request failed before any response came back (no
 * connection, a phone waking up, a cancelled request). */
export function isNetworkFailure(error: unknown) {
  return typeof error === 'object' && error !== null && networkFailures.has(error)
}

/** At most one Sentry report per tab in this window. One dropped connection
 * fails every query on the page at once, and each would otherwise be its own
 * event (KANVISE-WEB-9: 38 events from one phone in 16 minutes). */
const NETWORK_REPORT_GAP_MS = 60_000
let lastNetworkReportAt = Number.NEGATIVE_INFINITY

/** Test hook: forget the last report so each test starts clean. */
export function resetNetworkFailureReports() {
  lastNetworkReportAt = Number.NEGATIVE_INFINITY
}

function reportNetworkFailure(error: unknown, tags: Record<string, string>) {
  Sentry.addBreadcrumb({ category: 'api.network', level: 'warning', message: 'API request did not get a response', data: tags })
  // Expected on a device: cancelled requests, a hidden tab, or a browser that knows it is offline.
  if (error instanceof DOMException && error.name === 'AbortError') return
  if (typeof document !== 'undefined' && document.visibilityState === 'hidden') return
  if (typeof navigator !== 'undefined' && navigator.onLine === false) return
  const now = Date.now()
  if (now - lastNetworkReportAt < NETWORK_REPORT_GAP_MS) return
  lastNetworkReportAt = now
  Sentry.captureException(error, {
    level: 'warning',
    tags,
    // One issue for every "could not reach the API" report, whatever the browser's wording.
    fingerprint: ['api-network-failure'],
  })
}

function requestPath(input: RequestInfo | URL) {
  try {
    if (typeof input === 'string') return new URL(input, window.location.origin).pathname
    if (input instanceof URL) return input.pathname
    return new URL(input.url, window.location.origin).pathname
  } catch {
    return 'unknown'
  }
}

function refreshOnce(supabase: SupabaseClient) {
  const existing = refreshes.get(supabase)
  if (existing) return existing
  const refresh = refreshAccessToken(supabase).finally(() => refreshes.delete(supabase))
  refreshes.set(supabase, refresh)
  return refresh
}

async function isExpiredAccessTokenResponse(response: Response) {
  if (response.status !== 401) return false
  const body = await response.clone().json().catch(() => null)
  return body?.code === 'TOKEN_EXPIRED'
}

/**
 * The API answers 409 ACCOUNT_SELECTION_REQUIRED when the person has several
 * active memberships and the request named none. Send the browser to the
 * account picker, returning to the current page, instead of showing an error.
 */
async function openAccountPickerIfRequired(response: Response) {
  if (response.status !== 409 || typeof window === 'undefined') return
  const body = await response.clone().json().catch(() => null)
  if (body?.code !== ACCOUNT_SELECTION_REQUIRED) return
  if (window.location.pathname.startsWith(ACCOUNT_PICKER_PATH)) return
  window.location.assign(accountPickerHref(`${window.location.pathname}${window.location.search}`))
}

/**
 * fetch for callers that build their own Authorization and
 * accountContextHeaders() instead of using authenticatedFetch. It adds only
 * the account picker redirect on 409 ACCOUNT_SELECTION_REQUIRED.
 */
export async function accountScopedFetch(input: RequestInfo | URL, init?: RequestInit) {
  const response = await fetch(input, init)
  await openAccountPickerIfRequired(response)
  return response
}

/**
 * Fired on window when an authenticated request finds the sign-in has ended,
 * so the dashboard shell can show "You've been signed out" (SH-14b) while the
 * page stays on screen.
 */
export const SESSION_ENDED_EVENT = 'kanvise:session-ended'

function sessionEndedResponse() {
  if (typeof window !== 'undefined') window.dispatchEvent(new Event(SESSION_ENDED_EVENT))
  return new Response(
    JSON.stringify({ error: 'Your session has ended. Please sign in again.', code: 'SESSION_EXPIRED' }),
    { status: 401, headers: { 'Content-Type': 'application/json' } },
  )
}

export async function authenticatedFetch(
  supabase: SupabaseClient,
  input: RequestInfo | URL,
  accessTokenOrInit?: string | RequestInit,
  maybeInit: RequestInit = {},
) {
  const suppliedToken = typeof accessTokenOrInit === 'string' ? accessTokenOrInit : undefined
  const init = typeof accessTokenOrInit === 'string' ? maybeInit : (accessTokenOrInit ?? {})
  // Set when the API said the remembered view is no longer held (Stop teaching), so the retry uses the default.
  let skipView = false
  const request = async (token: string) => {
    // Normalise then replace the header. A few older callers supplied the
    // server-rendered token themselves; leaving that lower-cased header in
    // place alongside this one causes browsers to combine both values.
    const headers = Object.fromEntries(new Headers(init.headers).entries())
    delete headers.authorization
    delete headers[ACCOUNT_CONTEXT_HEADER.toLowerCase()]
    delete headers[VIEW_HEADER.toLowerCase()]
    bindAccountToUser(userIdFromAccessToken(token))
    const activeAccountId = getActiveAccountId()
    if (activeAccountId) headers[ACCOUNT_CONTEXT_HEADER] = activeAccountId
    if (!skipView) Object.assign(headers, viewHeadersFor(activeAccountId))
    try {
      const response = await fetch(input, {
        ...init,
        headers: { ...headers, Authorization: `Bearer ${token}` },
      })
      if (response.status === 409 || response.status >= 500) {
        Sentry.captureMessage('Browser API request returned a handled failure', {
          level: response.status >= 500 ? 'error' : 'warning',
          tags: {
            http_status: String(response.status),
            http_method: init.method || 'GET',
            api_path: requestPath(input),
          },
        })
      }
      return response
    } catch (error) {
      if (typeof error === 'object' && error !== null) networkFailures.add(error)
      reportNetworkFailure(error, {
        http_method: init.method || 'GET',
        api_path: requestPath(input),
        failure_type: 'network',
      })
      throw error
    }
  }

  const accessToken = suppliedToken ?? await getCurrentAccessToken(supabase)
  if (!accessToken) return sessionEndedResponse()
  let currentToken = accessToken
  let response = await request(currentToken)
  if (await isExpiredAccessTokenResponse(response)) {
    const freshToken = await refreshOnce(supabase)
    if (!freshToken) return sessionEndedResponse()
    currentToken = freshToken
    response = await request(currentToken)
  }
  // The remembered Tutor view is gone (for example the admin stopped teaching): forget it and retry once.
  if (response.status === 403 && getActiveAccountId() && getStoredView(getActiveAccountId())) {
    const body = await response.clone().json().catch(() => null)
    if (body?.code === 'VIEW_NOT_AVAILABLE') {
      clearStoredView(getActiveAccountId())
      skipView = true
      response = await request(currentToken)
    }
  }
  await openAccountPickerIfRequired(response)
  return response
}

/** Browser-to-Hono calls must use the current Supabase session, never a token
 * captured when a dashboard route first rendered. */
export function authenticatedApiFetch(input: RequestInfo | URL, init: RequestInit = {}) {
  return authenticatedFetch(createClient(), input, init)
}
