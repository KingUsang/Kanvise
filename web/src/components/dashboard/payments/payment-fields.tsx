'use client'

import { useEffect, useState } from 'react'
import { useQuery } from '@tanstack/react-query'
import { CheckCircle2, ChevronDown, Info, Landmark } from 'lucide-react'
import { Alert } from '@/components/ui/alert'
import { Button } from '@/components/ui/button'
import { Menu } from '@/components/ui/menu'
import { actionControlClassName } from '@/components/dashboard/action-controls'
import { Field, fieldControlClassName } from '@/components/ui/field'
import { fetchNairaEstimate, PRICE_CURRENCIES, CURRENCY_LABELS, type PriceCurrency } from '@/lib/payments-api'
import { parsePrice, rememberCurrency, type PaymentErrors, type PaymentValues } from './payment-model'

export type PayoutState = { state: 'loading' } | { state: 'error' } | { state: 'none' } | { state: 'ready'; label: string }

/**
 * Free or Paid, the price, and the client's email. Shared by the lesson and
 * course wizards. A tutor who has no bank account yet is stopped here with a
 * button that opens the bank dialog in place, so nothing they chose is lost.
 */
export function PaymentFields({ values, errors, onChange, payout, onAddPayout, onRetryPayout, canPrice = true, adminName, noun = 'lesson', defaultEmail, extra }: {
  values: PaymentValues
  errors: PaymentErrors
  onChange: (patch: Partial<PaymentValues>) => void
  payout: PayoutState
  onAddPayout: () => void
  onRetryPayout: () => void
  /** False for an agency tutor: they see the toggle disabled with who to ask. */
  canPrice?: boolean
  adminName?: string
  noun?: 'lesson' | 'course'
  /** The email of the one student, when there is one, to offer as the client's email. */
  defaultEmail?: string
  /** Extra fields shown under the price, for example who sets the time. */
  extra?: React.ReactNode
}) {
  const [debounced, setDebounced] = useState(values.price)
  useEffect(() => {
    const timer = window.setTimeout(() => setDebounced(values.price), 350)
    return () => window.clearTimeout(timer)
  }, [values.price])

  const amount = parsePrice(debounced)
  const estimate = useQuery({
    queryKey: ['payments', 'rate', values.currency, debounced],
    queryFn: ({ signal }) => fetchNairaEstimate(values.currency, debounced.trim().replace(/,/g, ''), signal),
    enabled: values.paid && values.currency !== 'NGN' && amount !== null,
    staleTime: 5 * 60_000,
  })

  if (!canPrice) {
    return (
      <div className="space-y-2">
        <p className="text-sm font-medium text-dashboard-foreground">Price</p>
        <p className="rounded-dashboard-control bg-dashboard-surface-subtle px-3 py-2 text-dashboard-muted">
          Free. Only an admin can set prices.{adminName ? ` Ask ${adminName}.` : ''}
        </p>
      </div>
    )
  }

  return (
    <div className="space-y-5">
      <fieldset>
        <legend className="text-sm font-medium text-dashboard-foreground">Is this {noun === 'lesson' ? 'lesson' : 'course'} free or paid?</legend>
        <div role="radiogroup" aria-label="Free or paid" className="mt-2 inline-flex rounded-dashboard-control border border-dashboard-outline p-0.5">
          {([false, true] as const).map((paid) => (
            <label key={String(paid)} className={`relative inline-flex min-h-11 min-w-24 cursor-pointer items-center justify-center rounded-[calc(var(--dashboard-radius-control,8px)-2px)] px-4 font-medium has-[:focus-visible]:outline-2 has-[:focus-visible]:outline-offset-2 has-[:focus-visible]:outline-dashboard-focus ${values.paid === paid ? 'bg-dashboard-primary text-on-primary' : 'text-dashboard-foreground hover:bg-dashboard-surface-subtle'}`}>
              <input type="radio" name="payment-paid" className="sr-only" checked={values.paid === paid} onChange={() => onChange({ paid, ...(paid && !values.clientEmail && defaultEmail ? { clientEmail: defaultEmail, emailLink: true } : {}) })} />
              {paid ? 'Paid' : 'Free'}
            </label>
          ))}
        </div>
      </fieldset>

      {values.paid ? (
        <>
          <PayoutGate payout={payout} onAdd={onAddPayout} onRetry={onRetryPayout} />

          <div className="space-y-1.5">
            <label htmlFor="payment-price" className="block text-sm font-normal text-dashboard-foreground">Price</label>
            <div className="flex gap-2">
              <Menu
                label="Currency"
                iconOnly={false}
                placement="bottom-start"
                triggerVariant="outline"
                triggerClassName={`${actionControlClassName({ variant: 'outline', size: 'default' })} min-h-11 shrink-0 gap-2`}
                menuClassName="w-56"
                trigger={<><span className="sr-only">Currency: </span>{values.currency}<ChevronDown aria-hidden="true" className="size-4" /></>}
                items={PRICE_CURRENCIES.map((currency) => ({
                  label: CURRENCY_LABELS[currency],
                  detail: currency === values.currency ? 'Selected' : undefined,
                  onSelect: () => { rememberCurrency(currency as PriceCurrency); onChange({ currency }) },
                }))}
              />
              <input
                id="payment-price"
                className={`${fieldControlClassName} min-w-0 flex-1`}
                inputMode="decimal"
                autoComplete="off"
                placeholder="0.00"
                aria-invalid={errors.price ? true : undefined}
                aria-describedby="payment-price-note"
                value={values.price}
                onChange={(event) => onChange({ price: event.target.value.replace(/[^\d.,]/g, '') })}
              />
            </div>
            {errors.price ? <p role="alert" className="text-xs text-dashboard-danger">{errors.price}</p> : null}
            <p id="payment-price-note" className="flex items-start gap-1.5 text-dashboard-small text-dashboard-muted" aria-live="polite">
              <Info aria-hidden="true" className="mt-0.5 size-4 shrink-0" />
              <span>
                {values.currency === 'NGN'
                  ? 'You receive the full price. The payer pays the card fee.'
                  : estimate.data?.naira && amount !== null
                    ? `≈ ${estimate.data.naira} at today's rate. You receive the full amount in naira. The exact amount is fixed when they pay, and the payer pays the card fee.`
                    : estimate.isError || (estimate.data && !estimate.data.naira && amount !== null)
                      ? "We can't show the naira amount right now. It is fixed when they pay."
                      : 'Paid in naira at the rate on the day. You receive the full amount, and the payer pays the card fee.'}
              </span>
            </p>
          </div>

          {extra}

          <div className="space-y-3">
            <Field label="Client name (optional)" hint="Who the payment link is for.">
              <input className={fieldControlClassName} autoComplete="off" value={values.clientName} onChange={(event) => onChange({ clientName: event.target.value })} />
            </Field>
            <Field label="Client email (optional)" error={errors.clientEmail}>
              <input type="email" inputMode="email" className={fieldControlClassName} autoComplete="off" value={values.clientEmail} onChange={(event) => onChange({ clientEmail: event.target.value, ...(event.target.value.trim() && !values.clientEmail.trim() ? { emailLink: true } : {}) })} />
            </Field>
            <label className="flex min-h-11 cursor-pointer items-center gap-3">
              <input type="checkbox" className="size-5 shrink-0 accent-[var(--dashboard-primary)]" checked={values.emailLink} onChange={(event) => onChange({ emailLink: event.target.checked })} />
              <span className="text-dashboard-foreground">Email the payment link to the client</span>
            </label>
          </div>
        </>
      ) : null}
    </div>
  )
}

function PayoutGate({ payout, onAdd, onRetry }: { payout: PayoutState; onAdd: () => void; onRetry: () => void }) {
  if (payout.state === 'loading') return <p className="text-dashboard-small text-dashboard-muted" role="status">Checking your bank account…</p>
  if (payout.state === 'error') {
    return (
      <Alert role="alert">
        <p>We couldn&apos;t check your bank account.</p>
        <Button variant="outline" className="mt-2" onClick={onRetry}>Try again</Button>
      </Alert>
    )
  }
  if (payout.state === 'none') {
    return (
      <Alert tone="warning" role="status">
        <p className="flex items-center gap-2 font-medium"><Landmark aria-hidden="true" className="size-4" />Add your bank account to get paid</p>
        <p className="mt-1">It takes a minute. What you entered here stays as you left it.</p>
        <Button className="mt-2" onClick={onAdd}>Add bank account</Button>
      </Alert>
    )
  }
  return (
    <p className="flex items-center gap-2 text-dashboard-small text-dashboard-foreground">
      <CheckCircle2 aria-hidden="true" className="size-4 text-dashboard-success" />Payments go to {payout.label}
    </p>
  )
}
