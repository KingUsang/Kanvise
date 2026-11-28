'use client'

import Link from 'next/link'
import { ArrowRight, Loader2 } from 'lucide-react'
import { AuthAlert, AuthHeading, authPrimaryButtonClass } from '@/components/auth/auth-ui'
import { inviterFirstName, studentInvitationTitle, type StudentInviteMetadata } from '@/lib/student-invitation'

/*
 * The invitation screen for a person who already has a Kanvise sign-in
 * (21 AU-07, 09 SA-01, 19 TM-11). They keep their sign-in and accept or
 * decline; the page never shows the new-password form to them. The component
 * only draws the states. /invite decides which one applies and does the work,
 * and the design preview renders each state with fixed data.
 */

export type ExistingAccountInvitationData = {
  role: 'tutor' | 'student' | 'admin'
  email: string
  school_name: string
  metadata?: StudentInviteMetadata
}

/** Who is looking at the page: the invited person, nobody, or someone else. */
export type InvitationViewer =
  | { kind: 'match' }
  | { kind: 'signed-out' }
  | { kind: 'other'; email: string }

/** Title for each role: staff get the AU-07 wording, students the SA-01 wording. */
export function existingAccountTitle(invitation: Pick<ExistingAccountInvitationData, 'role' | 'school_name' | 'metadata'>) {
  if (invitation.role === 'student') return studentInvitationTitle(inviterFirstName(invitation.metadata))
  return invitation.role === 'admin'
    ? `${invitation.school_name} invited you to join the team.`
    : `${invitation.school_name} invited you to teach on Kanvise.`
}

/** The one explanatory line under the title. "Account switcher" is the one place the account word appears (00 13a). */
export function existingAccountLine(invitation: Pick<ExistingAccountInvitationData, 'role' | 'school_name' | 'metadata'>) {
  if (invitation.role === 'student') {
    return `Your lessons with ${inviterFirstName(invitation.metadata)} will sit next to your others. You keep your sign-in.`
  }
  return `You keep your sign-in. ${invitation.school_name} is added to your account switcher.`
}

/** A staff member who is already a student of that agency (INVITATION_ROLE_CONFLICT) cannot take a second role. */
export function roleConflictMessage(invitation: Pick<ExistingAccountInvitationData, 'role' | 'school_name'>) {
  return invitation.role === 'student'
    ? `You already work with ${invitation.school_name}. Ask them to send this invitation to a different email.`
    : `You're already a student of ${invitation.school_name}. Ask them to use another email for teaching.`
}

const quietButton = 'inline-flex min-h-11 items-center justify-center px-3 text-sm font-medium text-[#625e6e] underline underline-offset-2 hover:text-[#302c39] disabled:opacity-60'
const secondaryButton = 'flex min-h-12 w-full items-center justify-center rounded-xl border border-[#c9c6d7] bg-white px-5 text-sm font-semibold text-[#302c39] transition hover:bg-[#f7f6fb] focus:outline-none focus:ring-4 focus:ring-[#2e2877]/15 disabled:cursor-not-allowed disabled:opacity-60'

export function ExistingAccountInvitation({
  invitation, viewer, signInHref, accepting = false, declining = false, error = '', conflict = false,
  onAccept, onDecline, onSignOut,
}: {
  invitation: ExistingAccountInvitationData
  viewer: InvitationViewer
  /** Sign-in page that returns to this invitation. */
  signInHref: string
  accepting?: boolean
  declining?: boolean
  error?: string
  /** The person already has another role in this agency. */
  conflict?: boolean
  onAccept: () => void
  onDecline: () => void
  onSignOut: () => void
}) {
  const staff = invitation.role !== 'student'

  if (viewer.kind === 'other') {
    return <>
      <div className="text-center [&_p]:mx-auto"><AuthHeading title="This invitation is for a different email." description={<>This invitation was sent to <span className="font-medium text-[#302c39]">{invitation.email}</span>. You&rsquo;re signed in as <span className="font-medium text-[#302c39]">{viewer.email}</span>.</>} /></div>
      {error ? <AuthAlert>{error}</AuthAlert> : null}
      <button type="button" onClick={onSignOut} className={authPrimaryButtonClass}>Sign out and continue<ArrowRight size={16} /></button>
    </>
  }

  const busy = accepting || declining
  return <>
    <div className="text-center [&_p]:mx-auto"><AuthHeading title={existingAccountTitle(invitation)} description={viewer.kind === 'signed-out'
      ? <>Sign in as <span className="font-medium text-[#302c39]">{invitation.email}</span> to accept. {existingAccountLine(invitation)}</>
      : existingAccountLine(invitation)} /></div>
    {conflict ? <AuthAlert>{roleConflictMessage(invitation)}</AuthAlert> : error ? <AuthAlert>{error}</AuthAlert> : null}
    {viewer.kind === 'signed-out'
      ? <Link href={signInHref} className={authPrimaryButtonClass}>Sign in to accept<ArrowRight size={16} /></Link>
      : <div className="space-y-3">
        <button type="button" onClick={onAccept} disabled={busy || conflict} className={authPrimaryButtonClass}>
          {accepting ? <><Loader2 className="animate-spin" size={18} />Accepting…</> : staff ? 'Accept' : 'Accept invitation'}
        </button>
        {staff ? <button type="button" onClick={onDecline} disabled={busy} className={secondaryButton}>{declining ? 'Declining…' : 'Decline'}</button> : null}
      </div>}
    {viewer.kind === 'signed-out' && staff ? <p className="mt-4 text-center"><button type="button" onClick={onDecline} disabled={busy} className={quietButton}>{declining ? 'Declining…' : 'Decline'}</button></p> : null}
    <p className="mt-6 text-center text-sm leading-6 text-[#777382]">
      {staff ? "Didn't expect this? Decline, or ignore this page. Nothing changes unless you answer." : "Didn't expect this? Ignore this page. Nothing changes unless you accept."}
    </p>
  </>
}
