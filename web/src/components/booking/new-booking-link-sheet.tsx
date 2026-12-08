'use client'

import { useState, type FormEvent, type ReactNode } from 'react'
import { Alert } from '@/components/ui/alert'
import { Button } from '@/components/ui/button'
import { ModalDialog } from '@/components/ui/dialog'
import { Field, fieldControlClassName } from '@/components/ui/field'
import { PRICE_CURRENCIES, type PriceCurrency } from '@/lib/payments-api'
import { PayoutGate, type PayoutState } from '@/components/dashboard/payments/payment-fields'
import { lastCurrency, rememberCurrency } from '@/components/dashboard/payments/payment-model'

export type NewBookingLink = {
  title: string
  durationMinutes: number
  price: number | null
  /** Paid links only. */
  currency?: PriceCurrency
}

export const MIN_LENGTH = 15
export const MAX_LENGTH = 240
const PRESETS = [30, 60, 90]

const choice = (on: boolean) => `dashboard-press min-h-11 rounded-dashboard-control border px-4 text-sm font-medium focus-visible:outline-2 focus-visible:outline-dashboard-focus transition-colors ${on ? 'border-dashboard-primary bg-dashboard-entity-lesson-tint text-dashboard-primary' : 'border-dashboard-outline text-dashboard-foreground hover:border-dashboard-primary'}`

/**
 * The questions behind a booking link: name, length and price. Shared by the
 * sheet below and the New lesson window ("The student" picks the time).
 * `canCharge` is false for tutors who may only make free links.
 */
export function BookingLinkForm({ id, title, onTitleChange, onCreate, canCharge, failure = null, payout, onAddPayout = () => {}, onRetryPayout = () => {}, note, extra }: {
  id: string
  title: string
  onTitleChange: (title: string) => void
  onCreate: (link: NewBookingLink) => void
  canCharge: boolean
  failure?: string | null
  /** When known, a paid link waits for a bank account here instead of failing on create. */
  payout?: PayoutState
  onAddPayout?: () => void
  onRetryPayout?: () => void
  note?: ReactNode
  /** Asked right after the name. */
  extra?: ReactNode
}) {
  const [preset, setPreset] = useState<number | 'custom'>(60)
  const [custom, setCustom] = useState('45')
  const [paid, setPaid] = useState(false)
  const [price, setPrice] = useState('')
  const [tried, setTried] = useState(false)
  const [currency, setCurrency] = useState<PriceCurrency>(lastCurrency)

  const minutes = preset === 'custom' ? Number(custom) : preset
  const titleError = title.trim() ? null : 'Give it a name.'
  const lengthError = Number.isInteger(minutes) && minutes >= MIN_LENGTH && minutes <= MAX_LENGTH ? null : `Choose ${MIN_LENGTH} to ${MAX_LENGTH} minutes.`
  const priceError = !paid || Number(price) > 0 ? null : 'Enter a price.'

  function submit(event: FormEvent) {
    event.preventDefault()
    setTried(true)
    if (titleError || lengthError || priceError || (paid && payout && payout.state !== 'ready')) return
    if (paid) rememberCurrency(currency)
    onCreate({ title: title.trim(), durationMinutes: minutes, price: paid ? Number(price) : null, ...(paid ? { currency } : {}) })
  }

  return (
      <form id={id} noValidate onSubmit={submit} className="space-y-5">
        {failure ? <Alert role="alert">{failure}</Alert> : null}
        <Field label="Lesson name" error={tried ? titleError : null}>
          <input value={title} onChange={(event) => onTitleChange(event.target.value)} placeholder="Trial lesson" maxLength={80} data-autofocus className={fieldControlClassName} />
        </Field>
        {extra}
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
              <div className="animate-dashboard-chip-in flex items-start gap-2">
                <Field label="Currency">
                  <select value={currency} onChange={(event) => setCurrency(event.target.value as PriceCurrency)} className={fieldControlClassName}>
                    {PRICE_CURRENCIES.map((code) => <option key={code} value={code}>{code}</option>)}
                  </select>
                </Field>
                <Field label="Amount" error={tried ? priceError : null}>
                  <input type="number" inputMode="decimal" min={0} value={price} onChange={(event) => setPrice(event.target.value)} className={`${fieldControlClassName} max-w-48`} />
                </Field>
              </div>
            ) : null}
            {paid && payout ? <PayoutGate payout={payout} onAdd={onAddPayout} onRetry={onRetryPayout} /> : null}
          </fieldset>
        ) : null}
        {note}
      </form>
  )
}

export function NewBookingLinkSheet({ open, onClose, onCreate, canCharge, pending = false, failure = null }: {
  open: boolean
  onClose: () => void
  onCreate: (link: NewBookingLink) => void
  canCharge: boolean
  pending?: boolean
  failure?: string | null
}) {
  const [title, setTitle] = useState('')
  return (
    <ModalDialog open={open} onClose={onClose} title="New booking link" subtitle="Share it and students choose a time. They don't need an account." phoneLayout="sheet"
      footer={<Button type="submit" form="new-booking-link" className="w-full" icon={false} pending={pending} pendingLabel="Creating…">Create link</Button>}>
      <BookingLinkForm id="new-booking-link" title={title} onTitleChange={setTitle} onCreate={onCreate} canCharge={canCharge} failure={failure} />
    </ModalDialog>
  )
}
