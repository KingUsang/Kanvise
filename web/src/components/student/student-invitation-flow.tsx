'use client'

import { useState } from 'react'
import { ArrowRight, Check, Eye, EyeOff, Loader2 } from 'lucide-react'
import { AuthAlert, authInputClass, authPrimaryButtonClass } from '@/components/auth/auth-ui'
import { Button } from '@/components/ui/button'
import { KaviLine, KaviMark } from '@/components/onboarding/kavi-line'
import { meetsPasswordPolicy, PASSWORD_REQUIREMENTS, passwordChecks } from '@/lib/password-policy'
import { splitFullName, studentWelcomeLine } from '@/lib/student-invitation'

/**
 * SA-01 "Set your password": the name and email come from the invitation, so
 * the student only chooses a password. Someone who needs to sign in instead
 * gets the sign-in screen from /invite, not a link here.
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
  const [nameTouched, setNameTouched] = useState(false)
  const { firstName, lastName } = splitFullName(fullName)
  const nameInvalid = !firstName || !lastName
  const showNameError = nameInvalid && (nameTouched || fullName.trim().length > 0)
  const checks = passwordChecks(password)
  const showPasswordChecks = password.length > 0 && !meetsPasswordPolicy(password)

  return <>
    <header className="mb-7 text-center">
      <h1 className="text-[1.75rem] font-medium tracking-[-.03em] text-[#211969]">Set your password</h1>
      <p className="mt-3 text-sm leading-6 text-[#625e6e]">You&apos;ll use it to sign in to Kanvise.</p>
    </header>
    {error ? <AuthAlert>{error}</AuthAlert> : null}
    <form onSubmit={onSubmit} className="space-y-5">
      <div>
        <label className="block text-sm font-medium text-[#302c39]">Name
          <input
            required
            autoComplete="name"
            value={fullName}
            aria-invalid={showNameError || undefined}
            aria-describedby={showNameError ? 'student-invite-name-error' : undefined}
            onBlur={() => setNameTouched(true)}
            onChange={(event) => onFullName(event.target.value)}
            className={`${authInputClass} mt-2`}
          />
        </label>
        {showNameError ? (
          <p id="student-invite-name-error" role="alert" className="mt-1.5 text-xs leading-5 text-[#a33a2b]">
            Enter both your first and last name.
          </p>
        ) : null}
      </div>
      <label className="block text-sm font-medium text-[#302c39]">Email
        <input readOnly value={email} className={`${authInputClass} mt-2 bg-[#f4f3f7] text-[#625e6e]`} />
      </label>
      <div>
        <label className="block text-sm font-medium text-[#302c39]">Password
          <span className="relative mt-2 block">
            <input
              required
              autoComplete="new-password"
              type={shown ? 'text' : 'password'}
              value={password}
              aria-invalid={showPasswordChecks || undefined}
              aria-describedby="student-invite-password-hint"
              onChange={(event) => onPassword(event.target.value)}
              className={`${authInputClass} pr-12`}
            />
            <button type="button" onClick={() => setShown((value) => !value)} aria-label={shown ? 'Hide password' : 'Show password'} className="absolute right-3 top-1/2 flex h-11 w-11 -translate-y-1/2 items-center justify-center rounded-lg text-[#777382] hover:bg-[#f2f0f7]">
              {shown ? <EyeOff size={18} /> : <Eye size={18} />}
            </button>
          </span>
        </label>
        {showPasswordChecks ? (
          <ul id="student-invite-password-hint" className="mt-2 space-y-1 rounded-lg border border-[#e4e2e1] bg-[#f9f7f4] p-3 text-xs text-[#6a6874]">
            {[
              { ok: checks.hasMinLength, label: 'At least 8 characters' },
              { ok: checks.hasLowercase, label: 'One lowercase letter' },
              { ok: checks.hasUppercase, label: 'One uppercase letter' },
              { ok: checks.hasNumber, label: 'One number' },
            ].map((item) => (
              <li key={item.label} className={`flex items-center gap-1.5 ${item.ok ? 'text-green-700' : 'text-[#a33a2b]'}`}>
                {item.ok ? <Check aria-hidden="true" className="size-3.5 shrink-0" /> : <span aria-hidden="true" className="inline-block w-3.5 text-center">•</span>}
                <span>{item.label}</span>
              </li>
            ))}
          </ul>
        ) : (
          <p id="student-invite-password-hint" className="mt-2 text-xs leading-5 text-[#716d78]">{PASSWORD_REQUIREMENTS}</p>
        )}
      </div>
      <button disabled={!valid || saving} className={authPrimaryButtonClass}>
        {saving ? <><Loader2 className="animate-spin" size={18} />Creating account…</> : <>Create account<ArrowRight size={16} /></>}
      </button>
    </form>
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
