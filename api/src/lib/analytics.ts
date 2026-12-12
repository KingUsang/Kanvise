import { createHash } from 'node:crypto'
import { PostHog } from 'posthog-node'
import { supabase } from './supabase'

/**
 * Server-side product analytics (PostHog EU). Business events that the browser
 * cannot be trusted to report (lesson ended, recording saved, payment, Kavi
 * usage) are sent from here.
 *
 * Rules:
 * - A safe no-op unless `POSTHOG_KEY` is set.
 * - Never throws and never awaits the network: analytics must not slow or fail
 *   a request or a job. The SDK batches in memory; `shutdownAnalytics()` flushes
 *   on graceful shutdown. A crash can lose the last unsent batch, which is an
 *   accepted trade-off for product analytics (not an audit trail).
 * - Every event name and property is declared in `ServerEvents`. Never add
 *   notes, names, emails, message text or free-form error strings.
 * - `uuid` makes an event idempotent: the same uuid is stored once, so a job
 *   retry cannot double count.
 */
export type ServerEvents = {
  lesson_started: { account_id: string; course_id: string | null; lesson_id: string; role: 'tutor' }
  lesson_ended: { account_id: string; course_id: string | null; lesson_id: string; ended_by: 'tutor' | 'system'; duration_minutes: number | null }
  course_created: { account_id: string; course_id: string; is_trial: boolean; student_count: number }
  lesson_scheduled: { account_id: string; course_id: string | null; lesson_id: string; recurring: boolean; lesson_count: number }
  student_added: { account_id: string; course_id: string | null }
  homework_assigned: { account_id: string; course_id: string | null; homework_id: string; student_count: number }
  lesson_cancelled: { account_id: string; course_id: string | null; lesson_id: string }
  homework_submitted: { account_id: string; course_id: string | null; homework_id: string }
  classroom_join_failed: { account_id: string | null; lesson_id: string; reason: 'worker_not_ready' | 'provider_error'; role: string }
  lesson_joined: { account_id: string | null; course_id: string | null; lesson_id: string; role: string }
  recording_started: { account_id: string; course_id: string | null; lesson_id: string }
  recording_saved: { account_id: string; course_id: string | null; lesson_id: string; size_bytes: number | null }
  recording_failed: { account_id: string; course_id: string | null; lesson_id: string; attempts: number }
  invitation_sent: { account_id: string; invitation_type: string }
  invitation_accepted: { account_id: string; invitation_type: string }
  invitation_declined: { account_id: string; invitation_type: string }
  payment_started: { account_id: string; amount_minor: number; currency: string }
  payment_succeeded: { account_id: string; amount_minor: number; currency: string }
  payment_failed: { account_id: string; amount_minor: number; currency: string }
  kavi_generation: {
    account_id: string
    feature: string
    model: string | null
    input_tokens: number | null
    output_tokens: number | null
    cost_usd: number | null
    duration_ms: number | null
    ok: boolean
    error_code: string | null
  }
  kavi_draft_resolved: { account_id: string; feature: string; outcome: 'kept' | 'edited' | 'discarded' }
  setup_completed: { account_id: string; teaching_mode: string | null; used_defaults: boolean }
  lesson_notes_saved: { account_id: string; course_id: string | null; lesson_id: string }
  feedback_submitted: { account_id: string | null; kind: 'bug' | 'idea'; severity: string | null }
}

export type ServerEventName = keyof ServerEvents

let client: PostHog | null | undefined

function getClient(env: NodeJS.ProcessEnv = process.env): PostHog | null {
  if (client !== undefined) return client
  const key = env.POSTHOG_KEY?.trim()
  client = key
    ? new PostHog(key, { host: env.POSTHOG_HOST?.trim() || 'https://eu.i.posthog.com', flushAt: 20, flushInterval: 10_000 })
    : null
  client?.on('error', () => undefined)
  return client
}

export function sharedProperties(env: NodeJS.ProcessEnv = process.env) {
  return {
    environment: env.POSTHOG_ENVIRONMENT?.trim() || env.NODE_ENV || 'development',
    release_sha: env.SENTRY_RELEASE || env.GITHUB_SHA || null,
    platform: 'api',
  }
}

export function trackServerEvent<E extends ServerEventName>(
  event: E,
  distinctId: string | null | undefined,
  properties: ServerEvents[E],
  options: { uuid?: string } = {},
) {
  try {
    const ph = getClient()
    if (!ph || !distinctId) return
    ph.capture({
      distinctId,
      event,
      // An `anon:` id is someone with no Kanvise sign-in (for example a person
      // declining an invitation link): count the event, create no person.
      properties: { ...sharedProperties(), ...properties, ...(distinctId.startsWith('anon:') ? { $process_person_profile: false } : {}) },
      ...(options.uuid ? { uuid: options.uuid } : {}),
    })
  } catch {
    // Analytics must never interfere with the request or job that called it.
  }
}

export async function shutdownAnalytics() {
  try {
    await client?.shutdown(3_000)
  } catch {
    // Best effort.
  }
}

/**
 * Removes a person and their events from PostHog (data-deletion requests).
 * Needs `POSTHOG_PERSONAL_API_KEY` (scoped to person write) and
 * `POSTHOG_PROJECT_ID`. Resolves 'skipped' when unconfigured, 'ok' when PostHog accepted
 * the request (it deletes asynchronously) and 'failed' otherwise; it never throws.
 */
export async function deleteAnalyticsPerson(distinctId: string, env: NodeJS.ProcessEnv = process.env, fetchImpl: typeof fetch = fetch): Promise<'ok' | 'skipped' | 'failed'> {
  const apiKey = env.POSTHOG_PERSONAL_API_KEY?.trim()
  const projectId = env.POSTHOG_PROJECT_ID?.trim()
  if (!apiKey || !projectId) return 'skipped'
  const host = (env.POSTHOG_API_HOST?.trim() || 'https://eu.posthog.com').replace(/\/$/, '')
  try {
    const response = await fetchImpl(`${host}/api/projects/${encodeURIComponent(projectId)}/persons/bulk_delete/`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${apiKey}` },
      body: JSON.stringify({ distinct_ids: [distinctId], delete_events: true, delete_recordings: true }),
      signal: AbortSignal.timeout(10_000),
    })
    return response.ok ? 'ok' : 'failed'
  } catch {
    return 'failed'
  }
}

/** Test seam: forget the cached client. */
export function resetAnalyticsForTests() {
  client = undefined
}

/**
 * A stable UUID for "this event about this record", so a webhook or job retry
 * is stored once by PostHog instead of being counted again.
 */
export function eventUuid(event: ServerEventName | 'signed_up', recordId: string) {
  const bytes = createHash('sha1').update(`kanvise:${event}:${recordId}`).digest().subarray(0, 16)
  bytes[6] = (bytes[6] & 0x0f) | 0x50
  bytes[8] = (bytes[8] & 0x3f) | 0x80
  const hex = bytes.toString('hex')
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20)}`
}

const authIdCache = new Map<string, string | null>()

/**
 * The browser identifies people by their Supabase auth user id, so server events
 * must use the same id or they land on a different PostHog person. API records
 * carry the profile id (`user_profiles.id`); this maps one to the other.
 */
async function authIdForProfile(profileId: string): Promise<string | null> {
  if (authIdCache.has(profileId)) return authIdCache.get(profileId) ?? null
  const { data } = await (supabase as any).from('user_profiles').select('supabase_auth_id').eq('id', profileId).maybeSingle()
  const authId = (data?.supabase_auth_id as string | null | undefined) ?? null
  if (authIdCache.size > 5_000) authIdCache.clear()
  authIdCache.set(profileId, authId)
  return authId
}

/**
 * The PostHog id of a person: their auth id once they can sign in, the profile id until then. A link student or
 * booking guest has no auth id, and their events used to be dropped (item 11 of the redesign review). The join page
 * identifies the browser with this same id, so their visit and the server's events land on one person.
 */
export async function analyticsIdForProfile(profileId: string): Promise<string> {
  return (await authIdForProfile(profileId)) ?? profileId
}

/**
 * Like `trackServerEvent` for a person known by profile id. Resolves the PostHog
 * id in the background; does nothing when analytics is off, and never throws.
 */
export function trackForProfile<E extends ServerEventName>(
  event: E,
  profileId: string | null | undefined,
  properties: ServerEvents[E],
  options: { uuid?: string } = {},
) {
  if (!profileId || !process.env.POSTHOG_KEY?.trim()) return
  void analyticsIdForProfile(profileId)
    .then((distinctId) => trackServerEvent(event, distinctId, properties, options))
    .catch(() => undefined)
}
