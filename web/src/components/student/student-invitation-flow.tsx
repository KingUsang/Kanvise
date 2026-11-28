'use client'

import Link from 'next/link'
import { useState } from 'react'
import { ArrowRight, Eye, EyeOff, Loader2 } from 'lucide-react'
import { AuthAlert, authInputClass, authPrimaryButtonClass } from '@/components/auth/auth-ui'
import { Button } from '@/components/ui/button'
import { KaviLine, KaviMark } from '@/components/onboarding/kavi-line'
import { PASSWORD_REQUIREMENTS } from '@/lib/password-policy'
import { STUDENT_SIGN_IN_LINK, STUDENT_SIGN_IN_PROMPT, studentWelcomeLine } from '@/lib/student-invitation'

/**
 * SA-01 "Set your password": the name and email come from the invitation, so
 * the student only chooses a password. The sign-in line is for a student who
 * already has a Kanvise account (for example from a second tutor).
 */
export function StudentSetPassword({ email, fullName, onFullName, password, onPassword, error, saving, valid, onSubmit }: {
  email: string
  fullName: string
  onFullName: (value: string) => void
  password: string
  onPassword: (value: string) => void
  error?: string
  saving: boolean
  valid: boolean
  onSubmit: (event: React.FormEvent) => void
}) {
  const [shown, setShown] = useState(false)
  return <>
    <header className="mb-7 text-center">
      <h1 className="text-[1.75rem] font-semibold tracking-[-.03em] text-[#211969]">Set your password</h1>
      <p className="mt-3 text-sm leading-6 text-[#625e6e]">You'll use it to sign in to Kanvise.</p>
    </header>
    {error ? <AuthAlert>{error}</AuthAlert> : null}
    <form onSubmit={onSubmit} className="space-y-5">
      <label className="block text-sm font-medium text-[#302c39]">Name
        <input required autoComplete="name" value={fullName} onChange={(event) => onFullName(event.target.value)} className={`${authInputClass} mt-2`} />
      </label>
      <label className="block text-sm font-medium text-[#302c39]">Email
        <input readOnly value={email} className={`${authInputClass} mt-2 bg-[#f4f3f7] text-[#625e6e]`} />
      </label>
      <label className="block text-sm font-medium text-[#302c39]">Password
        <span className="relative mt-2 block">
          <input required autoComplete="new-password" type={shown ? 'text' : 'password'} value={password} onChange={(event) => onPassword(event.target.value)} className={`${authInputClass} pr-12`} />
          <button type="button" onClick={() => setShown((value) => !value)} aria-label={shown ? 'Hide password' : 'Show password'} className="absolute right-3 top-1/2 flex h-11 w-11 -translate-y-1/2 items-center justify-center rounded-lg text-[#777382] hover:bg-[#f2f0f7]">
            {shown ? <EyeOff size={18} /> : <Eye size={18} />}
          </button>
        </span>
      </label>
      <p className="-mt-3 text-xs leading-5 text-[#716d78]">{PASSWORD_REQUIREMENTS}</p>
      <button disabled={!valid || saving} className={authPrimaryButtonClass}>
        {saving ? <><Loader2 className="animate-spin" size={18} />Creating account…</> : <>Create account<ArrowRight size={16} /></>}
      </button>
    </form>
    <p className="mt-6 text-center text-sm text-[#625e6e]">{STUDENT_SIGN_IN_PROMPT} <Link href="/auth/login" className="font-semibold text-[#2e2877] underline underline-offset-2">{STUDENT_SIGN_IN_LINK}</Link></p>
  </>
}

/** SA-01 welcome: one fixed line from Kavi, typed in, then Let's go. No AI call. */
export function StudentWelcome({ firstName, tutor, onContinue }: { firstName: string; tutor: string; onContinue: () => void }) {
  const [shown, setShown] = useState(false)
  return (
    <div className="space-y-6 py-4">
      <KaviMark wave />
      <KaviLine text={studentWelcomeLine(firstName, tutor)} onShown={() => setShown(true)} />
      <div className="min-h-11">{shown ? <Button onClick={onContinue}>Let&apos;s go</Button> : null}</div>
    </div>
  )
}
