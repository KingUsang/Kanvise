'use client'

import { useMemo, useState } from 'react'
import Link from 'next/link'
import { Calendar as CalendarIcon, CalendarDays, CalendarRange, ChevronLeft, ChevronRight, List, Plus } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { CourseSwatch, courseColorOf } from '@/components/ui/course-swatch'
import { ModalDialog } from '@/components/ui/dialog'
import { Fab } from '@/components/ui/fab'
import { ActiveFilterChips } from '@/components/ui/filter-sheet'
import { PageHeader } from '@/components/ui/page-header'
import { Skeleton, SkeletonGroup } from '@/components/ui/skeleton'
import { StatusChip } from '@/components/ui/status-chip'
import { ErrorState, StaleDataNotice } from '@/components/dashboard/async-states'
import { TimezonePicker } from '@/components/dashboard/settings/timezone-picker'
import { lessonPersonName, type CalendarData, type CalendarLesson } from '@/lib/lessons-api'
import { chipStatus, lessonClockText, statusWord, zoneAbbreviation, zoneLabel } from '@/lib/lessons-format'
import { AgendaList, MonthGrid, MoveHelp, TimeGrid } from './calendar-grids'
import { CalendarFilterMenu, type FilterChoices } from './calendar-filter-menu'
import { CalendarPopover } from './calendar-popover'
import {
  AGENDA_MAX_DAYS, AGENDA_STEP_DAYS, activeFilterCount, dayTitle, emptyCalendarFilters, monthOf, monthTitle, rangeTitle, showsLesson, shownStatuses,
  STATUS_OPTIONS, VIEW_LABELS, weekDays, DEFAULT_STATUSES, type CalendarFilters, type CalendarViewId, type MoveTarget,
} from './calendar-model'
import { useLessonMove } from './use-lesson-move'

export type CalendarState =
  | { kind: 'loading' }
  | { kind: 'error' }
  /** `fetching` is true while the next range loads and the last one is still shown, faded. */
  | { kind: 'ready'; data: CalendarData; refreshFailed?: boolean; fetching?: boolean }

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

const VIEW_ICONS: Record<CalendarViewId, typeof List> = { agenda: List, day: CalendarIcon, week: CalendarRange, month: CalendarDays }
const UNIT: Record<CalendarViewId, string> = { month: 'month', week: 'week', day: 'day', agenda: 'two weeks' }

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
        <span className="text-dashboard-small font-medium text-dashboard-foreground">{lessonClockText(lesson.scheduled_at, lesson.timezone)}</span>
        <span className="flex min-w-0 items-center gap-3">
          {lesson.course ? <CourseSwatch color={courseColorOf({ id: lesson.course.id, colour: lesson.course.colour })} size="lg" /> : null}
          <span className="min-w-0">
            <span className={`block truncate font-medium text-dashboard-foreground ${lesson.status === 'cancelled' ? 'line-through' : ''}`}>{lesson.title}</span>
            <span className="block truncate text-dashboard-small text-dashboard-muted">
              {[lesson.course?.kind === 'lesson_only' ? 'One lesson' : (lesson.course?.name ?? 'No course'), students, showTutor && lesson.tutor ? `with ${lessonPersonName(lesson.tutor)}` : null].filter(Boolean).join(' · ')}
            </span>
          </span>
        </span>
        <span><StatusChip status={chipStatus(lesson)} label={statusWord(lesson)} /></span>
      </Link>
    </li>
  )
}

export type CalendarViewProps = {
  state: CalendarState
  view: CalendarViewId
  views: CalendarViewId[]
  month: string
  selected: string
  today: string
  zone: string
  /** The calendar's wall clock now, `YYYY-MM-DDTHH:mm`. */
  nowLocal: string
  online: boolean
  showTutor: boolean
  filters?: CalendarFilters
  choices?: FilterChoices
  choicesLoading?: boolean
  agendaDays?: number
  /** Whether this person can move or cancel this lesson (tutors only their own). */
  canMove?: (lesson: CalendarLesson) => boolean
  onViewChange: (view: CalendarViewId) => void
  onNavigate: (delta: number) => void
  onSelect: (date: string) => void
  onToday: () => void
  /** Day number or "+N more": show that day in Day view. */
  onOpenDay: (date: string) => void
  /** `date` and `time` are the slot pressed; none for the header button. */
  onNew: (date?: string, time?: string) => void
  onRetry: () => void
  onFiltersChange?: (filters: CalendarFilters) => void
  onZoneChange?: (zone: string) => void
  onShowMore?: () => void
  /** A lesson was dropped, or Enter pressed in a keyboard move, on a new time. */
  onMove?: (lesson: CalendarLesson, target: MoveTarget) => void
  onReschedule?: (lesson: CalendarLesson) => void
  onCancel?: (lesson: CalendarLesson) => void
  /** Design previews and tests: start with the popover or the Filter menu open. */
  preview?: { popoverLessonId?: string; filter?: boolean | 'course' }
}

/**
 * The calendar (05 CAL-01 to CAL-09): Month, Week and Day on larger screens,
 * Agenda and Day on phones, one Filter menu, a popover on every lesson, and
 * moving by drag or keyboard. A selected day in Month keeps the Bobbin way:
 * that day's lessons and a link to all lessons.
 */
export function CalendarView(props: CalendarViewProps) {
  const {
    state, view, views, month, selected, today, zone, nowLocal, online, showTutor, onViewChange, onNavigate, onSelect, onToday, onOpenDay, onNew, onRetry,
    filters = emptyCalendarFilters, choices = { courses: [], students: [], tutors: [] }, choicesLoading = false, agendaDays = AGENDA_STEP_DAYS,
    canMove = () => false, onFiltersChange = () => undefined, onZoneChange = () => undefined, onShowMore = () => undefined, onMove = () => undefined,
    onReschedule = () => undefined, onCancel = () => undefined, preview,
  } = props
  const [opened, setOpened] = useState<CalendarLesson | null>(() => (preview?.popoverLessonId && state.kind === 'ready' ? state.data.lessons.find((lesson) => lesson.id === preview.popoverLessonId) ?? null : null))
  const [zoneOpen, setZoneOpen] = useState(false)
  const ready = state.kind === 'ready' ? state.data : null
  const loading = state.kind === 'loading' || (state.kind === 'ready' && Boolean(state.fetching))
  const lessons = useMemo(() => (ready?.lessons ?? []).filter((lesson) => showsLesson(lesson, filters)), [ready, filters])
  const filtersOn = activeFilterCount(filters) > 0
  const mover = useLessonMove({ view, zone, enabled: online && state.kind === 'ready', onCommit: onMove })
  const days = view === 'week' ? weekDays(selected) : [selected]
  const inRange = view === 'week' ? days.includes(today) : today === selected
  const todayInView = view === 'month' ? today === selected && monthOf(today) === month : view === 'agenda' ? false : inRange
  const dayLessons = ready?.selectedDay?.date === selected ? ready.selectedDay.lessons.filter((lesson) => showsLesson(lesson, filters)) : null
  const visibleInView = view === 'month'
    ? lessons.filter((lesson) => monthOf(lesson.day) === month)
    : view === 'week' ? lessons.filter((lesson) => days.includes(lesson.day))
      : view === 'day' ? lessons.filter((lesson) => lesson.day === selected) : lessons
  const empty = ready ? visibleInView.length === 0 : false
  const noMatch = empty && filtersOn
  const title = rangeTitle(view, selected, agendaDays)
  const shared = { zone, today, nowLocal, lessons, showTutor, mover, canMove: (lesson: CalendarLesson) => online && canMove(lesson), onOpen: setOpened }
  const clear = () => onFiltersChange(emptyCalendarFilters)
  const openedMovable = opened ? canMove(opened) : false

  const chips = [
    ...(filters.course_id ? [{ key: 'course_id', label: `Course: ${choices.courses.find((choice) => choice.id === filters.course_id)?.name ?? 'Selected'}` }] : []),
    ...(filters.student_id ? [{ key: 'student_id', label: `Student: ${choices.students.find((choice) => choice.id === filters.student_id)?.name ?? 'Selected'}` }] : []),
    ...(filters.tutor_id && showTutor ? [{ key: 'tutor_id', label: `Tutor: ${choices.tutors.find((choice) => choice.id === filters.tutor_id)?.name ?? 'Selected'}` }] : []),
    ...(filters.statuses && (filters.statuses.length !== DEFAULT_STATUSES.length || filters.statuses.some((key) => !DEFAULT_STATUSES.includes(key)))
      ? [{ key: 'statuses', label: `Status: ${shownStatuses(filters).map((key) => STATUS_OPTIONS.find((option) => option.key === key)?.label).join(', ')}` }] : []),
  ]

  const newButton = (
    <Button variant="primary" disabledReason={online ? undefined : OFFLINE_REASON} onClick={() => onNew()}><Plus aria-hidden="true" className="size-4" />New lesson</Button>
  )
  const iconButton = 'inline-flex size-11 items-center justify-center rounded-dashboard-control text-dashboard-muted hover:bg-dashboard-surface-subtle focus-visible:outline-2 focus-visible:outline-dashboard-focus'

  return (
    <div className="space-y-4">
      <PageHeader title="Calendar" description="View and plan lessons." primaryAction={newButton} phonePrimary={online && view !== 'agenda' ? 'fab' : 'full-width'} />
      {online && view !== 'agenda' ? <Fab label="New lesson" onClick={() => onNew()} /> : null}
      <div className="flex flex-wrap items-center gap-2">
        <button type="button" aria-label={`Previous ${UNIT[view]}`} onClick={() => onNavigate(-1)} className={iconButton}>
          <ChevronLeft aria-hidden="true" className="size-5" />
        </button>
        <button type="button" onClick={onToday} aria-disabled={todayInView} className={`inline-flex min-h-11 items-center rounded-dashboard-control border border-dashboard-outline px-3 text-dashboard-small font-medium focus-visible:outline-2 focus-visible:outline-dashboard-focus ${todayInView ? 'bg-dashboard-surface-subtle text-dashboard-muted' : 'text-dashboard-foreground hover:bg-dashboard-surface-subtle'}`}>Today</button>
        <button type="button" aria-label={`Next ${UNIT[view]}`} onClick={() => onNavigate(1)} className={iconButton}>
          <ChevronRight aria-hidden="true" className="size-5" />
        </button>
        <h2 aria-live="polite" className="min-w-0 text-lg font-medium text-dashboard-foreground">{title}</h2>
        <div className="ml-auto flex items-center gap-2">
          <CalendarFilterMenu filters={filters} choices={choices} showTutor={showTutor} choicesLoading={choicesLoading} onChange={onFiltersChange} defaultOpen={Boolean(preview?.filter)} defaultFacet={preview?.filter === 'course' ? 'course' : null} />
          <div role="group" aria-label="Calendar view" className="inline-flex overflow-hidden rounded-dashboard-control border border-dashboard-outline">
            {views.map((id) => {
              const Icon = VIEW_ICONS[id]
              return (
                <button
                  key={id}
                  type="button"
                  aria-pressed={view === id}
                  onClick={() => onViewChange(id)}
                  className={`inline-flex min-h-11 items-center gap-1.5 px-3 text-dashboard-small font-medium focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-dashboard-focus ${view === id ? 'bg-dashboard-surface-hover text-dashboard-foreground' : 'bg-dashboard-surface text-dashboard-muted hover:bg-dashboard-surface-subtle'}`}
                >
                  <Icon aria-hidden="true" className="size-4" />
                  {VIEW_LABELS[id]}
                </button>
              )
            })}
          </div>
        </div>
      </div>
      <p className="text-dashboard-secondary text-dashboard-muted">
        Times in {zoneLabel(zone)}{zoneAbbreviation(zone) ? ` (${zoneAbbreviation(zone)})` : ''}.{' '}
        <button type="button" onClick={() => setZoneOpen(true)} className="inline-flex min-h-11 items-center font-medium text-dashboard-primary hover:underline focus-visible:outline-2 focus-visible:outline-dashboard-focus">Change</button>
      </p>
      <ActiveFilterChips
        filters={chips}
        onRemove={(key) => onFiltersChange(key === 'statuses' ? { ...filters, statuses: null } : { ...filters, [key]: '' })}
        onClearAll={clear}
      />
      <MoveHelp />
      <div aria-live="polite" className="sr-only">{mover.announcement}</div>

      {state.kind === 'error' ? (
        <ErrorState message="We couldn't load your lessons." onRetry={onRetry} />
      ) : (
        <>
          {state.kind === 'ready' && state.refreshFailed ? <StaleDataNotice message="We couldn't refresh the calendar. You're seeing what was loaded before." onRetry={onRetry} /> : null}
          <div aria-busy={loading}>
            {view === 'month' ? (
              <MonthGrid {...shared} month={month} selected={selected} onSelect={onSelect} onOpenDay={onOpenDay} loading={loading} />
            ) : view === 'agenda' ? (
              <AgendaList
                lessons={lessons}
                today={today}
                zone={zone}
                showTutor={showTutor}
                onOpen={setOpened}
                from={selected}
                loading={loading}
                canShowMore={agendaDays < AGENDA_MAX_DAYS}
                onShowMore={onShowMore}
                onNew={() => onNew()}
                online={online}
                filtered={filtersOn}
                onClearFilters={clear}
              />
            ) : (
              <TimeGrid {...shared} days={days} view={view} selected={selected} onOpenDay={onOpenDay} onNewAt={(date, time) => { if (online) onNew(date, time) }} loading={loading} empty={empty} />
            )}
            {view === 'month' && loading ? <p role="status" className="mt-2 text-center text-dashboard-small text-dashboard-muted">Loading lessons…</p> : null}
            {view === 'month' && empty && !loading ? (
              <p className="mt-2 text-center text-dashboard-small text-dashboard-muted">{noMatch ? 'No lessons match these filters.' : `No lessons in ${monthTitle(month)}.`}</p>
            ) : null}
            {view !== 'agenda' && noMatch && !loading ? (
              <div className="mt-2 text-center">
                {view !== 'month' ? <p className="text-dashboard-small font-medium text-dashboard-foreground">No lessons match these filters.</p> : null}
                <Button variant="outline" onClick={clear}>Clear filters</Button>
              </div>
            ) : null}
            {view !== 'month' && view !== 'agenda' && empty && !loading && !noMatch ? (
              <div className="mt-2 text-center">
                <Button variant="outline" disabledReason={online ? undefined : OFFLINE_REASON} onClick={() => onNew(selected)}>New lesson</Button>
              </div>
            ) : null}
          </div>
        </>
      )}

      {view === 'month' ? (
        <section aria-labelledby="calendar-day" className="rounded-dashboard-panel border border-dashboard-outline bg-dashboard-surface p-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h2 id="calendar-day" className="font-medium text-dashboard-foreground">{dayTitle(selected)}{selected === today ? ' (today)' : ''}</h2>
            <Link href="/dashboard/lessons" className="inline-flex min-h-11 items-center text-dashboard-small font-medium text-dashboard-primary hover:underline focus-visible:outline-2 focus-visible:outline-dashboard-focus">All lessons ›</Link>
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
              <p className="font-medium text-dashboard-foreground">{filtersOn ? 'No lessons on this day match these filters.' : 'No lessons on this day.'}</p>
              <div className="mt-3">
                <Button variant="secondary" disabledReason={online ? undefined : OFFLINE_REASON} onClick={() => onNew(selected)}>Schedule a lesson on this day</Button>
              </div>
            </div>
          )}
        </section>
      ) : null}

      <CalendarPopover
        lesson={opened}
        zone={zone}
        showTutor={showTutor}
        canMove={openedMovable}
        canCancel={openedMovable}
        online={online}
        onClose={() => setOpened(null)}
        onReschedule={(lesson) => { setOpened(null); onReschedule(lesson) }}
        onCancel={(lesson) => { setOpened(null); onCancel(lesson) }}
      />
      <ModalDialog
        open={zoneOpen}
        onClose={() => setZoneOpen(false)}
        size="sm"
        title="Times in"
        subtitle="This changes how the calendar shows times. It does not change your profile."
        footer={<Button variant="primary" onClick={() => setZoneOpen(false)}>Done</Button>}
      >
        <div className="space-y-3">
          <TimezonePicker value={zone} onChange={(next) => { if (next) onZoneChange(next) }} label="Calendar time zone" />
          <p className="text-dashboard-small text-dashboard-muted">To change your own time zone everywhere, use <Link href="/dashboard/settings" className="font-medium text-dashboard-primary hover:underline">Settings</Link>.</p>
        </div>
      </ModalDialog>
    </div>
  )
}
