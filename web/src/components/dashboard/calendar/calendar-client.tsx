'use client'

import { useEffect, useMemo, useState, useSyncExternalStore } from 'react'
import { usePathname, useRouter, useSearchParams } from 'next/navigation'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { useActiveAccountId } from '@/lib/account-preference'
import { useDashboardSession } from '@/lib/dashboard-session'
import {
  fetchCalendar, fetchLesson, fetchLessonOptions, lessonPersonName, lessonQueryKeys, rescheduleLesson, restoreLessons, type CalendarLesson,
} from '@/lib/lessons-api'
import {
  instantFromWall, isValidZone, nextWholeHour, viewerZone, wallAfter, wallLocal,
} from '@/lib/lessons-format'
import { useOnline } from '@/lib/offline/use-online'
import { toast } from '@/lib/toast'
import { withSearchParams } from '@/lib/use-url-state'
import { CancelLessonDialog, movedToastText, RescheduleDialog, skippedText } from '@/components/dashboard/lessons/lesson-dialogs'
import { NewLessonWizardContainer } from '@/components/dashboard/lessons/new-lesson-wizard-container'
import { CalendarSkeleton, CalendarView, type CalendarState } from './calendar-view'
import {
  AGENDA_STEP_DAYS, allowedViews, canMoveLesson, filterParams, isDateKey, isMonthKey, monthOf, pickView, rangeFor, readCalendarFilters,
  readRememberedView, rememberView, shiftAnchor, targetWall, todayKey, type CalendarFilters, type CalendarViewId, type MoveTarget, type Tier,
} from './calendar-model'

const TABLET_QUERY = '(min-width: 768px)'
const DESKTOP_QUERY = '(min-width: 1024px)'

function currentTier(): Tier {
  if (typeof window === 'undefined' || !window.matchMedia) return 'desktop'
  if (window.matchMedia(DESKTOP_QUERY).matches) return 'desktop'
  if (window.matchMedia(TABLET_QUERY).matches) return 'tablet'
  return 'phone'
}

function subscribeTier(listener: () => void) {
  if (typeof window === 'undefined' || !window.matchMedia) return () => undefined
  const queries = [window.matchMedia(TABLET_QUERY), window.matchMedia(DESKTOP_QUERY)]
  queries.forEach((query) => query.addEventListener?.('change', listener))
  return () => queries.forEach((query) => query.removeEventListener?.('change', listener))
}

type Acting =
  | { kind: 'reschedule'; id: string; initial?: { start: string; end: string } }
  | { kind: 'cancel'; id: string }

function subscribeHydrated() {
  return () => undefined
}

/**
 * The Calendar page (CAL-01). The view, date, filters and time zone stay in
 * the URL (?view=week&day=2026-11-27&course=...), so Back and shared links
 * keep them. The view used last is remembered for each person.
 */
export function CalendarClient() {
  const router = useRouter()
  const pathname = usePathname()
  const searchParams = useSearchParams()
  const queryClient = useQueryClient()
  const accountId = useActiveAccountId()
  const session = useDashboardSession()
  const online = useOnline()
  const hydrated = useSyncExternalStore(subscribeHydrated, () => true, () => false)
  const tier = useSyncExternalStore(subscribeTier, currentTier, () => 'desktop' as Tier)
  const search = searchParams.toString()
  const userId = session.data?.user?.id ?? ''
  const isAdmin = Boolean(session.data?.capabilities.isAdmin && session.data.view.active === 'admin')
  const showTutor = isAdmin && session.data?.capabilities.organisationType === 'centre'

  const tzParam = searchParams.get('tz')
  const zone = tzParam && isValidZone(tzParam) ? tzParam : viewerZone() || 'UTC'
  const today = todayKey(zone)
  const dayParam = searchParams.get('day')
  const monthParam = searchParams.get('month')
  const selected = isDateKey(dayParam) ? dayParam : isMonthKey(monthParam) ? `${monthParam}-01` : today
  const month = isMonthKey(monthParam) ? monthParam : monthOf(selected)
  const remembered = userId ? readRememberedView(userId) : null
  const view = pickView(tier, searchParams.get('view'), remembered)
  const filters = useMemo(() => readCalendarFilters(new URLSearchParams(search)), [search])
  const [agendaDays, setAgendaDays] = useState(AGENDA_STEP_DAYS)
  const { from, to } = rangeFor(view, { month, selected, agendaDays })

  const [slot, setSlot] = useState<{ date: string; start: string } | null>(null)
  const [wizardOpen, setWizardOpen] = useState(false)
  const [acting, setActing] = useState<Acting | null>(null)
  const [now, setNow] = useState(() => new Date())
  useEffect(() => {
    const timer = window.setInterval(() => setNow(new Date()), 60_000)
    return () => window.clearInterval(timer)
  }, [])
  const nowLocal = wallLocal(now, zone)

  const go = (patch: Record<string, string | null | undefined>) => {
    const next = withSearchParams(search, patch)
    router.replace(next ? `${pathname}?${next}` : pathname, { scroll: false })
  }
  const goDate = (date: string, extra: Record<string, string | null> = {}) => go({ month: monthOf(date), day: date, ...extra })

  const filterKey = JSON.stringify([filters, tzParam ?? ''])
  const calendar = useQuery({
    queryKey: lessonQueryKeys.calendar(accountId, from, to, selected, filterKey),
    queryFn: () => fetchCalendar({
      from, to, day: selected,
      ...(tzParam && isValidZone(tzParam) ? { tz: tzParam } : {}),
      ...(filters.course_id ? { course_id: filters.course_id } : {}),
      ...(filters.tutor_id ? { tutor_id: filters.tutor_id } : {}),
      ...(filters.student_id ? { student_id: filters.student_id } : {}),
    }),
    enabled: session.isSuccess,
    placeholderData: (previous) => previous,
  })

  // Courses, students and tutors for the Filter menu.
  const options = useQuery({ queryKey: lessonQueryKeys.options(accountId), queryFn: () => fetchLessonOptions(), enabled: session.isSuccess })
  const choices = useMemo(() => {
    const courses = options.data?.courses ?? []
    const people = (pick: 'students' | 'tutors') => {
      const seen = new Map<string, string>()
      for (const course of courses) {
        for (const person of course[pick]) {
          if (pick === 'students' && (person as { state?: string }).state !== 'enrolled') continue
          seen.set(person.id, lessonPersonName(person))
        }
      }
      return [...seen.entries()].map(([id, name]) => ({ id, name })).sort((a, b) => a.name.localeCompare(b.name))
    }
    return {
      courses: courses.map((course) => ({ id: course.id, name: course.name })).sort((a, b) => a.name.localeCompare(b.name)),
      students: people('students'),
      tutors: people('tutors'),
    }
  }, [options.data])

  const detail = useQuery({
    queryKey: lessonQueryKeys.detail(accountId, acting?.id ?? ''),
    queryFn: async () => {
      try {
        return await fetchLesson(acting?.id ?? '')
      } catch (error) {
        toast.info("We couldn't open that lesson. Try again.")
        setActing(null)
        throw error
      }
    },
    enabled: session.isSuccess && Boolean(acting),
  })

  if (session.isPending) return <CalendarSkeleton />

  const state: CalendarState = calendar.isError && !calendar.data
    ? { kind: 'error' }
    : calendar.data
      ? { kind: 'ready', data: calendar.data, refreshFailed: calendar.isError, fetching: calendar.isFetching && calendar.isPlaceholderData }
      : { kind: 'loading' }

  const refresh = () => {
    void queryClient.invalidateQueries({ queryKey: lessonQueryKeys.all(accountId), predicate: (query) => query.queryKey[2] !== 'options' })
    void queryClient.invalidateQueries({ queryKey: ['dashboard-summary'] })
  }

  const changeView = (next: CalendarViewId) => {
    if (userId) rememberView(userId, next)
    go({ view: next })
  }

  const setFilters = (next: CalendarFilters) => go(filterParams(next))

  const canMove = (lesson: CalendarLesson) => canMoveLesson(lesson, { id: userId, isAdmin })

  /** A lesson dropped (or moved by keyboard) on a new time: open Reschedule with that time filled in. */
  const onMove = (lesson: CalendarLesson, target: MoveTarget) => {
    const start = wallLocal(instantFromWall(targetWall(target), zone), lesson.timezone)
    setActing({ kind: 'reschedule', id: lesson.id, initial: { start, end: wallAfter(start, lesson.duration_minutes, lesson.timezone) } })
  }

  const detailLesson = acting && detail.data && detail.data.id === acting.id ? detail.data : null

  async function undoCancel(ids: string[]) {
    try {
      await restoreLessons(ids)
      toast.success('Lesson restored')
    } catch (error) {
      toast.info(error instanceof Error ? error.message : "We couldn't undo the cancel. Try again.")
    }
    refresh()
  }

  if (!hydrated) return <CalendarSkeleton />

  return (
    <>
      <CalendarView
        state={state}
        view={view}
        views={allowedViews(tier)}
        month={month}
        selected={selected}
        today={today}
        zone={calendar.data?.timezone ?? zone}
        nowLocal={nowLocal}
        online={online}
        showTutor={showTutor}
        filters={filters}
        choices={choices}
        choicesLoading={options.isPending}
        agendaDays={agendaDays}
        canMove={canMove}
        onViewChange={changeView}
        onNavigate={(delta) => goDate(shiftAnchor(view, selected, delta))}
        onSelect={(date) => goDate(date)}
        onToday={() => goDate(today)}
        onOpenDay={(date) => goDate(date, { view: 'day' })}
        onNew={(date, time) => {
          if (date) setSlot({ date, start: time ?? (date === today ? nextWholeHour(new Date(), zone).time : '09:00') })
          else setSlot(null)
          setWizardOpen(true)
        }}
        onRetry={() => void calendar.refetch()}
        onFiltersChange={setFilters}
        onZoneChange={(next) => go({ tz: next === viewerZone() ? null : next })}
        onShowMore={() => setAgendaDays((days) => days + AGENDA_STEP_DAYS)}
        onMove={onMove}
        onReschedule={(lesson) => setActing({ kind: 'reschedule', id: lesson.id })}
        onCancel={(lesson) => setActing({ kind: 'cancel', id: lesson.id })}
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
      {detailLesson && acting?.kind === 'reschedule' ? (
        <RescheduleDialog
          open
          lesson={detailLesson}
          viewerId={userId}
          initial={acting.initial}
          onClose={() => setActing(null)}
          onMoved={(next, scope, skipped) => {
            const before = { local: wallLocal(detailLesson.scheduled_at, detailLesson.timezone), minutes: detailLesson.duration_minutes }
            refresh()
            if (scope === 'this') {
              toast.undo({
                text: movedToastText(next, scope),
                onUndo: () => {
                  rescheduleLesson(detailLesson.id, { starts_at_local: before.local, duration_minutes: before.minutes, scope: 'this' })
                    .then(() => { refresh(); toast.success('Lesson moved back') })
                    .catch(() => toast.info("We couldn't undo that. The lesson stays at its new time."))
                },
              })
            } else toast.success(movedToastText(next, scope, skipped))
          }}
        />
      ) : null}
      {detailLesson && acting?.kind === 'cancel' ? (
        <CancelLessonDialog
          open
          lesson={detailLesson}
          onClose={() => setActing(null)}
          onCancelled={(result, scope) => {
            refresh()
            if (detailLesson.status === 'not_held') { toast.success('Lesson marked as cancelled.'); return }
            toast.undo({
              text: (scope === 'following' || result.lesson_ids.length > 1 ? `${result.lesson_ids.length} lessons cancelled.` : 'Lesson cancelled.') + skippedText(result.skipped ?? 0),
              onUndo: () => void undoCancel(result.lesson_ids),
            })
          }}
        />
      ) : null}
    </>
  )
}
