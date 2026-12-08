'use client'

import { useState, type FormEvent } from 'react'
import { Clock, CreditCard, Check, CalendarDays, Globe } from 'lucide-react'
import { Alert } from '@/components/ui/alert'
import { Button, actionControlClassName } from '@/components/ui/button'
import { Field, fieldControlClassName } from '@/components/ui/field'
import { BackButton } from './back-button'
import { Fact, PublicFrame, Summary } from './frame'
import { calendarFile, lengthLabel, longMoment, zoneCity } from './format'
import { TimePicker } from './time-picker'

/** `paid`: money already changed hands but the amount is not shown (the change-your-time page). */
export type BookingPageInfo = { tutorName: string; title: string; durationMinutes: number; priceLabel?: string | null; paid?: boolean }
export type Booker = { name: string; email: string }
/** `taken` sends the booker back to the calendar. `redirecting`: they are on their way to pay. */
export type BookResult = { ok: true; manageUrl?: string; redirecting?: boolean } | { ok: false; taken?: boolean; message: string }

export function BookingOff({ tutorName }: { tutorName?: string }) {
  return (
    <PublicFrame>
      <div className="space-y-2">
        <h1 className="text-dashboard-section-title font-medium text-dashboard-foreground">This link is turned off</h1>
        <p className="text-dashboard-muted">Ask {tutorName ?? 'your tutor'} for a new link.</p>
      </div>
    </PublicFrame>
  )
}

/**
 * The public booking page: pick a time, give name and email, done. No account
 * needed. With `payFirst` the last button goes to payment; with `paidBy` the
 * lesson is already paid for, so only the time is asked.
 */
export function BookingFlow({ info, slots, zone: startZone, today, online = true, onBook, initial, paidBy, payFirst }: {
  info: BookingPageInfo
  slots: string[] | null
  zone: string
  today: Date
  online?: boolean
  paidBy?: Booker
  payFirst?: { price: string; inNaira: boolean }
  onBook: (slot: string, booker: Booker) => Promise<BookResult>
  initial?: { day?: string; slot?: string; step?: 'pick' | 'details' | 'done'; failure?: string; manageUrl?: string }
}) {
  const [zone, setZone] = useState(startZone)
  const [step, setStep] = useState<'pick' | 'details' | 'done'>(initial?.step ?? 'pick')
  const [slot, setSlot] = useState<string | null>(initial?.slot ?? null)
  // Which way the next step slides in. Nothing slides on the first view.
  const [motion, setMotion] = useState('')
  const [booker, setBooker] = useState<Booker>(paidBy ?? { name: '', email: '' })
  const [busy, setBusy] = useState(false)
  const [failure, setFailure] = useState<string | null>(initial?.failure ?? null)
  const [manageUrl, setManageUrl] = useState(initial?.manageUrl)

  async function submit(event: FormEvent) {
    event.preventDefault()
    if (!slot) return
    setBusy(true)
    setFailure(null)
    const result = await onBook(slot, { name: booker.name.trim(), email: booker.email.trim() })
      .catch((): BookResult => ({ ok: false, message: "We couldn't book that time. Try again." }))
    // The button stays busy while the payment page opens.
    if (result.ok && result.redirecting) return
    setBusy(false)
    if (result.ok) {
      setManageUrl(result.manageUrl)
      setStep('done')
      return
    }
    setFailure(result.message)
    if (result.taken) {
      setSlot(null)
      setStep('pick')
    }
  }

  if (step === 'done' && slot) {
    return (
      <PublicFrame>
        <div className="animate-dashboard-chip-in space-y-5 text-center" aria-live="polite">
          <span aria-hidden="true" className="animate-dashboard-pop mx-auto flex size-14 items-center justify-center rounded-full bg-dashboard-success-surface text-dashboard-success"><Check className="size-7" /></span>
          <div className="space-y-1">
            <h1 className="text-2xl font-medium tracking-[-.02em] text-dashboard-foreground">You&apos;re booked</h1>
            <p className="text-dashboard-muted">We&apos;ve emailed your lesson link{booker.email ? <> to <span className="text-dashboard-foreground">{booker.email}</span></> : null}.</p>
          </div>
          <dl className="divide-y divide-dashboard-outline rounded-dashboard-panel border border-dashboard-outline text-left text-sm">
            {[['Lesson', `${info.title} with ${info.tutorName}`], ['When', `${longMoment(slot, zone)} (${zoneCity(zone)} time)`], ['Length', lengthLabel(info.durationMinutes)], ...(paidBy && info.priceLabel ? [['Paid', info.priceLabel]] : [])].map(([term, value]) => (
              <div key={term} className="flex gap-4 px-4 py-3">
                <dt className="w-16 shrink-0 text-dashboard-muted">{term}</dt>
                <dd className="min-w-0 text-dashboard-foreground">{value}</dd>
              </div>
            ))}
          </dl>
          <a href={calendarFile(`${info.title} with ${info.tutorName}`, slot, info.durationMinutes)} download="lesson.ics" className={actionControlClassName({ className: 'w-full' })}>
            <CalendarDays aria-hidden="true" className="size-4" />Add to calendar
          </a>
          {manageUrl ? <a href={manageUrl} className={actionControlClassName({ variant: 'outline', className: 'w-full' })}>Change or cancel</a> : null}
        </div>
      </PublicFrame>
    )
  }

  const side = (
    <Summary tutorName={info.tutorName} title={info.title}>
      <Fact icon={Clock}>{lengthLabel(info.durationMinutes)}</Fact>
      <Fact icon={CreditCard}>{info.priceLabel ? `${info.priceLabel}${paidBy ? ' · Paid' : ''}` : info.paid ? 'Paid' : 'Free'}</Fact>
      {step === 'details' && slot ? (
        <>
          <Fact icon={CalendarDays}><span className="font-medium">{longMoment(slot, zone)}</span></Fact>
          <Fact icon={Globe}>{zoneCity(zone)} time</Fact>
        </>
      ) : null}
    </Summary>
  )

  return (
    <PublicFrame side={side} wide={step === 'pick'}>
      <div key={step} className={`space-y-4 ${motion}`}>
        {!online ? <Alert role="status">You&apos;re offline. Connect to the internet to book.</Alert> : null}
        {failure ? <Alert role="alert">{failure}</Alert> : null}
        {step === 'pick' ? (
          <TimePicker slots={slots} zone={zone} onZoneChange={setZone} today={today} initialDay={initial?.day} initialSlot={slot ?? undefined}
            onNext={(chosen) => { setSlot(chosen); setFailure(null); setMotion('animate-dashboard-step-forward'); setStep('details') }} />
        ) : (
          <form onSubmit={submit} className="space-y-4">
            <BackButton onClick={() => { setMotion('animate-dashboard-step-back'); setStep('pick'); setFailure(null) }}>Pick another time</BackButton>
            <h2 className="text-dashboard-section-title font-medium text-dashboard-foreground">{paidBy ? 'Confirm your time' : 'Your details'}</h2>
            {paidBy ? null : (
              <>
                <Field label="Your name">
                  <input required autoComplete="name" value={booker.name} onChange={(event) => setBooker({ ...booker, name: event.target.value })} className={fieldControlClassName} />
                </Field>
                <Field label="Email" hint={payFirst ? "We'll email your receipt and lesson link here." : "We'll email your lesson link here."}>
                  <input required type="email" autoComplete="email" value={booker.email} onChange={(event) => setBooker({ ...booker, email: event.target.value })} className={fieldControlClassName} />
                </Field>
              </>
            )}
            <Button type="submit" className="w-full" icon={false} pending={busy} pendingLabel={payFirst ? 'Opening payment…' : 'Booking…'} disabled={!online}>{payFirst ? `Pay ${payFirst.price} and book` : 'Book lesson'}</Button>
            {payFirst ? <p className="text-center text-dashboard-small text-dashboard-muted">We hold this time for 20 minutes while you pay.{payFirst.inNaira ? " You'll be charged in naira." : ''}</p> : null}
          </form>
        )}
      </div>
    </PublicFrame>
  )
}
