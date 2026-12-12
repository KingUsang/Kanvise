'use client'

import { useEffect, useState } from 'react'
import { Check, Loader2, X } from 'lucide-react'
import { actionControlClassName } from '@/components/ui/button'
import { longMoment, zoneCity } from '@/components/booking/format'
import { bookingPass, fetchOrderStatus, payBack, type OrderStatus } from '@/lib/public-payments-api'
import { PayShell } from '../PayShell'

const POLL_MS = 4_000
// About two minutes, then the page stops asking and says an email will follow (DEV-PAY-016).
const MAX_POLLS = 30

const deviceZone = () => { try { return Intl.DateTimeFormat().resolvedOptions().timeZone } catch { return 'UTC' } }

type View = { kind: 'checking' } | { kind: 'paid'; order: OrderStatus; pass?: string | null } | { kind: 'failed' } | { kind: 'review' } | { kind: 'slow' } | { kind: 'unknown' } | { kind: 'cancelled'; back: string | null }

export default function PayReturn({ reference, cancelled = false }: { reference: string | null; cancelled?: boolean }) {
  const [view, setView] = useState<View>(reference ? { kind: 'checking' } : { kind: 'unknown' })

  useEffect(() => {
    if (!reference) return
    let stopped = false
    let polls = 0
    let timer: number | undefined
    const tick = async () => {
      if (stopped) return
      polls += 1
      try {
        const order = await fetchOrderStatus(reference)
        if (stopped) return
        if (order.status === 'successful') { setView({ kind: 'paid', order, pass: bookingPass(reference) }); return }
        if (order.status === 'failed' || order.status === 'expired') { setView({ kind: 'failed' }); return }
        if (['needs_review', 'no_seat', 'duplicate_payment'].includes(order.status)) { setView({ kind: 'review' }); return }
        // They pressed Cancel on Paystack and nothing was paid: say so now instead of waiting two minutes.
        if (cancelled) { setView({ kind: 'cancelled', back: payBack(reference) }); return }
      } catch {
        // A blip while checking is not a failed payment: keep trying until the limit.
      }
      if (polls >= MAX_POLLS) { setView({ kind: 'slow' }); return }
      timer = window.setTimeout(tick, POLL_MS)
    }
    void tick()
    return () => { stopped = true; window.clearTimeout(timer) }
  }, [reference, cancelled])

  return <PayResult view={view} />
}

export function PayResult({ view }: { view: View }) {
  return (
    <PayShell>
      <section key={view.kind} className="animate-dashboard-chip-in flex flex-col items-center gap-3 text-center" aria-live="polite">
        {view.kind === 'checking' ? (
          <>
            <Loader2 aria-hidden="true" className="size-10 animate-spin text-dashboard-primary" />
            <h1 className="text-dashboard-section-title font-medium text-dashboard-foreground">Confirming your payment…</h1>
            <p className="text-dashboard-muted">This usually takes a few seconds. Please keep this page open.</p>
          </>
        ) : view.kind === 'paid' ? (
          <>
            <span aria-hidden="true" className="animate-dashboard-pop flex size-14 items-center justify-center rounded-full bg-dashboard-success-surface text-dashboard-success"><Check className="size-7" /></span>
            <h1 className="text-dashboard-section-title font-medium text-dashboard-foreground">{view.order.starts_at ? "You're booked" : 'Payment received'}</h1>
            <p className="text-dashboard-foreground">{view.order.price}{view.order.title ? ` for ${view.order.title}` : ''}</p>
            {view.order.starts_at ? <p className="font-medium text-dashboard-foreground">{longMoment(view.order.starts_at, deviceZone())} ({zoneCity(deviceZone())} time)</p> : null}
            <p className="text-dashboard-muted">
              {view.order.time_lost
                ? 'That time was taken while you were paying. Your payment is safe: pick another.'
                : view.order.booking_status === 'awaiting'
                  ? 'We emailed you a link to pick your lesson time. It can take a minute to arrive.'
                  : 'We emailed you your receipt and your lesson link. It can take a minute to arrive.'}
            </p>
            {view.order.booking_status === 'awaiting' && view.pass ? <a href={`/book/${view.pass}`} className={actionControlClassName({ className: 'w-full' })}>Pick a time</a> : null}
          </>
        ) : view.kind === 'failed' ? (
          <>
            <span aria-hidden="true" className="animate-dashboard-pop flex size-14 items-center justify-center rounded-full bg-dashboard-danger-surface text-dashboard-danger"><X className="size-7" /></span>
            <h1 className="text-dashboard-section-title font-medium text-dashboard-foreground">Your payment didn&apos;t go through</h1>
            <p className="text-dashboard-muted">You haven&apos;t been charged. Go back to the link you were sent and try again.</p>
          </>
        ) : view.kind === 'cancelled' ? (
          <>
            <h1 className="text-dashboard-section-title font-medium text-dashboard-foreground">You cancelled the payment</h1>
            <p className="text-dashboard-muted">You haven&apos;t been charged.{view.back ? '' : ' Open the payment link you were sent to try again.'}</p>
            {view.back ? <a href={view.back} className={actionControlClassName({ className: 'w-full' })}>Try again</a> : null}
          </>
        ) : view.kind === 'review' ? (
          <>
            <h1 className="text-dashboard-section-title font-medium text-dashboard-foreground">We received your payment</h1>
            <p className="text-dashboard-muted">There is a small problem we need to check, so your tutor will contact you shortly. You don&apos;t need to pay again.</p>
          </>
        ) : view.kind === 'slow' ? (
          <>
            <h1 className="text-dashboard-section-title font-medium text-dashboard-foreground">This is taking longer than usual</h1>
            <p className="text-dashboard-muted">If your payment went through, we&apos;ll email you as soon as it&apos;s confirmed. You don&apos;t need to pay again.</p>
          </>
        ) : (
          <>
            <h1 className="text-dashboard-section-title font-medium text-dashboard-foreground">We can&apos;t find this payment</h1>
            <p className="text-dashboard-muted">Open the payment link you were sent to start again.</p>
          </>
        )}
      </section>
    </PayShell>
  )
}
