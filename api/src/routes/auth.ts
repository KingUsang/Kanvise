import { Hono } from 'hono'
import { z } from 'zod'
import { supabase } from '../lib/supabase'
import { trackServerEvent } from '../lib/analytics'
import { jwtVerificationMiddleware, profileResolutionMiddleware, tenantMiddleware, Variables } from '../middleware/auth'
import { ensureWelcomeEmail } from '../emails/ensure-welcome-email'
import type { TablesUpdate } from '../lib/database.types'
import { createHash } from 'node:crypto'
import { isTimezone } from '../lib/account-settings'
import { normalizeInternationalPhone } from '../lib/school-profile'
import { acceptAccountInvitationForPerson, accountInvitationStatus, consumeAccountInvitation, findAccountInvitation, invitationFailureResponse, invitationTokenHash } from '../lib/account-invitations'
import { syncSignInHint } from '../lib/account-hint'

export const authRouter = new Hono<{ Variables: Variables }>()

const profileNameSchema = z.string().trim().max(100)
// Runtime shape of POST /auth/profile/init. Unknown keys (for example the email
// the register page sends) are ignored because none are forwarded; every value
// that is used is bounded.
const profileInitSchema = z.object({
  flow: z.string().max(32).nullish(),
  first_name: profileNameSchema.nullish(),
  last_name: profileNameSchema.nullish(),
  account_invitation_token: z.string().max(256).nullish(),
  student_registration_token: z.string().max(256).nullish(),
})
// PATCH /auth/me edits only these columns; anything else is a 400.
const profileEditSchema = z.object({
  first_name: profileNameSchema.min(1),
  last_name: profileNameSchema.min(1),
  bio: z.string().trim().max(2000),
  // 12 CFG-P: what students see, the person's own timezone and WhatsApp number.
  // An empty value clears the field.
  display_name: z.string().trim().max(60).transform((value) => value || null),
  timezone: z.string().trim().max(64).refine((value) => !value || isTimezone(value)).transform((value) => value || null),
  whatsapp_number: z.string().trim().max(30).transform((value, ctx) => {
    try { return normalizeInternationalPhone(value, 'whatsapp_number') } catch (error) {
      ctx.addIssue({ code: 'custom', message: error instanceof Error ? error.message : 'Invalid number' })
      return z.NEVER
    }
  }),
}).partial().strict()

const invitationTokenBodySchema = z.object({ token: z.string().max(256) })
const profileActivateSchema = z.object({
  first_name: profileNameSchema.min(1),
  last_name: profileNameSchema.min(1),
  account_invitation_token: z.string().max(256).nullish(),
})

const INVITATION_LOOKUP_UNAVAILABLE = {
  error: 'We could not check this invitation right now. Try again shortly.',
  code: 'INVITATION_LOOKUP_UNAVAILABLE',
  retryable: true,
}

// Auth metadata mirrors profile data into the session. A failed sync must not
// fail the request (the profile row is the source of truth), but it must be
// visible to operators.
async function syncAuthMetadata(label: string, authId: string, attributes: Parameters<typeof supabase.auth.admin.updateUserById>[1]) {
  try {
    const { error } = await supabase.auth.admin.updateUserById(authId, attributes)
    if (error) {
      console.error(`[${label}] Auth metadata update failed`, { status: (error as any).status, code: (error as any).code, message: error.message })
      return false
    }
    return true
  } catch (error) {
    console.error(`[${label}] Auth metadata update threw`, { message: error instanceof Error ? error.message : 'unknown' })
    return false
  }
}

type InvitationLookup = { ok: true; invitation: any } | { ok: false }

// Lookup failures are dependency errors, not invalid links.
async function lookupInvitation(label: string, token: string): Promise<InvitationLookup> {
  try {
    return { ok: true, invitation: await findAccountInvitation(token) }
  } catch (error) {
    console.error(`[${label}] Invitation lookup failed`, { message: error instanceof Error ? error.message : 'unknown' })
    return { ok: false }
  }
}

/**
 * The admin picked a timezone and courses when adding the tutor (19 TM-03).
 * They apply once the tutor accepts. A failure here never blocks the sign-up.
 * A person who already had a profile keeps their own timezone: only the
 * course assignments for the inviting account are applied for them.
 */
async function applyInvitedTutorSetup(
  invitation: { school_id: string; invited_by?: string | null; metadata?: unknown },
  profile: { id: string },
  options: { timezone: boolean } = { timezone: true },
) {
  const metadata = (invitation.metadata || {}) as { timezone?: unknown; course_ids?: unknown }
  try {
    if (options.timezone && typeof metadata.timezone === 'string' && metadata.timezone) {
      await supabase.from('user_profiles').update({ timezone: metadata.timezone } as any).eq('id', profile.id)
    }
    const courseIds = Array.isArray(metadata.course_ids) ? metadata.course_ids.filter((id): id is string => typeof id === 'string').slice(0, 100) : []
    if (courseIds.length) {
      // Only running product courses can be taught: not the sample, an archived course or an older subject.
      const { data: courses } = await supabase.from('courses').select('id')
        .eq('school_id', invitation.school_id).eq('kind', 'course').eq('status', 'active').eq('is_sample', false).in('id', courseIds)
      const rows = (courses || []).map((course) => ({
        school_id: invitation.school_id, course_id: course.id, tutor_id: profile.id, assigned_by: invitation.invited_by,
      }))
      if (rows.length) await supabase.from('tutor_course_assignments').upsert(rows as any, { onConflict: 'tutor_id,course_id', ignoreDuplicates: true })
    }
  } catch (error) {
    console.error('[auth/profile/init] Invited tutor setup failed', { message: error instanceof Error ? error.message : 'unknown' })
  }
}

type PersonLookup = { ok: true; needsSignIn: boolean } | { ok: false }

/**
 * Whether the invited person must sign in to accept instead of setting a new
 * password: a finished profile with a sign-in exists for this invitation's
 * email (the profile is active and, for a student, the invitation was already
 * accepted once). The answer only ever goes back for a valid, email-bound
 * invitation token, which only the invited address receives, and only to choose
 * controls on that person's own invitation page. No inviter-facing route
 * returns it. The email match is case-insensitive and escapes `%`, `_` and `\`
 * so the address matches literally.
 */
async function invitedPersonNeedsSignIn(email: string): Promise<PersonLookup> {
  try {
    const exact = email.trim().replace(/[\\%_]/g, (char) => `\\${char}`)
    const { data, error } = await supabase.from('user_profiles')
      .select('id, supabase_auth_id, is_active, role, onboarding_status')
      .ilike('email', exact)
      .limit(5)
    if (error) throw error
    const needsSignIn = (data || []).some((profile: any) =>
      Boolean(profile.supabase_auth_id) && profile.is_active === true && (profile.role !== 'student' || profile.onboarding_status === 'active'))
    return { ok: true, needsSignIn }
  } catch (error) {
    console.error('[auth/invitation] Sign-in lookup failed', { message: error instanceof Error ? error.message : 'unknown' })
    return { ok: false }
  }
}

const invitationStarts = new Map<string, { count: number; resetAt: number }>()

// The legacy signed tutor invite (POST /auth/tutor-invite/preview and the
// invite_token branch of /auth/profile/init) was retired (DEV-SEC-008,
// DEV-AUTH-002). Tutors join only through durable account invitations.
authRouter.post('/invitation/preview', async (c) => {
  const parsedToken = invitationTokenBodySchema.safeParse(await c.req.json().catch(() => null))
  const token = parsedToken.success ? parsedToken.data.token : ''
  const lookup = await lookupInvitation('auth/invitation/preview', token)
  if (!lookup.ok) return c.json(INVITATION_LOOKUP_UNAVAILABLE, 503)
  const invitation = lookup.invitation
  if (!invitation) return c.json({ error: 'This invitation link is invalid', code: 'INVITATION_INVALID' }, 404)

  const status = accountInvitationStatus(invitation)
  const school = Array.isArray(invitation.school) ? invitation.school[0] : invitation.school
  const person = await invitedPersonNeedsSignIn(String(invitation.email))
  if (!person.ok) return c.json(INVITATION_LOOKUP_UNAVAILABLE, 503)
  return c.json({ data: {
    sign_in_required: person.needsSignIn,
    role: invitation.role,
    email: invitation.email,
    school_name: school?.name || 'your tutoring agency',
    status,
    expires_at: invitation.expires_at,
    metadata: invitation.metadata || {},
  } })
})

// A person declines an invitation by its link (19 TM-11). Final for that link.
authRouter.post('/invitation/decline', async (c) => {
  const parsedToken = invitationTokenBodySchema.safeParse(await c.req.json().catch(() => null))
  const token = parsedToken.success ? parsedToken.data.token : ''
  const lookup = await lookupInvitation('auth/invitation/decline', token)
  if (!lookup.ok) return c.json(INVITATION_LOOKUP_UNAVAILABLE, 503)
  if (!lookup.invitation) return c.json({ error: 'This invitation link is invalid', code: 'INVITATION_INVALID' }, 404)
  const { data, error } = await (supabase as any).rpc('decline_account_invitation', { p_token_hash: invitationTokenHash(token) })
  if (error) {
    console.error('[auth/invitation/decline] Decline failed', { code: error.code })
    return c.json(INVITATION_LOOKUP_UNAVAILABLE, 503)
  }
  trackServerEvent('invitation_declined', `anon:invitation:${lookup.invitation.id}`, { account_id: lookup.invitation.school_id, invitation_type: lookup.invitation.role })
  return c.json({ data: { status: data } })
})

authRouter.post('/invitation/start', async (c) => {
  const parsedToken = invitationTokenBodySchema.safeParse(await c.req.json().catch(() => null))
  const token = parsedToken.success ? parsedToken.data.token : ''
  const lookup = await lookupInvitation('auth/invitation/start', token)
  if (!lookup.ok) return c.json(INVITATION_LOOKUP_UNAVAILABLE, 503)
  const invitation = lookup.invitation
  if (!invitation) return c.json({ error: 'This invitation link is invalid', code: 'INVITATION_INVALID' }, 404)
  const rateKey = invitationTokenHash(token)
  const now = Date.now()
  const bucket = invitationStarts.get(rateKey)
  if (bucket && bucket.resetAt > now && bucket.count >= 5) {
    return c.json({ error: 'Too many invitation attempts. Wait a few minutes and try again.', code: 'INVITATION_RATE_LIMITED' }, 429)
  }
  invitationStarts.set(rateKey, bucket && bucket.resetAt > now
    ? { ...bucket, count: bucket.count + 1 }
    : { count: 1, resetAt: now + 10 * 60_000 })
  if (invitation.status !== 'pending') return c.json({ error: 'This invitation is no longer pending', code: `INVITATION_${String(invitation.status).toUpperCase()}` }, 409)
  if (new Date(invitation.expires_at).getTime() <= Date.now()) {
    await (supabase as any).from('account_invitations').update({ status: 'expired', updated_at: new Date().toISOString() }).eq('id', invitation.id).eq('status', 'pending')
    return c.json({ error: 'This invitation has expired', code: 'INVITATION_EXPIRED' }, 410)
  }

  // Someone who must sign in accepts by signing in. A magic link would send
  // them through the new-person form and replace their password.
  const person = await invitedPersonNeedsSignIn(String(invitation.email))
  if (!person.ok) return c.json(INVITATION_LOOKUP_UNAVAILABLE, 503)
  if (person.needsSignIn) return c.json({ error: 'Sign in to accept this invitation.', code: 'INVITATION_SIGN_IN_REQUIRED' }, 409)

  const frontendUrl = process.env.FRONTEND_URL?.replace(/\/$/, '')
  if (!frontendUrl) return c.json({ error: 'Invitations are temporarily unavailable' }, 503)
  // Keep the existing allow-listed callback URL. It hands the browser off to
  // the invitation callback because Supabase action links finish with an
  // implicit-grant session in the URL fragment (`#access_token=...`).
  const redirectTo = `${frontendUrl}/api/auth/callback?account_invitation_token=${encodeURIComponent(token)}`
  // A previous attempt may have created the provider user and then failed to
  // record it. Retrying as a magic link for that same user keeps the start
  // repeatable instead of failing on "already registered".
  const linkOptions = {
    redirectTo,
    data: {
      ...(invitation.metadata || {}),
      invitation_role: invitation.role,
      school_id: invitation.school_id,
    },
  }
  let linkType: 'invite' | 'magiclink' = invitation.supabase_auth_id ? 'magiclink' : 'invite'
  let { data: generated, error } = await supabase.auth.admin.generateLink({ type: linkType, email: invitation.email, options: linkOptions })
  if ((error || !generated?.properties?.action_link) && linkType === 'invite') {
    linkType = 'magiclink'
    ;({ data: generated, error } = await supabase.auth.admin.generateLink({ type: linkType, email: invitation.email, options: linkOptions }))
  }
  if (error || !generated?.properties?.action_link || !generated.user) {
    console.error('[auth/invitation/start] generateLink failed', {
      invitationId: invitation.id,
      role: invitation.role,
      status: (error as any)?.status,
      code: (error as any)?.code,
      message: error?.message || 'missing action link',
    })
    // Provider detail stays in the server log; the caller gets a stable code.
    return c.json({ error: 'We could not start this invitation right now', code: 'INVITATION_START_FAILED' }, 502)
  }

  const actionUrl = new URL(generated.properties.action_link)
  console.info('[auth/invitation/start] generated action link', {
    invitationId: invitation.id,
    role: invitation.role,
    host: actionUrl.host,
    path: actionUrl.pathname,
    hasRedirect: actionUrl.searchParams.has('redirect_to'),
  })

  // The invitation and the roster profile are recorded together; a failure
  // here leaves the invitation pending so the same link can be requested again.
  const { data: recorded, error: updateError } = await (supabase as any).rpc('record_invitation_start', {
    p_invitation_id: invitation.id,
    p_supabase_auth_id: generated.user.id,
  })
  if (updateError || !recorded?.recorded) {
    console.error('[auth/invitation/start] Could not record start', { invitationId: invitation.id, code: updateError?.code })
    return c.json({ error: 'We could not start this invitation right now. Try again shortly.', code: 'INVITATION_START_FAILED', retryable: true }, 503)
  }

  return c.json({ data: { action_url: generated.properties.action_link } })
})

async function deliverWelcome(profile: any, email: string, invited = false) {
  try {
    const frontendUrl = process.env.FRONTEND_URL
    if (!frontendUrl) throw new Error('FRONTEND_URL is required for welcome email delivery')
    const base = frontendUrl.replace(/\/$/, '')
    const dashboardUrl = profile.role === 'student' ? `${base}/dashboard/student` : `${base}/dashboard`
    return await ensureWelcomeEmail({
      profileId: profile.id,
      recipientEmail: email,
      firstName: profile.first_name,
      dashboardUrl,
      role: profile.role,
      invited,
    })
  } catch (error) {
    console.error('[auth/profile/init] Welcome email failed:', error)
    return { sent: false, id: null, alreadySent: false }
  }
}

authRouter.use('*', jwtVerificationMiddleware)
authRouter.use('*', profileResolutionMiddleware)
authRouter.use('*', tenantMiddleware)

type AcceptedInvitation = Awaited<ReturnType<typeof acceptAccountInvitationForPerson>>

/**
 * Joins a signed-in person to the inviting account. `person` comes from the
 * verified token and the profile it resolves to, never from a request body.
 * `alreadyAccepted` is true for a replay of a link that was answered before:
 * the join is a success that changes nothing, so the invited courses are not
 * given back a second time.
 */
async function acceptForPerson(
  label: string,
  person: { id: string; supabase_auth_id: string },
  token: string,
  alreadyAccepted: boolean,
): Promise<{ ok: true; accepted: AcceptedInvitation } | { ok: false; failure: ReturnType<typeof invitationFailureResponse> }> {
  let accepted: AcceptedInvitation
  try {
    accepted = await acceptAccountInvitationForPerson(token, person.id)
  } catch (error) {
    if (!(error instanceof Error) || error.name !== 'InvitationRejectedError') {
      console.error(`[${label}] Accept failed`, { message: (error as any)?.message || 'unknown' })
    }
    return { ok: false, failure: invitationFailureResponse(error) }
  }
  if (accepted.role === 'tutor' && !alreadyAccepted) {
    await applyInvitedTutorSetup({ school_id: accepted.school_id, invited_by: accepted.invited_by, metadata: accepted.metadata }, person, { timezone: false })
  }
  await syncSignInHint(label, person.supabase_auth_id, accepted.school_id, { onlyIfEmpty: true })
  return { ok: true, accepted }
}

// A person who already has a Kanvise sign-in accepts an invitation from
// another account (19 TM-08, 21 AU-07). The person is the verified user: the
// body carries only the link token. Answering the same link twice is a success.
authRouter.post('/invitation/accept', async (c) => {
  const parsedToken = invitationTokenBodySchema.safeParse(await c.req.json().catch(() => null))
  const token = parsedToken.success ? parsedToken.data.token : ''
  const lookup = await lookupInvitation('auth/invitation/accept', token)
  if (!lookup.ok) return c.json(INVITATION_LOOKUP_UNAVAILABLE, 503)
  const invitation = lookup.invitation
  if (!invitation) return c.json({ error: 'This invitation link is invalid', code: 'INVITATION_INVALID' }, 404)
  const user = c.get('user')
  const result = await acceptForPerson('auth/invitation/accept', { id: user.id, supabase_auth_id: user.supabase_auth_id }, token, invitation.status === 'accepted')
  if (!result.ok) return c.json(result.failure.body, result.failure.status)
  const { accepted } = result
  return c.json({ data: { status: 'accepted', role: accepted.role, school_id: accepted.school_id, school_name: accepted.school_name } })
})

authRouter.post('/profile/init', async (c) => {
  const parsedBody = profileInitSchema.safeParse(await c.req.json().catch(() => null))
  if (!parsedBody.success) return c.json({ error: 'Invalid registration details', code: 'VALIDATION_ERROR' }, 400)
  const { flow, account_invitation_token, student_registration_token } = parsedBody.data
  const first_name = parsedBody.data.first_name ?? ''
  const last_name = parsedBody.data.last_name ?? ''
  const user = c.get('user')
  const jwtPayload = c.get('jwt_payload')
  const supabaseAuthId = user.supabase_auth_id
  const email = jwtPayload.email

  if (!email) {
    return c.json({ error: 'Authenticated user has no email address' }, 400)
  }

  if (!first_name || !last_name) {
    return c.json({ error: 'First name and last name are required' }, 400)
  }

  let accountInvitation: any = null
  if (account_invitation_token) {
    accountInvitation = await findAccountInvitation(String(account_invitation_token)).catch(() => null)
    if (!accountInvitation) return c.json({ error: 'This invitation is invalid' }, 400)
    if (((flow === 'student' || flow === 'tutor') && accountInvitation.role !== flow) || (flow === 'team' && accountInvitation.role !== 'admin')) return c.json({ error: 'This invitation does not match the requested account type' }, 400)
    if (String(accountInvitation.email).toLowerCase() !== String(email).toLowerCase()) return c.json({ error: 'This invitation was sent to a different email address' }, 403)
    const replay = accountInvitation.status === 'accepted' && accountInvitation.supabase_auth_id === supabaseAuthId
    if (!replay && (accountInvitation.status !== 'pending' || new Date(accountInvitation.expires_at).getTime() <= Date.now())) return c.json({ error: 'This invitation is no longer active' }, 400)
  }

  let role: 'admin' | 'tutor' | 'student'
  let studentIntent: any = null
  if (flow === 'centre' || flow === 'independent') role = 'admin'
  else if (flow === 'tutor') role = 'tutor'
  else if (flow === 'team' && accountInvitation?.role === 'admin') role = 'admin'
  else if (flow === 'student' && accountInvitation?.role === 'student') role = 'student'
  else if (flow === 'student' && typeof student_registration_token === 'string') {
    const tokenHash = createHash('sha256').update(student_registration_token).digest('hex')
    const intents = (supabase as any).from('registration_intents')
    const { data: intent, error: intentError } = await intents.select('*').eq('token_hash', tokenHash).eq('kind', 'student').is('consumed_at', null).gt('expires_at', new Date().toISOString()).maybeSingle()
    if (intentError) {
      console.error('[auth/profile/init] Registration intent lookup failed', { code: intentError.code })
      return c.json({ error: 'Registration is temporarily unavailable. Please try again.', code: 'REGISTRATION_UNAVAILABLE', retryable: true }, 503)
    }
    if (!intent) return c.json({ error: 'Student registration has expired. Return to the class or mock and try again.' }, 400)
    studentIntent = intent
    role = 'student'
  } else return c.json({ error: 'A valid registration flow is required' }, 400)

  // A team member joins an existing account (19 TM-08), unlike the flows
  // above that create a new one for the admin.
  const joinsAsTeamMember = role === 'admin' && accountInvitation?.role === 'admin'
  if (role === 'tutor' && (!accountInvitation || accountInvitation.role !== 'tutor')) {
    return c.json({ error: 'A tutor invitation from your tutoring agency is required', code: 'TUTOR_INVITATION_REQUIRED' }, 400)
  }

  const { data: existingProfile } = await supabase
    .from('user_profiles')
    .select('*')
    .eq('supabase_auth_id', supabaseAuthId)
    .maybeSingle()

  if (existingProfile) {
    // A finished person (not a student who has yet to accept) answering an
    // invitation from another account joins it. Their profile, role and other
    // accounts are not touched, so the one-account checks below do not apply.
    // The self sign-up flows (centre, independent, student registration) still
    // keep them: those belong to the sign-up redesign.
    const completedPerson = existingProfile.role !== 'student' || existingProfile.onboarding_status === 'active'
    if (accountInvitation && completedPerson && (flow === 'tutor' || flow === 'team' || flow === 'student')) {
      const joined = await acceptForPerson(
        'auth/profile/init',
        { id: existingProfile.id, supabase_auth_id: supabaseAuthId },
        String(account_invitation_token),
        accountInvitation.status === 'accepted',
      )
      if (!joined.ok) return c.json(joined.failure.body, joined.failure.status)
      return c.json({
        profile: existingProfile,
        created: false,
        invitation: { status: 'accepted', role: joined.accepted.role, school_id: joined.accepted.school_id, school_name: joined.accepted.school_name },
        welcome_email_sent: false,
        welcome_email_id: null,
        welcome_email_already_sent: false,
      })
    }
    const invitedSchoolId = accountInvitation?.school_id
    if (role === 'tutor' && (existingProfile.role !== 'tutor' || existingProfile.school_id !== invitedSchoolId)) {
      return c.json({ error: 'This Kanvise account already belongs to a different tutoring agency' }, 409)
    }
    if (joinsAsTeamMember && (existingProfile.role !== 'admin' || existingProfile.school_id !== invitedSchoolId)) {
      return c.json({ error: 'This Kanvise account already belongs to a different tutoring agency' }, 409)
    }
    if (role !== 'tutor' && existingProfile.role !== role) {
      return c.json({ error: `This email already belongs to a ${existingProfile.role} account` }, 409)
    }
    if (accountInvitation) {
      try {
        await consumeAccountInvitation(String(account_invitation_token), email, supabaseAuthId)
      } catch (consumeError) {
        const failure = invitationFailureResponse(consumeError)
        return c.json(failure.body, failure.status)
      }
    }
    const welcome = await deliverWelcome(existingProfile, email, Boolean(accountInvitation))
    return c.json({
      profile: existingProfile,
      created: false,
      welcome_email_sent: welcome.sent,
      welcome_email_id: welcome.id,
      welcome_email_already_sent: welcome.alreadySent,
    })
  }

  // Google invitation sign-in does not pass through the admin-generated
  // email action link, so bind the verified Google identity to the existing
  // roster profile only after the durable invitation and email both match.
  if (role === 'student' && accountInvitation?.student_profile_id) {
    // Activation and invitation consumption are one database transaction.
    const { data: completed, error: completeError } = await (supabase as any).rpc('complete_student_invitation', {
      p_token_hash: invitationTokenHash(String(account_invitation_token)),
      p_email: email,
      p_supabase_auth_id: supabaseAuthId,
      p_first_name: first_name,
      p_last_name: last_name,
    })
    if (completeError || completed?.status !== 'accepted' || !completed?.profile) {
      const failure = invitationFailureResponse(completeError || (completed?.status === 'expired' ? { message: 'INVITATION_EXPIRED' } : { message: 'INVITATION_NOT_PENDING' }))
      return c.json(failure.body, failure.status)
    }
    const rosterProfile = completed.profile
    await syncAuthMetadata('auth/profile/init', supabaseAuthId, {
      user_metadata: { first_name, last_name },
      app_metadata: { ...(jwtPayload.app_metadata || {}), role: 'student', kanvise_role: 'student', school_id: rosterProfile.school_id, kanvise_user_id: rosterProfile.kanvise_user_id, profile_id: rosterProfile.id },
    })
    const welcome = await deliverWelcome(rosterProfile, email, true)
    return c.json({ profile: rosterProfile, created: false, welcome_email_sent: welcome.sent, welcome_email_id: welcome.id, welcome_email_already_sent: welcome.alreadySent })
  }

  const schoolId: string | null = role === 'tutor' || joinsAsTeamMember ? accountInvitation.school_id : null

  // One transaction consumes the registration intent or tutor invitation,
  // allocates the Kanvise ID and inserts the profile. A failure at any step
  // leaves the link unconsumed so the person can retry.
  const { data: registered, error } = await (supabase as any).rpc('register_user_profile', {
    p_role: role,
    p_supabase_auth_id: supabaseAuthId,
    p_email: email,
    p_first_name: first_name,
    p_last_name: last_name,
    p_invitation_token_hash: accountInvitation ? invitationTokenHash(String(account_invitation_token)) : null,
    p_intent_token_hash: studentIntent ? studentIntent.token_hash : null,
  })

  if (error) {
    // A concurrent callback may have created this same profile after our initial read.
    // The failed transaction consumed nothing; resolve the race as an idempotent replay.
    if (error.code === '23505') {
      const existing = await supabase.from('user_profiles')
        .select('*')
        .eq('supabase_auth_id', supabaseAuthId)
        .maybeSingle()
      if (existing.data) {
        if (accountInvitation) {
          try {
            await consumeAccountInvitation(String(account_invitation_token), email, supabaseAuthId)
          } catch (consumeError) {
            const failure = invitationFailureResponse(consumeError)
            return c.json(failure.body, failure.status)
          }
        }
        const welcome = await deliverWelcome(existing.data, email, Boolean(accountInvitation))
        return c.json({
          profile: existing.data,
          created: false,
          welcome_email_sent: welcome.sent,
          welcome_email_id: welcome.id,
          welcome_email_already_sent: welcome.alreadySent,
        })
      }
    }
    if (error.message === 'REGISTRATION_INTENT_INVALID') {
      return c.json({ error: 'Student registration could not be completed', code: 'REGISTRATION_INTENT_INVALID' }, 409)
    }
    if (error.message === 'ID_ALLOCATION_UNAVAILABLE') {
      return c.json({ error: 'Account setup is temporarily unavailable. Please try again.', code: 'REGISTRATION_UNAVAILABLE', retryable: true }, 503)
    }
    console.error('[auth/profile/init] Registration failed', { code: error.code, message: error.message })
    const failure = invitationFailureResponse(error)
    return c.json(failure.body, failure.status)
  }
  if (registered?.status !== 'created' || !registered?.profile) {
    const failure = invitationFailureResponse({ message: registered?.status === 'expired' ? 'INVITATION_EXPIRED' : 'INVITATION_NOT_PENDING' })
    return c.json(failure.body, failure.status)
  }
  const profile = registered.profile
  const kanviseUserId = profile.kanvise_user_id
  if (accountInvitation?.role === 'tutor') await applyInvitedTutorSetup(accountInvitation, profile)

  // Keep editable presentation data in user_metadata. Authorisation claims
  // belong in app_metadata, which cannot be changed by the signed-in user.
  await syncAuthMetadata('auth/profile/init', supabaseAuthId, {
    user_metadata: {
      first_name,
      last_name
    },
    app_metadata: {
      ...(jwtPayload.app_metadata || {}),
      role,
      kanvise_role: role,
      school_id: schoolId,
      kanvise_user_id: kanviseUserId,
      profile_id: profile.id
    }
  })

  const welcome = await deliverWelcome(profile, email, Boolean(accountInvitation))

  return c.json({
    profile,
    created: true,
    welcome_email_sent: welcome.sent,
    welcome_email_id: welcome.id,
    welcome_email_already_sent: welcome.alreadySent,
  }, 201)
})

authRouter.get('/me', async (c) => {
  const user = c.get('user')
  const { data: profile, error } = await supabase.from('user_profiles').select('*').eq('id', user.id).maybeSingle()
  if (error) {
    console.error('[auth/me] profile lookup failed', { code: error.code, message: error.message })
    return c.json({ error: 'Could not load your profile', code: 'DATABASE_ERROR' }, 500)
  }
  return c.json({ user: profile ? { ...user, ...profile, supabase_auth_id: user.supabase_auth_id } : user })
})

// A roster-imported student receives an Auth account only when their invitation
// is sent. Mark the already-existing roster profile active after they set their
// own password; this never creates a second profile or enrolment.
authRouter.post('/profile/activate', async (c) => {
  const user = c.get('user')
  if (user.role !== 'student' || !user.id) {
    return c.json({ error: 'Only student profiles can be activated', code: 'FORBIDDEN' }, 403)
  }

  const parsedBody = profileActivateSchema.safeParse(await c.req.json().catch(() => null))
  if (!parsedBody.success) {
    return c.json({ error: 'Enter your first and last name', code: 'VALIDATION_ERROR' }, 400)
  }
  const { first_name: firstName, last_name: lastName } = parsedBody.data
  const invitationToken = parsedBody.data.account_invitation_token || ''

  if (invitationToken) {
    const lookup = await lookupInvitation('auth/profile/activate', invitationToken)
    if (!lookup.ok) return c.json(INVITATION_LOOKUP_UNAVAILABLE, 503)
    const invitation = lookup.invitation
    if (!invitation || invitation.role !== 'student' || invitation.student_profile_id !== user.id) {
      return c.json({ error: 'This student invitation is invalid', code: 'INVITATION_INVALID' }, 400)
    }
    // Consume the invitation and activate the profile in one transaction: a
    // rejected or raced token leaves the profile exactly as it was.
    const { data: completed, error: completeError } = await (supabase as any).rpc('complete_student_invitation', {
      p_token_hash: invitationTokenHash(invitationToken),
      p_email: String(user.email || ''),
      p_supabase_auth_id: user.supabase_auth_id,
      p_first_name: firstName,
      p_last_name: lastName,
    })
    if (completeError || completed?.status !== 'accepted') {
      const failure = invitationFailureResponse(completeError || { message: completed?.status === 'expired' ? 'INVITATION_EXPIRED' : 'INVITATION_NOT_PENDING' })
      return c.json(failure.body, failure.status)
    }
  } else {
    const { error } = await supabase.from('user_profiles')
      .update({ first_name: firstName, last_name: lastName, onboarding_status: 'active', activated_at: new Date().toISOString() } as any)
      .eq('id', user.id)
      .eq('role', 'student')
    if (error) {
      console.error('[auth/profile/activate] Activation failed', { code: error.code })
      return c.json({ error: 'We could not activate your profile right now. Try again shortly.', code: 'ACTIVATION_UNAVAILABLE', retryable: true }, 503)
    }
  }
  await syncAuthMetadata('auth/profile/activate', user.supabase_auth_id, {
    user_metadata: { first_name: firstName, last_name: lastName },
    app_metadata: {
      role: 'student',
      kanvise_role: 'student',
      school_id: user.school_id,
      kanvise_user_id: user.kanvise_user_id,
      profile_id: user.id,
    },
  })
  return c.json({ message: 'Student profile activated' })
})

authRouter.patch('/me', async (c) => {
  const user = c.get('user')
  const parsedUpdates = profileEditSchema.safeParse(await c.req.json().catch(() => null))
  if (!parsedUpdates.success) {
    return c.json({ error: 'Invalid profile details', code: 'VALIDATION_ERROR' }, 400)
  }
  const updates = parsedUpdates.data

  if (!Object.keys(updates).length) {
    return c.json({ error: 'No editable profile fields were provided' }, 400)
  }
  
  const { data, error } = await supabase.from('user_profiles')
    .update(updates as TablesUpdate<'user_profiles'>)
    .eq('id', user.id)
    .select()
    .single()
    
  if (error) {
    console.error('[auth/profile] update failed', { code: error.code, message: error.message })
    return c.json({ error: 'Could not update your profile', code: 'DATABASE_ERROR' }, 500)
  }

  await syncAuthMetadata('auth/me', user.supabase_auth_id, {
    user_metadata: {
      first_name: data.first_name,
      last_name: data.last_name,
    },
  })
  
  return c.json({ user: data })
})
