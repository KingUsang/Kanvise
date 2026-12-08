'use client'

import { useState } from 'react'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { HoursEditor } from '@/components/booking/hours-editor'
import { Alert } from '@/components/ui/alert'
import { Button } from '@/components/ui/button'
import { Skeleton } from '@/components/ui/skeleton'
import { useActiveAccountId } from '@/lib/account-preference'
import { bookingPageKeys } from '@/lib/booking-pages-api'
import { availabilityKeys, calendlyKeys, fetchAvailability, fetchCalendlyStatus, saveAvailability, type BookingRules, type HoursWindow } from '@/lib/payments-api'
import { toast } from '@/lib/toast'
import { CalendlyCard } from './calendly-card'

/** Weekly hours and booking rules (22 PAY-20). Everything is in the tutor's own time zone; the student sees it in theirs. */
export function AvailabilitySection({ tutorId }: { tutorId?: string }) {
  const accountId = useActiveAccountId()
  const queryClient = useQueryClient()
  const key = availabilityKeys.mine(accountId, tutorId)
  const query = useQuery({ queryKey: key, queryFn: () => fetchAvailability(tutorId), refetchOnWindowFocus: false })
  const [failure, setFailure] = useState<string | null>(null)
  const calendly = useQuery({ queryKey: calendlyKeys.status(accountId), queryFn: fetchCalendlyStatus, retry: false, enabled: !tutorId })

  if (query.isError && !query.data) {
    return (
      <div className="space-y-3">
        <Alert role="alert">We couldn&apos;t load your hours.</Alert>
        <Button variant="outline" icon={false} onClick={() => void query.refetch()}>Try again</Button>
      </div>
    )
  }
  if (!query.data) return <Skeleton className="h-64 rounded-dashboard-panel" />

  async function save(windows: HoursWindow[], settings: BookingRules) {
    setFailure(null)
    try {
      queryClient.setQueryData(key, await saveAvailability({ tutor_id: tutorId, windows, settings }))
      void queryClient.invalidateQueries({ queryKey: bookingPageKeys.all })
      toast.success('Hours saved.')
    } catch (error) {
      setFailure(error instanceof Error ? error.message : "We couldn't save your hours. Try again.")
    }
  }

  return (
    <div className="space-y-4">
      <p className="text-dashboard-muted">Students can book you inside these hours. Your other lessons are left out for you.</p>
      {!tutorId && calendly.data?.connected ? <Alert role="status">Your days and times come from Calendly, so change them there. Notice and the other rules below still apply.</Alert> : null}
      {failure ? <Alert role="alert">{failure}</Alert> : null}
      <HoursEditor key={tutorId ?? 'me'} initialWindows={query.data.windows} initialRules={query.data.settings} onSave={save} />
      {tutorId ? null : <CalendlyCard />}
    </div>
  )
}
