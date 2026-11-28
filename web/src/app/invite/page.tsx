"use client"

import { Suspense, useEffect, useMemo, useState } from "react"
import Link from "next/link"
import { ArrowRight, Loader2 } from "lucide-react"
import { useRouter, useSearchParams } from "next/navigation"
import { createClient } from "@/lib/supabase/client"
import { AuthMethodDivider, GoogleAuthButton } from '@/components/auth/google-auth-button'
import { AuthAlert, AuthHeading, authPrimaryButtonClass } from '@/components/auth/auth-ui'
import { ExistingAccountInvitation, existingAccountTitle, type InvitationViewer } from '@/components/auth/existing-account-invitation'
import { inviterFirstName, STUDENT_SIGN_IN_PROMPT, studentExpiredMessage, studentInvitationLine, type StudentInviteMetadata } from '@/lib/student-invitation'
import { loginHref } from '@/lib/auth-continuation'
import { clearActiveAccountId, setActiveAccountId } from '@/lib/account-preference'
import { appForMembershipRole, appHome } from '@/lib/account-cookie'
import { rememberAccountSwitch } from '@/lib/shell-preferences'

type Invitation = { role: 'tutor' | 'student' | 'admin'; email: string; school_name: string; status: string; expires_at: string; metadata?: StudentInviteMetadata; has_account?: boolean }
const INVITATION_TRACE_KEY = 'kanvise.invitation.trace'

function traceInvitation(event: string, details: Record<string, unknown> = {}) {
  const entry = { at: new Date().toISOString(), event, ...details }
  console.info(`[invitation] ${event}`, details)
  try {
    const previous = JSON.parse(sessionStorage.getItem(INVITATION_TRACE_KEY) || '[]')
    sessionStorage.setItem(INVITATION_TRACE_KEY, JSON.stringify([...previous.slice(-9), entry]))
  } catch {
    // Storage may be unavailable in privacy-restricted browsers.
  }
}

function InviteContent() {
  const params = useSearchParams()
  const router = useRouter()
  const supabase = useMemo(() => createClient(), [])
  const token = params.get('token') || ''
  const [invitation, setInvitation] = useState<Invitation | null>(null)
  const [loading, setLoading] = useState(true)
  const [starting, setStarting] = useState(false)
  const [error, setError] = useState('')
  const [canRetry, setCanRetry] = useState(false)
  const [retryCount, setRetryCount] = useState(0)
  const [declining, setDeclining] = useState(false)
  const [declined, setDeclined] = useState(false)
  // Only used when the invited email already has a sign-in (has_account).
  const [viewer, setViewer] = useState<InvitationViewer>({ kind: 'signed-out' })
  const [accepting, setAccepting] = useState(false)
  const [conflict, setConflict] = useState(false)

  useEffect(() => {
    try {
      const previous = JSON.parse(sessionStorage.getItem(INVITATION_TRACE_KEY) || '[]')
      if (previous.length) console.info('[invitation] previous attempt trace', previous)
    } catch {
      // Storage may be unavailable in privacy-restricted browsers.
    }
  }, [])

  useEffect(() => {
    let live = true
    void fetch(`${process.env.NEXT_PUBLIC_API_URL}/auth/invitation/preview`, {
      method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ token }),
    }).then(async response => {
      const body = await response.json().catch(() => null)
      traceInvitation('preview response', {
        status: response.status,
        cache: response.headers.get('x-vercel-cache') || response.headers.get('cf-cache-status') || null,
      })
      if (!response.ok || !body?.data) {
        if (response.status >= 500 || response.status === 429) {
          throw new Error('We could not check this invitation right now. Try again.')
        }
        const invalidInvitation = new Error("This invitation link isn't valid. Check that you copied the full link, or ask the person who invited you to send another.")
        invalidInvitation.name = 'InvalidInvitationError'
        throw invalidInvitation
      }
      if (body.data.status === 'accepted') {
        const { data } = await supabase.auth.getUser()
        if (data.user) {
          router.replace(body.data.role === 'student' ? '/dashboard/student' : '/dashboard')
          return
        }
      }
      // A person who already has a sign-in accepts while signed in as the invited
      // email; who is looking at the page decides which screen they get.
      let nextViewer: InvitationViewer = { kind: 'signed-out' }
      if (body.data.has_account === true && body.data.status === 'pending') {
        const { data } = await supabase.auth.getUser()
        const signedInEmail = data.user?.email
        if (signedInEmail) nextViewer = signedInEmail.toLowerCase() === String(body.data.email).toLowerCase() ? { kind: 'match' } : { kind: 'other', email: signedInEmail }
      }
      if (live) { setViewer(nextViewer); setInvitation(body.data) }
    }).catch(reason => { if (live) { setError(reason instanceof Error ? reason.message : 'We could not check this invitation right now. Try again.'); setCanRetry(!(reason instanceof Error && reason.name === 'InvalidInvitationError')) } })
      .finally(() => { if (live) setLoading(false) })
    return () => { live = false }
  }, [retryCount, router, supabase, token])

  async function continueInvitation() {
    if (!token || starting) return
    setStarting(true); setError('')
    try {
      const response = await fetch(`${process.env.NEXT_PUBLIC_API_URL}/auth/invitation/start`, {
        method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ token }),
      })
      const body = await response.json().catch(() => null)
      traceInvitation('start response', { status: response.status })
      if (!response.ok || !body?.data?.action_url) {
        if (body?.code === 'INVITATION_SIGN_IN_REQUIRED') {
          // The email has a sign-in after all: switch to the sign-in screen instead of the new-person form.
          setInvitation(current => current ? { ...current, has_account: true } : current)
          setViewer({ kind: 'signed-out' })
          setStarting(false)
          return
        }
        if (body?.code === 'INVITATION_RATE_LIMITED') throw new Error('Too many attempts were made. Wait a few minutes and try again.')
        if (body?.code === 'INVITATION_EXPIRED') throw new Error(invitation?.role === 'student' ? studentExpiredMessage(inviterFirstName(invitation.metadata)) : 'This invitation has expired. Ask the person who invited you to send another.')
        throw new Error('We could not start this invitation right now. Try again.')
      }
      const actionUrl = new URL(body.data.action_url)
      traceInvitation('redirecting to auth action', {
        host: actionUrl.host,
        path: actionUrl.pathname,
        hasRedirect: actionUrl.searchParams.has('redirect_to'),
      })
      window.location.assign(actionUrl.toString())
    } catch (reason) {
      traceInvitation('start failed', { message: reason instanceof Error ? reason.message : String(reason) })
      setError(reason instanceof Error ? reason.message : 'We could not start this invitation right now. Try again.')
      setCanRetry(true)
      setStarting(false)
    }
  }

  // Decline is final for this link (19 TM-11, 21 AU-07). Students do not get it here.
  async function declineInvitation() {
    if (!token || declining) return
    setDeclining(true); setError('')
    try {
      const response = await fetch(`${process.env.NEXT_PUBLIC_API_URL}/auth/invitation/decline`, {
        method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ token }),
      })
      const body = await response.json().catch(() => null)
      if (!response.ok) throw new Error('We could not decline this invitation right now. Try again.')
      if (body?.data?.status === 'declined') setDeclined(true)
      else setInvitation(current => current ? { ...current, status: body?.data?.status || 'revoked' } : current)
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : 'We could not decline this invitation right now. Try again.')
    } finally {
      setDeclining(false)
    }
  }

  // Accept for a person with a sign-in. The person is the verified user, so the body carries only the link token.
  async function acceptInvitation() {
    if (!token || accepting || !invitation) return
    setAccepting(true); setError(''); setConflict(false)
    try {
      const { data: sessionData } = await supabase.auth.getSession()
      const accessToken = sessionData.session?.access_token
      if (!accessToken) { setViewer({ kind: 'signed-out' }); return }
      const response = await fetch(`${process.env.NEXT_PUBLIC_API_URL}/auth/invitation/accept`, {
        method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${accessToken}` }, body: JSON.stringify({ token }),
      })
      const body = await response.json().catch(() => null)
      traceInvitation('accept response', { status: response.status })
      if (!response.ok || !body?.data) {
        const code = body?.code
        if (code === 'INVITATION_EMAIL_MISMATCH') {
          const { data } = await supabase.auth.getUser()
          setViewer({ kind: 'other', email: data.user?.email || 'another email address' })
        } else if (code === 'INVITATION_ROLE_CONFLICT') setConflict(true)
        else if (code === 'INVITATION_EXPIRED') setInvitation(current => current ? { ...current, status: 'expired' } : current)
        else if (code === 'INVITATION_NOT_PENDING') setInvitation(current => current ? { ...current, status: 'revoked' } : current)
        else setError('We could not accept this invitation right now. Try again.')
        return
      }
      // The new account becomes the selected one, with its app (student or staff). A full
      // page load then opens that app with nothing from the previous account in memory.
      const role = String(body.data.role || invitation.role)
      if (typeof body.data.school_id === 'string') setActiveAccountId(body.data.school_id, role === 'student' ? 'learner' : role)
      rememberAccountSwitch(String(body.data.school_name || invitation.school_name))
      window.location.assign(appHome(appForMembershipRole(role === 'student' ? 'learner' : role)))
    } catch (reason) {
      traceInvitation('accept failed', { message: reason instanceof Error ? reason.message : String(reason) })
      setError('We could not accept this invitation right now. Try again.')
    } finally {
      setAccepting(false)
    }
  }

  async function signOutAndContinue() {
    try {
      await supabase.auth.signOut()
    } finally {
      clearActiveAccountId()
      // eslint-disable-next-line @next/next/no-location-assign-relative-destination
      window.location.assign(`/invite?token=${encodeURIComponent(token)}`)
    }
  }

  const returnHref = loginHref({ redirect: `/invite?token=${encodeURIComponent(token)}` })
  const existingAccount = Boolean(invitation?.has_account)
  const staff = invitation ? invitation.role !== 'student' : false
  const unavailable = declined || (invitation && invitation.status !== 'pending')
  return <main className="flex min-h-screen items-center justify-center bg-white px-4 py-6 text-[#1b1c1c] sm:bg-[#f7f7f9] sm:px-8 sm:py-8">
    <section className={`grid w-full overflow-hidden rounded-[20px] border border-[#e1e0e6] bg-white sm:rounded-[24px] ${invitation && !unavailable ? 'max-w-[1040px] lg:grid-cols-[.9fr_1.1fr]' : 'max-w-[500px]'}`}>
      {invitation && !unavailable ? <aside className="hidden border-r border-[#dedbec] bg-[#f4f3fa] p-10 lg:flex lg:flex-col lg:justify-center">
        <p className="text-sm font-medium text-[#625e6e]">You’re invited to</p>
        <h2 className="mt-2 text-2xl font-semibold tracking-[-.025em] text-[#211969]">{invitation.metadata?.programme_name || invitation.school_name}</h2>
        {invitation.metadata?.programme_name ? <p className="mt-2 text-sm text-[#625e6e]">{invitation.school_name}</p> : null}
        <dl className="mt-8 space-y-5 border-t border-[#dedbec] pt-6 text-sm"><div><dt className="text-[#777382]">Joining as</dt><dd className="mt-1 font-medium text-[#302c39]">{roleLabel(invitation.role)}</dd></div><div><dt className="text-[#777382]">Invited email</dt><dd className="mt-1 break-words font-medium text-[#302c39]">{invitation.email}</dd></div></dl>
      </aside> : null}
      <div className="px-5 py-8 sm:px-10 sm:py-11 lg:px-12"><Link href="/" aria-label="Kanvise home" className="mx-auto mb-9 flex w-fit items-center justify-center"><img src="/kanvise_logo_small_blue.png" alt="" className="h-11 w-11 object-contain" /></Link>
      <div className="mx-auto max-w-[430px]">
      {loading ? <div className="flex min-h-64 items-center justify-center gap-3"><Loader2 className="animate-spin" />Opening your invitation…</div>
        : error && !invitation ? <Recovery message={error} canRetry={canRetry} onRetry={() => { setError(''); setCanRetry(false); setLoading(true); setRetryCount(value => value + 1) }} />
        : declined ? <Recovery message="You've declined this invitation." noAction />
        : unavailable && invitation ? <Recovery message={invitationStatusMessage(invitation.status, invitation)} />
        : invitation && existingAccount ? <ExistingAccountInvitation invitation={invitation} viewer={viewer} signInHref={returnHref} accepting={accepting} declining={declining} error={error} conflict={conflict} onAccept={() => void acceptInvitation()} onDecline={() => void declineInvitation()} onSignOut={() => void signOutAndContinue()} />
        : invitation ? <>
          <div className="text-center [&_p]:mx-auto"><AuthHeading title={existingAccountTitle(invitation)} description={<>{invitation.role === 'student' ? <>{studentInvitationLine(inviterFirstName(invitation.metadata))}{' '}</> : null}Continue with <span className="font-medium text-[#302c39]">{invitation.email}</span>.</>}/></div>
          <div className="mb-6 rounded-xl border border-[#dedbea] bg-[#faf9ff] p-4 lg:hidden"><p className="font-medium text-[#211969]">{invitation.metadata?.programme_name || invitation.school_name}</p>{invitation.metadata?.programme_name ? <p className="mt-1 text-sm text-[#625e6e]">{invitation.school_name}</p> : null}<p className="mt-3 text-sm text-[#625e6e]">Joining as {roleLabel(invitation.role)}</p></div>
          {error && <AuthAlert>{error}</AuthAlert>}
          <GoogleAuthButton href={`/api/auth/google?intent=invitation&invitation_token=${encodeURIComponent(token)}`} label="Continue with Google"/><AuthMethodDivider/><button onClick={() => void continueInvitation()} disabled={starting} className={authPrimaryButtonClass}>{starting ? <><Loader2 className="animate-spin" size={18}/>Preparing…</> : <>Continue with email<ArrowRight size={16}/></>}</button>
          <p className="mt-5 text-center text-sm text-[#625e6e]">{STUDENT_SIGN_IN_PROMPT} <Link href={returnHref} className="font-medium text-[#2e2877] underline underline-offset-2">Sign in</Link></p>
          {staff ? <p className="mt-3 text-center"><button type="button" onClick={() => void declineInvitation()} disabled={declining} className="text-sm font-medium text-[#625e6e] underline underline-offset-2 hover:text-[#302c39] disabled:opacity-60">{declining ? 'Declining…' : 'Decline'}</button></p> : null}
        </> : null}
      </div>
      </div>
    </section>
  </main>
}

function roleLabel(role: Invitation['role']) {
  return role === 'admin' ? 'Team member' : role === 'tutor' ? 'Tutor' : 'Student'
}

/** Link problems (AU-07): expired, withdrawn, already accepted. */
function invitationStatusMessage(status: string, invitation?: Pick<Invitation, 'role' | 'school_name' | 'metadata'>) {
  if (status === 'expired' && invitation?.role === 'student') return studentExpiredMessage(inviterFirstName(invitation.metadata))
  const staff = Boolean(invitation && invitation.role !== 'student')
  if (status === 'accepted') return staff ? 'This invitation has already been accepted.' : "You've already accepted this invitation. Sign in with the invited account to continue."
  if (status === 'expired') return staff ? `This invite has expired. Ask ${invitation?.school_name} to send a new one.` : 'This invitation has expired. Ask the person who invited you to send another.'
  if (status === 'declined') return "You've declined this invitation."
  if (status === 'revoked' || status === 'cancelled') return staff ? 'This invitation was withdrawn.' : 'This invitation is no longer available. Contact the person who sent it if you still need access.'
  return 'This invitation is no longer pending. Ask the person who invited you to check it.'
}

function Recovery({ message, canRetry = false, onRetry, noAction = false }: { message: string; canRetry?: boolean; onRetry?: () => void; noAction?: boolean }) {
  if (noAction) return <div className="py-5 text-center"><h1 className="text-[1.75rem] font-semibold tracking-[-.03em] text-[#211969]">Invitation declined</h1><p className="mx-auto mt-3 max-w-sm text-sm leading-6 text-[#625e6e]">{message}</p></div>
  return <div className="py-5 text-center"><h1 className="text-[1.75rem] font-semibold tracking-[-.03em] text-[#211969]">Invitation unavailable</h1><p className="mx-auto mt-3 max-w-sm text-sm leading-6 text-[#625e6e]">{message}</p>{canRetry && onRetry ? <button type="button" onClick={onRetry} className={`${authPrimaryButtonClass} mt-7`}>Try again<ArrowRight size={16}/></button> : <Link href="/auth/login" className="mt-7 inline-flex min-h-12 w-full items-center justify-center gap-2 rounded-xl bg-[#994704] px-6 text-sm font-semibold text-white">Sign in<ArrowRight size={16}/></Link>}</div>
}

export default function InvitePage() { return <Suspense fallback={<main className="min-h-screen bg-[#f7f5f3]" />}><InviteContent /></Suspense> }
