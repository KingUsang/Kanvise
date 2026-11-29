'use client'

import Link from 'next/link'
import { ChevronLeft, ChevronRight, Plus } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { CourseSwatch, courseColorOf } from '@/components/ui/course-swatch'
import { PageHeader } from '@/components/ui/page-header'
import { Skeleton, SkeletonGroup } from '@/components/ui/skeleton'
import { StatusChip } from '@/components/ui/status-chip'
import { ErrorState, StaleDataNotice } from '@/components/dashboard/async-states'
import { lessonPersonName, type CalendarData, type CalendarLesson } from '@/lib/lessons-api'
import { chipStatus, DAY_LABELS, lessonClockText, statusWord, zoneAbbreviation, zoneLabel } from '@/lib/lessons-format'
import { dayNumber, dayTitle, monthGrid, monthOf, monthTitle } from './calendar-model'

export type CalendarState =
  | { kind: 'loading' }
  | { kind: 'error' }
  | { kind: 'ready'; data: CalendarData; refreshFailed?: boolean }

const OFFLINE_REASON = "You're offline. You can schedule a lesson when you're back online."

export function CalendarSkeleton() {
  return (
    <SkeletonGroup label="Loading the calendar" className="space-y-4">
      <Skeleton className="h-8 w-40 max-w-full" />
      <Skeleton className="h-11 w-full" />
      <Skeleton className="h-80 w-full rounded-dashboard-panel" />
      <Skeleton className="h-32 w-full rounded-dashboard-panel" />
    </SkeletonGroup>
  )
}

function lessonsLabel(count: number) {
  return `${count} ${count === 1 ? 'lesson' : 'lessons'}`
}

function DayCell({ date, month, today, selected, lessons, count, onSelect }: {
  date: string
  month: string
  today: string
  selected: boolean
  lessons: CalendarLesson[]
  count: number
  onSelect: (date: string) => void
}) {
  const isToday = date === today
  const outside = monthOf(date) !== month
  const label = `${dayTitle(date)}${isToday ? ', today' : ''}, ${lessonsLabel(count)}`
  return (
    <button
      type="button"
      aria-label={label}
      aria-pressed={selected}
      aria-current={isToday ? 'date' : undefined}
      onClick={() => onSelect(date)}
      className={`flex min-h-11 flex-col items-stretch gap-1 border-b border-r border-dashboard-outline p-1 text-left focus-visible:outline-2 focus-visible:outline-dashboard-focus sm:min-h-28 sm:p-2 ${selected ? 'bg-dashboard-surface-hover' : outside ? 'bg-dashboard-surface-subtle hover:bg-dashboard-surface-hover' : 'bg-dashboard-surface hover:bg-dashboard-surface-subtle'}`}
    >
      <span aria-hidden="true" className={`inline-flex size-6 items-center justify-center self-start rounded-full text-dashboard-small font-semibold ${isToday ? 'border-2 border-dashboard-location text-dashboard-foreground' : outside ? 'text-dashboard-muted' : 'text-dashboard-foreground'}`}>
        {dayNumber(date)}
      </span>
      <span aria-hidden="true" className={`size-1.5 self-center rounded-full sm:hidden ${count ? 'bg-dashboard-outline-strong' : ''}`} />
      <span aria-hidden="true" className="hidden min-w-0 flex-col gap-0.5 sm:flex">
        {lessons.slice(0, 2).map((lesson) => (
          <span key={lesson.id} className={`flex min-w-0 items-center gap-1 text-dashboard-secondary text-dashboard-foreground ${lesson.status === 'cancelled' ? 'line-through' : ''}`}>
            {lesson.course ? <CourseSwatch color={courseColorOf({ id: lesson.course.id, colour: lesson.course.colour })} size="sm" /> : null}
            <span className="truncate">{lessonClockText(lesson.scheduled_at, lesson.timezone, lesson.timezone)} {lesson.title}</span>
          </span>
        ))}
        {count > 2 ? <span className="text-dashboard-secondary text-dashboard-muted">+{count - 2} more</span> : null}
      </span>
    </button>
  )
}

function DayLesson({ lesson, showTutor }: { lesson: CalendarLesson; showTutor: boolean }) {
  const names = lesson.students.items.map(lessonPersonName)
  const extra = lesson.students.count - names.length
  const students = lesson.students.count === 0 ? 'No students' : `${names.join(', ')}${extra > 0 ? ` and ${extra} more` : ''}`
  return (
    <li>
      <Link
        href={`/dashboard/lessons/${lesson.id}`}
        className="grid min-h-11 grid-cols-[minmax(0,1fr)] items-start gap-x-4 gap-y-2 py-3 focus-visible:outline-2 focus-visible:outline-dashboard-focus sm:grid-cols-[9rem_minmax(0,1fr)_auto] sm:items-center"
      >
        <span className="text-dashboard-small font-semibold text-dashboard-foreground">{lessonClockText(lesson.scheduled_at, lesson.timezone)}</span>
        <span className="flex min-w-0 items-center gap-3">
          {lesson.course ? <CourseSwatch color={courseColorOf({ id: lesson.course.id, colour: lesson.course.colour })} size="lg" /> : null}
          <span className="min-w-0">
            <span className={`block truncate font-semibold text-dashboard-foreground ${lesson.status === 'cancelled' ? 'line-through' : ''}`}>{lesson.title}</span>
            <span className="block truncate text-dashboard-small text-dashboard-muted">
              {[lesson.course?.name ?? 'No course', students, showTutor && lesson.tutor ? `with ${lessonPersonName(lesson.tutor)}` : null].filter(Boolean).join(' · ')}
            </span>
          </span>
        </span>
        <span><StatusChip status={chipStatus(lesson)} label={statusWord(lesson)} /></span>
      </Link>
    </li>
  )
}

/**
 * The calendar (05 CAL-01), the Bobbin way: a month grid, and under it the
 * lessons of the day that is selected, with a link to all lessons. Week, Day
 * and the phone Agenda views are not built (see REVIEW.md).
 */
export function CalendarView({ state, month, selected, today, zone, online, showTutor, onMonthChange, onSelect, onToday, onNew, onRetry }: {
  state: CalendarState
  month: string
  selected: string
  today: string
  zone: string
  online: boolean
  showTutor: boolean
  onMonthChange: (delta: number) => void
  onSelect: (date: string) => void
  onToday: () => void
  /** `date` is the day to fill in; none for the header button. */
  onNew: (date?: string) => void
  onRetry: () => void
}) {
  const weeks = monthGrid(month)
  const ready = state.kind === 'ready' ? state.data : null
  const byDay = new Map<string, CalendarLesson[]>()
  for (const lesson of ready?.lessons ?? []) {
    if (lesson.status === 'cancelled') continue
    byDay.set(lesson.day, [...(byDay.get(lesson.day) ?? []), lesson])
  }
  const dayLessons = ready?.selectedDay?.date === selected ? ready.selectedDay.lessons : null
  const monthEmpty = ready ? !ready.lessons.some((lesson) => monthOf(lesson.day) === month && lesson.status !== 'cancelled') : false
  const todayInView = today === selected && monthOf(today) === month
  const newButton = (
    <Button variant="primary" disabledReason={online ? undefined : OFFLINE_REASON} onClick={() => onNew()}><Plus aria-hidden="true" className="size-4" />New lesson</Button>
  )
  return (
    <div className="space-y-4">
      <PageHeader title="Calendar" description="View and plan lessons." primaryAction={newButton} />
      <div className="flex flex-wrap items-center gap-2">
        <button type="button" aria-label="Previous month" onClick={() => onMonthChange(-1)} className="inline-flex size-11 items-center justify-center rounded-dashboard-control text-dashboard-muted hover:bg-dashboard-surface-subtle focus-visible:outline-2 focus-visible:outline-dashboard-focus">
          <ChevronLeft aria-hidden="true" className="size-5" />
        </button>
        <button type="button" onClick={onToday} aria-disabled={todayInView} className={`inline-flex min-h-11 items-center rounded-dashboard-control border border-dashboard-outline px-3 text-dashboard-small font-semibold focus-visible:outline-2 focus-visible:outline-dashboard-focus ${todayInView ? 'bg-dashboard-surface-subtle text-dashboard-muted' : 'text-dashboard-foreground hover:bg-dashboard-surface-subtle'}`}>Today</button>
        <button type="button" aria-label="Next month" onClick={() => onMonthChange(1)} className="inline-flex size-11 items-center justify-center rounded-dashboard-control text-dashboard-muted hover:bg-dashboard-surface-subtle focus-visible:outline-2 focus-visible:outline-dashboard-focus">
          <ChevronRight aria-hidden="true" className="size-5" />
        </button>
        <h2 aria-live="polite" className="text-lg font-semibold text-dashboard-foreground">{monthTitle(month)}</h2>
      </div>
      <p className="text-dashboard-secondary text-dashboard-muted">Times in {zoneLabel(zone)}{zoneAbbreviation(zone) ? ` (${zoneAbbreviation(zone)})` : ''}.</p>

      {state.kind === 'error' ? (
        <ErrorState message="We couldn't load your lessons." onRetry={onRetry} />
      ) : (
        <>
          {state.kind === 'ready' && state.refreshFailed ? <StaleDataNotice message="We couldn't refresh the calendar. You're seeing what was loaded before." onRetry={onRetry} /> : null}
          <div aria-busy={state.kind === 'loading'} className={state.kind === 'loading' ? 'opacity-60' : undefined}>
            <div className="grid grid-cols-7 border-l border-t border-dashboard-outline" role="group" aria-label={`Days of ${monthTitle(month)}`}>
              {DAY_LABELS.map((label) => (
                <span key={label} className="border-b border-r border-dashboard-outline bg-dashboard-surface-subtle py-1 text-center text-dashboard-secondary font-semibold uppercase text-dashboard-muted">{label}</span>
              ))}
              {weeks.flat().map((date) => (
                <DayCell
                  key={date}
                  date={date}
                  month={month}
                  today={today}
                  selected={date === selected}
                  lessons={byDay.get(date) ?? []}
                  count={ready?.days[date] ?? 0}
                  onSelect={onSelect}
                />
              ))}
            </div>
            {state.kind === 'loading' ? <p role="status" className="mt-2 text-center text-dashboard-small text-dashboard-muted">Loading lessons…</p> : null}
            {monthEmpty ? <p className="mt-2 text-center text-dashboard-small text-dashboard-muted">No lessons in {monthTitle(month)}.</p> : null}
          </div>
        </>
      )}

      <section aria-labelledby="calendar-day" className="rounded-dashboard-panel border border-dashboard-outline bg-dashboard-surface p-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 id="calendar-day" className="font-semibold text-dashboard-foreground">{dayTitle(selected)}{selected === today ? ' (today)' : ''}</h2>
          <Link href="/dashboard/lessons" className="inline-flex min-h-11 items-center text-dashboard-small font-semibold text-dashboard-primary hover:underline focus-visible:outline-2 focus-visible:outline-dashboard-focus">All lessons ›</Link>
        </div>
        {state.kind === 'loading' || (state.kind === 'ready' && !dayLessons) ? (
          <Skeleton className="mt-2 h-16 w-full" />
        ) : state.kind === 'error' ? (
          <p className="mt-2 text-dashboard-small text-dashboard-muted">The lessons for this day are not shown because the calendar did not load.</p>
        ) : dayLessons && dayLessons.length ? (
          <ul className="mt-1 divide-y divide-dashboard-outline">
            {dayLessons.map((lesson) => <DayLesson key={lesson.id} lesson={lesson} showTutor={showTutor} />)}
          </ul>
        ) : (
          <div className="mt-2">
            <p className="font-semibold text-dashboard-foreground">No lessons on this day.</p>
            <div className="mt-3">
              <Button variant="secondary" disabledReason={online ? undefined : OFFLINE_REASON} onClick={() => onNew(selected)}>Schedule a lesson on this day</Button>
            </div>
          </div>
        )}
      </section>
    </div>
  )
}
