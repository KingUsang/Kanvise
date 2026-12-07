"use client"

import { Suspense, useEffect, useMemo, useState } from "react"
import Link from "next/link"
import { ArrowRight, Check, Eye, EyeOff, Loader2 } from "lucide-react"
import { useSearchParams } from "next/navigation"
import { createClient } from "@/lib/supabase/client"
import { meetsPasswordPolicy, PASSWORD_REQUIREMENTS, passwordChecks } from "@/lib/password-policy"
import { AuthAlert, authInputClass, authPrimaryButtonClass } from '@/components/auth/auth-ui'
import { passwordUpdateErrorMessage } from '@/lib/auth-error-message'
import { StudentSetPassword, StudentWelcome } from '@/components/student/student-invitation-flow'
import { inviterFirstName, splitFullName, studentExpiredMessage, type StudentInviteMetadata } from '@/lib/student-invitation'

type Invitation = { role: 'tutor' | 'student' | 'admin'; email: string; school_name: string; status: string; metadata?: StudentInviteMetadata }

function CompleteInvitationContent() {
  const token = useSearchParams().get('token') || ''
  const supabase = useMemo(() => createClient(), [])
  const [invitation, setInvitation] = useState<Invitation | null>(null)
  const [fullName, setFullName] = useState('')
  const [password, setPassword] = useState('')
  const [confirmation, setConfirmation] = useState('')
  const [loading, setLoading] = useState(true)
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState('')
  const [showPassword, setShowPassword] = useState(false)
  const [showConfirmation, setShowConfirmation] = useState(false)
  const [submitted, setSubmitted] = useState(false)
  const [nameTouched, setNameTouched] = useState(false)
  const [welcome, setWelcome] = useState<{ firstName: string; tutor: string } | null>(null)

  useEffect(() => {
    let live = true
    void Promise.all([
      fetch(`${process.env.NEXT_PUBLIC_API_URL}/auth/invitation/preview`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ token }) }).then(async response => ({ response, body: await response.json().catch(() => null) })),
      supabase.auth.getUser(),
    ]).then(([preview, auth]) => {
      if (!preview.response.ok || !preview.body?.data) throw new Error('invitation_unavailable')
      if (preview.body.data.role === 'student' && preview.body.data.status === 'expired') throw new Error(`student_expired:${inviterFirstName(preview.body.data.metadata)}`)
      if (!auth.data.user?.email) throw new Error('session_unavailable')
      if (auth.data.user.email.toLowerCase() !== preview.body.data.email.toLowerCase()) throw new Error('email_mismatch')
      if (!live) return
      setInvitation(preview.body.data)
      setFullName(`${auth.data.user.user_metadata?.first_name || preview.body.data.metadata?.first_name || ''} ${auth.data.user.user_metadata?.last_name || preview.body.data.metadata?.last_name || ''}`.trim())
    }).catch(reason => {
      if (!live) return
      const code = reason instanceof Error ? reason.message : ''
      setError(code.startsWith('student_expired:') ? studentExpiredMessage(code.slice('student_expired:'.length)) : code === 'email_mismatch'
        ? 'This invitation was sent to a different email address. Sign in with the invited account to continue.'
        : code === 'session_unavailable'
          ? "Your sign-in didn't finish. Open the invitation again to continue."
          : "This invitation link isn't valid. Check that you copied the full link, or ask the person who invited you to send another.")
    })
      .finally(() => { if (live) setLoading(false) })
    return () => { live = false }
  }, [supabase, token])

  // A full page load, so the new student role is read from the refreshed session.
  // eslint-disable-next-line @next/next/no-location-assign-relative-destination
  const goHome = () => window.location.assign('/dashboard/student')
  const { firstName, lastName } = splitFullName(fullName)
  const isStudent = invitation?.role === 'student'
  const checks = passwordChecks(password)
  const nameInvalid = !firstName || !lastName
  const passwordInvalid = !meetsPasswordPolicy(password)
  const confirmationInvalid = !isStudent && password !== confirmation
  const valid = !nameInvalid && !passwordInvalid && !confirmationInvalid
  const showNameError = nameInvalid && (submitted || nameTouched)
  const showPasswordError = passwordInvalid && submitted
  const showConfirmError = confirmationInvalid && (submitted || confirmation.length > 0)

  async function complete(event: React.FormEvent) {
    event.preventDefault()
    setSubmitted(true)
    if (!invitation || !valid) return
    setSaving(true); setError('')
    try {
      const { error: passwordError } = await supabase.auth.updateUser({ password, data: { first_name: firstName.trim(), last_name: lastName.trim() } })
      if (passwordError) {
        setError(passwordUpdateErrorMessage(passwordError))
        setSaving(false)
        return
      }
      const { data: { session } } = await supabase.auth.getSession()
      if (!session) throw new Error('session_unavailable')
      const staff = invitation.role !== 'student'
      const endpoint = staff ? '/auth/profile/init' : '/auth/profile/activate'
      const body = staff
        ? { flow: invitation.role === 'admin' ? 'team' : 'tutor', first_name: firstName.trim(), last_name: lastName.trim(), account_invitation_token: token }
        : { first_name: firstName.trim(), last_name: lastName.trim(), account_invitation_token: token }
      const response = await fetch(`${process.env.NEXT_PUBLIC_API_URL}${endpoint}`, { method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${session.access_token}` }, body: JSON.stringify(body) })
      if (!response.ok) throw new Error('invitation_completion_failed')
      const { data: refreshed, error: refreshError } = await supabase.auth.refreshSession()
      if (refreshError || !refreshed.session) {
        // The invitation is already accepted; a fresh sign-in picks up the new role claims.
        window.location.assign('/auth/login')
        return
      }
      if (invitation.role === 'student') { setWelcome({ firstName: firstName.trim(), tutor: inviterFirstName(invitation.metadata) }); setSaving(false); return }
      // A full page load, so the refreshed session's role is used.
      // eslint-disable-next-line @next/next/no-location-assign-relative-destination
      window.location.assign('/dashboard')
    } catch (reason) {
      setError(reason instanceof Error && reason.message === 'session_unavailable'
        ? "Your sign-in didn't finish. Open the invitation again to continue."
        : "We couldn't finish accepting this invitation right now. Try again.")
      setSaving(false)
    }
  }

  return <main className="flex min-h-screen items-center justify-center bg-white px-4 py-6 text-[#1b1c1c] sm:bg-[#f7f7f9] sm:px-8 sm:py-8"><section className="w-full max-w-[500px] rounded-[20px] border border-[#e1e0e6] bg-white px-5 py-8 sm:rounded-[24px] sm:px-10 sm:py-11 lg:px-12"><Link href="/" aria-label="Kanvise home" className="mx-auto mb-9 flex w-fit items-center justify-center"><img src="/brand/kanvise-symbol-indigo.svg" alt="" className="h-11 w-auto object-contain" /></Link>
    {loading ? <div className="flex justify-center gap-3 py-16"><Loader2 className="animate-spin"/>Checking invitation…</div>
      : welcome ? <StudentWelcome firstName={welcome.firstName} tutor={welcome.tutor} onContinue={goHome} />
      : !invitation ? <div className="py-6 text-center"><h1 className="text-[1.75rem] font-medium tracking-[-.03em] text-[#211969]">Invitation unavailable</h1><p className="mt-3 text-sm leading-6 text-[#625e6e]">{error}</p><Link href={token ? `/invite?token=${encodeURIComponent(token)}` : '/auth/login'} className="mt-7 inline-flex min-h-12 w-full items-center justify-center rounded-xl bg-[#2e2877] px-6 text-sm font-medium text-white hover:bg-[#241f60]">{token ? 'Return to invitation' : 'Back to sign in'}</Link></div>
      : isStudent ? <StudentSetPassword email={invitation.email} fullName={fullName} onFullName={setFullName} password={password} onPassword={setPassword} error={error} saving={saving} valid={Boolean(valid)} onSubmit={complete} />
      : <><header className="mb-7 text-center"><h1 className="text-[1.75rem] font-medium tracking-[-.03em] text-[#211969]">Complete your account creation</h1><p className="mt-3 text-sm leading-6 text-[#625e6e]">Create your password to join {invitation.school_name}.</p></header>{error && <AuthAlert>{error}</AuthAlert>}<form onSubmit={complete} noValidate className="space-y-5">
        <Field label="Full name" value={fullName} onChange={setFullName} onBlur={() => setNameTouched(true)} error={showNameError ? 'Enter both your first and last name.' : undefined} errorId="complete-invite-name-error" />
        <div>
          <PasswordField label="Create password" value={password} onChange={setPassword} visible={showPassword} onToggle={() => setShowPassword(value => !value)} invalid={showPasswordError} describedBy="complete-invite-password-hint" />
          {showPasswordError || password.length > 0 ? (
            <ul id="complete-invite-password-hint" className="mt-2 space-y-1 rounded-lg border border-[#e4e2e1] bg-[#f9f7f4] p-3 text-xs text-[#6a6874]">
              {[
                { ok: checks.hasMinLength, label: 'At least 8 characters' },
                { ok: checks.hasLowercase, label: 'One lowercase letter' },
                { ok: checks.hasUppercase, label: 'One uppercase letter' },
                { ok: checks.hasNumber, label: 'One number' },
              ].map((item) => (
                <li key={item.label} className={`flex items-center gap-1.5 ${item.ok ? 'text-green-700' : showPasswordError ? 'text-[#a33a2b]' : ''}`}>
                  {item.ok ? <Check aria-hidden="true" className="size-3.5 shrink-0" /> : <span aria-hidden="true" className="inline-block w-3.5 text-center">•</span>}
                  <span>{item.label}</span>
                </li>
              ))}
            </ul>
          ) : (
            <p id="complete-invite-password-hint" className="mt-2 text-xs leading-5 text-[#716d78]">{PASSWORD_REQUIREMENTS}</p>
          )}
        </div>
        <div>
          <PasswordField label="Confirm password" value={confirmation} onChange={setConfirmation} visible={showConfirmation} onToggle={() => setShowConfirmation(value => !value)} invalid={showConfirmError} describedBy={showConfirmError ? 'complete-invite-confirm-error' : undefined} />
          {showConfirmError ? <p id="complete-invite-confirm-error" role="alert" className="mt-1.5 text-sm text-[#a33a2b]">Passwords do not match.</p> : null}
        </div>
        <button type="submit" disabled={saving} className={authPrimaryButtonClass}>{saving ? <><Loader2 className="animate-spin" size={18}/>Completing account…</> : <>Complete account<ArrowRight size={16}/></>}</button>
      </form></>}
  </section></main>
}

function Field({ label, value, onChange, onBlur, error, errorId }: { label: string; value: string; onChange: (value: string) => void; onBlur?: () => void; error?: string; errorId?: string }) {
  return (
    <div>
      <label className="block text-sm font-medium text-[#302c39]">{label}
        <input required autoComplete="name" value={value} aria-invalid={Boolean(error) || undefined} aria-describedby={error ? errorId : undefined} onBlur={onBlur} onChange={event => onChange(event.target.value)} className={`${authInputClass} mt-2`} />
      </label>
      {error ? <p id={errorId} role="alert" className="mt-1.5 text-xs leading-5 text-[#a33a2b]">{error}</p> : null}
    </div>
  )
}
function PasswordField({ label, value, onChange, visible, onToggle, invalid, describedBy }: { label: string; value: string; onChange: (value: string) => void; visible: boolean; onToggle: () => void; invalid?: boolean; describedBy?: string }) {
  return (
    <label className="block text-sm font-medium text-[#302c39]">{label}
      <span className="relative mt-2 block">
        <input required autoComplete="new-password" type={visible ? 'text' : 'password'} value={value} aria-invalid={invalid || undefined} aria-describedby={describedBy} onChange={event => onChange(event.target.value)} className={`${authInputClass} pr-12`} />
        <button type="button" onClick={onToggle} aria-label={visible ? 'Hide password' : 'Show password'} className="absolute right-3 top-1/2 flex h-11 w-11 -translate-y-1/2 items-center justify-center rounded-lg text-[#777382] hover:bg-[#f2f0f7]">{visible ? <EyeOff size={18}/> : <Eye size={18}/>}</button>
      </span>
    </label>
  )
}

export default function CompleteInvitationPage() { return <Suspense fallback={<main className="min-h-screen bg-[#f7f5f3]"/>}><CompleteInvitationContent/></Suspense> }
