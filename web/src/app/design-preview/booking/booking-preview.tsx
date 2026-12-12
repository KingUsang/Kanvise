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
import { GetPaidIntro, LinksList, NewLinkMenu, OrdersList, OrdersToolbar, PayoutStrip, Tiles } from '@/components/dashboard/payments/payments-view'
import type { PaymentLink, PaymentOrder, PaymentTotals, PayoutAccount } from '@/lib/payments-api'
import { ShellPreview } from '../shell/shell-preview'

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
const TUTOR = ['tutor', 'tutor-own', 'tutor-paid', 'tutor-calendly', 'new', 'hours', 'charges', 'payments-intro', 'payments-overview', 'payments-links', 'shell-booking-links', 'shell-hours']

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

const DEMO_PAYOUT: PayoutAccount = {
  subaccount_code: 'ACCT_demo123',
  business_name: 'Ada Okafor Tutoring',
  bank_code: '058',
  account_number: '0123454821',
}

const DEMO_TOTALS: PaymentTotals = {
  period: 'this_month',
  collected: { kobo: 11820000, display: '₦118,200', count: 4, also: null },
  open_links: 3,
  needs_time: 1,
  failed_recent: 0,
}

const DEMO_ORDERS: PaymentOrder[] = [
  {
    id: 'ord-1', created_at: '2037-03-01T14:20:00Z', paid_at: '2037-03-01T14:22:00Z', status: 'successful',
    payer_name: 'Tunde Bello', payer_email: 'tunde.bello@example.com', student_name: 'Kemi Bello',
    price: { minor: 2500, currency: 'GBP', display: '£25.00' },
    naira: { kobo: 5120000, display: '₦51,200', rate: 2048 },
    reference: 'KV-88412', booking_status: 'booked', lesson_id: 'l-1',
    offer: { id: 'o-1', title: 'GCSE Maths — 1 hour', target: 'lesson', course_id: null },
  },
  {
    id: 'ord-2', created_at: '2037-02-28T09:10:00Z', paid_at: '2037-02-28T09:11:00Z', status: 'successful',
    payer_name: 'Chisom Eze', payer_email: 'chisom.eze@example.com', student_name: null,
    price: { minor: 1500000, currency: 'NGN', display: '₦15,000' },
    naira: { kobo: 1500000, display: '₦15,000', rate: 1 },
    reference: 'KV-88409', booking_status: 'awaiting', lesson_id: null,
    offer: { id: 'o-2', title: 'Algebra 1 Revision', target: 'lesson', course_id: null },
  },
  {
    id: 'ord-3', created_at: '2037-02-26T16:40:00Z', paid_at: '2037-02-26T16:42:00Z', status: 'successful',
    payer_name: 'Ngozi Nwosu', payer_email: 'ngozi.nwosu@example.com', student_name: 'Damilola Nwosu',
    price: { minor: 5200000, currency: 'NGN', display: '₦52,000' },
    naira: { kobo: 5200000, display: '₦52,000', rate: 1 },
    reference: 'KV-88394', booking_status: 'not_needed', lesson_id: null,
    offer: { id: 'o-3', title: 'WAEC Physics Intensive', target: 'course', course_id: 'c-2' },
  },
]

const DEMO_LINKS: PaymentLink[] = [
  {
    id: 'pl-1', created_at: '2037-02-20T10:00:00Z', target: 'lesson', course_id: null, lesson_id: 'l-1',
    title: 'GCSE Maths — 1 hour', price: { minor: 2500, currency: 'GBP', display: '£25.00' },
    booking: 'fixed', booking_source: 'kanvise', client_name: 'Tunde Bello', client_email: 'tunde.bello@example.com',
    email_sent_at: '2037-02-20T10:05:00Z', status: 'active', seats_left: null, paid_count: 2, pending_count: 0,
    url: 'https://kanvise.com/pay/gcse-maths',
  },
  {
    id: 'pl-2', created_at: '2037-02-18T09:00:00Z', target: 'course', course_id: 'c-2', lesson_id: null,
    title: 'WAEC Physics Intensive', price: { minor: 5200000, currency: 'NGN', display: '₦52,000' },
    booking: 'fixed', booking_source: null, client_name: null, client_email: null,
    email_sent_at: null, status: 'active', seats_left: 4, paid_count: 6, pending_count: 1,
    url: 'https://kanvise.com/pay/waec-physics',
  },
]

function ShellWrapped({ path, children }: { path: string; children: React.ReactNode }) {
  return (
    <ShellPreview
      options={{ role: 'admin', rail: false, long: false, read: true, pending: 0, signedOut: false, path, badge: '0' }}
      content={<div className="space-y-5">{children}</div>}
    />
  )
}

function PaymentsShellPreview({ mode }: { mode: 'intro' | 'overview' | 'links' }) {
  return (
    <ShellWrapped path="/dashboard/payments">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-dashboard-page-title font-medium text-dashboard-foreground md:text-dashboard-page-title-desktop">Payments</h1>
          <p className="mt-1 text-dashboard-small text-dashboard-muted">Track card payments and payment links in one place.</p>
        </div>
        {mode !== 'intro' ? <NewLinkMenu /> : null}
      </div>
      {mode === 'intro' ? (
        <GetPaidIntro canEdit onAddBank={() => undefined} />
      ) : (
        <>
          <PayoutStrip account={DEMO_PAYOUT} onChange={() => undefined} />
          <Tiles totals={DEMO_TOTALS} period="this_month" onPeriod={() => undefined} onFilter={() => undefined} onLinks={() => undefined} />
          {mode === 'links' ? (
            <LinksList links={DEMO_LINKS} onCopy={() => undefined} onEmail={() => undefined} onClose={() => undefined} whatsappHref={() => '#'} />
          ) : (
            <div className="space-y-3">
              <OrdersToolbar filter="all" onFilter={() => undefined} search="" onSearch={() => undefined} />
              <OrdersList orders={DEMO_ORDERS} onOpen={() => undefined} emptyText="No payments yet." />
            </div>
          )}
        </>
      )}
    </ShellWrapped>
  )
}

function ShellBookingLinksPreview() {
  return (
    <ShellWrapped path="/dashboard/lessons">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-dashboard-page-title font-medium text-dashboard-foreground md:text-dashboard-page-title-desktop">Booking links</h1>
          <p className="mt-1 text-dashboard-small text-dashboard-muted">Share one link and students pick a free time. No account needed.</p>
        </div>
        <Button variant="primary">New booking link</Button>
      </div>
      <div className="grid gap-4 lg:grid-cols-2">
        <BookingLinkCard
          title="GCSE Maths — 1 hour"
          durationMinutes={60}
          priceLabel="NGN 8,000"
          url="https://kanvise.com/b/ada-maths"
          readiness={{ source: 'own' }}
          onSetHours={() => undefined}
          onConnectCalendly={() => undefined}
        />
        <BookingLinkCard
          title="Free trial lesson · Priya Shah"
          durationMinutes={30}
          priceLabel={null}
          url="https://kanvise.com/b/priya-trial"
          readiness={{ source: 'calendly', eventName: 'Calendly synced' }}
          onSetHours={() => undefined}
          onConnectCalendly={() => undefined}
        />
      </div>
    </ShellWrapped>
  )
}

function ShellHoursPreview() {
  return (
    <ShellWrapped path="/dashboard/settings">
      <div>
        <h1 className="text-dashboard-page-title font-medium text-dashboard-foreground md:text-dashboard-page-title-desktop">Availability</h1>
        <p className="mt-1 text-dashboard-small text-dashboard-muted">Students can book you inside these hours. Your other lessons are left out for you.</p>
      </div>
      <div className="max-w-2xl">
        <HoursEditor
          initialWindows={[1, 2, 3, 4, 5, 6].map((weekday) => ({ weekday, start: '09:00', end: '18:00' }))}
          initialRules={{ timezone: ZONE, min_notice_minutes: 720, buffer_minutes: 0, horizon_days: 30, cancel_notice_hours: 24 }}
          onSave={() => undefined}
          onConnectCalendly={() => undefined}
        />
      </div>
    </ShellWrapped>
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
      {mounted && sheet ? <NewBookingLinkSheet open canCharge onClose={() => setSheet(false)} onCreate={(next) => { setLink({ ...next, created: true }); setSheet(false) }} /> : null}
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

export function BookingPreview({ state, hideNav = false }: { state: string; hideNav?: boolean }) {
  if (state === 'payments-intro') return <PaymentsShellPreview mode="intro" />
  if (state === 'payments-overview') return <PaymentsShellPreview mode="overview" />
  if (state === 'payments-links') return <PaymentsShellPreview mode="links" />
  if (state === 'shell-booking-links') return <ShellBookingLinksPreview />
  if (state === 'shell-hours') return <ShellHoursPreview />
  return (
    <div className="min-h-dvh bg-dashboard-page">
      {hideNav ? null : <StateLinks state={state} />}
      {state === 'charges' ? <Charges /> : TUTOR.includes(state) ? <Tutor key={state} state={state} /> : PAID.includes(state) ? <Paid key={state} state={state} /> : <Student key={state} state={state} />}
    </div>
  )
}
