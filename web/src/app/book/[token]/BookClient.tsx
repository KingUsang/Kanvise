'use client'

import { useCallback, useEffect, useMemo, useState } from 'react'
import { CalendarCheck, CheckCircle2, Loader2 } from 'lucide-react'
import { Alert } from '@/components/ui/alert'
import { Button } from '@/components/ui/button'
import { fieldControlClassName } from '@/components/ui/field'
import { ApiRequestError } from '@/lib/api-request'
import { bookSlot, cancelBooking, confirmCalendlyBooking, fetchBooking, fetchSlots, type BookingView } from '@/lib/public-booking-api'

const RANGE_DAYS = 14

const dayKey = (iso: string, zone: string) => new Intl.DateTimeFormat('en-CA', { timeZone: zone, year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date(iso))
const dayLabel = (iso: string, zone: string) => new Intl.DateTimeFormat('en-GB', { timeZone: zone, weekday: 'short', day: 'numeric', month: 'short' }).format(new Date(iso))
const clock = (iso: string, zone: string) => new Intl.DateTimeFormat('en-GB', { timeZone: zone, hour: 'numeric', minute: '2-digit', hour12: true }).format(new Date(iso))
const longMoment = (iso: string, zone: string) => new Intl.DateTimeFormat('en-GB', { timeZone: zone, weekday: 'long', day: 'numeric', month: 'long', hour: 'numeric', minute: '2-digit', hour12: true, timeZoneName: 'short' }).format(new Date(iso))
const hourIn = (iso: string, zone: string) => Number(new Intl.DateTimeFormat('en-GB', { timeZone: zone, hour: '2-digit', hourCycle: 'h23' }).format(new Date(iso)))

function groupOf(iso: string, zone: string) {
  const hour = hourIn(iso, zone)
  return hour < 12 ? 'Morning' : hour < 17 ? 'Afternoon' : 'Evening'
}

function zones() {
  try { return (Intl as any).supportedValuesOf('timeZone') as string[] } catch { return [] }
}

type Load = { kind: 'loading' } | { kind: 'missing' } | { kind: 'error'; message: string } | { kind: 'ready'; booking: BookingView }

export default function BookClient({ token }: { token: string | null }) {
  const [load, setLoad] = useState<Load>(token ? { kind: 'loading' } : { kind: 'missing' })
  const [zone, setZone] = useState(() => { try { return Intl.DateTimeFormat().resolvedOptions().timeZone } catch { return 'UTC' } })
  const [slots, setSlots] = useState<string[] | null>(null)
  const [hasHours, setHasHours] = useState(true)
  const [slotError, setSlotError] = useState<string | null>(null)
  const [day, setDay] = useState<string | null>(null)
  const [chosen, setChosen] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  const [failure, setFailure] = useState<string | null>(null)
  const [justBooked, setJustBooked] = useState(false)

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

  const days = useMemo(() => {
    const map = new Map<string, string[]>()
    for (const slot of slots ?? []) {
      const key = dayKey(slot, zone)
      map.set(key, [...(map.get(key) ?? []), slot])
    }
    return map
  }, [slots, zone])
  const dayKeys = [...days.keys()]
  const activeDay = day && days.has(day) ? day : dayKeys[0] ?? null

  async function book() {
    if (!token || !chosen) return
    setBusy(true)
    setFailure(null)
    try {
      await bookSlot(token, chosen)
      setJustBooked(true)
      setChosen(null)
      await refresh()
    } catch (error) {
      setFailure(error instanceof Error ? error.message : "We couldn't book that time. Try again.")
      setChosen(null)
      void loadSlots()
    } finally {
      setBusy(false)
    }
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

  return (
    <main className="min-h-dvh bg-dashboard-page px-4 pb-28 pt-8 sm:pb-12 sm:pt-14">
      <div className="mx-auto w-full max-w-md space-y-6">
        {load.kind === 'loading' ? <p role="status" className="flex items-center gap-2 text-dashboard-muted"><Loader2 aria-hidden="true" className="size-4 animate-spin" />Opening your booking page…</p> : null}
        {load.kind === 'missing' ? (
          <section className="space-y-2 rounded-dashboard-panel border border-dashboard-outline bg-dashboard-surface p-6">
            <h1 className="text-dashboard-section-title font-medium text-dashboard-foreground">This booking link isn&apos;t available</h1>
            <p className="text-dashboard-muted">Check the link in your receipt email. If it still doesn&apos;t work, ask your tutor to send it again.</p>
          </section>
        ) : null}
        {load.kind === 'error' ? <Alert role="alert">{load.message} <button type="button" className="underline" onClick={() => void refresh()}>Try again</button></Alert> : null}

        {load.kind === 'ready' && load.booking.status === 'booked' && load.booking.lesson ? (
          <section className="space-y-4 rounded-dashboard-panel border border-dashboard-outline bg-dashboard-surface p-6" aria-live="polite">
            <CheckCircle2 aria-hidden="true" className="size-8 text-dashboard-success" />
            <h1 className="text-dashboard-section-title font-medium text-dashboard-foreground">{justBooked ? "You're booked" : 'Your lesson is booked'}</h1>
            <div className="space-y-1">
              <p className="font-medium text-dashboard-foreground">{load.booking.title}</p>
              <p className="text-dashboard-foreground">{longMoment(load.booking.lesson.starts_at, zone)}</p>
              <p className="text-dashboard-small text-dashboard-muted">With {load.booking.tutor_name} · {load.booking.duration_minutes} minutes</p>
            </div>
            <p className="text-dashboard-muted">Your join link and a calendar invite are in your email. It can take a minute to arrive.</p>
            {load.booking.lesson.can_change ? (
              <Button variant="outline" disabled={busy} onClick={() => void cancel()}>{busy ? 'Cancelling…' : 'Cancel and pick another time'}</Button>
            ) : (
              <p className="text-dashboard-small text-dashboard-muted">To change this lesson, contact {load.booking.tutor_name}.</p>
            )}
          </section>
        ) : null}

        {awaiting && load.kind === 'ready' && calendlyUrl ? (
          <>
            <header className="space-y-1">
              <h1 className="text-xl font-medium text-dashboard-foreground">Pick a time with {load.booking.tutor_name}</h1>
              <p className="text-dashboard-muted">{load.booking.title}</p>
            </header>
            {failure ? <Alert role="alert">{failure}</Alert> : null}
            {busy ? <p role="status" className="flex items-center gap-2 text-dashboard-muted"><Loader2 aria-hidden="true" className="size-4 animate-spin" />Confirming your booking…</p> : null}
            <iframe
              title={`Book a time with ${load.booking.tutor_name}`}
              className="h-[700px] w-full rounded-dashboard-panel border border-dashboard-outline bg-white"
              src={`${calendlyUrl}${calendlyUrl.includes('?') ? '&' : '?'}embed_domain=${encodeURIComponent(typeof window === 'undefined' ? '' : window.location.hostname)}&embed_type=Inline&name=${encodeURIComponent(load.booking.payer_name)}&email=${encodeURIComponent(load.booking.payer_email)}`}
            />
          </>
        ) : null}

        {awaiting && load.kind === 'ready' && !calendlyUrl ? (
          <>
            <header className="space-y-1">
              <h1 className="text-xl font-medium text-dashboard-foreground">Pick a time with {load.booking.tutor_name}</h1>
              <p className="text-dashboard-muted">{load.booking.title} · {load.booking.duration_minutes} minutes</p>
            </header>
            <div className="space-y-1">
              <label htmlFor="booking-zone" className="text-dashboard-small text-dashboard-muted">Times are shown in</label>
              <select id="booking-zone" value={zone} onChange={(event) => { setZone(event.target.value); setChosen(null) }} className={fieldControlClassName}>
                {(zones().includes(zone) ? zones() : [zone, ...zones()]).map((name) => <option key={name} value={name}>{name.replace(/_/g, ' ')}</option>)}
              </select>
            </div>
            {slotError ? <Alert role="alert">{slotError} <button type="button" className="underline" onClick={() => void loadSlots()}>Try again</button></Alert> : null}
            {failure ? <Alert role="alert">{failure}</Alert> : null}
            {slots === null && !slotError ? <p role="status" className="flex items-center gap-2 text-dashboard-muted"><Loader2 aria-hidden="true" className="size-4 animate-spin" />Finding free times…</p> : null}
            {slots !== null && slots.length === 0 ? (
              <section className="space-y-1 rounded-dashboard-panel border border-dashboard-outline bg-dashboard-surface p-5">
                <p className="font-medium text-dashboard-foreground">{hasHours ? 'No free times in the next two weeks' : `${load.booking.tutor_name} has not set their hours yet`}</p>
                <p className="text-dashboard-muted">Your payment is safe. {load.booking.tutor_name} has been told, and your link keeps working, so come back to it later.</p>
              </section>
            ) : null}
            {slots && slots.length > 0 && activeDay ? (
              <>
                <div role="group" aria-label="Choose a day" className="flex gap-2 overflow-x-auto pb-1 no-scrollbar">
                  {dayKeys.map((key) => (
                    <button key={key} type="button" aria-pressed={key === activeDay} onClick={() => { setDay(key); setChosen(null) }}
                      className={`min-h-11 shrink-0 rounded-dashboard-control border px-4 text-sm font-medium focus-visible:outline-2 focus-visible:outline-dashboard-focus ${key === activeDay ? 'border-dashboard-foreground bg-dashboard-foreground text-dashboard-surface' : 'border-dashboard-outline text-dashboard-foreground hover:bg-dashboard-surface-subtle'}`}>
                      {dayLabel(days.get(key)![0], zone)}
                    </button>
                  ))}
                </div>
                {(['Morning', 'Afternoon', 'Evening'] as const).map((group) => {
                  const times = (days.get(activeDay) ?? []).filter((slot) => groupOf(slot, zone) === group)
                  if (times.length === 0) return null
                  return (
                    <section key={group} aria-label={group} className="space-y-2">
                      <h2 className="text-dashboard-small font-medium text-dashboard-muted">{group}</h2>
                      <div className="flex flex-wrap gap-2">
                        {times.map((slot) => (
                          <button key={slot} type="button" aria-pressed={chosen === slot} onClick={() => setChosen(slot)}
                            className={`min-h-11 min-w-24 rounded-dashboard-control border px-3 text-sm focus-visible:outline-2 focus-visible:outline-dashboard-focus ${chosen === slot ? 'border-dashboard-primary bg-dashboard-primary text-on-primary' : 'border-dashboard-outline text-dashboard-foreground hover:bg-dashboard-surface-subtle'}`}>
                            {clock(slot, zone)}
                          </button>
                        ))}
                      </div>
                    </section>
                  )
                })}
              </>
            ) : null}
            {chosen ? (
              <div className="fixed inset-x-0 bottom-0 border-t border-dashboard-outline bg-dashboard-surface p-4 pb-[calc(1rem+env(safe-area-inset-bottom))] sm:static sm:rounded-dashboard-panel sm:border">
                <div className="mx-auto flex max-w-md flex-col gap-3">
                  <p className="flex items-center gap-2 text-sm text-dashboard-foreground"><CalendarCheck aria-hidden="true" className="size-4 shrink-0" />{longMoment(chosen, zone)}</p>
                  <Button disabled={busy} onClick={() => void book()}>{busy ? 'Booking…' : 'Book this time'}</Button>
                </div>
              </div>
            ) : null}
          </>
        ) : null}
        <p className="text-center text-dashboard-small text-dashboard-muted">Lessons on Kanvise.</p>
      </div>
    </main>
  )
}
