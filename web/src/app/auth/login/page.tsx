"use client";

import { useState, Suspense, type MouseEvent } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { createClient } from "@/lib/supabase/client";
import { ArrowRight, Eye, EyeOff, Loader2, Mail, Lock } from "lucide-react";
import Link from "next/link";
import { safeRedirectPath } from "@/lib/safe-redirect";
import { getApiUrl } from '@/config/api'
import { signInLandingPath } from '@/lib/landing-path'
import { postAuthDestination, studentRegisterHref, type KanviseRole } from '@/lib/auth-continuation'
import { createStudentRegistrationIntent } from '@/lib/student-registration'
import { AuthMethodDivider, GoogleAuthButton } from '@/components/auth/google-auth-button'
import { AuthAlert, AuthHeading, AuthShell, AuthLabel, authInputClass, authPrimaryButtonClass } from '@/components/auth/auth-ui'
import { signInErrorMessage } from '@/lib/auth-error-message'
import { clearActiveAccountId } from '@/lib/account-preference'

function LoginContent() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const redirectParams = safeRedirectPath(searchParams.get("redirect"));
  const reason = searchParams.get("reason");
  const flow = searchParams.get('flow') === 'student' ? 'student' : 'centre'
  const registrationIntent = searchParams.get('intent')
  const registerHref = flow === 'student'
    ? studentRegisterHref({ redirect: redirectParams, intent: registrationIntent })
    : redirectParams ? `/auth/register?redirect=${encodeURIComponent(redirectParams)}` : '/auth/register'
  
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [showPassword, setShowPassword] = useState(false);
  const [registerLoading, setRegisterLoading] = useState(false)

  const supabase = createClient();

  const handleLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    setLoading(true);
    setError(null);

    let signedIn = false
    try {
      const { data: signInData, error: signInError } = await supabase.auth.signInWithPassword({
        email,
        password,
      });

      if (signInError) {
        setError(signInErrorMessage(signInError));
        setLoading(false);
        return;
      }
      signedIn = true
      // A new sign-in must not inherit the account a previous session selected on
      // this browser; the next page resolves or asks for the account again.
      clearActiveAccountId()

      if (!signInData.session?.access_token) throw new Error('Your session could not be started')
      // Existing accounts created before trusted role claims were introduced
      // need one profile resolution before routing. The API backfills the
      // server-controlled claims from the canonical profile; refreshing here
      // prevents the web middleware from treating that account as a student.
      const profileResponse = await fetch(`${getApiUrl()}/auth/me`, {
        headers: { Authorization: `Bearer ${signInData.session.access_token}` },
      })
      const profileBody = await profileResponse.json()
      if (!profileResponse.ok || !profileBody.user?.role) throw new Error(profileBody.error || 'Could not load your account')
      const { data: refreshed, error: refreshError } = await supabase.auth.refreshSession()
      if (refreshError || !refreshed.session) throw refreshError || new Error('Your session could not be refreshed')
      const role = profileBody.user.role as KanviseRole
      window.location.assign(await signInLandingPath({
        destination: postAuthDestination({ role, schoolId: profileBody.user.school_id, redirect: redirectParams }),
        redirect: redirectParams,
        role,
        accessToken: refreshed.session.access_token,
        apiUrl: getApiUrl(),
      }))
    } catch {
      setError(signedIn ? "You're signed in, but Kanvise couldn't finish loading your account. Try again." : signInErrorMessage(null))
      setLoading(false)
    }
  };

  const handleRegister = async (event: MouseEvent<HTMLAnchorElement>) => {
    if (flow !== 'student' || registrationIntent || !redirectParams) return
    event.preventDefault()
    setRegisterLoading(true)
    setError(null)
    try {
      const intent = await createStudentRegistrationIntent(redirectParams)
      router.push(studentRegisterHref({ redirect: redirectParams, intent }))
    } catch {
      setError("We couldn't start your class registration right now. Try again.")
      setRegisterLoading(false)
    }
  }

  const googleHref = `/api/auth/google?intent=${flow === 'student' ? 'student' : 'login'}${redirectParams ? `&return_to=${encodeURIComponent(redirectParams)}` : ''}${registrationIntent ? `&registration_intent=${encodeURIComponent(registrationIntent)}` : ''}`
  const handleGoogle = async (event: MouseEvent<HTMLAnchorElement>) => {
    if (flow !== 'student' || registrationIntent) return
    event.preventDefault()
    if (loading) return
    setLoading(true); setError(null)
    try {
      if (!redirectParams) throw new Error('Open the class or quiz you want to join, then continue with Google.')
      const intent = await createStudentRegistrationIntent(redirectParams)
      window.location.assign(`/api/auth/google?intent=student&return_to=${encodeURIComponent(redirectParams)}&registration_intent=${encodeURIComponent(intent)}`)
    } catch (reason) {
      setError(reason instanceof Error && reason.message ? reason.message : "We couldn't start Google sign-in right now. Try again.")
      setLoading(false)
    }
  }

  return <AuthShell>
        <AuthHeading title="Welcome back" description={flow === 'student' ? 'Sign in to continue joining your class.' : 'Sign in to continue to Kanvise.'} />
      {reason === 'session_expired' ? <AuthAlert tone="info">Your session has expired. Sign in to continue.</AuthAlert> : null}
      {error ? <AuthAlert>{error}</AuthAlert> : null}
      <GoogleAuthButton href={googleHref} onClick={handleGoogle} label="Continue with Google" />
      <AuthMethodDivider />
      <form onSubmit={handleLogin} className="space-y-5">
        <div><AuthLabel htmlFor="email">Email address</AuthLabel><div className="relative"><Mail aria-hidden="true" className="absolute left-4 top-1/2 -translate-y-1/2 text-[#8b8796]" size={18}/><input id="email" name="email" type="email" required autoComplete="email" value={email} onChange={e => setEmail(e.target.value)} className={`${authInputClass} pl-11`} placeholder="you@example.com" /></div></div>
        <div><AuthLabel htmlFor="password">Password</AuthLabel><div className="relative"><Lock aria-hidden="true" className="absolute left-4 top-1/2 -translate-y-1/2 text-[#8b8796]" size={18}/><input id="password" name="password" type={showPassword ? 'text' : 'password'} required autoComplete="current-password" value={password} onChange={e => setPassword(e.target.value)} className={`${authInputClass} pl-11 pr-12`} placeholder="Enter your password"/><button type="button" onClick={() => setShowPassword(value => !value)} className="absolute right-2 top-1/2 flex h-11 w-11 -translate-y-1/2 items-center justify-center rounded-lg text-[#777382] hover:bg-[#f2f0f7] hover:text-[#2e2877]" aria-label={showPassword ? 'Hide password' : 'Show password'}>{showPassword ? <EyeOff size={18}/> : <Eye size={18}/>}</button></div></div>
        <button type="submit" disabled={loading} className={authPrimaryButtonClass}>{loading ? <><Loader2 className="animate-spin" size={18}/>Signing in…</> : <>Sign in<ArrowRight size={16}/></>}</button>
      </form>
      <div className="mt-6 flex flex-wrap items-center justify-between gap-3 border-t border-[#e8e5ee] pt-5 text-sm">
        <Link href="/auth/forgot-password" className="font-medium text-[#2e2877] hover:underline">Forgot password?</Link>
        <Link href={registerHref} onClick={handleRegister} aria-disabled={registerLoading} className="font-medium text-[#2e2877] hover:underline">{registerLoading ? 'Preparing…' : 'Create an account'}</Link>
      </div>
</AuthShell>
}

export default function LoginPage() {
  return (
    <Suspense fallback={<div className="min-h-screen flex items-center justify-center bg-kv-bg"><Loader2 className="w-8 h-8 animate-spin text-kv-blue" /></div>}>
      <LoginContent />
    </Suspense>
  );
}
