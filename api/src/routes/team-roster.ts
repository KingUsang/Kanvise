import { Hono } from 'hono'
import { z } from 'zod'
import { supabase } from '../lib/supabase'
import {
  accountContextMiddleware,
  jwtVerificationMiddleware,
  profileResolutionMiddleware,
  requireMembershipRole,
} from '../middleware/auth'
import { accountInvitationStatus, createAccountInvitation, HELD_INVITATION_JSON } from '../lib/account-invitations'
import { sendTutorInvitation } from '../emails/send-tutor-invitation'
import { syncSignInHint } from '../lib/account-hint'
import type { AccountContext, TenantVariables } from '../types'

/*
 * Tutors and team (19). One router for the admin pages Tutors (TM-01 to TM-06,
 * TM-10) and Team (TM-07 to TM-09), mounted at /team-roster.
 *
 * Agency accounts only: an independent tutor has no team, so every route
 * answers 403 NOT_AVAILABLE for them. Only an admin acting in the Admin view
 * passes requireMembershipRole('admin'), so the tutor view reaches none of it.
 *
 * A tutor or team member who has not accepted yet has no profile, only an
 * account_invitations row, so those rows are addressed by the invitation id.
 */

export const teamRosterRouter = new Hono<{ Variables: TenantVariables }>()

teamRosterRouter.use('*', jwtVerificationMiddleware, profileResolutionMiddleware, accountContextMiddleware)

const adminOnly = requireMembershipRole('admin')

const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i
const INVITE_LIMIT_PER_HOUR = 50
const RESEND_COOLDOWN_MS = 60 * 60 * 1000
const PROFILE_COLUMNS = 'id, school_id, kanvise_user_id, first_name, last_name, email, timezone, role, is_active, created_at'

const db = supabase as any

type Profile = {
  id: string
  school_id: string | null
  kanvise_user_id: string
  first_name: string | null
  last_name: string | null
  email: string | null
  timezone: string | null
  role: string
  is_active: boolean | null
  created_at: string
}
type Membership = { person_id: string; role: 'admin' | 'tutor' | 'learner'; status: string; can_teach: boolean }
type Invitation = {
  id: string
  role: 'tutor' | 'admin' | 'student'
  email: string
  status: string
  expires_at: string
  created_at: string
  metadata: Record<string, unknown> | null
}
type Link = { id: string; name: string; colour?: string }

export type PersonStatus = 'active' | 'invited' | 'declined' | 'removed'
export type StaffRow = {
  id: string
  kind: 'person' | 'invitation'
  first_name: string
  last_name: string
  email: string
  timezone: string | null
  status: PersonStatus
  expired: boolean
  is_admin: boolean
  teaches: boolean
  is_you: boolean
  courses: Link[]
  invited_at: string | null
}

function rethrow<T>(result: { data: T | null; error: unknown }) {
  if (result.error) throw result.error
  return result.data
}

function chunks<T>(items: T[], size = 100) {
  const out: T[][] = []
  for (let index = 0; index < items.length; index += size) out.push(items.slice(index, index + size))
  return out
}

const fullName = (row: { first_name?: string | null; last_name?: string | null }) =>
  `${row.first_name || ''} ${row.last_name || ''}`.trim()

function failed(c: any, error: unknown, what: string) {
  console.error(`[team-roster] ${what} failed`, { message: error instanceof Error ? error.message : (error as any)?.message || 'unknown' })
  return c.json({ error: `We couldn't ${what}. Try again.`, code: 'TEAM_UNAVAILABLE' }, 503)
}

// Independent tutors have no Tutors or Team page and never get one (19).
teamRosterRouter.use('*', async (c, next) => {
  const account = c.get('account') as AccountContext
  try {
    const school = rethrow(await supabase.from('schools').select('account_type').eq('id', account.id).maybeSingle()) as { account_type: string } | null
    if (!school || school.account_type === 'independent') {
      return c.json({ error: 'Only tutoring agencies have a team', code: 'NOT_AVAILABLE' }, 403)
    }
  } catch (error) {
    return failed(c, error, 'load your team')
  }
  await next()
})

async function loadMemberships(accountId: string, roles: Array<'admin' | 'tutor'>) {
  return (rethrow(await supabase.from('account_memberships').select('person_id, role, status, can_teach')
    .eq('school_id', accountId).in('role', roles).in('status', ['active', 'revoked', 'suspended'])) as Membership[] | null) || []
}

async function loadProfiles(ids: string[]) {
  const rows: Profile[] = []
  for (const chunk of chunks(ids)) {
    rows.push(...((rethrow(await supabase.from('user_profiles').select(PROFILE_COLUMNS).in('id', chunk)) as Profile[] | null) || []))
  }
  return rows
}

async function loadCourses(accountId: string, personIds: string[]) {
  const byPerson = new Map<string, Link[]>()
  if (!personIds.length) return byPerson
  const assignments: Array<{ tutor_id: string; course_id: string }> = []
  for (const chunk of chunks(personIds)) {
    assignments.push(...((rethrow(await supabase.from('tutor_course_assignments').select('tutor_id, course_id')
      .eq('school_id', accountId).in('tutor_id', chunk)) as typeof assignments | null) || []))
  }
  const names = new Map<string, Link>()
  for (const chunk of chunks([...new Set(assignments.map((row) => row.course_id))])) {
    for (const course of (rethrow(await supabase.from('courses').select('id, name, status, colour').eq('school_id', accountId).in('id', chunk)) as Array<Link & { status?: string; colour?: string | null }> | null) || []) {
      // An archived course is not taught any more, so nobody is asked to take it over.
      if (course.status !== 'archived') names.set(course.id, { id: course.id, name: course.name, ...(course.colour ? { colour: course.colour } : {}) })
    }
  }
  for (const row of assignments) {
    const course = names.get(row.course_id)
    if (!course) continue
    byPerson.set(row.tutor_id, [...(byPerson.get(row.tutor_id) || []), course])
  }
  return byPerson
}

async function loadInvitations(accountId: string, role: 'tutor' | 'admin') {
  const rows = (rethrow(await supabase.from('account_invitations').select('id, role, email, status, expires_at, created_at, metadata')
    .eq('school_id', accountId).eq('role', role).in('status', ['pending', 'expired', 'declined'])
    .order('created_at', { ascending: false }).limit(500)) as Invitation[] | null) || []
  // The newest invitation per address is the one that counts.
  const seen = new Set<string>()
  return rows.filter((row) => {
    const key = row.email.toLowerCase()
    if (seen.has(key)) return false
    seen.add(key)
    return true
  })
}

function invitationRow(invitation: Invitation): StaffRow {
  const metadata = invitation.metadata || {}
  const status = accountInvitationStatus(invitation)
  return {
    id: invitation.id,
    kind: 'invitation',
    first_name: String(metadata.first_name || ''),
    last_name: String(metadata.last_name || ''),
    email: invitation.email,
    timezone: typeof metadata.timezone === 'string' ? metadata.timezone : null,
    status: status === 'declined' ? 'declined' : 'invited',
    expired: status === 'expired',
    is_admin: invitation.role === 'admin',
    teaches: invitation.role === 'tutor',
    is_you: false,
    courses: [],
    invited_at: invitation.created_at,
  }
}

/** Everyone on the Tutors page: tutors, admins who teach, removed tutors and open invitations. */
async function tutorRows(accountId: string, youId: string): Promise<StaffRow[]> {
  const memberships = await loadMemberships(accountId, ['admin', 'tutor'])
  const wanted = memberships.filter((m) => (m.role === 'tutor') || (m.role === 'admin' && m.can_teach && m.status === 'active'))
  const profiles = new Map((await loadProfiles(wanted.map((m) => m.person_id))).map((p) => [p.id, p]))
  const courses = await loadCourses(accountId, wanted.filter((m) => m.status === 'active').map((m) => m.person_id))
  const rows: StaffRow[] = []
  const known = new Set<string>()
  for (const membership of wanted) {
    const profile = profiles.get(membership.person_id)
    if (!profile) continue
    if (profile.email) known.add(profile.email.toLowerCase())
    const active = membership.status === 'active' && profile.is_active !== false
    rows.push({
      id: profile.id,
      kind: 'person',
      first_name: profile.first_name || '',
      last_name: profile.last_name || '',
      email: profile.email || '',
      timezone: profile.timezone,
      status: active ? 'active' : 'removed',
      expired: false,
      is_admin: membership.role === 'admin',
      teaches: true,
      is_you: profile.id === youId,
      courses: active ? courses.get(profile.id) || [] : [],
      invited_at: null,
    })
  }
  for (const invitation of await loadInvitations(accountId, 'tutor')) {
    if (known.has(invitation.email.toLowerCase())) continue
    rows.push(invitationRow(invitation))
  }
  return rows.sort((a, b) => fullName(a).localeCompare(fullName(b)) || a.email.localeCompare(b.email))
}

/** Everyone on the Team page: admins and open admin invitations. */
async function teamRows(accountId: string, youId: string): Promise<StaffRow[]> {
  const memberships = (await loadMemberships(accountId, ['admin'])).filter((m) => m.status === 'active')
  const profiles = (await loadProfiles(memberships.map((m) => m.person_id))).filter((p) => p.is_active !== false)
  const can = new Map(memberships.map((m) => [m.person_id, m.can_teach]))
  const courses = await loadCourses(accountId, profiles.map((p) => p.id))
  const rows: StaffRow[] = profiles.map((profile) => ({
    id: profile.id,
    kind: 'person',
    first_name: profile.first_name || '',
    last_name: profile.last_name || '',
    email: profile.email || '',
    timezone: profile.timezone,
    status: 'active',
    expired: false,
    is_admin: true,
    teaches: can.get(profile.id) === true,
    is_you: profile.id === youId,
    courses: courses.get(profile.id) || [],
    invited_at: null,
  }))
  const known = new Set(rows.map((row) => row.email.toLowerCase()))
  for (const invitation of await loadInvitations(accountId, 'admin')) {
    if (!known.has(invitation.email.toLowerCase())) rows.push(invitationRow(invitation))
  }
  return rows.sort((a, b) => Number(b.is_you) - Number(a.is_you) || fullName(a).localeCompare(fullName(b)))
}

const listQuerySchema = z.object({
  status: z.enum(['all', 'active', 'invited', 'removed']).default('all'),
  q: z.string().trim().max(100).optional(),
})

function filterRows(rows: StaffRow[], query: z.infer<typeof listQuerySchema>) {
  const term = query.q?.toLowerCase()
  const matching = term ? rows.filter((row) => `${fullName(row)} ${row.email}`.toLowerCase().includes(term)) : rows
  // A declined invitation is an amber "not accepted" row, so it sits with Invited.
  const group = (row: StaffRow) => (row.status === 'declined' ? 'invited' : row.status)
  const counts = {
    all: matching.length,
    active: matching.filter((row) => group(row) === 'active').length,
    invited: matching.filter((row) => group(row) === 'invited').length,
    removed: matching.filter((row) => group(row) === 'removed').length,
  }
  const data = query.status === 'all' ? matching : matching.filter((row) => group(row) === query.status)
  return { data, counts, total: rows.length }
}

// GET /team-roster/tutors?status=&q= (TM-01, TM-02)
teamRosterRouter.get('/tutors', adminOnly, async (c) => {
  const parsed = listQuerySchema.safeParse({ status: c.req.query('status') || undefined, q: c.req.query('q') || undefined })
  if (!parsed.success) return c.json({ error: 'Invalid filter', code: 'VALIDATION_ERROR' }, 400)
  try {
    const account = c.get('account') as AccountContext
    const rows = await tutorRows(account.id, c.get('user').id)
    const { data, counts, total } = filterRows(rows, parsed.data)
    const me = (await loadMemberships(account.id, ['admin'])).find((m) => m.person_id === c.get('user').id)
    return c.json({ data, counts, has_tutors: total > 0, you_teach: me?.can_teach === true })
  } catch (error) {
    return failed(c, error, 'load tutors')
  }
})

// GET /team-roster/team (TM-07)
teamRosterRouter.get('/team', adminOnly, async (c) => {
  try {
    const account = c.get('account') as AccountContext
    return c.json({ data: await teamRows(account.id, c.get('user').id) })
  } catch (error) {
    return failed(c, error, 'load your team')
  }
})

type Found = { row: StaffRow; profile: Profile | null; invitation: Invitation | null }

async function findStaff(c: any, id: string, kind: 'tutors' | 'team'): Promise<Found | { error: Response }> {
  const notFound = { error: c.json({ error: 'Not found in your agency', code: 'NOT_FOUND' }, 404) as Response }
  if (!UUID_PATTERN.test(id)) return notFound
  const account = c.get('account') as AccountContext
  const rows = kind === 'tutors' ? await tutorRows(account.id, c.get('user').id) : await teamRows(account.id, c.get('user').id)
  const row = rows.find((item) => item.id === id)
  if (!row) return notFound
  if (row.kind === 'person') {
    const [profile] = await loadProfiles([id])
    return { row, profile: profile || null, invitation: null }
  }
  const invitation = rethrow(await supabase.from('account_invitations').select('id, role, email, status, expires_at, created_at, metadata')
    .eq('school_id', account.id).eq('id', id).maybeSingle()) as Invitation | null
  return invitation ? { row, profile: null, invitation } : notFound
}

// GET /team-roster/tutors/:id (TM-04)
teamRosterRouter.get('/tutors/:id', adminOnly, async (c) => {
  try {
    const found = await findStaff(c, c.req.param('id') as string, 'tutors')
    if ('error' in found) return found.error
    return c.json({ data: found.row })
  } catch (error) {
    return failed(c, error, 'load this tutor')
  }
})

const nameSchema = z.string().trim().max(100)
const personBodySchema = z.object({
  first_name: nameSchema.default(''),
  last_name: nameSchema.min(1),
  email: z.string().trim().toLowerCase().email().max(254),
  timezone: z.string().trim().max(64).nullish(),
  course_ids: z.array(z.string().regex(UUID_PATTERN)).max(100).default([]),
  confirm_admin: z.boolean().default(false),
})

type StaffKind = 'tutor' | 'admin'

// A held record (written for an imported student when invitations are off) is never
// emailed, so it is not a send and must not move the limit.
async function invitesSentLastHour(accountId: string) {
  const since = new Date(Date.now() - 60 * 60 * 1000).toISOString()
  const { count, error } = await supabase.from('account_invitations').select('id', { count: 'exact', head: true })
    .eq('school_id', accountId).gte('created_at', since).not('metadata', 'cs', HELD_INVITATION_JSON)
  if (error) throw error
  return count || 0
}

const LIMIT_RESPONSE = { error: "You've sent a lot of invitations. Try again in an hour.", code: 'INVITE_LIMIT' } as const

async function sendStaffInvitation(c: any, role: StaffKind, input: { email: string; first_name: string; last_name: string; timezone?: string | null; course_ids?: string[] }) {
  const account = c.get('account') as AccountContext
  const user = c.get('user')
  const appUrl = process.env.FRONTEND_URL?.replace(/\/$/, '')
  if (!appUrl) return { ok: false as const, response: c.json({ error: 'Invitations are not configured', code: 'INVITATIONS_UNAVAILABLE' }, 503) as Response }
  const school = rethrow(await supabase.from('schools').select('name').eq('id', account.id).maybeSingle()) as { name: string } | null
  const invitedByName = fullName(user) || 'Your admin'
  const durable = await createAccountInvitation({
    schoolId: account.id,
    invitedBy: user.id,
    role: role as 'tutor',
    email: input.email,
    metadata: {
      first_name: input.first_name,
      last_name: input.last_name,
      ...(input.timezone ? { timezone: input.timezone } : {}),
      ...(input.course_ids?.length ? { course_ids: input.course_ids } : {}),
      school_name: school?.name || '',
      invited_by_name: invitedByName,
    },
  })
  let emailSent = false
  try {
    await sendTutorInvitation({
      to: input.email,
      inviteUrl: `${appUrl}/invite?token=${encodeURIComponent(durable.token)}`,
      invitedByName,
      schoolName: school?.name || 'your agency',
      expiresAt: durable.expiresAt,
      role,
    })
    emailSent = true
  } catch (error) {
    console.error('[team-roster] Invitation email failed', { message: error instanceof Error ? error.message : 'unknown' })
  }
  return { ok: true as const, id: durable.invitation.id, emailSent, expiresAt: durable.expiresAt }
}

/** Looks the address up in this agency: who already holds it, in which role. */
async function holderOf(accountId: string, email: string) {
  // Emails are stored as typed in lower or mixed case; ilike with the address escaped matches without case, and `_` stays a plain character.
  const exact = email.trim().replace(/[\\%_]/g, (char) => `\\${char}`)
  const profiles = (rethrow(await supabase.from('user_profiles').select(PROFILE_COLUMNS).ilike('email', exact).limit(5)) as Profile[] | null) || []
  for (const profile of profiles) {
    // The role in this account comes from the membership, not from the profile:
    // a person can be a student here and a tutor in another account.
    const [membership] = (rethrow(await supabase.from('account_memberships').select('person_id, role, status, can_teach')
      .eq('school_id', accountId).eq('person_id', profile.id).eq('status', 'active')) as Membership[] | null) || []
    if (membership?.role === 'learner') return { kind: 'student' as const, profile }
    if (membership?.role === 'admin') return { kind: 'admin' as const, profile, membership }
    if (membership?.role === 'tutor') return { kind: 'tutor' as const, profile, membership }
  }
  return null
}

async function setCanTeach(accountId: string, personId: string, value: boolean) {
  const { error } = await supabase.from('account_memberships').update({ can_teach: value, updated_at: new Date().toISOString() } as any)
    .eq('school_id', accountId).eq('person_id', personId).eq('role', 'admin').eq('status', 'active')
  if (error) throw error
}

// A tutor is added to running product courses of this account: not an older subject, an archived course or the sample.
const courseChecks = async (accountId: string, ids: string[]) => {
  if (!ids.length) return true
  const found = (rethrow(await supabase.from('courses').select('id')
    .eq('school_id', accountId).eq('kind', 'course').eq('status', 'active').eq('is_sample', false).in('id', ids)) as Array<{ id: string }> | null) || []
  return found.length === new Set(ids).size
}

function problemMessage(parsed: { error: z.ZodError }) {
  const field = parsed.error.issues[0]?.path[0]
  if (field === 'email') return 'Check the email address.'
  if (field === 'last_name') return 'Add a last name.'
  return 'Check the details and try again.'
}

// POST /team-roster/tutors: Add tutor (TM-03). The tutor's own email, or any
// admin's, adds the teaching flag after a confirm and sends nothing (TM-10).
teamRosterRouter.post('/tutors', adminOnly, async (c) => {
  const parsed = personBodySchema.safeParse(await c.req.json().catch(() => null))
  if (!parsed.success) return c.json({ error: problemMessage(parsed), code: 'VALIDATION_ERROR', field: parsed.error.issues[0]?.path[0] ?? null }, 400)
  const input = parsed.data
  try {
    const account = c.get('account') as AccountContext
    const holder = await holderOf(account.id, input.email)
    if (holder?.kind === 'student') {
      return c.json({ error: 'This email belongs to a student in your agency. Use a different email for teaching.', code: 'EMAIL_IS_STUDENT' }, 409)
    }
    if (holder?.kind === 'tutor' || (holder?.kind === 'admin' && holder.membership.can_teach)) {
      return c.json({ error: `${fullName(holder.profile) || 'This person'} is already in your agency.`, code: 'ALREADY_IN_AGENCY', details: { id: holder.profile.id } }, 409)
    }
    if (holder?.kind === 'admin') {
      const isSelf = holder.profile.id === c.get('user').id
      if (!input.confirm_admin) {
        return c.json({ error: isSelf ? 'Add yourself as a tutor?' : `${fullName(holder.profile)} is already an admin here. Add them as a tutor too?`, code: 'ADMIN_CONFIRM_REQUIRED', details: { id: holder.profile.id, name: fullName(holder.profile), is_self: isSelf } }, 409)
      }
      await setCanTeach(account.id, holder.profile.id, true)
      return c.json({ data: { id: holder.profile.id, kind: 'person', invited: false, is_self: isSelf } }, 201)
    }
    if (!(await courseChecks(account.id, input.course_ids))) return c.json({ error: 'One of those courses is not in your agency.', code: 'COURSE_NOT_FOUND' }, 400)
    if (await invitesSentLastHour(account.id) >= INVITE_LIMIT_PER_HOUR) return c.json(LIMIT_RESPONSE, 429)
    const sent = await sendStaffInvitation(c, 'tutor', input)
    if (!sent.ok) return sent.response
    return c.json({ data: { id: sent.id, kind: 'invitation', invited: true, email_sent: sent.emailSent, expires_at: sent.expiresAt } }, 201)
  } catch (error) {
    return failed(c, error, 'add this tutor')
  }
})

// POST /team-roster/team: Add team member (TM-08).
teamRosterRouter.post('/team', adminOnly, async (c) => {
  const parsed = personBodySchema.pick({ first_name: true, last_name: true, email: true }).safeParse(await c.req.json().catch(() => null))
  if (!parsed.success) return c.json({ error: problemMessage(parsed), code: 'VALIDATION_ERROR', field: parsed.error.issues[0]?.path[0] ?? null }, 400)
  const input = parsed.data
  try {
    const account = c.get('account') as AccountContext
    const holder = await holderOf(account.id, input.email)
    if (holder?.kind === 'student') {
      return c.json({ error: 'This email belongs to a student in your agency. Use a different email for the team.', code: 'EMAIL_IS_STUDENT' }, 409)
    }
    if (holder) {
      return c.json({ error: `${fullName(holder.profile) || 'This person'} is already in your agency.`, code: 'ALREADY_IN_AGENCY', details: { id: holder.profile.id } }, 409)
    }
    if (await invitesSentLastHour(account.id) >= INVITE_LIMIT_PER_HOUR) return c.json(LIMIT_RESPONSE, 429)
    const sent = await sendStaffInvitation(c, 'admin', input)
    if (!sent.ok) return sent.response
    return c.json({ data: { id: sent.id, kind: 'invitation', invited: true, email_sent: sent.emailSent, expires_at: sent.expiresAt } }, 201)
  } catch (error) {
    return failed(c, error, 'add this team member')
  }
})

// POST /team-roster/me/teaching: Add me as a tutor (TM-10). No email, no invitation.
teamRosterRouter.post('/me/teaching', adminOnly, async (c) => {
  try {
    const account = c.get('account') as AccountContext
    await setCanTeach(account.id, c.get('user').id, true)
    return c.json({ data: { can_teach: true } })
  } catch (error) {
    return failed(c, error, 'add you as a tutor')
  }
})

const editBodySchema = z.object({
  first_name: nameSchema.optional(),
  last_name: nameSchema.min(1).optional(),
  timezone: z.string().trim().max(64).nullish(),
  email: z.string().trim().toLowerCase().email().max(254).optional(),
})

// PATCH /team-roster/tutors/:id: Edit tutor (TM-05). The email changes only
// while the invitation is not accepted; the invitation then goes to the new address.
teamRosterRouter.patch('/tutors/:id', adminOnly, async (c) => {
  const parsed = editBodySchema.safeParse(await c.req.json().catch(() => null))
  if (!parsed.success) return c.json({ error: problemMessage(parsed), code: 'VALIDATION_ERROR', field: parsed.error.issues[0]?.path[0] ?? null }, 400)
  const input = parsed.data
  try {
    const found = await findStaff(c, c.req.param('id') as string, 'tutors')
    if ('error' in found) return found.error
    const account = c.get('account') as AccountContext
    const { row, invitation } = found
    if (row.status === 'removed') return c.json({ error: 'Invite this tutor again before editing them.', code: 'TUTOR_REMOVED' }, 409)
    if (input.email && row.kind === 'person' && input.email !== row.email.toLowerCase()) {
      return c.json({ error: `${row.first_name || 'This tutor'} manages their own email now.`, code: 'EMAIL_LOCKED' }, 409)
    }
    if (row.kind === 'person') {
      const patch: Record<string, unknown> = {}
      if (input.first_name !== undefined) patch.first_name = input.first_name
      if (input.last_name !== undefined) patch.last_name = input.last_name
      if (input.timezone !== undefined) patch.timezone = input.timezone
      // Name and timezone belong to the person and are shared by every account
      // they are in, so only the account they signed up in writes them. For any
      // other account the edit changes nothing shared and answers like any
      // other successful edit.
      if (Object.keys(patch).length && !(found.profile && found.profile.school_id !== account.id)) {
        const { error } = await supabase.from('user_profiles').update({ ...patch, updated_at: new Date().toISOString() } as any).eq('id', row.id).eq('school_id', account.id)
        if (error) throw error
      }
      return c.json({ data: { id: row.id } })
    }
    const metadata = { ...(invitation?.metadata || {}) } as Record<string, unknown>
    if (input.first_name !== undefined) metadata.first_name = input.first_name
    if (input.last_name !== undefined) metadata.last_name = input.last_name
    if (input.timezone !== undefined) metadata.timezone = input.timezone
    if (input.email && input.email !== row.email.toLowerCase()) {
      if (await invitesSentLastHour(account.id) >= INVITE_LIMIT_PER_HOUR) return c.json(LIMIT_RESPONSE, 429)
      const taken = await holderOf(account.id, input.email)
      if (taken) return c.json({ error: `${fullName(taken.profile) || 'This person'} is already in your agency.`, code: 'ALREADY_IN_AGENCY' }, 409)
      await withdrawInvitation(account.id, invitation as Invitation)
      const sent = await sendStaffInvitation(c, 'tutor', {
        email: input.email,
        first_name: String(metadata.first_name || ''),
        last_name: String(metadata.last_name || ''),
        timezone: typeof metadata.timezone === 'string' ? metadata.timezone : null,
        course_ids: Array.isArray(metadata.course_ids) ? metadata.course_ids as string[] : [],
      })
      if (!sent.ok) return sent.response
      return c.json({ data: { id: sent.id } })
    }
    const { error } = await db.from('account_invitations').update({ metadata, updated_at: new Date().toISOString() }).eq('id', row.id).eq('school_id', account.id)
    if (error) throw error
    return c.json({ data: { id: row.id } })
  } catch (error) {
    return failed(c, error, 'save these changes')
  }
})

/** Stops an open invitation link at once (resend, new address and remove all use it). */
async function withdrawInvitation(accountId: string, invitation: Invitation) {
  const { error } = await db.from('account_invitations').update({ status: 'revoked', updated_at: new Date().toISOString() })
    .eq('id', invitation.id).eq('school_id', accountId).in('status', ['pending', 'declined'])
  if (error) throw error
  if (invitation.role === 'tutor') {
    await db.from('tutor_invites').update({ status: 'revoked', updated_at: new Date().toISOString() })
      .eq('school_id', accountId).eq('email', invitation.email.toLowerCase()).eq('status', 'pending')
  }
}

async function resend(c: any, kind: 'tutors' | 'team') {
  try {
    const found = await findStaff(c, c.req.param('id') as string, kind)
    if ('error' in found) return found.error
    const { row, invitation } = found
    const account = c.get('account') as AccountContext
    if (row.status === 'removed' && row.email && c.req.path.endsWith('/invite-again')) {
      // A removed tutor gets a new invitation; their old courses are not given back (TM-06).
      if (await invitesSentLastHour(account.id) >= INVITE_LIMIT_PER_HOUR) return c.json(LIMIT_RESPONSE, 429)
      const sent = await sendStaffInvitation(c, 'tutor', { email: row.email, first_name: row.first_name, last_name: row.last_name, timezone: row.timezone })
      if (!sent.ok) return sent.response
      return c.json({ data: { id: sent.id, email: row.email, email_sent: sent.emailSent, expires_at: sent.expiresAt } }, 201)
    }
    if (!invitation || (row.status !== 'invited' && row.status !== 'declined')) {
      return c.json({ error: 'This person has already joined.', code: 'ALREADY_ACCEPTED' }, 409)
    }
    // Resend needs an open invitation; Invite again follows a decline.
    const again = c.req.path.endsWith('/invite-again')
    if (again !== (row.status === 'declined')) {
      return c.json({ error: again ? 'This invitation is still open.' : 'This invitation was declined. Invite them again.', code: 'WRONG_STATE' }, 409)
    }
    if (!again && Date.now() - Date.parse(invitation.created_at) < RESEND_COOLDOWN_MS && !row.expired) {
      return c.json({ error: 'Sent less than an hour ago.', code: 'RECENTLY_SENT', data: { retry_at: new Date(Date.parse(invitation.created_at) + RESEND_COOLDOWN_MS).toISOString() } }, 429)
    }
    if (await invitesSentLastHour(account.id) >= INVITE_LIMIT_PER_HOUR) return c.json(LIMIT_RESPONSE, 429)
    const metadata = invitation.metadata || {}
    const sent = await sendStaffInvitation(c, kind === 'team' ? 'admin' : 'tutor', {
      email: invitation.email,
      first_name: String(metadata.first_name || ''),
      last_name: String(metadata.last_name || ''),
      timezone: typeof metadata.timezone === 'string' ? metadata.timezone : null,
      course_ids: Array.isArray(metadata.course_ids) ? metadata.course_ids as string[] : [],
    })
    if (!sent.ok) return sent.response
    return c.json({ data: { id: sent.id, email: invitation.email, email_sent: sent.emailSent, expires_at: sent.expiresAt } })
  } catch (error) {
    return failed(c, error, 'send the invitation')
  }
}

teamRosterRouter.post('/tutors/:id/resend', adminOnly, (c) => resend(c, 'tutors'))
teamRosterRouter.post('/tutors/:id/invite-again', adminOnly, (c) => resend(c, 'tutors'))
teamRosterRouter.post('/team/:id/resend', adminOnly, (c) => resend(c, 'team'))
teamRosterRouter.post('/team/:id/invite-again', adminOnly, (c) => resend(c, 'team'))

const removeBodySchema = z.object({
  reassign: z.record(z.string().regex(UUID_PATTERN), z.string().regex(UUID_PATTERN)).default({}),
})

/**
 * Remove a tutor or admin, or stop an admin teaching (TM-06, TM-09, TM-10).
 * Courses the person teaches need a new tutor each (the reassign map), and a
 * lesson still to come moves with its course.
 */
async function removePerson(c: any, kind: 'tutors' | 'team') {
  const parsed = removeBodySchema.safeParse(await c.req.json().catch(() => ({})))
  if (!parsed.success) return c.json({ error: 'Check the new tutors.', code: 'VALIDATION_ERROR' }, 400)
  try {
    const found = await findStaff(c, c.req.param('id') as string, kind)
    if ('error' in found) return found.error
    const { row, invitation } = found
    const account = c.get('account') as AccountContext
    const youId = c.get('user').id

    if (row.kind === 'invitation') {
      await withdrawInvitation(account.id, invitation as Invitation)
      return c.json({ data: { removed: true, moved: [] } })
    }
    // On Tutors, an admin row means Stop teaching; leaving the agency is on Team.
    const stopOnly = kind === 'tutors' && row.is_admin
    if (kind === 'team') {
      if (row.id === youId) return c.json({ error: "You can't remove yourself. Another admin must.", code: 'CANNOT_REMOVE_SELF' }, 403)
      const admins = (await loadMemberships(account.id, ['admin'])).filter((m) => m.status === 'active')
      if (admins.length <= 1) return c.json({ error: 'There must be at least one admin.', code: 'LAST_ADMIN' }, 403)
    }
    if (row.status === 'removed') return c.json({ error: 'Already removed.', code: 'WRONG_STATE' }, 409)

    const live = rethrow(await supabase.from('live_classes').select('id').eq('school_id', account.id).eq('tutor_id', row.id).eq('status', 'live').limit(1)) as Array<{ id: string }> | null
    if (live?.length) {
      return c.json({ error: `${row.first_name || 'This person'} is teaching a lesson now. Remove them after it ends.`, code: 'TEACHING_NOW' }, 409)
    }

    const taught = row.courses
    const reassign = parsed.data.reassign
    const missing = taught.filter((course) => !reassign[course.id])
    if (missing.length) {
      return c.json({ error: 'Choose a new tutor for every course.', code: 'REASSIGN_REQUIRED', details: { courses: missing } }, 409)
    }
    const targets = new Set(Object.values(reassign))
    const people = new Map((await tutorRows(account.id, youId)).filter((item) => item.kind === 'person' && item.status === 'active' && item.id !== row.id).map((item) => [item.id, item]))
    if ([...targets].some((id) => !people.has(id))) return c.json({ error: 'Choose a tutor in your agency.', code: 'TUTOR_NOT_FOUND' }, 400)

    const moved: Array<{ course_id: string; course_name: string; tutor_id: string; tutor_name: string }> = []
    for (const course of taught) {
      const target = reassign[course.id]
      const { error } = await supabase.from('tutor_course_assignments')
        .upsert({ school_id: account.id, course_id: course.id, tutor_id: target, assigned_by: youId }, { onConflict: 'tutor_id,course_id', ignoreDuplicates: true })
      if (error) throw error
      const lessons = await supabase.from('live_classes').update({ tutor_id: target } as any)
        .eq('school_id', account.id).eq('course_id', course.id).eq('tutor_id', row.id).eq('status', 'scheduled').gte('scheduled_at', new Date().toISOString())
      if (lessons.error) throw lessons.error
      moved.push({ course_id: course.id, course_name: course.name, tutor_id: target, tutor_name: fullName(people.get(target) as StaffRow) })
    }
    // Every assignment goes, including those on archived courses nobody was asked about.
    {
      const { error } = await supabase.from('tutor_course_assignments').delete().eq('school_id', account.id).eq('tutor_id', row.id)
      if (error) throw error
    }

    if (stopOnly) {
      await setCanTeach(account.id, row.id, false)
      return c.json({ data: { removed: false, stopped_teaching: true, moved } })
    }
    const { data: removal, error: removalError } = await db.rpc('remove_user_from_school', { p_target_user_id: row.id, p_school_id: account.id })
    if (removalError) throw removalError
    if (!removal?.found) return c.json({ error: 'Not found in your agency', code: 'NOT_FOUND' }, 404)
    // The sign-in hint moves to the person's earliest remaining account, or clears when there is none.
    await syncSignInHint('team-roster', removal.supabase_auth_id, removal.remaining_school_id ?? null)
    return c.json({ data: { removed: true, stopped_teaching: false, moved } })
  } catch (error) {
    return failed(c, error, 'remove this person')
  }
}

teamRosterRouter.post('/tutors/:id/remove', adminOnly, (c) => removePerson(c, 'tutors'))
teamRosterRouter.post('/team/:id/remove', adminOnly, (c) => removePerson(c, 'team'))
