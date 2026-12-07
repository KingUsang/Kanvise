'use client'

import { useCallback, useEffect, useState, type ReactNode } from 'react'
import { Check, Loader2 } from 'lucide-react'
import { BookingFlow, type BookResult } from '@/components/booking/booking-flow'
import { longMoment, lengthLabel, zoneCity } from '@/components/booking/format'
import { PublicFrame } from '@/components/booking/frame'
import { Alert } from '@/components/ui/alert'
import { Button } from '@/components/ui/button'
import { Skeleton } from '@/components/ui/skeleton'
import { ApiRequestError } from '@/lib/api-request'
import { bookSlot, cancelBooking, confirmCalendlyBooking, fetchBooking, fetchSlots, type BookingView } from '@/lib/public-booking-api'

/** How far ahead to ask for times. The API trims this to the tutor's own limit. */
const RANGE_DAYS = 120
const TIME_GONE = ['SLOT_TAKEN', 'TOO_SOON', 'TOO_FAR']

const deviceZone = () => { try { return Intl.DateTimeFormat().resolvedOptions().timeZone } catch { return 'UTC' } }

type Load = { kind: 'loading' } | { kind: 'missing' } | { kind: 'error'; message: string } | { kind: 'ready'; booking: BookingView }

function Message({ title, children }: { title: string; children?: ReactNode }) {
  return (
    <PublicFrame>
      <div className="space-y-3">
        <h1 className="text-dashboard-section-title font-medium text-dashboard-foreground">{title}</h1>
        {children}
      </div>
    </PublicFrame>
  )
}

export default function BookClient({ token }: { token: string | null }) {
  const [load, setLoad] = useState<Load>(token ? { kind: 'loading' } : { kind: 'missing' })
  const [zone] = useState(deviceZone)
  const [slots, setSlots] = useState<string[] | null>(null)
  const [hasHours, setHasHours] = useState(true)
  const [slotError, setSlotError] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  const [failure, setFailure] = useState<string | null>(null)
  const [justBooked, setJustBooked] = useState(false)
  const [confirmingCancel, setConfirmingCancel] = useState(false)

  const refresh = useCallback(async () => {
    if (!token) return
    try {
      setLoad({ kind: 'ready', booking: await fetchBooking(token) })
    } catch (error) {
      if (error instanceof ApiRequestError && error.status === 404) setLoad({ kind: 'missing' })
      else setLoad({ kind: 'error', message: error instanceof Error ? error.message : "We couldn't open your booking page. Try again." })
    }
  }, [token])

  const loadSlots = useCallback(async () => {
    if (!token) return
    setSlotError(null)
    try {
      const from = new Date()
      const found = await fetchSlots(token, from, new Date(from.getTime() + RANGE_DAYS * 86_400_000))
      setSlots(found.slots)
      setHasHours(found.has_hours)
    } catch (error) {
      setSlotError(error instanceof Error ? error.message : "We couldn't load the free times. Try again.")
    }
  }, [token])

  useEffect(() => { void refresh() }, [refresh])
  const awaiting = load.kind === 'ready' && load.booking.status === 'awaiting'
  const calendlyUrl = load.kind === 'ready' && awaiting ? load.booking.calendly_url : null
  useEffect(() => { if (awaiting && !calendlyUrl) void loadSlots() }, [awaiting, calendlyUrl, loadSlots])

  // Calendly tells this page when the payer has booked; the API then re-reads the event from Calendly before it believes it.
  useEffect(() => {
    if (!calendlyUrl || !token) return
    const onMessage = (event: MessageEvent) => {
      if (event.origin !== 'https://calendly.com' || event.data?.event !== 'calendly.event_scheduled') return
      const uri = event.data?.payload?.event?.uri
      if (typeof uri !== 'string') return
      setBusy(true)
      setFailure(null)
      confirmCalendlyBooking(token, uri)
        .then(() => { setJustBooked(true); return refresh() })
        .catch((error) => setFailure(error instanceof Error ? error.message : "We couldn't confirm your Calendly booking. Try again."))
        .finally(() => setBusy(false))
    }
    window.addEventListener('message', onMessage)
    return () => window.removeEventListener('message', onMessage)
  }, [calendlyUrl, token, refresh])

  async function book(slot: string): Promise<BookResult> {
    try {
      await bookSlot(token!, slot)
    } catch (error) {
      void loadSlots()
      const taken = error instanceof ApiRequestError && TIME_GONE.includes(error.code ?? '')
      return { ok: false, taken, message: error instanceof Error ? error.message : "We couldn't book that time. Try again." }
    }
    setJustBooked(true)
    await refresh()
    return { ok: true }
  }

  async function cancel() {
    if (!token) return
    setBusy(true)
    setFailure(null)
    try {
      await cancelBooking(token)
      setJustBooked(false)
      setSlots(null)
      await refresh()
    } catch (error) {
      setFailure(error instanceof Error ? error.message : "We couldn't cancel the lesson. Try again.")
    } finally {
      setBusy(false)
    }
  }

  if (load.kind === 'loading') {
    return (
      <PublicFrame>
        <div role="status" aria-label="Opening your booking page" className="space-y-3">
          <Skeleton className="h-7 w-2/3 rounded-dashboard-control" />
          <Skeleton className="h-48 rounded-dashboard-panel" />
        </div>
      </PublicFrame>
    )
  }
  if (load.kind === 'missing') {
    return (
      <Message title="This booking link isn't available">
        <p className="text-dashboard-muted">Check the link in your email. If it still doesn&apos;t work, ask your tutor to send it again.</p>
      </Message>
    )
  }
  if (load.kind === 'error') {
    return (
      <Message title="Something went wrong">
        <Alert role="alert">{load.message}</Alert>
        <Button icon={false} onClick={() => void refresh()}>Try again</Button>
      </Message>
    )
  }

  const { booking } = load

  if (booking.status === 'booked' && booking.lesson) {
    return (
      <PublicFrame>
        <div className="animate-dashboard-chip-in space-y-5 text-center" aria-live="polite">
          <span aria-hidden="true" className="animate-dashboard-pop mx-auto flex size-14 items-center justify-center rounded-full bg-dashboard-success-surface text-dashboard-success"><Check className="size-7" /></span>
          <div className="space-y-1">
            <h1 className="text-2xl font-medium tracking-[-.02em] text-dashboard-foreground">{justBooked ? "You're booked" : 'Your lesson is booked'}</h1>
            <p className="text-dashboard-muted">Your lesson link is in your email. It can take a minute to arrive.</p>
          </div>
          <dl className="divide-y divide-dashboard-outline rounded-dashboard-panel border border-dashboard-outline text-left text-sm">
            {[['Lesson', `${booking.title} with ${booking.tutor_name}`], ['When', `${longMoment(booking.lesson.starts_at, zone)} (${zoneCity(zone)} time)`], ['Length', lengthLabel(booking.duration_minutes)]].map(([term, value]) => (
              <div key={term} className="flex gap-4 px-4 py-3">
                <dt className="w-16 shrink-0 text-dashboard-muted">{term}</dt>
                <dd className="min-w-0 text-dashboard-foreground">{value}</dd>
              </div>
            ))}
          </dl>
          {failure ? <Alert role="alert">{failure}</Alert> : null}
          {booking.lesson.can_change ? (
            confirmingCancel ? (
              <div className="space-y-3 rounded-dashboard-panel border border-dashboard-outline bg-dashboard-surface-subtle p-4 text-left">
                <p className="text-dashboard-small font-medium text-dashboard-foreground">Cancel this time slot?</p>
                <p className="text-dashboard-small text-dashboard-muted">Your current slot will be released so you can choose a new time.</p>
                <div className="flex flex-wrap gap-2">
                  <Button variant="outline" className="flex-1" icon={false} disabled={busy} onClick={() => setConfirmingCancel(false)}>Keep this time</Button>
                  <Button variant="danger" className="flex-1" icon={false} pending={busy} pendingLabel="Cancelling…" onClick={() => { void cancel().then(() => setConfirmingCancel(false)) }}>Yes, cancel time</Button>
                </div>
              </div>
            ) : (
              <Button variant="outline" className="w-full" icon={false} onClick={() => { setFailure(null); setConfirmingCancel(true) }}>Cancel and pick another time</Button>
            )
          ) : (
            <p className="text-dashboard-small text-dashboard-muted">To change this lesson, contact {booking.tutor_name}.</p>
          )}
        </div>
      </PublicFrame>
    )
  }

  if (calendlyUrl) {
    return (
      <PublicFrame wide>
        <div className="space-y-4">
          <header className="space-y-1">
            <h1 className="text-xl font-medium text-dashboard-foreground">Pick a time with {booking.tutor_name}</h1>
            <p className="text-dashboard-muted">{booking.title}</p>
          </header>
          {failure ? <Alert role="alert">{failure}</Alert> : null}
          {busy ? <p role="status" className="flex items-center gap-2 text-dashboard-muted"><Loader2 aria-hidden="true" className="size-4 animate-spin" />Confirming your booking…</p> : null}
          <iframe
            title={`Book a time with ${booking.tutor_name}`}
            className="h-[700px] w-full rounded-dashboard-panel border border-dashboard-outline bg-white"
            src={`${calendlyUrl}${calendlyUrl.includes('?') ? '&' : '?'}embed_domain=${encodeURIComponent(typeof window === 'undefined' ? '' : window.location.hostname)}&embed_type=Inline&name=${encodeURIComponent(booking.payer_name)}&email=${encodeURIComponent(booking.payer_email)}`}
          />
        </div>
      </PublicFrame>
    )
  }

  if (slotError && slots === null) {
    return (
      <Message title={booking.title}>
        <Alert role="alert">{slotError}</Alert>
        <Button icon={false} onClick={() => void loadSlots()}>Try again</Button>
      </Message>
    )
  }

  if (slots !== null && slots.length === 0) {
    return (
      <Message title={hasHours ? 'No free times right now' : `${booking.tutor_name} has not set their hours yet`}>
        <p className="text-dashboard-muted">
          {booking.free ? 'Your link keeps working, so come back to it later.' : `Your payment is safe. ${booking.tutor_name} has been told, and your link keeps working, so come back to it later.`}
        </p>
      </Message>
    )
  }

  return (
    <BookingFlow
      info={{ tutorName: booking.tutor_name, title: booking.title, durationMinutes: booking.duration_minutes, paid: !booking.free }}
      paidBy={{ name: booking.payer_name, email: booking.payer_email }}
      slots={slots}
      zone={zone}
      today={new Date()}
      onBook={book}
    />
  )
}
