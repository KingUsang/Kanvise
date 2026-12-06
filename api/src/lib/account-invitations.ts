import { createHash, randomBytes } from 'node:crypto'
import { supabase } from './supabase'
import { trackForProfile, trackServerEvent } from './analytics'

export const INVITATION_TTL_MS = 7 * 24 * 60 * 60 * 1000

export function invitationTokenHash(token: string) {
  return createHash('sha256').update(token).digest('hex')
}

export function createInvitationToken() {
  return randomBytes(32).toString('base64url')
}

export function accountInvitationStatus(invitation: { status: string; expires_at: string }, now = Date.now()) {
  return invitation.status === 'pending' && new Date(invitation.expires_at).getTime() <= now
    ? 'expired'
    : invitation.status
}

export async function findAccountInvitation(token: string) {
  if (!/^[A-Za-z0-9_-]{43}$/.test(token)) return null
  const { data, error } = await (supabase as any)
    .from('account_invitations')
    .select('*, school:schools(name)')
    .eq('token_hash', invitationTokenHash(token))
    .maybeSingle()
  if (error) throw error
  return data
}

export class InvitationRejectedError extends Error {
  constructor(public readonly code: string) {
    super(code)
    this.name = 'InvitationRejectedError'
  }
}

const REJECTION_RESPONSES: Record<string, { status: 404 | 403 | 409 | 410; error: string }> = {
  INVITATION_NOT_FOUND: { status: 404, error: 'This invitation link is invalid' },
  INVITATION_EMAIL_MISMATCH: { status: 403, error: 'This invitation was sent to a different email address' },
  INVITATION_EXPIRED: { status: 410, error: 'This invitation has expired' },
  INVITATION_NOT_PENDING: { status: 409, error: 'This invitation is no longer active' },
  INVITATION_AUTH_USER_MISMATCH: { status: 409, error: 'This invitation is already linked to another sign-in' },
  INVITATION_PROFILE_MISMATCH: { status: 409, error: 'This invitation no longer matches its student profile' },
  INVITATION_ROLE_MISMATCH: { status: 409, error: 'This invitation does not match the requested account type' },
  PERSON_NOT_FOUND: { status: 403, error: 'Your Kanvise profile is not ready to accept this invitation' },
  INVITATION_ROLE_CONFLICT: { status: 409, error: 'This email is already a different kind of member of this tutoring agency. Use a different email for this invitation.' },
  MEMBERSHIP_SUSPENDED: { status: 403, error: 'Your access to this tutoring agency is suspended. Ask its admin for help.' },
  ACCOUNT_UNAVAILABLE: { status: 409, error: 'This tutoring agency is not available right now' },
  TUTOR_INVITATION_REQUIRED: { status: 409, error: 'A tutor invitation from your tutoring agency is required' },
}

// Maps a database rejection to a stable, safe response. Unknown errors are
// dependency failures and must be reported as retryable, never echoed.
export function invitationFailureResponse(error: unknown) {
  const code = error instanceof InvitationRejectedError
    ? error.code
    : typeof (error as any)?.message === 'string' ? (error as any).message : ''
  const known = REJECTION_RESPONSES[code]
  if (known) return { status: known.status, body: { error: known.error, code } }
  return {
    status: 503 as const,
    body: { error: 'We could not complete this invitation right now. Try again shortly.', code: 'INVITATION_UNAVAILABLE', retryable: true },
  }
}

// Revokes any pending invitation for the same recipient and creates the new
// one in a single database transaction (tutor invitations also write their
// listing row there).
export async function createAccountInvitation(input: {
  schoolId: string
  invitedBy: string
  role: 'tutor' | 'student'
  email: string
  studentProfileId?: string
  metadata?: Record<string, unknown>
}) {
  const token = createInvitationToken()
  const expiresAt = new Date(Date.now() + INVITATION_TTL_MS).toISOString()
  const { data, error } = await (supabase as any).rpc('issue_account_invitation', {
    p_school_id: input.schoolId,
    p_invited_by: input.invitedBy,
    p_role: input.role,
    p_email: input.email.trim().toLowerCase(),
    p_token_hash: invitationTokenHash(token),
    p_expires_at: expiresAt,
    p_student_profile_id: input.studentProfileId ?? null,
    p_metadata: input.metadata || {},
  })
  if (error || !data) throw error || new Error('Could not create invitation')
  // A held record is never emailed, so it is not an invitation sent.
  if (!input.metadata || !isHeldInvitation({ metadata: input.metadata })) {
    trackForProfile('invitation_sent', input.invitedBy, { account_id: input.schoolId, invitation_type: input.role })
  }
  return {
    invitation: { id: data.invitation_id as string },
    tutorInviteId: (data.tutor_invite_id ?? null) as string | null,
    token,
    expiresAt: (data.expires_at ?? expiresAt) as string,
  }
}

const HELD_MARKER = { not_sent: true } as const

/**
 * The marker as JSON, for a jsonb filter: `.not('metadata', 'cs', HELD_INVITATION_JSON)`
 * leaves held records out of a count of invitations sent.
 */
export const HELD_INVITATION_JSON = JSON.stringify(HELD_MARKER)

/**
 * A student invitation record that is never emailed. A person who has to accept
 * (they already use another account) must still show in Students when the
 * inviter switched invitations off, the same as a new person does. The record
 * is marked `not_sent` in its metadata, its link is generated and thrown away
 * (nobody can open it, and the accept function refuses it), and sending later
 * issues a new record. `isHeldInvitation` is how readers tell it apart.
 */
export async function holdStudentInvitation(input: {
  schoolId: string
  invitedBy: string
  email: string
  studentProfileId: string
  metadata?: Record<string, unknown>
}) {
  await createAccountInvitation({
    schoolId: input.schoolId,
    invitedBy: input.invitedBy,
    role: 'student',
    email: input.email,
    studentProfileId: input.studentProfileId,
    metadata: { ...(input.metadata || {}), ...HELD_MARKER },
  })
}

export function isHeldInvitation(invitation: { metadata?: Record<string, unknown> | null }) {
  return invitation.metadata?.not_sent === true
}

export async function consumeAccountInvitation(token: string, email: string, authUserId: string) {
  const { data, error } = await (supabase as any).rpc('consume_account_invitation', {
    p_token_hash: invitationTokenHash(token),
    p_email: email,
    p_supabase_auth_id: authUserId,
  })
  if (error || !data) throw error || new Error('Invitation could not be completed')
  // An expired invitation is persisted as expired and returned, not raised.
  if (data.status !== 'accepted') {
    throw new InvitationRejectedError(data.status === 'expired' ? 'INVITATION_EXPIRED' : 'INVITATION_NOT_PENDING')
  }
  trackServerEvent('invitation_accepted', authUserId, { account_id: String(data.school_id ?? ''), invitation_type: String(data.role ?? 'unknown') })
  return data
}

/**
 * A signed-in person with a Kanvise profile joins the inviting account. The
 * person id is the verified profile id, never a request field. The function
 * only adds or reopens a membership and never writes the person's profile.
 * Replaying an accepted link succeeds without changing anything.
 */
export async function acceptAccountInvitationForPerson(token: string, personId: string) {
  const { data, error } = await (supabase as any).rpc('accept_account_invitation_for_person', {
    p_token_hash: invitationTokenHash(token),
    p_person_id: personId,
  })
  if (error || !data) throw error || new Error('Invitation could not be accepted')
  // Expired, declined and revoked links are returned, not raised.
  if (data.status !== 'accepted') {
    throw new InvitationRejectedError(data.status === 'expired' ? 'INVITATION_EXPIRED' : 'INVITATION_NOT_PENDING')
  }
  trackForProfile('invitation_accepted', personId, { account_id: String(data.school_id ?? ''), invitation_type: String(data.role ?? 'unknown') })
  return data as {
    status: 'accepted'
    role: 'tutor' | 'admin' | 'student'
    school_id: string
    school_name: string | null
    membership_id: string
    remaining_school_id: string | null
    invited_by: string | null
    metadata: Record<string, unknown> | null
  }
}
