'use client'

import { useState, type ReactNode } from 'react'
import { AlertTriangle, ArrowDownUp, ChevronDown, ChevronRight, Info, Loader2, Play } from 'lucide-react'
import { Avatar } from '@/components/ui/avatar'
import { Button, LinkButton } from '@/components/ui/button'
import { CourseSwatch, courseColorFor } from '@/components/ui/course-swatch'
import { fieldControlClassName } from '@/components/ui/field'
import { ActiveFilterChips, FilterSheet } from '@/components/ui/filter-sheet'
import { PageHeader } from '@/components/ui/page-header'
import { Pagination, pageCountFor } from '@/components/ui/pagination'
import { Skeleton, SkeletonGroup } from '@/components/ui/skeleton'
import { StatusChip } from '@/components/ui/status-chip'
import { EmptyState, StaleDataNotice } from '@/components/dashboard/async-states'
import type { RecordingFilterChoices, RecordingFilters, RecordingItem, RecordingList, RecordingState } from '@/lib/recordings-api'
import { dayLabel, deletedText, lengthText, lessonWhenText, peopleLineIsProblem, peopleLineText } from '@/lib/recordings-format'

export type RecordingsListState =
  | { kind: 'loading' }
  | { kind: 'error' }
  | { kind: 'ready'; list: RecordingList; refreshFailed?: boolean }

const CONNECTION_ERROR = "Couldn't load recordings. Check your connection and try again."

/** Five skeleton rows in the table's shape, from the first paint (17 REC-07). */
export function RecordingsSkeleton() {
  return (
    <>
      <h1 className="sr-only">Recordings</h1>
      <SkeletonGroup label="Loading recordings" className="space-y-6">
        <div className="space-y-2">
          <Skeleton className="h-8 w-44 max-w-full" />
          <Skeleton className="h-5 w-72 max-w-full" />
        </div>
        <Skeleton className="h-11 w-28" />
        <div className="space-y-2">
          {[0, 1, 2, 3, 4].map((row) => <Skeleton key={row} className="h-20 w-full rounded-dashboard-panel" />)}
        </div>
      </SkeletonGroup>
    </>
  )
}

/** The Recording column, one state at a time (17 REC-01). */
export function RecordingStateView({ state, zone, onWatch }: { state: RecordingState; zone: string; onWatch: () => void }) {
  switch (state.kind) {
    case 'ready':
      return (
        <span className="flex flex-col items-start gap-1">
          <Button variant="outline" onClick={onWatch}><Play aria-hidden="true" className="size-4" />Watch</Button>
          <span className="text-dashboard-secondary text-dashboard-muted">{lengthText(state.duration_seconds)}</span>
        </span>
      )
    case 'processing':
      return (
        <span className="inline-flex min-h-11 items-center gap-2 text-dashboard-muted" title="Usually ready within 30 minutes of the lesson ending.">
          <Loader2 aria-hidden="true" className="size-4 animate-spin motion-reduce:animate-none" />
          <span>Processing…<span className="sr-only"> Usually ready within 30 minutes of the lesson ending.</span></span>
        </span>
      )
    case 'not_recorded_consent':
    case 'not_recorded_off':
    case 'not_recorded':
      return (
        <span className="inline-flex min-h-11 items-center gap-1.5 text-dashboard-muted">
          Not recorded
          <Info aria-hidden="true" className="size-4" />
        </span>
      )
    case 'failed':
      return (
        <span className="inline-flex min-h-11 items-center gap-1.5 rounded-dashboard-control bg-dashboard-danger/5 px-2 font-semibold text-dashboard-danger">
          <AlertTriangle aria-hidden="true" className="size-4" />
          Recording failed
        </span>
      )
    case 'deleted':
      return (
        <span className="block text-dashboard-muted">
          <span className="font-semibold">Deleted</span>
          <span className="block text-dashboard-secondary">{deletedText(state, zone)}</span>
        </span>
      )
    default:
      return <span className="text-dashboard-muted">-</span>
  }
}

function PeopleCell({ item }: { item: RecordingItem }) {
  return (
    <span className="flex min-w-0 items-center gap-2">
      <Avatar name={item.tutor_name ?? 'Tutor'} size="sm" />
      <span className="min-w-0">
        <span className="block truncate font-semibold text-dashboard-foreground">{item.tutor_name ?? 'Tutor'}</span>
        <span className={`block truncate text-dashboard-secondary ${peopleLineIsProblem(item.people) ? 'font-semibold text-dashboard-danger' : 'text-dashboard-muted'}`}>{peopleLineText(item.people)}</span>
      </span>
    </span>
  )
}

function LessonCell({ item, zone, expanded, onToggle, panelId }: { item: RecordingItem; zone: string; expanded: boolean; onToggle: () => void; panelId: string }) {
  const running = item.state.kind === 'running'
  return (
    <button type="button" aria-expanded={expanded} aria-controls={panelId} onClick={onToggle} className="flex min-h-11 w-full min-w-0 items-center gap-3 rounded-dashboard-control text-left focus-visible:outline-2 focus-visible:outline-dashboard-focus">
      {expanded ? <ChevronDown aria-hidden="true" className="size-5 shrink-0 text-dashboard-muted" /> : <ChevronRight aria-hidden="true" className="size-5 shrink-0 text-dashboard-muted" />}
      <CourseSwatch color={courseColorFor(item.course_id ?? item.lesson_id)} size="md" />
      <span className="min-w-0">
        <span className="block truncate font-semibold text-dashboard-foreground">{item.title}<span className="sr-only">{expanded ? ', hide who came' : ', show who came'}</span></span>
        <span className="block truncate text-dashboard-secondary font-normal text-dashboard-muted">{item.course_name ?? 'No course'}</span>
        <span className="mt-0.5 block text-dashboard-secondary font-normal text-dashboard-muted">
          {running ? <StatusChip status="live" /> : lessonWhenText(item, zone)}
        </span>
      </span>
    </button>
  )
}

export type RecordingsViewProps = {
  state: RecordingsListState
  filters: RecordingFilters
  choices: RecordingFilterChoices
  zone: string
  pathname: string
  search: string
  expandedId: string | null
  onExpand: (lessonId: string | null) => void
  /** The expanded part of a row. */
  renderPanel: (item: RecordingItem) => ReactNode
  onFiltersChange: (patch: Partial<RecordingFilters>) => void
  onRetry: () => void
  onWatch: (item: RecordingItem) => void
  /** False when the browser is offline: the error then says so. */
  online?: boolean
}

/** Recordings (17 REC-01 to REC-07): lessons that ran, who came, and the recording. Export CSV is not built. */
export function RecordingsView({ state, filters, choices, zone, pathname, search, expandedId, onExpand, renderPanel, onFiltersChange, onRetry, onWatch, online = true }: RecordingsViewProps) {
  const [draft, setDraft] = useState({ course_id: filters.course_id, student_id: filters.student_id, tutor_id: filters.tutor_id, from: filters.from, to: filters.to })
  const ready = state.kind === 'ready' ? state.list : null
  const canTutor = Boolean(ready?.viewer.can_filter_tutor)
  const name = (list: Array<{ id: string; name: string }>, id: string) => list.find((entry) => entry.id === id)?.name ?? 'Selected'
  const active = [
    ...(filters.course_id ? [{ key: 'course_id', label: `Course: ${name(choices.courses, filters.course_id)}` }] : []),
    ...(filters.student_id ? [{ key: 'student_id', label: `Student: ${name(choices.students, filters.student_id)}` }] : []),
    ...(filters.tutor_id && canTutor ? [{ key: 'tutor_id', label: `Tutor: ${name(choices.tutors, filters.tutor_id)}` }] : []),
    ...(filters.from ? [{ key: 'from', label: `From ${dayLabel(filters.from)}` }] : []),
    ...(filters.to ? [{ key: 'to', label: `To ${dayLabel(filters.to)}` }] : []),
  ]
  const filtering = active.length > 0
  const dateOrderWrong = Boolean(draft.from && draft.to && draft.to < draft.from)
  const clearAll = () => {
    setDraft({ course_id: '', student_id: '', tutor_id: '', from: '', to: '' })
    onFiltersChange({ course_id: '', student_id: '', tutor_id: '', from: '', to: '', page: 1 })
  }
  const newestFirst = filters.sort !== 'oldest'
  const toggleSort = () => onFiltersChange({ sort: newestFirst ? 'oldest' : 'newest', page: 1 })

  const header = <PageHeader title="Recordings" description="Online lessons, who joined them, and their recordings." />

  if (ready && ready.items.length === 0 && !filtering && filters.page === 1) {
    return (
      <div className="space-y-6">
        {header}
        <EmptyState
          entity="recording"
          title="No lessons yet"
          body="Lessons appear here once someone joins the classroom."
          action={<LinkButton href="/dashboard/lessons" variant="secondary">Go to Lessons</LinkButton>}
        />
      </div>
    )
  }

  return (
    <div className="space-y-4">
      {header}
      <div className="flex flex-wrap items-center gap-2">
        <FilterSheet
          activeCount={active.length}
          onApply={() => onFiltersChange({ ...draft, to: dateOrderWrong ? '' : draft.to, page: 1 })}
        >
          <div className="space-y-4">
            <label className="block text-sm font-semibold text-dashboard-foreground">Course
              <select className={`${fieldControlClassName} mt-1.5 min-h-11`} value={draft.course_id} onChange={(event) => setDraft((current) => ({ ...current, course_id: event.target.value }))}>
                <option value="">All courses</option>
                {choices.courses.map((course) => <option key={course.id} value={course.id}>{course.name}</option>)}
              </select>
            </label>
            <label className="block text-sm font-semibold text-dashboard-foreground">Student
              <select className={`${fieldControlClassName} mt-1.5 min-h-11`} value={draft.student_id} onChange={(event) => setDraft((current) => ({ ...current, student_id: event.target.value }))}>
                <option value="">All students</option>
                {choices.students.map((student) => <option key={student.id} value={student.id}>{student.name}</option>)}
              </select>
            </label>
            {canTutor ? (
              <label className="block text-sm font-semibold text-dashboard-foreground">Tutor
                <select className={`${fieldControlClassName} mt-1.5 min-h-11`} value={draft.tutor_id} onChange={(event) => setDraft((current) => ({ ...current, tutor_id: event.target.value }))}>
                  <option value="">All tutors</option>
                  {choices.tutors.map((tutor) => <option key={tutor.id} value={tutor.id}>{tutor.name}</option>)}
                </select>
              </label>
            ) : null}
            <fieldset className="grid grid-cols-2 gap-3">
              <legend className="mb-1.5 text-sm font-semibold text-dashboard-foreground">Date range</legend>
              <label className="block text-dashboard-small text-dashboard-muted">From date
                <input type="date" className={`${fieldControlClassName} mt-1`} value={draft.from} max={draft.to || undefined} onChange={(event) => setDraft((current) => ({ ...current, from: event.target.value }))} />
              </label>
              <label className="block text-dashboard-small text-dashboard-muted">To date
                <input type="date" className={`${fieldControlClassName} mt-1`} value={draft.to} min={draft.from || undefined} onChange={(event) => setDraft((current) => ({ ...current, to: event.target.value }))} />
              </label>
              {dateOrderWrong ? <p role="alert" className="col-span-2 text-dashboard-small text-dashboard-danger">Pick a date after {dayLabel(draft.from)}.</p> : null}
            </fieldset>
          </div>
        </FilterSheet>
        <button
          type="button"
          onClick={toggleSort}
          aria-label={newestFirst ? 'Sorted newest first. Switch to oldest first.' : 'Sorted oldest first. Switch to newest first.'}
          className="inline-flex min-h-11 items-center gap-2 rounded-dashboard-control border border-dashboard-outline px-3 text-dashboard-small font-semibold text-dashboard-foreground hover:bg-dashboard-surface-subtle focus-visible:outline-2 focus-visible:outline-dashboard-focus"
        >
          <ArrowDownUp aria-hidden="true" className="size-4" />
          {newestFirst ? 'Newest first' : 'Oldest first'}
        </button>
      </div>
      <ActiveFilterChips
        filters={active}
        onRemove={(key) => {
          setDraft((current) => ({ ...current, [key]: '' }))
          onFiltersChange({ [key]: '', page: 1 })
        }}
        onClearAll={clearAll}
      />
      {state.kind === 'ready' && state.refreshFailed ? <StaleDataNotice message="We couldn't refresh recordings. You're seeing what was loaded before." onRetry={onRetry} /> : null}
      {state.kind === 'loading' ? (
        <SkeletonGroup label="Loading recordings" className="space-y-2">
          {[0, 1, 2, 3, 4].map((row) => <Skeleton key={row} className="h-20 w-full rounded-dashboard-panel" />)}
        </SkeletonGroup>
      ) : state.kind === 'error' ? (
        <div role="alert" className="flex flex-wrap items-center gap-3 rounded-dashboard-panel border border-dashboard-danger/30 bg-dashboard-danger/5 px-4 py-3 text-dashboard-small text-dashboard-danger">
          <AlertTriangle aria-hidden="true" className="size-5 shrink-0" />
          <span className="min-w-0 flex-1">{online ? CONNECTION_ERROR : "You're offline. Reconnect to see your recordings."}</span>
          <Button variant="secondary" onClick={onRetry}>Try again</Button>
        </div>
      ) : state.list.items.length === 0 ? (
        <section className="rounded-dashboard-panel border border-dashboard-outline bg-dashboard-surface px-4 py-14 text-center">
          <p className="font-semibold text-dashboard-foreground">No lessons match these filters.</p>
          <Button className="mt-4" variant="outline" onClick={clearAll}>Clear filters</Button>
        </section>
      ) : (
        <>
          <div className="hidden overflow-hidden rounded-dashboard-panel border border-dashboard-outline bg-dashboard-surface md:block">
            <table className="w-full border-collapse text-left text-dashboard-small">
              <caption className="sr-only">Recordings</caption>
              <thead className="border-b border-dashboard-outline bg-dashboard-surface-subtle text-dashboard-secondary font-semibold text-dashboard-muted">
                <tr>
                  <th scope="col" aria-sort={newestFirst ? 'descending' : 'ascending'} className="px-4 py-3">
                    <button type="button" onClick={toggleSort} className="-mx-2 inline-flex min-h-11 items-center gap-1 rounded-dashboard-control px-2 font-semibold hover:text-dashboard-foreground focus-visible:outline-2 focus-visible:outline-dashboard-focus">Lesson <span aria-hidden="true">{newestFirst ? '↓' : '↑'}</span></button>
                  </th>
                  <th scope="col" className="px-4 py-3">Length</th>
                  <th scope="col" className="px-4 py-3">People</th>
                  <th scope="col" className="px-4 py-3">Recording</th>
                </tr>
              </thead>
              {state.list.items.map((item) => {
                const expanded = expandedId === item.lesson_id
                const panelId = `recording-panel-${item.lesson_id}`
                return (
                  <tbody key={item.lesson_id} className="border-b border-dashboard-outline last:border-b-0">
                    <tr className="align-top hover:bg-dashboard-surface-subtle">
                      <td className="px-4 py-3"><LessonCell item={item} zone={zone} expanded={expanded} panelId={panelId} onToggle={() => onExpand(expanded ? null : item.lesson_id)} /></td>
                      <td className="px-4 py-3 text-dashboard-foreground"><span className="inline-flex min-h-11 items-center">{item.state.kind === 'running' ? 'In progress' : lengthText(item.length_seconds)}</span></td>
                      <td className="px-4 py-3"><span className="inline-flex min-h-11 items-center"><PeopleCell item={item} /></span></td>
                      <td className="px-4 py-3"><RecordingStateView state={item.state} zone={zone} onWatch={() => onWatch(item)} /></td>
                    </tr>
                    {expanded ? <tr><td id={panelId} colSpan={4} className="bg-dashboard-surface-subtle px-4 py-4">{renderPanel(item)}</td></tr> : null}
                  </tbody>
                )
              })}
            </table>
          </div>
          <ul aria-label="Recordings" className="space-y-2 md:hidden">
            {state.list.items.map((item) => {
              const expanded = expandedId === item.lesson_id
              const panelId = `recording-card-${item.lesson_id}`
              return (
                <li key={item.lesson_id} className="rounded-dashboard-panel border border-dashboard-outline bg-dashboard-surface p-3">
                  <LessonCell item={item} zone={zone} expanded={expanded} panelId={panelId} onToggle={() => onExpand(expanded ? null : item.lesson_id)} />
                  <div className="mt-2 flex items-center justify-between gap-3 pl-8">
                    <PeopleCell item={item} />
                    {/* Phones have no Length column, so a running lesson says In progress here (17 REC-01). */}
                    {item.state.kind === 'running'
                      ? <span className="text-dashboard-small text-dashboard-muted">In progress</span>
                      : <RecordingStateView state={item.state} zone={zone} onWatch={() => onWatch(item)} />}
                  </div>
                  {expanded ? <div id={panelId} className="mt-3 border-t border-dashboard-outline pt-3">{renderPanel(item)}</div> : null}
                </li>
              )
            })}
          </ul>
          <Pagination page={state.list.page} pageCount={pageCountFor(state.list.total, state.list.page_size)} pathname={pathname} search={search} label="Recordings pages" />
        </>
      )}
    </div>
  )
}
