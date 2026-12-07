"use client"

import { Suspense, useEffect, useMemo, useState } from "react"
import { ArrowRight, Loader2 } from "lucide-react"
import { useRouter, useSearchParams } from "next/navigation"
import { createClient } from "@/lib/supabase/client"
import { AuthMethodDivider, GoogleAuthButton } from '@/components/auth/google-auth-button'
import { AuthAlert, AuthHeading, authPrimaryButtonClass } from '@/components/auth/auth-ui'
import { AlertDialog } from '@/components/ui/dialog'
import { InviteFrame, Recovery, acceptFailureMessage, invitationStatusMessage, roleLabel } from '@/components/auth/invite-frame'
import { SignInInvitation, signInInvitationTitle, type InvitationViewer } from '@/components/auth/sign-in-invitation'
import { inviterFirstName, studentExpiredMessage, studentInvitationLine, type StudentInviteMetadata } from '@/lib/student-invitation'
import { loginHref } from '@/lib/auth-continuation'
import { clearActiveAccountId, setActiveAccountId } from '@/lib/account-preference'
import { appForMembershipRole, appHome } from '@/lib/account-cookie'
import { rememberAccountSwitch } from '@/lib/shell-preferences'

type Invitation = { role: 'tutor' | 'student' | 'admin'; email: string; school_name: string; status: string; expires_at: string; metadata?: StudentInviteMetadata; sign_in_required?: boolean }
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
  const [confirmDecline, setConfirmDecline] = useState(false)
  const [declined, setDeclined] = useState(false)
  // Only used when the invitation needs a sign-in (sign_in_required).
  const [viewer, setViewer] = useState<InvitationViewer>({ kind: 'signed-out' })
  const [accepting, setAccepting] = useState(false)
  const [conflict, setConflict] = useState(false)
  // A permanent accept failure (suspended, agency off, profile not ready, link gone): no retry.
  const [failure, setFailure] = useState('')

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
      // A person who must sign in accepts while signed in as the invited email;
      // who is looking at the page decides which screen they get.
      let nextViewer: InvitationViewer = { kind: 'signed-out' }
      if (body.data.sign_in_required === true && body.data.status === 'pending') {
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
          // This link needs a sign-in after all: switch to the sign-in screen instead of the new-person form.
          setInvitation(current => current ? { ...current, sign_in_required: true } : current)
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
      setConfirmDecline(false)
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
        else if (acceptFailureMessage(code)) setFailure(acceptFailureMessage(code) as string)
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
  const signInRequired = Boolean(invitation?.sign_in_required)
  const staff = invitation ? invitation.role !== 'student' : false
  const unavailable = declined || Boolean(failure) || (invitation && invitation.status !== 'pending')
  return <InviteFrame invitation={invitation} unavailable={Boolean(unavailable)}>
      {loading ? <div className="flex min-h-64 items-center justify-center gap-3"><Loader2 className="animate-spin" />Opening your invitation…</div>
        : error && !invitation ? <Recovery message={error} canRetry={canRetry} onRetry={() => { setError(''); setCanRetry(false); setLoading(true); setRetryCount(value => value + 1) }} />
        : declined ? <Recovery message="You've declined this invitation." noAction />
        : failure ? <Recovery message={failure} signedIn={viewer.kind !== 'signed-out'} />
        : unavailable && invitation ? <Recovery message={invitationStatusMessage(invitation.status, invitation)} />
        : invitation && signInRequired ? <SignInInvitation invitation={invitation} viewer={viewer} signInHref={returnHref} accepting={accepting} declining={declining} error={error} conflict={conflict} onAccept={() => void acceptInvitation()} onDecline={() => setConfirmDecline(true)} onSignOut={() => void signOutAndContinue()} />
        : invitation ? <>
          <div className="text-center [&_p]:mx-auto"><AuthHeading title={signInInvitationTitle(invitation)} description={<>{invitation.role === 'student' ? <>{studentInvitationLine(inviterFirstName(invitation.metadata))}{' '}</> : null}Continue with <span className="font-medium text-[#302c39]">{invitation.email}</span>.</>}/></div>
          <div className="mb-6 rounded-xl border border-[#dedbea] bg-[#faf9ff] p-4 lg:hidden"><p className="font-medium text-[#211969]">{invitation.metadata?.programme_name || invitation.school_name}</p>{invitation.metadata?.programme_name ? <p className="mt-1 text-sm text-[#625e6e]">{invitation.school_name}</p> : null}<p className="mt-3 text-sm text-[#625e6e]">Joining as {roleLabel(invitation.role)}</p></div>
          {error && <AuthAlert>{error}</AuthAlert>}
          <GoogleAuthButton href={`/api/auth/google?intent=invitation&invitation_token=${encodeURIComponent(token)}`} label="Continue with Google"/><AuthMethodDivider/><button onClick={() => void continueInvitation()} disabled={starting} className={authPrimaryButtonClass}>{starting ? <><Loader2 className="animate-spin" size={18}/>Preparing…</> : <>Continue with email<ArrowRight size={16}/></>}</button>
          {staff ? <p className="mt-3 text-center"><button type="button" onClick={() => setConfirmDecline(true)} disabled={declining} className="inline-flex min-h-11 items-center px-2 text-sm font-medium text-[#625e6e] underline underline-offset-2 hover:text-[#302c39] disabled:opacity-60">{declining ? 'Declining…' : 'Decline'}</button></p> : null}
        </> : null}
      <AlertDialog
        open={confirmDecline}
        title="Decline this invitation?"
        description="This link will no longer work if you decline it. You will need a new invitation to join later."
        confirmLabel="Decline invitation"
        tone="danger"
        pending={declining}
        onConfirm={() => void declineInvitation()}
        onCancel={() => setConfirmDecline(false)}
      />
  </InviteFrame>
}

export default function InvitePage() { return <Suspense fallback={<main className="min-h-screen bg-[#f7f5f3]" />}><InviteContent /></Suspense> }
