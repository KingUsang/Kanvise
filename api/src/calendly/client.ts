/*
 * The few Calendly calls Kanvise needs. `fetchImpl` is injectable so tests never
 * touch the network. Every call has a timeout, and an error carries the HTTP
 * status so callers can tell "plan does not allow this" from "Calendly is down".
 */

export class CalendlyError extends Error {
  constructor(message: string, readonly status: number, readonly body?: unknown) {
    super(message)
    this.name = 'CalendlyError'
  }
}

export type Fetch = typeof fetch
const API = 'https://api.calendly.com'
const AUTH = 'https://auth.calendly.com'
const TIMEOUT_MS = 10_000

export type TokenSet = { accessToken: string; refreshToken: string; expiresAt: Date; ownerUri: string | null; organizationUri: string | null }

export function authorizeUrl(state: string, redirectUri: string, codeChallenge: string) {
  const query = new URLSearchParams({ client_id: process.env.CALENDLY_CLIENT_ID || '', response_type: 'code', redirect_uri: redirectUri, state, code_challenge: codeChallenge, code_challenge_method: 'S256' })
  return `${AUTH}/oauth/authorize?${query}`
}

async function request<T>(fetchImpl: Fetch, url: string, init: RequestInit, what: string): Promise<T> {
  let response: Response
  try {
    response = await fetchImpl(url, { ...init, signal: AbortSignal.timeout(TIMEOUT_MS) })
  } catch {
    throw new CalendlyError(`Calendly could not be reached while trying to ${what}.`, 0)
  }
  const body = await response.json().catch(() => null)
  if (!response.ok) throw new CalendlyError(`Calendly refused to ${what}.`, response.status, body)
  return body as T
}

function tokens(body: any): TokenSet {
  if (!body?.access_token || !body?.refresh_token) throw new CalendlyError('Calendly sent an incomplete sign-in.', 502)
  return {
    accessToken: String(body.access_token), refreshToken: String(body.refresh_token),
    expiresAt: new Date(Date.now() + (Number(body.expires_in) || 7200) * 1000),
    ownerUri: typeof body.owner === 'string' ? body.owner : null, organizationUri: typeof body.organization === 'string' ? body.organization : null,
  }
}

/** The client secret travels in the Basic header, the client id in the body (Calendly's OAuth docs). */
const form = (values: Record<string, string>): RequestInit => ({
  method: 'POST',
  headers: {
    'Content-Type': 'application/x-www-form-urlencoded',
    Authorization: `Basic ${Buffer.from(`${process.env.CALENDLY_CLIENT_ID || ''}:${process.env.CALENDLY_CLIENT_SECRET || ''}`).toString('base64')}`,
  },
  body: new URLSearchParams({ client_id: process.env.CALENDLY_CLIENT_ID || '', ...values }).toString(),
})

export async function exchangeCode(code: string, redirectUri: string, codeVerifier: string, fetchImpl: Fetch = fetch) {
  return tokens(await request(fetchImpl, `${AUTH}/oauth/token`, form({
    grant_type: 'authorization_code', code, redirect_uri: redirectUri, code_verifier: codeVerifier,
  }), 'finish connecting'))
}

export async function refreshTokens(refreshToken: string, fetchImpl: Fetch = fetch) {
  return tokens(await request(fetchImpl, `${AUTH}/oauth/token`, form({ grant_type: 'refresh_token', refresh_token: refreshToken }), 'renew the connection'))
}

const authed = (token: string, extra: RequestInit = {}): RequestInit => ({ ...extra, headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json', ...(extra.headers || {}) } })

export async function currentUser(token: string, fetchImpl: Fetch = fetch) {
  const body = await request<{ resource: { uri: string; email?: string; current_organization?: string } }>(fetchImpl, `${API}/users/me`, authed(token), 'read your account')
  return { uri: body.resource.uri, email: body.resource.email ?? null, organizationUri: body.resource.current_organization ?? null }
}

export type EventType = { uri: string; name: string; duration: number }

export async function listEventTypes(token: string, userUri: string, fetchImpl: Fetch = fetch): Promise<EventType[]> {
  const body = await request<{ collection: Array<{ uri: string; name: string; duration: number; active?: boolean; kind?: string }> }>(
    fetchImpl, `${API}/event_types?${new URLSearchParams({ user: userUri, active: 'true', count: '50' })}`, authed(token), 'list your event types')
  return (body.collection || []).filter((item) => item.kind !== 'group').map((item) => ({ uri: item.uri, name: item.name, duration: item.duration }))
}

/** One booking only. A plan that does not allow single-use links answers 4xx, which the caller reports. */
export async function createSingleUseLink(token: string, eventTypeUri: string, fetchImpl: Fetch = fetch) {
  const body = await request<{ resource: { booking_url: string } }>(
    fetchImpl, `${API}/scheduling_links`, authed(token, { method: 'POST', body: JSON.stringify({ max_event_count: 1, owner: eventTypeUri, owner_type: 'EventType' }) }), 'make a booking link')
  return body.resource.booking_url
}

export type CalendlyEvent = { uri: string; status: string; startTime: string; endTime: string; eventTypeUri: string }

const lastSegment = (uri: string) => uri.split('/').filter(Boolean).pop() ?? ''

export async function getEvent(token: string, eventUri: string, fetchImpl: Fetch = fetch): Promise<CalendlyEvent> {
  const body = await request<{ resource: { uri: string; status: string; start_time: string; end_time: string; event_type: string } }>(
    fetchImpl, `${API}/scheduled_events/${encodeURIComponent(lastSegment(eventUri))}`, authed(token), 'read the booking')
  const r = body.resource
  return { uri: r.uri, status: r.status, startTime: r.start_time, endTime: r.end_time, eventTypeUri: r.event_type }
}

export async function getInviteeEmails(token: string, eventUri: string, fetchImpl: Fetch = fetch): Promise<string[]> {
  const body = await request<{ collection: Array<{ email: string; status?: string }> }>(
    fetchImpl, `${API}/scheduled_events/${encodeURIComponent(lastSegment(eventUri))}/invitees`, authed(token), 'read who booked')
  return (body.collection || []).filter((invitee) => invitee.status !== 'canceled').map((invitee) => invitee.email.toLowerCase())
}

export async function createWebhook(token: string, input: { url: string; userUri: string; organizationUri: string; signingKey: string }, fetchImpl: Fetch = fetch) {
  const body = await request<{ resource: { uri: string } }>(
    fetchImpl, `${API}/webhook_subscriptions`,
    authed(token, { method: 'POST', body: JSON.stringify({ url: input.url, events: ['invitee.created', 'invitee.canceled'], organization: input.organizationUri, user: input.userUri, scope: 'user', signing_key: input.signingKey }) }),
    'listen for bookings')
  return body.resource.uri
}

export async function deleteWebhook(token: string, webhookUri: string, fetchImpl: Fetch = fetch) {
  await request(fetchImpl, `${API}/webhook_subscriptions/${encodeURIComponent(lastSegment(webhookUri))}`, authed(token, { method: 'DELETE' }), 'stop listening for bookings').catch(() => undefined)
}
