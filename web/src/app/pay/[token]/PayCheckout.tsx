'use client'

import { useEffect, useRef, useState } from 'react'
import { CalendarDays, Clock, Lock, Users } from 'lucide-react'
import { Fact, Summary } from '@/components/booking/frame'
import { Alert } from '@/components/ui/alert'
import { Field, fieldControlClassName } from '@/components/ui/field'
import { Skeleton, SkeletonGroup } from '@/components/ui/skeleton'
import { ApiRequestError } from '@/lib/api-request'
import { fetchOffer, startCheckout, type PublicOffer, rememberPayBack } from '@/lib/public-payments-api'
import { PayShell } from '../PayShell'

const NOT_AVAILABLE = 'This payment link is not available. Ask the person who sent it for a new one.'

/** When a lesson starts, in the payer's own time zone, with the zone named. */
export function whenInViewerZone(startsAt: string) {
  return new Intl.DateTimeFormat(undefined, { weekday: 'short', day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit', timeZoneName: 'short' }).format(new Date(startsAt))
}

type View = { kind: 'loading' } | { kind: 'ready'; offer: PublicOffer } | { kind: 'unavailable'; message: string } | { kind: 'error' }

export default function PayCheckout({ token }: { token: string | null }) {
  const [view, setView] = useState<View>(token ? { kind: 'loading' } : { kind: 'unavailable', message: NOT_AVAILABLE })
  const [retry, setRetry] = useState(0)

  useEffect(() => {
    if (!token) return
    let stopped = false
    fetchOffer(token)
      .then((offer) => { if (!stopped) setView({ kind: 'ready', offer }) })
      .catch((error) => {
        if (stopped) return
        setView(error instanceof ApiRequestError && error.status === 404 ? { kind: 'unavailable', message: NOT_AVAILABLE } : { kind: 'error' })
      })
    return () => { stopped = true }
  }, [token, retry])

  if (view.kind === 'loading') {
    return (
      <PayShell>
        <SkeletonGroup label="Opening the payment link" className="space-y-4">
          <Skeleton className="h-11 w-48" />
          <Skeleton className="h-48 w-full" />
        </SkeletonGroup>
      </PayShell>
    )
  }
  if (view.kind === 'unavailable') {
    return <PayShell><Message title="This link isn't available" body={view.message} /></PayShell>
  }
  if (view.kind === 'error') {
    return (
      <PayShell>
        <Message title="We couldn't open this link" body="Check your connection and try again.">
          <button type="button" onClick={() => { setView({ kind: 'loading' }); setRetry((value) => value + 1) }} className="inline-flex min-h-11 items-center rounded-dashboard-control border border-dashboard-outline px-4 font-medium text-dashboard-foreground hover:bg-dashboard-surface-subtle">Try again</button>
        </Message>
      </PayShell>
    )
  }
  return <Checkout token={token as string} offer={view.offer} />
}

function Message({ title, body, children }: { title: string; body: string; children?: React.ReactNode }) {
  return (
    <section className="space-y-3">
      <h1 className="text-dashboard-section-title font-medium text-dashboard-foreground">{title}</h1>
      <p className="text-dashboard-muted">{body}</p>
      {children}
    </section>
  )
}

export function Checkout({ token, offer }: { token: string; offer: PublicOffer }) {
  const [name, setName] = useState(offer.client_name ?? '')
  const [email, setEmail] = useState('')
  const [phone, setPhone] = useState('')
  const [forOther, setForOther] = useState(false)
  const [studentName, setStudentName] = useState('')
  const [studentEmail, setStudentEmail] = useState('')
  const [errors, setErrors] = useState<Record<string, string>>({})
  const [failure, setFailure] = useState<string | null>(null)
  const [pending, setPending] = useState(false)
  const pendingRef = useRef(false)
  const formRef = useRef<HTMLFormElement>(null)
  // One key per attempt: a double click reuses the same checkout, a changed form gets a new one.
  const key = useRef<string>(crypto.randomUUID())

  const blocked = !offer.open || (offer.currency !== 'NGN' && offer.rate_unavailable)

  function validate() {
    const found: Record<string, string> = {}
    if (!name.trim()) found.name = 'Enter your name.'
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim())) found.email = 'Enter a valid email address.'
    if (forOther) {
      if (!studentName.trim()) found.studentName = "Enter the student's name."
      if (studentEmail.trim() && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(studentEmail.trim())) found.studentEmail = 'Enter a valid email address.'
    }
    setErrors(found)
    if (Object.keys(found).length > 0) {
      window.requestAnimationFrame(() => {
        formRef.current?.querySelector<HTMLInputElement>('[aria-invalid="true"]')?.focus()
      })
      return false
    }
    return true
  }

  async function pay(second = false) {
    if ((!second && pendingRef.current) || blocked || !validate()) return
    pendingRef.current = true
    setPending(true)
    setFailure(null)
    try {
      const result = await startCheckout(token, {
        name: name.trim(), email: email.trim(), ...(phone.trim() ? { phone: phone.trim() } : {}),
        ...(forOther ? { student_name: studentName.trim(), ...(studentEmail.trim() ? { student_email: studentEmail.trim() } : {}) } : {}),
      }, key.current)
      rememberPayBack(result.reference, window.location.pathname)
      window.location.assign(result.authorization_url)
    } catch (error) {
      if (error instanceof ApiRequestError && error.code === 'RETRY_WITH_NEW_KEY' && !second) {
        key.current = crypto.randomUUID()
        return pay(true)
      }
      setFailure(error instanceof Error ? error.message : "We couldn't start your payment. Try again.")
      // A failed attempt may not be repeated with the same key.
      key.current = crypto.randomUUID()
      pendingRef.current = false
      setPending(false)
    }
  }

  const when = offer.starts_at ? whenInViewerZone(offer.starts_at) : null

  const side = (
    <Summary tutorName={offer.tutor_name} school={offer.school_name} title={offer.title} titleId="pay-title">
      {when ? <Fact icon={CalendarDays}>{when}</Fact> : null}
      {offer.booking === 'payer_picks' ? <Fact icon={CalendarDays}>Choose your time after you pay.</Fact> : null}
      {offer.duration_minutes ? <Fact icon={Clock}>{offer.duration_minutes} minutes</Fact> : null}
      {offer.target === 'course' ? <Fact icon={Users}>Course{offer.seats_left !== null ? ` · ${offer.seats_left} ${offer.seats_left === 1 ? 'seat' : 'seats'} left` : ''}</Fact> : null}
      <div className="pt-2">
        <p className="text-3xl font-medium text-dashboard-foreground">{offer.price}</p>
      </div>
    </Summary>
  )

  return (
    <PayShell side={side}>
      {!offer.open ? (
        <Alert tone="warning" role="status"><p className="font-medium">{offer.closed_message ?? 'This payment link is closed.'}</p><p className="mt-1">Ask {offer.tutor_name} if you think this is a mistake.</p></Alert>
      ) : offer.currency !== 'NGN' && offer.rate_unavailable ? (
        <Alert tone="warning" role="status">Prices in {offer.currency} can&apos;t be paid right now. Try again later.</Alert>
      ) : (
        <form ref={formRef} onSubmit={(event) => { event.preventDefault(); void pay() }} noValidate className="space-y-4 pb-24 sm:pb-0">
          <h2 className="text-dashboard-section-title font-medium text-dashboard-foreground">Your details</h2>
          <Field label="Your name" error={errors.name}><input className={fieldControlClassName} autoComplete="name" value={name} onChange={(event) => setName(event.target.value)} /></Field>
          <Field label="Your email" error={errors.email} hint="Your receipt and lesson details are sent here."><input type="email" inputMode="email" className={fieldControlClassName} autoComplete="email" value={email} onChange={(event) => setEmail(event.target.value)} /></Field>
          <Field label="Phone (optional)"><input type="tel" inputMode="tel" className={fieldControlClassName} autoComplete="tel" value={phone} onChange={(event) => setPhone(event.target.value)} /></Field>

          <fieldset>
            <legend className="text-sm font-medium text-dashboard-foreground">Who is this for?</legend>
            <div role="radiogroup" aria-label="Who is this for?" className="mt-2 inline-flex rounded-dashboard-control border border-dashboard-outline p-0.5">
              {[false, true].map((other) => (
                <label key={String(other)} className={`relative inline-flex min-h-11 min-w-28 cursor-pointer items-center justify-center rounded-[6px] px-4 font-medium transition-colors has-[:focus-visible]:outline-2 has-[:focus-visible]:outline-offset-2 has-[:focus-visible]:outline-dashboard-focus ${forOther === other ? 'bg-dashboard-entity-lesson-tint text-dashboard-primary' : 'text-dashboard-foreground hover:bg-dashboard-surface-subtle'}`}>
                  <input type="radio" name="who" className="sr-only" checked={forOther === other} onChange={() => setForOther(other)} />
                  {other ? 'Someone else' : 'Me'}
                </label>
              ))}
            </div>
          </fieldset>
          {forOther ? (
            <div className="animate-dashboard-chip-in space-y-4">
              <Field label="Student's name" error={errors.studentName}><input className={fieldControlClassName} autoComplete="off" value={studentName} onChange={(event) => setStudentName(event.target.value)} /></Field>
              <Field label="Student's email (optional)" error={errors.studentEmail} hint="Their join link goes here. If you leave it empty, it comes to you."><input type="email" inputMode="email" className={fieldControlClassName} autoComplete="off" value={studentEmail} onChange={(event) => setStudentEmail(event.target.value)} /></Field>
            </div>
          ) : null}

          {failure ? <Alert role="alert">{failure}</Alert> : null}

          <div className="fixed inset-x-0 bottom-0 border-t border-dashboard-outline bg-dashboard-page p-4 pb-[calc(1rem+env(safe-area-inset-bottom))] sm:static sm:border-0 sm:bg-transparent sm:p-0">
            <div className="mx-auto max-w-md">
              <button type="submit" disabled={pending} className="dashboard-press inline-flex min-h-12 w-full items-center justify-center gap-2 rounded-dashboard-control bg-dashboard-primary px-4 font-medium text-on-primary disabled:opacity-60">
                <Lock aria-hidden="true" className="size-4" />{pending ? 'Opening Paystack…' : `Pay ${offer.price}`}
              </button>
            </div>
          </div>
        </form>
      )}
    </PayShell>
  )
}
