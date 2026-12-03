'use client'

import Link from 'next/link'
import { useState } from 'react'
import { Alert } from '@/components/ui/alert'
import { Button } from '@/components/ui/button'
import { ModalDialog } from '@/components/ui/dialog'
import { Field, fieldControlClassName } from '@/components/ui/field'
import { ApiRequestError } from '@/lib/api-request'
import { RowStatusMark, SettingRow, SettingsCard, useRowSave } from './setting-controls'

export const PASSWORD_MIN = 8

export function passwordProblem(next: string, confirm: string) {
  if (next.length < PASSWORD_MIN) return 'Must be at least 8 characters.'
  if (next !== confirm) return "The passwords don't match."
  return null
}

const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/

/** "Change your email" (12 CFG-S). The old address keeps working until the link is opened. */
export function ChangeEmailDialog({ open, email, onClose, onSend }: {
  open: boolean
  email: string
  onClose: () => void
  onSend: (input: { new_email: string; current_password: string }) => Promise<void>
}) {
  const [newEmail, setNewEmail] = useState('')
  const [password, setPassword] = useState('')
  const [errors, setErrors] = useState<{ email?: string; password?: string; form?: string }>({})
  const [pending, setPending] = useState(false)

  async function send() {
    const next: typeof errors = {}
    if (!EMAIL_PATTERN.test(newEmail.trim())) next.email = 'Enter a valid email address.'
    else if (newEmail.trim().toLowerCase() === email.toLowerCase()) next.email = 'That is already your email.'
    if (!password) next.password = 'Enter your current password.'
    setErrors(next)
    if (Object.keys(next).length) return
    setPending(true)
    try {
      await onSend({ new_email: newEmail.trim(), current_password: password })
    } catch (failure) {
      const code = failure instanceof ApiRequestError ? failure.code : null
      setErrors(code === 'WRONG_PASSWORD'
        ? { password: "That password isn't right." }
        : { form: failure instanceof Error ? failure.message : "We couldn't send the link. Try again." })
    } finally {
      setPending(false)
    }
  }

  return (
    <ModalDialog
      open={open}
      onClose={onClose}
      busy={pending}
      title="Change your email"
      subtitle="We'll email a link to the new address. Your email changes once you open it."
      footer={<><Button variant="outline" onClick={onClose} disabled={pending}>Cancel</Button><Button variant="primary" pending={pending} onClick={() => void send()}>Send link</Button></>}
    >
      <form onSubmit={(event) => { event.preventDefault(); void send() }} noValidate className="space-y-4">
        {errors.form ? <Alert>{errors.form}</Alert> : null}
        <Field label="New email" error={errors.email}>
          <input type="email" autoComplete="off" autoFocus className={fieldControlClassName} value={newEmail} onChange={(event) => setNewEmail(event.target.value)} />
        </Field>
        <Field label="Current password" error={errors.password}>
          <input type="password" autoComplete="current-password" className={fieldControlClassName} value={password} onChange={(event) => setPassword(event.target.value)} />
        </Field>
        <p className="text-dashboard-small text-dashboard-muted">
          Forgot it? <Link href={`/auth/forgot-password?email=${encodeURIComponent(email)}`} className="inline-flex min-h-11 items-center font-semibold text-dashboard-primary underline">Reset your password.</Link>
        </p>
      </form>
    </ModalDialog>
  )
}

/** CFG-S: Sign-in and security. Two-step sign-in comes later. */
export function SecuritySection({ email, pendingEmail, onChangeEmail, onChangePassword, onSignOutOthers, highlight, hideDevices = false }: {
  email: string
  /** Set after Send link: the new address the link went to. */
  pendingEmail?: string | null
  onChangeEmail: (input: { new_email: string; current_password: string }) => Promise<void>
  onChangePassword: (current: string, next: string) => Promise<void>
  onSignOutOthers: () => Promise<unknown>
  highlight?: string | null
  /** Students (09 SA-10) get Email and Password only. */
  hideDevices?: boolean
}) {
  const [changing, setChanging] = useState(false)
  const [current, setCurrent] = useState('')
  const [next, setNext] = useState('')
  const [confirm, setConfirm] = useState('')
  const [errors, setErrors] = useState<{ current?: string; next?: string; form?: string }>({})
  const [pending, setPending] = useState(false)
  const [done, setDone] = useState(false)
  const signOut = useRowSave(undefined, onSignOutOthers)

  async function submit() {
    const found: typeof errors = {}
    if (!current) found.current = 'Enter your current password.'
    const problem = passwordProblem(next, confirm)
    if (problem) found.next = problem
    setErrors(found)
    setDone(false)
    if (Object.keys(found).length) return
    setPending(true)
    try {
      await onChangePassword(current, next)
      setCurrent(''); setNext(''); setConfirm('')
      setDone(true)
    } catch (failure) {
      const wrong = failure instanceof Error && failure.message === 'WRONG_PASSWORD'
      setErrors(wrong ? { current: "That password isn't right." } : { form: failure instanceof Error ? failure.message : "Couldn't save. Try again." })
    } finally {
      setPending(false)
    }
  }

  return (
    <div className="space-y-6">
      <SettingsCard id="email" title="Email" details="Your email is what you sign in with, and where Kanvise sends your account emails.">
        <SettingRow id="email" title="Email" line="This is the email you sign in with. We'll send a link to confirm a new one." highlight={highlight === 'email'}>
          <span className="break-all text-sm font-medium">{email}</span>
          <Button variant="outline" onClick={() => setChanging(true)}>Change</Button>
        </SettingRow>
        {pendingEmail ? (
          <p role="status" className="px-5 py-3 text-dashboard-small text-dashboard-muted sm:px-6">
            We sent a link to {pendingEmail}. Open it to finish. Until then you sign in with {email}.
          </p>
        ) : null}
      </SettingsCard>
      <SettingsCard id="password" title="Password" details="Change the password you sign in with. You stay signed in on this device.">
        <form onSubmit={(event) => { event.preventDefault(); void submit() }} noValidate className={`space-y-4 px-5 py-4 sm:px-6 ${highlight === 'password' ? 'bg-dashboard-highlight' : ''}`} id="row-password">
          {errors.form ? <Alert>{errors.form}</Alert> : null}
          <Field label="Current password" error={errors.current}>
            <input type="password" autoComplete="current-password" className={fieldControlClassName} value={current} onChange={(event) => setCurrent(event.target.value)} />
          </Field>
          <p className="-mt-2 text-dashboard-small text-dashboard-muted">Forgotten it? <Link href={`/auth/forgot-password?email=${encodeURIComponent(email)}`} className="inline-flex min-h-11 items-center font-semibold text-dashboard-primary underline">Reset your password.</Link></p>
          <Field label="New password" hint="Must be at least 8 characters." error={errors.next}>
            <input type="password" autoComplete="new-password" className={fieldControlClassName} value={next} onChange={(event) => setNext(event.target.value)} />
          </Field>
          <Field label="Confirm new password">
            <input type="password" autoComplete="new-password" className={fieldControlClassName} value={confirm} onChange={(event) => setConfirm(event.target.value)} />
          </Field>
          <div className="flex items-center gap-3">
            <Button type="submit" variant="primary" pending={pending}>Change password</Button>
            {done ? <span role="status" className="text-dashboard-small text-dashboard-success">Password changed.</span> : null}
          </div>
        </form>
      </SettingsCard>
      {hideDevices ? null : <SettingsCard id="devices" title="Signed-in devices" details="Use this if you signed in on a computer or phone you no longer have.">
        <SettingRow id="devices" title="Sign out everywhere else" line="Signs you out of Kanvise on every other phone and computer. You stay signed in here." highlight={highlight === 'devices'}>
          <RowStatusMark status={signOut.status} />
          <Button variant="outline" disabled={signOut.status === 'saving'} onClick={() => void signOut.change(undefined)}>Sign out everywhere else</Button>
        </SettingRow>
      </SettingsCard>}
      <ChangeEmailDialog open={changing} email={email} onClose={() => setChanging(false)} onSend={async (input) => { await onChangeEmail(input); setChanging(false) }} />
    </div>
  )
}
