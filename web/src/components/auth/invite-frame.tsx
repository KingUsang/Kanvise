import Link from 'next/link'
import type { ReactNode } from 'react'
import { ArrowRight } from 'lucide-react'
import { authPrimaryButtonClass } from '@/components/auth/auth-ui'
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
  if (noAction) return <div className="py-5 text-center"><h1 className="text-[1.75rem] font-semibold tracking-[-.03em] text-[#211969]">Invitation declined</h1><p className="mx-auto mt-3 max-w-sm text-sm leading-6 text-[#625e6e]">{message}</p></div>
  return <div className="py-5 text-center"><h1 className="text-[1.75rem] font-semibold tracking-[-.03em] text-[#211969]">Invitation unavailable</h1><p className="mx-auto mt-3 max-w-sm text-sm leading-6 text-[#625e6e]">{message}</p>{canRetry && onRetry ? <button type="button" onClick={onRetry} className={`${authPrimaryButtonClass} mt-7`}>Try again<ArrowRight size={16}/></button> : signedIn ? null : <Link href="/auth/login" className="mt-7 inline-flex min-h-12 w-full items-center justify-center gap-2 rounded-xl bg-[#994704] px-6 text-sm font-semibold text-white">Sign in<ArrowRight size={16}/></Link>}</div>
}

/** `invitation` is shown in the side panel; pass null (or `unavailable`) for the narrow card. */
export function InviteFrame({ invitation, unavailable = false, children }: { invitation: InviteSummary | null; unavailable?: boolean; children: ReactNode }) {
  const wide = Boolean(invitation) && !unavailable
  return <main className="flex min-h-screen items-center justify-center bg-white px-4 py-6 text-[#1b1c1c] sm:bg-[#f7f7f9] sm:px-8 sm:py-8">
    <section className={`grid w-full overflow-hidden rounded-[20px] border border-[#e1e0e6] bg-white sm:rounded-[24px] ${wide ? 'max-w-[1040px] lg:grid-cols-[.9fr_1.1fr]' : 'max-w-[500px]'}`}>
      {invitation && wide ? <aside className="hidden border-r border-[#dedbec] bg-[#f4f3fa] p-10 lg:flex lg:flex-col lg:justify-center">
        <p className="text-sm font-medium text-[#625e6e]">You’re invited to</p>
        <h2 className="mt-2 text-2xl font-semibold tracking-[-.025em] text-[#211969]">{invitation.metadata?.programme_name || invitation.school_name}</h2>
        {invitation.metadata?.programme_name ? <p className="mt-2 text-sm text-[#625e6e]">{invitation.school_name}</p> : null}
        <dl className="mt-8 space-y-5 border-t border-[#dedbec] pt-6 text-sm"><div><dt className="text-[#777382]">Joining as</dt><dd className="mt-1 font-medium text-[#302c39]">{roleLabel(invitation.role)}</dd></div><div><dt className="text-[#777382]">Invited email</dt><dd className="mt-1 break-words font-medium text-[#302c39]">{invitation.email}</dd></div></dl>
      </aside> : null}
      <div className="px-5 py-8 sm:px-10 sm:py-11 lg:px-12"><Link href="/" aria-label="Kanvise home" className="mx-auto mb-9 flex w-fit items-center justify-center"><img src="/kanvise_logo_small_blue.png" alt="" className="h-11 w-11 object-contain" /></Link>
      <div className="mx-auto max-w-[430px]">{children}</div>
      </div>
    </section>
  </main>
}
