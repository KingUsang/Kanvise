'use client'

import Link from 'next/link'
import { useState, useSyncExternalStore } from 'react'
import { BackButton } from '@/components/booking/back-button'
import { BookingFlow, BookingOff, type BookResult } from '@/components/booking/booking-flow'
import { BookingLinkCard, type Readiness } from '@/components/booking/booking-link-card'
import { HoursEditor } from '@/components/booking/hours-editor'
import { NewBookingLinkSheet, type NewBookingLink } from '@/components/booking/new-booking-link-sheet'
import { Checkout } from '@/app/pay/[token]/PayCheckout'
import { PayResult } from '@/app/pay/return/PayReturn'
import { Button } from '@/components/ui/button'
import { CardChargesSetting, type ChargePayer } from '@/components/dashboard/payments/card-charges-setting'

const ZONE = 'Africa/Lagos'
const TODAY = new Date('2037-03-02T08:00:00Z')

/** Weekdays of March 2037 from the 4th, plus a few April days. */
const SLOTS = ['2037-03', '2037-04'].flatMap((month) =>
  Array.from({ length: month === '2037-03' ? 28 : 10 }, (_, at) => `${month}-${String(at + (month === '2037-03' ? 4 : 1)).padStart(2, '0')}`)
    .filter((day) => ![0, 6].includes(new Date(`${day}T12:00:00Z`).getUTCDay()))
    .flatMap((day) => ['08:00', '09:00', '10:30', '13:00', '14:00', '16:00'].map((time) => `${day}T${time}:00.000Z`)),
)
const FIRST = SLOTS[0]
const INFO = { tutorName: 'Ada Okafor', title: 'Trial lesson', durationMinutes: 60 }
const book = async (): Promise<BookResult> => ({ ok: true, manageUrl: '#' })

const STUDENT = ['pick', 'pick-time', 'details', 'done', 'loading', 'empty-month', 'empty', 'taken', 'offline', 'off']
/** A paid lesson in order: pay, Paystack, back here, pick the time, done. */
const PAID = ['pay', 'pay-confirming', 'pay-received', 'pay-pick', 'pay-confirm', 'pay-done', 'pay-failed']
const TUTOR = ['tutor', 'tutor-own', 'tutor-calendly', 'new', 'hours', 'charges']

function StateLinks({ state }: { state: string }) {
  return (
    <nav aria-label="Preview states" className="flex flex-wrap gap-x-3 gap-y-1 border-b border-dashboard-outline bg-dashboard-surface px-4 py-2 text-dashboard-small">
      {[['Free', STUDENT], ['Paid', PAID], ['Tutor', TUTOR]].map(([group, ids]) => (
        <span key={group as string} className="flex flex-wrap gap-x-3">
          <strong className="text-dashboard-foreground">{group}</strong>
          {(ids as string[]).map((id) => <Link key={id} href={`?state=${id}`} className={id === state ? 'font-medium text-dashboard-foreground underline' : 'text-dashboard-muted'}>{id}</Link>)}
        </span>
      ))}
    </nav>
  )
}

function Charges() {
  const [payer, setPayer] = useState<ChargePayer>('student')
  return (
    <main className="min-h-dvh bg-dashboard-page px-4 py-6">
      <div className="animate-dashboard-chip-in mx-auto w-full max-w-xl space-y-4">
        <h1 className="text-xl font-medium text-dashboard-foreground">Payments</h1>
        <CardChargesSetting value={payer} onChange={setPayer} />
      </div>
    </main>
  )
}

function Tutor({ state }: { state: string }) {
  const [view, setView] = useState<'card' | 'hours'>(state === 'hours' ? 'hours' : 'card')
  const [sheet, setSheet] = useState(state === 'new')
  const [readiness, setReadiness] = useState<Readiness>(
    state === 'tutor-own' ? { source: 'own' } : state === 'tutor-calendly' ? { source: 'calendly', eventName: '60 Minute Lesson' } : { source: 'default' },
  )
  const [link, setLink] = useState<NewBookingLink & { created?: boolean }>({ title: 'Trial lesson', durationMinutes: 60, price: null })
  // The dialog is a portal, so it cannot be part of the server render.
  const mounted = useSyncExternalStore(() => () => {}, () => true, () => false)
  const [savedFeePayer, setSavedFeePayer] = useState<ChargePayer | null>(null)
  const calendly = () => { setReadiness({ source: 'calendly', eventName: '60 Minute Lesson' }); setView('card') }

  return (
    <main className="min-h-dvh bg-dashboard-page px-4 py-6">
      <div className="mx-auto w-full max-w-xl space-y-4">
        {view === 'hours' ? (
          <>
            <BackButton onClick={() => setView('card')}>Back to booking link</BackButton>
            <h1 className="text-xl font-medium text-dashboard-foreground">Set your hours</h1>
            <HoursEditor
              initialWindows={[1, 2, 3, 4, 5, 6].map((weekday) => ({ weekday, start: '09:00', end: '18:00' }))}
              initialRules={{ timezone: ZONE, min_notice_minutes: 720, buffer_minutes: 0, horizon_days: 30, cancel_notice_hours: 24 }}
              onSave={() => { setReadiness({ source: 'own' }); setView('card') }}
              onConnectCalendly={calendly}
            />
          </>
        ) : (
          <>
            <div className="flex items-center justify-between gap-3">
              <h1 className="text-xl font-medium text-dashboard-foreground">Booking link</h1>
              <Button variant="outline" onClick={() => setSheet(true)}>New booking link</Button>
            </div>
            <BookingLinkCard
              key={`${link.title}-${link.durationMinutes}-${link.price}`}
              title={link.title}
              durationMinutes={link.durationMinutes}
              priceLabel={link.price ? `NGN ${link.price.toLocaleString('en-GB')}` : null}
              url="https://kanvise.com/b/ada"
              readiness={readiness}
              onSetHours={() => setView('hours')}
              onConnectCalendly={calendly}
              justCreated={link.created}
            />
          </>
        )}
      </div>
      {mounted && sheet ? <NewBookingLinkSheet open canCharge currency="NGN" savedFeePayer={savedFeePayer} onClose={() => setSheet(false)} onCreate={(next) => { if (next.rememberFeePayer && next.feePayer) setSavedFeePayer(next.feePayer); setLink({ ...next, created: true }); setSheet(false) }} /> : null}
    </main>
  )
}

function Student({ state }: { state: string }) {
  if (state === 'off') return <BookingOff tutorName="Ada" />
  const slots = state === 'loading' ? null : state === 'empty' ? [] : state === 'empty-month' ? SLOTS.filter((slot) => slot.startsWith('2037-04')) : SLOTS
  const day = FIRST.slice(0, 10)
  const initial =
    state === 'pick-time' ? { day, slot: FIRST }
    : state === 'details' ? { step: 'details' as const, slot: FIRST }
    : state === 'done' ? { step: 'done' as const, slot: FIRST, manageUrl: '#' }
    : state === 'taken' ? { day, failure: 'Someone just took that time. Pick another.' }
    // Opens on a month with nothing free, to show the offer to move on.
    : state === 'empty-month' ? { day: '2037-03-02' }
    : undefined
  return (
    <BookingFlow
      info={INFO}
      slots={slots}
      zone={ZONE}
      today={TODAY}
      online={state !== 'offline'}
      onBook={book}
      initial={initial}
    />
  )
}

const OFFER = {
  title: 'Maths lesson', target: 'lesson' as const, tutor_name: 'Ada Okafor', school_name: 'Ada Okafor Tutoring', price: '₦8,000.00', currency: 'NGN',
  rate_unavailable: false, booking: 'payer_picks' as const, duration_minutes: 60, client_name: null, open: true, closed_reason: null, closed_message: null, seats_left: null, starts_at: null, timezone: null,
}
const ORDER = { status: 'successful', title: 'Maths lesson', price: '₦8,000.00', booking_status: 'awaiting' }

function Paid({ state }: { state: string }) {
  // The checkout makes a random key and reads the browser, so it renders on the client only.
  const mounted = useSyncExternalStore(() => () => {}, () => true, () => false)
  if (state === 'pay') return mounted ? <Checkout token="preview" offer={OFFER} /> : null
  if (state === 'pay-confirming') return <PayResult view={{ kind: 'checking' }} />
  if (state === 'pay-received') return <PayResult view={{ kind: 'paid', order: ORDER }} />
  if (state === 'pay-failed') return <PayResult view={{ kind: 'failed' }} />
  return (
    <BookingFlow
      info={{ ...INFO, title: OFFER.title, priceLabel: OFFER.price }}
      slots={SLOTS}
      zone={ZONE}
      today={TODAY}
      onBook={book}
      paidBy={{ name: 'Tunde Bello', email: 'tunde@example.com' }}
      initial={state === 'pay-confirm' ? { step: 'details', slot: FIRST } : state === 'pay-done' ? { step: 'done', slot: FIRST, manageUrl: '#' } : undefined}
    />
  )
}

export function BookingPreview({ state }: { state: string }) {
  return (
    <div className="min-h-dvh bg-dashboard-page">
      <StateLinks state={state} />
      {state === 'charges' ? <Charges /> : TUTOR.includes(state) ? <Tutor key={state} state={state} /> : PAID.includes(state) ? <Paid key={state} state={state} /> : <Student key={state} state={state} />}
    </div>
  )
}
