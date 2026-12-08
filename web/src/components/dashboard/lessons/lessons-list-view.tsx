'use client'

import { useEffect, useRef, useState, type ReactNode } from 'react'
import { Plus, Search } from 'lucide-react'
import { Avatar } from '@/components/ui/avatar'
import { Button } from '@/components/ui/button'
import { ResponsiveTable } from '@/components/ui/data-list'
import { fieldControlClassName } from '@/components/ui/field'
import { ActiveFilterChips, FilterSheet } from '@/components/ui/filter-sheet'
import { PageHeader } from '@/components/ui/page-header'
import { Pagination } from '@/components/ui/pagination'
import { Skeleton, SkeletonGroup } from '@/components/ui/skeleton'
import { StatusChip } from '@/components/ui/status-chip'
import { TabPanel, UnderlineTabs } from '@/components/ui/tabs'
import { EmptyState, ErrorState, StaleDataNotice } from '@/components/dashboard/async-states'
import { lessonPersonName, type LessonFilters, type LessonList, type LessonRow, type LessonSort, type LessonTab } from '@/lib/lessons-api'
import { chipStatus, emptyTabText, formatDay, LESSON_TABS, lessonTimeAndLength } from '@/lib/lessons-format'

export type LessonsListState =
  | { kind: 'loading' }
  | { kind: 'error' }
  | { kind: 'ready'; list: LessonList; refreshFailed?: boolean }

/** Five skeleton rows, shown from the first paint (SH-09, R-08). */
export function LessonsListSkeleton() {
  return (
    <SkeletonGroup label="Loading lessons" className="space-y-6">
      <div className="space-y-2">
        <Skeleton className="h-8 w-40 max-w-full" />
        <Skeleton className="h-5 w-72 max-w-full" />
      </div>
      <Skeleton className="h-11 w-full" />
      <div className="space-y-2">
        {[0, 1, 2, 3, 4].map((row) => <Skeleton key={row} className="h-16 w-full rounded-dashboard-panel" />)}
      </div>
    </SkeletonGroup>
  )
}

function LessonCell({ row }: { row: LessonRow }) {
  const struck = row.status === 'cancelled'
  return (
    <span className="flex min-w-0 items-center gap-3">
      <span className="min-w-0">
        <span className={`block truncate ${struck ? 'line-through' : ''}`}>{row.title}</span>
        <span className="block truncate text-dashboard-secondary font-normal text-dashboard-muted">{row.course?.kind === 'lesson_only' ? 'One lesson' : (row.course?.name ?? 'No course')}</span>
      </span>
    </span>
  )
}

function DateCell({ row }: { row: LessonRow }) {
  return (
    <span className="block">
      <span className="block">{formatDay(row.scheduled_at, row.timezone)}</span>
      <span className="block text-dashboard-secondary text-dashboard-muted">{lessonTimeAndLength(row)}</span>
    </span>
  )
}

function TutorCell({ row }: { row: LessonRow }) {
  if (!row.tutor) return <span className="text-dashboard-muted">No tutor</span>
  const name = lessonPersonName(row.tutor)
  return (
    <span className="flex min-w-0 items-center gap-2">
      <Avatar name={name} size="sm" />
      <span className="block max-w-40 truncate">{name}</span>
    </span>
  )
}

function StudentsCell({ row }: { row: LessonRow }) {
  const { count, items } = row.students
  if (count === 0) return <span className="text-dashboard-muted">No students</span>
  const shown = items.slice(0, 3)
  return (
    <span className="flex min-w-0 items-center gap-2">
      <span className="flex -space-x-1">
        {shown.map((student) => <Avatar key={student.id} name={lessonPersonName(student)} size="sm" className="ring-2 ring-dashboard-surface" />)}
      </span>
      <span className="min-w-0 truncate">{count === 1 ? lessonPersonName(items[0]) : `${count} students`}</span>
    </span>
  )
}

export function StatusCell({ row }: { row: Pick<LessonRow, 'status' | 'starting_soon'> }) {
  return <StatusChip status={chipStatus(row)} />
}

const SORT_KEYS: Record<string, LessonSort> = { lesson: 'lesson', date: 'date', students: 'students', status: 'status' }

export type LessonsListViewProps = {
  state: LessonsListState
  filters: LessonFilters
  /** Anyone who can reach at least one course can schedule. */
  canSchedule: boolean
  /** Admins can also create a course when there is none. */
  canCreateCourse: boolean
  /** Agency admins can filter and read by tutor. */
  showTutors: boolean
  tutors?: Array<{ id: string; name: string }>
  students: Array<{ id: string; name: string }>
  courses: Array<{ id: string; name: string }>
  pathname: string
  search: string
  onFiltersChange: (next: Partial<LessonFilters>) => void
  onRetry: () => void
  onNew: () => void
  /** The tutor's booking links, for people who teach. Without it there is no switch. */
  bookingLinks?: ReactNode
  view?: 'lessons' | 'links'
  onViewChange?: (view: 'lessons' | 'links') => void
}

function sortOf(filters: LessonFilters, key: string) {
  const wanted = SORT_KEYS[key]
  const current = filters.sort || (filters.tab === 'upcoming' ? 'date' : '-date')
  return current === wanted ? 'asc' as const : current === `-${wanted}` ? 'desc' as const : null
}

function nextSort(filters: LessonFilters, key: string): LessonFilters['sort'] {
  const wanted = SORT_KEYS[key]
  const direction = sortOf(filters, key)
  if (direction === 'asc') return `-${wanted}` as LessonSort
  if (direction === 'desc') return wanted
  return key === 'date' ? '-date' : wanted
}

/** Lessons list (LL-01) with its empty, loading, error and no-results states. */
export function LessonsListView({ state, filters, canSchedule, canCreateCourse, showTutors, tutors = [], students, courses, pathname, search, onFiltersChange, onRetry, onNew, bookingLinks = null, view = 'lessons', onViewChange = () => {} }: LessonsListViewProps) {
  const [draft, setDraft] = useState({ student_id: filters.student_id, course_id: filters.course_id, tutor_id: filters.tutor_id, from: filters.from, to: filters.to })
  const [searchValue, setSearchValue] = useState(filters.q)
  const searchInputRef = useRef<HTMLInputElement>(null)
  useEffect(() => {
    if (document.activeElement !== searchInputRef.current) setSearchValue(filters.q)
  }, [filters.q])
  const ready = state.kind === 'ready' ? state.list : null
  const studentName = students.find((student) => student.id === filters.student_id)?.name
  const courseName = courses.find((course) => course.id === filters.course_id)?.name
  const tutorName = tutors.find((tutor) => tutor.id === filters.tutor_id)?.name
  const activeFilters = [
    ...(filters.student_id ? [{ key: 'student_id', label: `Student: ${studentName ?? 'Selected'}` }] : []),
    ...(filters.course_id ? [{ key: 'course_id', label: `Course: ${courseName ?? 'Selected'}` }] : []),
    ...(filters.tutor_id && showTutors ? [{ key: 'tutor_id', label: `Tutor: ${tutorName ?? 'Selected'}` }] : []),
    ...(filters.from || filters.to ? [{ key: 'range', label: `Dates: ${filters.from || 'any'} to ${filters.to || 'any'}` }] : []),
  ]
  const filtering = Boolean(filters.q || activeFilters.length)

  const newAction = canSchedule || canCreateCourse ? <Button variant="primary" onClick={onNew}><Plus aria-hidden="true" className="size-4" />New lesson</Button> : undefined
  const header = (
    <>
    <PageHeader
      title="Lessons"
      description="Every lesson across all your courses."
      primaryAction={newAction}
      phonePrimary="full-width"
    />
    {bookingLinks ? (
      <div role="group" aria-label="Show" className="inline-flex gap-1 rounded-dashboard-control border border-dashboard-outline bg-dashboard-surface p-1">
        {([['lessons', 'Lessons'], ['links', 'Booking links']] as const).map(([id, label]) => (
          <button key={id} type="button" aria-pressed={view === id} onClick={() => onViewChange(id)}
            className={`dashboard-press min-h-11 rounded-dashboard-control px-4 text-sm font-medium transition-colors focus-visible:outline-2 focus-visible:outline-dashboard-focus ${view === id ? 'bg-dashboard-entity-lesson-tint text-dashboard-primary' : 'text-dashboard-muted hover:text-dashboard-foreground'}`}>
            {label}
          </button>
        ))}
      </div>
    ) : null}
    </>
  )

  if (bookingLinks && view === 'links') {
    return (
      <div className="space-y-4">
        {header}
        <div className="animate-dashboard-chip-in">{bookingLinks}</div>
      </div>
    )
  }

  if (ready && !ready.hasLessons) {
    return (
      <div className="space-y-6">
        {header}
        {ready.hasCourses || canCreateCourse ? (
          <EmptyState
            entity="lesson"
            title="No lessons yet"
            body="Schedule a one-off lesson or a lesson in a course. It shows on your students' Lessons page."
            action={<Button variant="primary" onClick={onNew}>New lesson</Button>}
          />
        ) : (
          <EmptyState entity="lesson" title="No lessons yet" body="Your admin hasn't added you to a course yet. Lessons on your courses will show up here." />
        )}
      </div>
    )
  }

  const clearAll = () => {
    setSearchValue('')
    setDraft({ student_id: '', course_id: '', tutor_id: '', from: '', to: '' })
    onFiltersChange({ q: '', student_id: '', course_id: '', tutor_id: '', from: '', to: '', page: 1 })
  }
  const columns = [
    { key: 'lesson', header: 'Lesson', cell: (row: LessonRow) => <LessonCell row={row} />, sort: { direction: sortOf(filters, 'lesson'), onToggle: () => onFiltersChange({ sort: nextSort(filters, 'lesson'), page: 1 }) } },
    { key: 'date', header: 'Date', cell: (row: LessonRow) => <DateCell row={row} />, sort: { direction: sortOf(filters, 'date'), onToggle: () => onFiltersChange({ sort: nextSort(filters, 'date'), page: 1 }) } },
    ...(showTutors ? [{ key: 'tutor', header: 'Tutor', cell: (row: LessonRow) => <TutorCell row={row} /> }] : []),
    { key: 'students', header: 'Students', cell: (row: LessonRow) => <StudentsCell row={row} />, sort: { direction: sortOf(filters, 'students'), onToggle: () => onFiltersChange({ sort: nextSort(filters, 'students'), page: 1 }) } },
    { key: 'status', header: 'Status', cell: (row: LessonRow) => <StatusCell row={row} />, sort: { direction: sortOf(filters, 'status'), onToggle: () => onFiltersChange({ sort: nextSort(filters, 'status'), page: 1 }) } },
  ]
  const counts = ready?.counts
  const tabs = LESSON_TABS.map((tab) => ({
    ...tab,
    badge: counts && tab.id !== 'all' && counts[tab.id] > 0 ? <span className="text-dashboard-secondary font-normal text-dashboard-muted">{counts[tab.id]}</span> : undefined,
  }))

  return (
    <div className="space-y-4">
      {header}
      <UnderlineTabs label="Lesson status" idPrefix="lessons" items={tabs} value={filters.tab} onChange={(id) => onFiltersChange({ tab: id as LessonTab, page: 1, sort: '' })} />
      <TabPanel idPrefix="lessons" id={filters.tab} active>
      <div className="space-y-4">
      <div className="flex flex-wrap items-center gap-2">
        <div className="relative min-w-0 flex-1 basis-full sm:max-w-md sm:basis-56">
          <Search aria-hidden="true" className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-dashboard-muted" />
          <input
            ref={searchInputRef}
            type="search"
            aria-label="Search lessons"
            placeholder="Search lessons…"
            value={searchValue}
            onChange={(event) => {
              const next = event.target.value
              setSearchValue(next)
              onFiltersChange({ q: next, page: 1 })
            }}
            className={`${fieldControlClassName} min-h-11 pl-9`}
          />
        </div>
        <FilterSheet
          activeCount={activeFilters.length}
          onApply={() => onFiltersChange({ ...draft, page: 1 })}
        >
          <div className="space-y-4">
            <label className="block text-sm font-medium text-dashboard-foreground">Student
              <select className={`${fieldControlClassName} mt-1.5 min-h-11`} value={draft.student_id} onChange={(event) => setDraft((current) => ({ ...current, student_id: event.target.value }))}>
                <option value="">All students</option>
                {students.map((student) => <option key={student.id} value={student.id}>{student.name}</option>)}
              </select>
            </label>
            <label className="block text-sm font-medium text-dashboard-foreground">Course
              <select className={`${fieldControlClassName} mt-1.5 min-h-11`} value={draft.course_id} onChange={(event) => setDraft((current) => ({ ...current, course_id: event.target.value }))}>
                <option value="">All courses</option>
                {courses.map((course) => <option key={course.id} value={course.id}>{course.name}</option>)}
              </select>
            </label>
            {showTutors && tutors.length > 0 ? (
              <label className="block text-sm font-medium text-dashboard-foreground">Tutor
                <select className={`${fieldControlClassName} mt-1.5 min-h-11`} value={draft.tutor_id} onChange={(event) => setDraft((current) => ({ ...current, tutor_id: event.target.value }))}>
                  <option value="">All tutors</option>
                  {tutors.map((tutor) => <option key={tutor.id} value={tutor.id}>{tutor.name}</option>)}
                </select>
              </label>
            ) : null}
            <fieldset className="grid grid-cols-2 gap-3">
              <legend className="mb-1.5 text-sm font-medium text-dashboard-foreground">Date range</legend>
              <label className="block text-dashboard-small text-dashboard-muted">From
                <input type="date" className={`${fieldControlClassName} mt-1`} value={draft.from} max={draft.to || undefined} onChange={(event) => setDraft((current) => ({ ...current, from: event.target.value }))} />
              </label>
              <label className="block text-dashboard-small text-dashboard-muted">To
                <input type="date" className={`${fieldControlClassName} mt-1`} value={draft.to} min={draft.from || undefined} onChange={(event) => setDraft((current) => ({ ...current, to: event.target.value }))} />
              </label>
            </fieldset>
          </div>
        </FilterSheet>
      </div>
      <ActiveFilterChips
        filters={activeFilters}
        onRemove={(key) => {
          const patch = key === 'range' ? { from: '', to: '' } : { [key]: '' }
          setDraft((current) => ({ ...current, ...patch }))
          onFiltersChange({ ...patch, page: 1 })
        }}
        onClearAll={clearAll}
      />
      {state.kind === 'ready' && state.refreshFailed ? <StaleDataNotice message="We couldn't refresh your lessons. You're seeing what was loaded before." onRetry={onRetry} /> : null}
      {state.kind === 'ready' && state.list.truncated ? <p className="text-dashboard-small text-dashboard-muted">Showing your most recent lessons. Use the filters to narrow the list.</p> : null}
      {state.kind === 'loading' ? (
        <SkeletonGroup label="Loading lessons" className="space-y-2">
          {[0, 1, 2, 3, 4].map((row) => <Skeleton key={row} className="h-16 w-full rounded-dashboard-panel" />)}
        </SkeletonGroup>
      ) : state.kind === 'error' ? (
        <ErrorState message="We couldn't load your lessons." onRetry={onRetry} />
      ) : state.list.rows.length === 0 ? (
        <section className="rounded-dashboard-panel border border-dashboard-outline bg-dashboard-surface px-4 py-14 text-center">
          {filtering ? (
            <>
              <p className="font-medium text-dashboard-foreground">No lessons match these filters.</p>
              <Button className="mt-4" variant="outline" onClick={clearAll}>Clear filters</Button>
            </>
          ) : (
            <p className="font-medium text-dashboard-foreground">{emptyTabText(filters.tab)}</p>
          )}
        </section>
      ) : (
        <>
          <ResponsiveTable<LessonRow>
            caption="Lessons"
            rows={state.list.rows}
            getKey={(row) => row.id}
            getHref={(row) => `/dashboard/lessons/${row.id}`}
            columns={columns}
            card={{
              title: (row) => (
                <span className="inline-flex max-w-full items-center gap-2">
                  <span className={`truncate ${row.status === 'cancelled' ? 'line-through' : ''}`}>{row.title}</span>
                </span>
              ),
              details: (row) => [
                [row.course?.kind === 'lesson_only' ? 'One lesson' : (row.course?.name ?? 'No course'), showTutors && row.tutor ? lessonPersonName(row.tutor) : null].filter(Boolean).join(' · '),
                `${formatDay(row.scheduled_at, row.timezone)}, ${lessonTimeAndLength(row)}`,
              ],
              status: (row) => <StatusChip status={chipStatus(row)} />,
            }}
          />
          <Pagination page={state.list.page} pageCount={state.list.pageCount} pathname={pathname} search={search} label="Lessons pages" />
        </>
      )}
      </div>
      </TabPanel>
      {LESSON_TABS.filter((tab) => tab.id !== filters.tab).map((tab) => <TabPanel key={tab.id} idPrefix="lessons" id={tab.id} active={false}>{null}</TabPanel>)}
    </div>
  )
}
