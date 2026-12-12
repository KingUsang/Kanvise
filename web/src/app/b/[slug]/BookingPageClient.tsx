'use client'

import { useCallback, useEffect, useRef, useState } from 'react'
import { BookingFlow, BookingOff, type BookResult, type Booker } from '@/components/booking/booking-flow'
import { PublicFrame } from '@/components/booking/frame'
import { Button } from '@/components/ui/button'
import { Skeleton } from '@/components/ui/skeleton'
import { ApiRequestError } from '@/lib/api-request'
import { useOnline } from '@/lib/offline/use-online'
import { bookFreeLesson, fetchBookingPage, type BookingPageView } from '@/lib/public-booking-api'
import { rememberBookingPass, startCheckout, rememberPayBack } from '@/lib/public-payments-api'

type Load = { kind: 'loading' } | { kind: 'off' } | { kind: 'error'; message: string } | { kind: 'ready'; page: BookingPageView }

/** Codes that mean "that time is gone": send the booker back to the calendar. */
const TIME_GONE = ['SLOT_TAKEN', 'TOO_SOON', 'TOO_FAR']

const deviceZone = () => { try { return Intl.DateTimeFormat().resolvedOptions().timeZone } catch { return 'UTC' } }

export default function BookingPageClient({ slug }: { slug: string }) {
  const [load, setLoad] = useState<Load>({ kind: 'loading' })
  const online = useOnline()
  // One key per choice: a double click reuses the same checkout, another time or person gets a new one.
  const attempt = useRef({ choice: '', key: '' })

  const refresh = useCallback(async () => {
    try {
      setLoad({ kind: 'ready', page: await fetchBookingPage(slug) })
    } catch (error) {
      if (error instanceof ApiRequestError && error.status === 404) setLoad({ kind: 'off' })
      else setLoad({ kind: 'error', message: error instanceof Error ? error.message : "We couldn't open this page. Try again." })
    }
  }, [slug])

  useEffect(() => { void refresh() }, [refresh])

  async function pay(token: string, slot: string, booker: Booker, second = false): Promise<BookResult> {
    const choice = JSON.stringify([slot, booker.name, booker.email])
    if (attempt.current.choice !== choice) attempt.current = { choice, key: crypto.randomUUID() }
    try {
      const checkout = await startCheckout(token, { starts_at: slot, ...booker }, attempt.current.key)
      if (checkout.booking_token) rememberBookingPass(checkout.reference, checkout.booking_token)
      rememberPayBack(checkout.reference, window.location.pathname)
      window.location.assign(checkout.authorization_url)
      return { ok: true, redirecting: true }
    } catch (error) {
      attempt.current.choice = ''
      if (!second && error instanceof ApiRequestError && error.code === 'RETRY_WITH_NEW_KEY') return pay(token, slot, booker, true)
      throw error
    }
  }

  async function book(slot: string, booker: Booker): Promise<BookResult> {
    try {
      const payToken = load.kind === 'ready' ? load.page.pay_token : undefined
      if (payToken) return await pay(payToken, slot, booker)
      const booked = await bookFreeLesson(slug, { starts_at: slot, ...booker })
      return { ok: true, manageUrl: booked.manage_url }
    } catch (error) {
      const taken = error instanceof ApiRequestError && TIME_GONE.includes(error.code ?? '')
      if (taken) void refresh()
      return { ok: false, taken, message: error instanceof Error ? error.message : "We couldn't book that time. Try again." }
    }
  }

  if (load.kind === 'loading') {
    return (
      <PublicFrame>
        <div role="status" aria-label="Opening the booking page" className="space-y-3">
          <Skeleton className="h-7 w-2/3 rounded-dashboard-control" />
          <Skeleton className="h-64 rounded-dashboard-panel" />
        </div>
      </PublicFrame>
    )
  }
  if (load.kind === 'off') return <BookingOff />
  if (load.kind === 'error') {
    return (
      <PublicFrame>
        <div className="space-y-3" role="alert">
          <p className="text-dashboard-foreground">{load.message}</p>
          <Button icon={false} onClick={() => { setLoad({ kind: 'loading' }); void refresh() }}>Try again</Button>
        </div>
      </PublicFrame>
    )
  }

  return (
    <BookingFlow
      info={{ tutorName: load.page.tutor_name, title: load.page.title, durationMinutes: load.page.duration_minutes, priceLabel: load.page.price }}
      payFirst={load.page.pay_token ? { price: load.page.price ?? '', inNaira: load.page.currency !== 'NGN' } : undefined}
      slots={load.page.slots}
      zone={deviceZone()}
      today={new Date()}
      online={online}
      onBook={book}
    />
  )
}
