import Link from 'next/link'
import type { ReactNode } from 'react'
import { ArrowRight } from 'lucide-react'
import { AuthShell, authPrimaryButtonClass } from '@/components/auth/auth-ui'
import { inviterFirstName, studentExpiredMessage, type StudentInviteMetadata } from '@/lib/student-invitation'

/*
 * The page around every /invite screen (the side panel on wide screens, the
 * Kanvise mark, the card) and the link-problem screens. Shared so the design
 * preview draws exactly what the page draws.
 */

export type InviteSummary = { role: 'tutor' | 'student' | 'admin'; email: string; school_name: string; status: string; metadata?: StudentInviteMetadata }

export function roleLabel(role: InviteSummary['role']) {
  return role === 'admin' ? 'Team member' : role === 'tutor' ? 'Tutor' : 'Student'
}

/** Link problems (AU-07): expired, withdrawn, already accepted. */
export function invitationStatusMessage(status: string, invitation?: Pick<InviteSummary, 'role' | 'school_name' | 'metadata'>) {
  if (status === 'expired' && invitation?.role === 'student') return studentExpiredMessage(inviterFirstName(invitation.metadata))
  const staff = Boolean(invitation && invitation.role !== 'student')
  if (status === 'accepted') return staff ? 'This invitation has already been accepted.' : "You've already accepted this invitation. Sign in with the invited account to continue."
  if (status === 'expired') return staff ? `This invite has expired. Ask ${invitation?.school_name} to send a new one.` : 'This invitation has expired. Ask the person who invited you to send another.'
  if (status === 'declined') return "You've declined this invitation."
  if (status === 'revoked' || status === 'cancelled') return staff ? 'This invitation was withdrawn.' : 'This invitation is no longer available. Contact the person who sent it if you still need access.'
  return 'This invitation is no longer pending. Ask the person who invited you to check it.'
}

/**
 * Accept answers that cannot change by trying again. Each has its own plain
 * message (the wording matches what the API returns for the same code). None
 * says whether the person already uses Kanvise. Anything not listed here is
 * a temporary failure and keeps the Accept button.
 */
const ACCEPT_FAILURES: Record<string, string> = {
  MEMBERSHIP_SUSPENDED: 'Your access to this tutoring agency is suspended. Ask its admin for help.',
  ACCOUNT_UNAVAILABLE: 'This tutoring agency is not available right now.',
  PERSON_NOT_FOUND: 'Your Kanvise profile is not ready to accept this invitation.',
  // Could be accepted by someone else, declined or withdrawn: say only that it is gone.
  INVITATION_NOT_PENDING: 'This invitation is no longer available. Ask the person who invited you to check it.',
}

export function acceptFailureMessage(code: unknown) {
  return typeof code === 'string' && Object.prototype.hasOwnProperty.call(ACCEPT_FAILURES, code) ? ACCEPT_FAILURES[code] : null
}

/**
 * `signedIn` is for a person who is already signed in (they got here by trying to
 * accept): the "Sign in" link would take them nowhere, so the screen has only the message.
 */
export function Recovery({ message, canRetry = false, onRetry, noAction = false, signedIn = false }: { message: string; canRetry?: boolean; onRetry?: () => void; noAction?: boolean; signedIn?: boolean }) {
  if (noAction) return <div className="py-5 text-center"><h1 className="text-[1.75rem] font-medium tracking-[-.03em] text-[#211969]">Invitation declined</h1><p className="mx-auto mt-3 max-w-sm text-sm leading-6 text-[#625e6e]">{message}</p></div>
  return <div className="py-5 text-center"><h1 className="text-[1.75rem] font-medium tracking-[-.03em] text-[#211969]">Invitation unavailable</h1><p className="mx-auto mt-3 max-w-sm text-sm leading-6 text-[#625e6e]">{message}</p>{canRetry && onRetry ? <button type="button" onClick={onRetry} className={`${authPrimaryButtonClass} mt-7`}>Try again<ArrowRight size={16}/></button> : signedIn ? null : <Link href="/auth/login" className="mt-7 inline-flex min-h-12 w-full items-center justify-center gap-2 rounded-xl bg-[#994704] px-6 text-sm font-medium text-white">Sign in<ArrowRight size={16}/></Link>}</div>
}

/** The invitation's details for the sign-in layout's navy panel. */
export function InvitePanel({ invitation }: { invitation: InviteSummary }) {
  return <div>
    <p className="text-sm font-medium text-white/75">You’re invited to</p>
    <h2 className="mt-2 max-w-md text-4xl font-medium leading-[1.1] tracking-[-.02em]">{invitation.metadata?.programme_name || invitation.school_name}</h2>
    {invitation.metadata?.programme_name ? <p className="mt-3 text-base text-white/80">{invitation.school_name}</p> : null}
    <dl className="mt-8 max-w-md space-y-5 border-t border-white/20 pt-6 text-sm"><div><dt className="text-white/70">Joining as</dt><dd className="mt-1 font-medium">{roleLabel(invitation.role)}</dd></div><div><dt className="text-white/70">Invited email</dt><dd className="mt-1 break-words font-medium">{invitation.email}</dd></div></dl>
  </div>
}

/**
 * Every /invite screen sits in the same layout as the sign-in pages (redesign
 * Phase 3). With an invitation that can still be used, the navy panel shows its
 * details; otherwise it shows the usual words.
 */
export function InviteFrame({ invitation, unavailable = false, children }: { invitation: InviteSummary | null; unavailable?: boolean; children: ReactNode }) {
  const wide = Boolean(invitation) && !unavailable
  return <AuthShell panel={invitation && wide ? <InvitePanel invitation={invitation} /> : undefined}>{children}</AuthShell>
}

/** The one line shown while an invitation screen loads, so the steps after Continue read as one. */
export function InviteLoading() {
  return <div role="status" className="flex min-h-56 items-center justify-center gap-3 text-sm text-[#625e6e]"><span className="size-5 animate-spin rounded-full border-2 border-[#dedbec] border-t-[#2e2877]" aria-hidden="true" />Opening your invitation…</div>
}
