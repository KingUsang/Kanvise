'use client'

import { useEffect, useRef, useState } from 'react'
import { Lock } from 'lucide-react'
import { Alert } from '@/components/ui/alert'
import { Field, fieldControlClassName } from '@/components/ui/field'
import { Skeleton, SkeletonGroup } from '@/components/ui/skeleton'
import { ApiRequestError } from '@/lib/api-request'
import { fetchOffer, startCheckout, type PublicOffer } from '@/lib/public-payments-api'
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
    <section className="space-y-3 rounded-dashboard-panel border border-dashboard-outline bg-dashboard-surface p-6">
      <h1 className="text-dashboard-section-title font-medium text-dashboard-foreground">{title}</h1>
      <p className="text-dashboard-muted">{body}</p>
      {children}
    </section>
  )
}

function Checkout({ token, offer }: { token: string; offer: PublicOffer }) {
  const [name, setName] = useState(offer.client_name ?? '')
  const [email, setEmail] = useState('')
  const [phone, setPhone] = useState('')
  const [forOther, setForOther] = useState(false)
  const [studentName, setStudentName] = useState('')
  const [studentEmail, setStudentEmail] = useState('')
  const [errors, setErrors] = useState<Record<string, string>>({})
  const [failure, setFailure] = useState<string | null>(null)
  const [pending, setPending] = useState(false)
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
    return Object.keys(found).length === 0
  }

  async function pay(second = false) {
    if (pending || blocked || !validate()) return
    setPending(true)
    setFailure(null)
    try {
      const result = await startCheckout(token, {
        name: name.trim(), email: email.trim(), ...(phone.trim() ? { phone: phone.trim() } : {}),
        ...(forOther ? { student_name: studentName.trim(), ...(studentEmail.trim() ? { student_email: studentEmail.trim() } : {}) } : {}),
      }, key.current)
      window.location.assign(result.authorization_url)
    } catch (error) {
      if (error instanceof ApiRequestError && error.code === 'RETRY_WITH_NEW_KEY' && !second) {
        key.current = crypto.randomUUID()
        setPending(false)
        return pay(true)
      }
      setFailure(error instanceof Error ? error.message : "We couldn't start your payment. Try again.")
      // A failed attempt may not be repeated with the same key.
      key.current = crypto.randomUUID()
      setPending(false)
    }
  }

  const when = offer.starts_at ? whenInViewerZone(offer.starts_at) : null

  return (
    <PayShell tutor={{ name: offer.tutor_name, school: offer.school_name }}>
      <section aria-labelledby="pay-title" className="space-y-4 rounded-dashboard-panel border border-dashboard-outline bg-dashboard-surface p-5">
        <div>
          <h1 id="pay-title" className="text-dashboard-section-title font-medium text-dashboard-foreground">{offer.title}</h1>
          <p className="mt-1 text-dashboard-muted">
            {offer.booking === 'payer_picks'
              ? `You'll pick a time after paying.${offer.duration_minutes ? ` ${offer.duration_minutes} minutes.` : ''}`
              : when ?? (offer.target === 'course' ? `Course${offer.seats_left !== null ? ` · ${offer.seats_left} ${offer.seats_left === 1 ? 'seat' : 'seats'} left` : ''}` : '')}
          </p>
        </div>
        <div>
          <p className="text-3xl font-medium text-dashboard-foreground">{offer.price}</p>
          {offer.currency !== 'NGN' ? (
            <p className="mt-1 text-dashboard-small text-dashboard-muted">
              {offer.naira_estimate ? `Paid in naira: about ${offer.naira_estimate}. Your bank converts it.` : 'Paid in naira. Your bank converts it.'}
            </p>
          ) : null}
          <p className="text-dashboard-small text-dashboard-muted">A card fee is added at payment.</p>
        </div>
      </section>

      {!offer.open ? (
        <Alert tone="warning" role="status"><p className="font-medium">{offer.closed_message ?? 'This payment link is closed.'}</p><p className="mt-1">Ask {offer.tutor_name} if you think this is a mistake.</p></Alert>
      ) : offer.currency !== 'NGN' && offer.rate_unavailable ? (
        <Alert tone="warning" role="status">Prices in {offer.currency} can&apos;t be paid right now. Try again later.</Alert>
      ) : (
        <form onSubmit={(event) => { event.preventDefault(); void pay() }} noValidate className="space-y-4">
          <Field label="Your name" error={errors.name}><input className={fieldControlClassName} autoComplete="name" value={name} onChange={(event) => setName(event.target.value)} /></Field>
          <Field label="Your email" error={errors.email} hint="Your receipt and lesson details are sent here."><input type="email" inputMode="email" className={fieldControlClassName} autoComplete="email" value={email} onChange={(event) => setEmail(event.target.value)} /></Field>
          <Field label="Phone (optional)"><input type="tel" inputMode="tel" className={fieldControlClassName} autoComplete="tel" value={phone} onChange={(event) => setPhone(event.target.value)} /></Field>

          <fieldset>
            <legend className="text-sm font-medium text-dashboard-foreground">Who is this for?</legend>
            <div role="radiogroup" aria-label="Who is this for?" className="mt-2 inline-flex rounded-dashboard-control border border-dashboard-outline p-0.5">
              {[false, true].map((other) => (
                <label key={String(other)} className={`relative inline-flex min-h-11 min-w-28 cursor-pointer items-center justify-center rounded-[6px] px-4 font-medium has-[:focus-visible]:outline-2 has-[:focus-visible]:outline-offset-2 has-[:focus-visible]:outline-dashboard-focus ${forOther === other ? 'bg-dashboard-primary text-on-primary' : 'text-dashboard-foreground hover:bg-dashboard-surface-subtle'}`}>
                  <input type="radio" name="who" className="sr-only" checked={forOther === other} onChange={() => setForOther(other)} />
                  {other ? 'Someone else' : 'Me'}
                </label>
              ))}
            </div>
          </fieldset>
          {forOther ? (
            <div className="space-y-4">
              <Field label="Student's name" error={errors.studentName}><input className={fieldControlClassName} autoComplete="off" value={studentName} onChange={(event) => setStudentName(event.target.value)} /></Field>
              <Field label="Student's email (optional)" error={errors.studentEmail} hint="Their join link goes here. If you leave it empty, it comes to you."><input type="email" inputMode="email" className={fieldControlClassName} autoComplete="off" value={studentEmail} onChange={(event) => setStudentEmail(event.target.value)} /></Field>
            </div>
          ) : null}

          {failure ? <Alert role="alert">{failure}</Alert> : null}

          <div className="fixed inset-x-0 bottom-0 border-t border-dashboard-outline bg-dashboard-page p-4 sm:static sm:border-0 sm:bg-transparent sm:p-0">
            <div className="mx-auto max-w-md">
              <button type="submit" disabled={pending} className="inline-flex min-h-12 w-full items-center justify-center gap-2 rounded-dashboard-control bg-dashboard-primary px-4 font-medium text-on-primary disabled:opacity-60">
                <Lock aria-hidden="true" className="size-4" />{pending ? 'Opening Paystack…' : `Pay ${offer.price}`}
              </button>
              <p className="mt-2 text-center text-dashboard-small text-dashboard-muted">Secured by Paystack</p>
            </div>
          </div>
        </form>
      )}
    </PayShell>
  )
}
