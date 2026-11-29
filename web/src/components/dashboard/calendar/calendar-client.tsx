'use client'

import { useState } from 'react'
import { usePathname, useRouter, useSearchParams } from 'next/navigation'
import { useQuery } from '@tanstack/react-query'
import { useActiveAccountId } from '@/lib/account-preference'
import { useDashboardSession } from '@/lib/dashboard-session'
import { fetchCalendar, lessonQueryKeys } from '@/lib/lessons-api'
import { nextWholeHour, viewerZone } from '@/lib/lessons-format'
import { useOnline } from '@/lib/offline/use-online'
import { withSearchParams } from '@/lib/use-url-state'
import { NewLessonWizardContainer } from '@/components/dashboard/lessons/new-lesson-wizard-container'
import { CalendarSkeleton, CalendarView, type CalendarState } from './calendar-view'
import { addMonths, gridRange, isDateKey, isMonthKey, monthOf, todayKey } from './calendar-model'

/**
 * The Calendar page (CAL-01). The month and the selected day stay in the URL
 * (?month=2026-11&day=2026-11-27), so Back and shared links keep them.
 */
export function CalendarClient() {
  const router = useRouter()
  const pathname = usePathname()
  const searchParams = useSearchParams()
  const accountId = useActiveAccountId()
  const session = useDashboardSession()
  const online = useOnline()
  const search = searchParams.toString()
  const zone = viewerZone() || 'UTC'
  const today = todayKey(zone)
  const dayParam = searchParams.get('day')
  const monthParam = searchParams.get('month')
  const selected = isDateKey(dayParam) ? dayParam : isMonthKey(monthParam) ? `${monthParam}-01` : today
  const month = isMonthKey(monthParam) ? monthParam : monthOf(selected)
  const { from, to } = gridRange(month)
  const [slot, setSlot] = useState<{ date: string; start: string } | null>(null)
  const [wizardOpen, setWizardOpen] = useState(false)
  const adminView = Boolean(session.data?.capabilities.isAdmin && session.data.view.active === 'admin')
  const showTutor = adminView && session.data?.capabilities.organisationType === 'centre'

  const go = (patch: { month?: string; day?: string | null }) => {
    const next = withSearchParams(search, { month: patch.month ?? null, day: patch.day ?? null })
    router.replace(next ? `${pathname}?${next}` : pathname, { scroll: false })
  }

  const calendar = useQuery({
    queryKey: lessonQueryKeys.calendar(accountId, from, to, selected),
    queryFn: () => fetchCalendar({ from, to, day: selected }),
    enabled: session.isSuccess,
    placeholderData: (previous) => previous,
  })

  if (session.isPending) return <CalendarSkeleton />

  const state: CalendarState = calendar.isError && !calendar.data
    ? { kind: 'error' }
    : calendar.data
      ? { kind: 'ready', data: calendar.data, refreshFailed: calendar.isError }
      : { kind: 'loading' }

  return (
    <>
      <CalendarView
        state={state}
        month={month}
        selected={selected}
        today={today}
        zone={calendar.data?.timezone ?? zone}
        online={online}
        showTutor={showTutor}
        onMonthChange={(delta) => {
          const next = addMonths(month, delta)
          go({ month: next, day: `${next}-01` })
        }}
        onSelect={(date) => go({ month: monthOf(date), day: date })}
        onToday={() => go({ month: monthOf(today), day: today })}
        onNew={(date) => {
          if (date) setSlot({ date, start: date === today ? nextWholeHour(new Date(), zone).time : '09:00' })
          else setSlot(null)
          setWizardOpen(true)
        }}
        onRetry={() => void calendar.refetch()}
      />
      <NewLessonWizardContainer
        open={wizardOpen}
        slot={slot ?? undefined}
        onClose={() => setWizardOpen(false)}
        onCreated={(result) => {
          setWizardOpen(false)
          if (result.first_lesson_id) router.push(`/dashboard/lessons/${result.first_lesson_id}`)
        }}
      />
    </>
  )
}
