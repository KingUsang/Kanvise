'use client'

import { useCallback, useEffect, useState } from 'react'
import { BookingFlow, BookingOff, type BookResult, type Booker } from '@/components/booking/booking-flow'
import { PublicFrame } from '@/components/booking/frame'
import { Button } from '@/components/ui/button'
import { Skeleton } from '@/components/ui/skeleton'
import { ApiRequestError } from '@/lib/api-request'
import { useOnline } from '@/lib/offline/use-online'
import { bookFreeLesson, fetchBookingPage, type BookingPageView } from '@/lib/public-booking-api'

type Load = { kind: 'loading' } | { kind: 'off' } | { kind: 'error'; message: string } | { kind: 'ready'; page: BookingPageView }

/** Codes that mean "that time is gone": send the booker back to the calendar. */
const TIME_GONE = ['SLOT_TAKEN', 'TOO_SOON', 'TOO_FAR']

const deviceZone = () => { try { return Intl.DateTimeFormat().resolvedOptions().timeZone } catch { return 'UTC' } }

export default function BookingPageClient({ slug }: { slug: string }) {
  const [load, setLoad] = useState<Load>({ kind: 'loading' })
  const online = useOnline()

  const refresh = useCallback(async () => {
    try {
      const page = await fetchBookingPage(slug)
      // A paid link: pay first, then the email and the return page lead to the calendar.
      if (page.pay_url) { window.location.replace(page.pay_url); return }
      setLoad({ kind: 'ready', page })
    } catch (error) {
      if (error instanceof ApiRequestError && error.status === 404) setLoad({ kind: 'off' })
      else setLoad({ kind: 'error', message: error instanceof Error ? error.message : "We couldn't open this page. Try again." })
    }
  }, [slug])

  useEffect(() => { void refresh() }, [refresh])

  async function book(slot: string, booker: Booker): Promise<BookResult> {
    try {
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
      info={{ tutorName: load.page.tutor_name, title: load.page.title, durationMinutes: load.page.duration_minutes }}
      slots={load.page.slots}
      zone={deviceZone()}
      today={new Date()}
      online={online}
      onBook={book}
    />
  )
}
