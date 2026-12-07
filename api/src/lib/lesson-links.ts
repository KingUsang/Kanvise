import { supabase } from './supabase'
import { hashToken, joinUrl, linkToken, newLinkParts, TOKEN_PATTERN } from './join-links'

/*
 * Database side of personal join links (05 LP-05, 07 CR-05). The token is never stored; see join-links.ts.
 * Every function takes the school and the acting person, and the database functions check who may do what.
 */

const db = supabase as any

export type LinkRole = 'student' | 'tutor' | 'admin_lead' | 'admin_watch'

/** The person's current link for the lesson, made when there is none yet. Returns the link id, token and URL. */
export async function ensureLessonLink(input: { schoolId: string; actorId: string; lessonId: string; personId: string; role: LinkRole }) {
  const { data: existing, error } = await db.from('lesson_join_links').select('id')
    .eq('school_id', input.schoolId).eq('lesson_id', input.lessonId).eq('person_id', input.personId).eq('role', input.role).is('revoked_at', null).maybeSingle()
  if (error) throw error
  if (existing) {
    const token = linkToken(existing.id as string)
    return { id: existing.id as string, token, url: joinUrl(token), created: false }
  }
  // Another message about this lesson may be making the same link now; the database hands both of us the one that won.
  const parts = newLinkParts()
  const { data, error: made } = await db.rpc('ensure_lesson_join_link', linkArgs(input, parts))
  if (made) throw made
  const id = (data as string | null) || parts.id
  const token = linkToken(id)
  return { id, token, url: joinUrl(token), created: id === parts.id }
}

/** Get a new link: the old one stops working at once (05 LP-05). */
export async function replaceLessonLink(input: { schoolId: string; actorId: string; lessonId: string; personId: string; role: LinkRole }) {
  return makeLink(input)
}

async function makeLink(input: { schoolId: string; actorId: string; lessonId: string; personId: string; role: LinkRole }) {
  const parts = newLinkParts()
  const { error } = await db.rpc('issue_lesson_join_link', linkArgs(input, parts))
  if (error) throw error
  return { id: parts.id, token: parts.token, url: joinUrl(parts.token), created: true }
}

const linkArgs = (input: { schoolId: string; actorId: string; lessonId: string; personId: string; role: LinkRole }, parts: { id: string; hash: string }) => ({
  p_school_id: input.schoolId, p_actor_id: input.actorId, p_lesson_id: input.lessonId, p_person_id: input.personId,
  p_role: input.role, p_link_id: parts.id, p_token_hash: parts.hash,
})

/*
 * The one shared link of a free one-off lesson with nobody on it. The same address shape as a personal link; the
 * database keeps the two apart. Returns null when the lesson should not have one.
 */
export async function lessonOpenLink(input: { schoolId: string; actorId: string; lessonId: string; replace: boolean; record?: boolean }) {
  const parts = newLinkParts()
  const { data, error } = await db.rpc('create_lesson_open_link', {
    p_school_id: input.schoolId, p_actor_id: input.actorId, p_lesson_id: input.lessonId,
    p_link_id: parts.id, p_token_hash: parts.hash, p_replace: input.replace,
    ...(input.record === undefined ? {} : { p_record: input.record }),
  })
  if (error) throw error
  if (!data) return { url: null, record: false }
  const token = linkToken(data as string)
  return { url: joinUrl(token), record: Boolean((await openLinkState(token)).record) }
}

export type OpenLinkState = { valid: boolean; reason: string | null; lesson_id?: string; school_id?: string; record?: boolean }

export async function openLinkState(token: string): Promise<OpenLinkState> {
  if (!TOKEN_PATTERN.test(token)) return { valid: false, reason: 'unknown' }
  const { data, error } = await db.rpc('lesson_open_link_state', { p_token_hash: hashToken(token) })
  if (error) throw error
  return (data as OpenLinkState | null) ?? { valid: false, reason: 'unknown' }
}

/** A person types their name on the shared link and gets a personal link of their own. */
export async function joinByOpenLink(token: string, firstName: string, lastName: string, consent = false) {
  const parts = newLinkParts()
  const { data, error } = await db.rpc('join_lesson_by_open_link', {
    p_token_hash: hashToken(token), p_first_name: firstName, p_last_name: lastName,
    p_link_id: parts.id, p_link_token_hash: parts.hash, p_consent: consent,
  })
  if (error) throw error
  const result = data as { ok: boolean; reason?: string }
  return result.ok ? { ok: true as const, token: parts.token } : { ok: false as const, reason: result.reason || 'unknown' }
}

export type LinkState = {
  valid: boolean
  reason: 'unknown' | 'replaced' | 'cancelled' | 'removed' | 'expired' | null
  link_id?: string
  lesson_id?: string
  school_id?: string
  person_id?: string
  role?: LinkRole
  lesson_status?: string
  started?: boolean
}

/** What a link is worth right now. A token that is not the right shape is refused without asking the database. */
export async function lessonLinkState(token: string): Promise<LinkState> {
  if (!TOKEN_PATTERN.test(token)) return { valid: false, reason: 'unknown' }
  const { data, error } = await db.rpc('lesson_link_state', { p_token_hash: hashToken(token) })
  if (error) throw error
  return data as LinkState
}

export async function claimConnection(linkId: string, connectionId: string, replace: boolean) {
  const { data, error } = await db.rpc('claim_lesson_connection', { p_link_id: linkId, p_connection_id: connectionId, p_replace: replace })
  if (error) throw error
  return data as { claimed: boolean; held: boolean }
}

export async function releaseConnection(linkId: string, connectionId: string) {
  const { error } = await db.rpc('release_lesson_connection', { p_link_id: linkId, p_connection_id: connectionId })
  if (error) throw error
}

/** The open room's keep-alive: true while this connection still owns the link (CR-05). */
export async function touchConnection(linkId: string, connectionId: string) {
  const { data, error } = await db.rpc('touch_lesson_connection', { p_link_id: linkId, p_connection_id: connectionId })
  if (error) throw error
  return Boolean(data)
}
