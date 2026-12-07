'use client'

import { useState, type FormEvent } from 'react'
import { Alert } from '@/components/ui/alert'
import { Button } from '@/components/ui/button'
import { ModalDialog } from '@/components/ui/dialog'
import { Field, fieldControlClassName } from '@/components/ui/field'
import { ChargeOptions, type ChargePayer } from '@/components/dashboard/payments/card-charges-setting'

export type NewBookingLink = {
  title: string
  durationMinutes: number
  price: number | null
  /** Paid links only: who pays Paystack's fee, and whether to stop asking. */
  feePayer?: ChargePayer
  rememberFeePayer?: boolean
}

export const MIN_LENGTH = 15
export const MAX_LENGTH = 240
const PRESETS = [30, 60, 90]

const choice = (on: boolean) => `dashboard-press min-h-11 rounded-dashboard-control border px-4 text-sm font-medium focus-visible:outline-2 focus-visible:outline-dashboard-focus transition-colors ${on ? 'border-dashboard-primary bg-dashboard-entity-lesson-tint text-dashboard-primary' : 'border-dashboard-outline text-dashboard-foreground hover:border-dashboard-primary'}`

/**
 * One sheet, three questions. `canCharge` is false for tutors who may only make
 * free links. The first paid link also asks who pays Paystack's fee; once
 * remembered (`savedFeePayer`) it is only shown, with a way to change it.
 */
export function NewBookingLinkSheet({ open, onClose, onCreate, canCharge, currency, savedFeePayer = null, pending = false, failure = null }: {
  open: boolean
  onClose: () => void
  onCreate: (link: NewBookingLink) => void
  canCharge: boolean
  currency: string
  savedFeePayer?: ChargePayer | null
  pending?: boolean
  failure?: string | null
}) {
  const [title, setTitle] = useState('')
  const [preset, setPreset] = useState<number | 'custom'>(60)
  const [custom, setCustom] = useState('45')
  const [paid, setPaid] = useState(false)
  const [price, setPrice] = useState('')
  const [tried, setTried] = useState(false)
  const [feePayer, setFeePayer] = useState<ChargePayer>(savedFeePayer ?? 'student')
  const [remember, setRemember] = useState(true)
  const [askFee, setAskFee] = useState(savedFeePayer === null)

  const minutes = preset === 'custom' ? Number(custom) : preset
  const titleError = title.trim() ? null : 'Give it a name.'
  const lengthError = Number.isInteger(minutes) && minutes >= MIN_LENGTH && minutes <= MAX_LENGTH ? null : `Choose ${MIN_LENGTH} to ${MAX_LENGTH} minutes.`
  const priceError = !paid || Number(price) > 0 ? null : 'Enter a price.'

  function submit(event: FormEvent) {
    event.preventDefault()
    setTried(true)
    if (titleError || lengthError || priceError) return
    onCreate({ title: title.trim(), durationMinutes: minutes, price: paid ? Number(price) : null, ...(paid ? { feePayer, rememberFeePayer: askFee && remember } : {}) })
  }

  return (
    <ModalDialog open={open} onClose={onClose} title="New booking link" subtitle="Share it and students choose a time. They don't need an account." phoneLayout="sheet"
      footer={<Button type="submit" form="new-booking-link" className="w-full" icon={false} pending={pending} pendingLabel="Creating…">Create link</Button>}>
      <form id="new-booking-link" noValidate onSubmit={submit} className="space-y-5">
        {failure ? <Alert role="alert">{failure}</Alert> : null}
        <Field label="Lesson name" error={tried ? titleError : null}>
          <input value={title} onChange={(event) => setTitle(event.target.value)} placeholder="Trial lesson" maxLength={80} data-autofocus className={fieldControlClassName} />
        </Field>
        <fieldset className="space-y-2">
          <legend className="text-sm text-dashboard-foreground">Length</legend>
          <div className="flex flex-wrap gap-2">
            {PRESETS.map((value) => <button key={value} type="button" aria-pressed={preset === value} onClick={() => setPreset(value)} className={choice(preset === value)}>{value} min</button>)}
            <button type="button" aria-pressed={preset === 'custom'} onClick={() => setPreset('custom')} className={choice(preset === 'custom')}>Custom</button>
          </div>
          {preset === 'custom' ? (
            <div className="animate-dashboard-chip-in">
            <Field label="Minutes" error={lengthError}>
              <input type="number" inputMode="numeric" min={MIN_LENGTH} max={MAX_LENGTH} step={5} value={custom} onChange={(event) => setCustom(event.target.value)} className={`${fieldControlClassName} max-w-32`} />
            </Field>
            </div>
          ) : null}
        </fieldset>
        {canCharge ? (
          <fieldset className="space-y-2">
            <legend className="text-sm text-dashboard-foreground">Price</legend>
            <div className="flex gap-2">
              <button type="button" aria-pressed={!paid} onClick={() => setPaid(false)} className={choice(!paid)}>Free</button>
              <button type="button" aria-pressed={paid} onClick={() => setPaid(true)} className={choice(paid)}>Paid</button>
            </div>
            {paid ? (
              <div className="animate-dashboard-chip-in">
              <Field label={`Amount (${currency})`} error={tried ? priceError : null}>
                <input type="number" inputMode="decimal" min={0} value={price} onChange={(event) => setPrice(event.target.value)} className={`${fieldControlClassName} max-w-48`} />
              </Field>
              </div>
            ) : null}
            {paid && askFee ? (
              <fieldset className="animate-dashboard-chip-in space-y-2 pt-2">
                <legend className="text-sm text-dashboard-foreground">Who pays Paystack&apos;s fee?</legend>
                <ChargeOptions name="link-charges" value={feePayer} onChange={setFeePayer} />
                <label className="flex min-h-11 cursor-pointer items-center gap-2 text-sm text-dashboard-foreground">
                  <input type="checkbox" className="size-4 accent-dashboard-primary" checked={remember} onChange={(event) => setRemember(event.target.checked)} />
                  Remember my choice
                </label>
              </fieldset>
            ) : null}
            {paid && !askFee ? (
              <div className="animate-dashboard-chip-in flex items-center justify-between gap-3">
                <p className="text-dashboard-small text-dashboard-muted">{feePayer === 'student' ? 'Students pay' : 'You pay'} Paystack&apos;s fee.</p>
                <Button variant="outline" icon={false} onClick={() => setAskFee(true)}>Change</Button>
              </div>
            ) : null}
          </fieldset>
        ) : null}
      </form>
    </ModalDialog>
  )
}
