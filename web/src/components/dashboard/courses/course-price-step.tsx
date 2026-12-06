'use client'

import { Minus, Plus } from 'lucide-react'
import { PaymentFields, type PayoutState } from '../payments/payment-fields'
import type { PaymentErrors, PaymentValues } from '../payments/payment-model'
import { MAX_SEATS } from './course-wizard-model'

/**
 * Free or paid, the price, and how many seats. A paid course can start with no
 * students: people who pay join it. One seat is one-to-one.
 */
export function CoursePriceStep({ payment, seats, errors, studentCount, onPayment, onSeats, payout, onAddPayout, onRetryPayout, error }: {
  payment: PaymentValues
  seats: number
  errors: PaymentErrors & { seats?: string; students?: string }
  studentCount: number
  onPayment: (patch: Partial<PaymentValues>) => void
  onSeats: (seats: number) => void
  payout: PayoutState
  onAddPayout: () => void
  onRetryPayout: () => void
  error?: string
}) {
  const left = Math.max(0, seats - studentCount)
  return (
    <div className="space-y-5">
      {error ? <p role="alert" className="text-dashboard-small text-dashboard-danger">{error}</p> : null}
      <PaymentFields values={payment} errors={errors} onChange={onPayment} payout={payout} onAddPayout={onAddPayout} onRetryPayout={onRetryPayout} noun="course" />
      {payment.paid ? (
        <div className="space-y-1.5">
          <label htmlFor="course-seats" className="block text-sm font-normal text-dashboard-foreground">Seats</label>
          <div className="flex items-center gap-2">
            <button type="button" aria-label="Fewer seats" disabled={seats <= 1} onClick={() => onSeats(Math.max(1, seats - 1))} className="inline-flex size-11 items-center justify-center rounded-dashboard-control border border-dashboard-outline text-dashboard-foreground hover:bg-dashboard-surface-subtle disabled:opacity-50"><Minus aria-hidden="true" className="size-4" /></button>
            <input
              id="course-seats"
              inputMode="numeric"
              className="min-h-11 w-20 rounded-dashboard-control border border-dashboard-outline bg-transparent px-3 text-center text-base outline-none focus:border-dashboard-primary sm:text-sm"
              value={seats}
              aria-invalid={errors.seats ? true : undefined}
              aria-describedby="course-seats-note"
              onChange={(event) => { const next = Number(event.target.value.replace(/\D/g, '')); onSeats(Number.isFinite(next) ? Math.min(next, MAX_SEATS) : 1) }}
            />
            <button type="button" aria-label="More seats" disabled={seats >= MAX_SEATS} onClick={() => onSeats(Math.min(MAX_SEATS, seats + 1))} className="inline-flex size-11 items-center justify-center rounded-dashboard-control border border-dashboard-outline text-dashboard-foreground hover:bg-dashboard-surface-subtle disabled:opacity-50"><Plus aria-hidden="true" className="size-4" /></button>
          </div>
          {errors.seats ? <p role="alert" className="text-xs text-dashboard-danger">{errors.seats}</p> : null}
          <p id="course-seats-note" className="text-dashboard-small text-dashboard-muted" aria-live="polite">
            {seats === 1 ? 'One-to-one: the first person who pays gets the only seat.' : `${seats} students can join.`}
            {studentCount > 0 ? ` ${studentCount} already added · ${left} ${left === 1 ? 'seat' : 'seats'} left for payers.` : ' Students who pay join automatically.'}
          </p>
        </div>
      ) : null}
    </div>
  )
}
