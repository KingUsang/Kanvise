'use client'

import Link from 'next/link'
import { useEffect, useRef, useState } from 'react'
import { Plus, Search } from 'lucide-react'
import { Avatar } from '@/components/ui/avatar'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { ResponsiveTable } from '@/components/ui/data-list'
import { fieldControlClassName } from '@/components/ui/field'
import { ActiveFilterChips, FilterSheet } from '@/components/ui/filter-sheet'
import { PageHeader } from '@/components/ui/page-header'
import { Pagination } from '@/components/ui/pagination'
import { Skeleton, SkeletonGroup } from '@/components/ui/skeleton'
import { EmptyState, ErrorState, StaleDataNotice } from '@/components/dashboard/async-states'
import { personName, type CourseFilters, type CourseList, type CourseListRow } from '@/lib/courses-api'
import { planProgressText, studentAvatars, studentsLabel, tutorsLabel } from '@/lib/courses-format'

export type CoursesListState =
  | { kind: 'loading' }
  | { kind: 'error' }
  | { kind: 'ready'; list: CourseList; refreshFailed?: boolean }

const STATUS_LABELS: Record<Exclude<CourseFilters['status'], 'all'>, string> = { active: 'Active', trial: 'Trial', archived: 'Archived' }

/** Three skeleton rows, shown from the first paint (SH-09, R-08). */
export function CoursesListSkeleton() {
  return (
    <SkeletonGroup label="Loading courses" className="space-y-6">
      <div className="space-y-2">
        <Skeleton className="h-8 w-40 max-w-full" />
        <Skeleton className="h-5 w-72 max-w-full" />
      </div>
      <Skeleton className="h-11 w-full" />
      <div className="space-y-2">
        {[0, 1, 2].map((row) => <Skeleton key={row} className="h-16 w-full rounded-dashboard-panel" />)}
      </div>
    </SkeletonGroup>
  )
}

function CourseCell({ row }: { row: CourseListRow }) {
  return (
    <span className="flex min-w-0 items-center gap-3">
      <span className="truncate">{row.name}</span>
      {row.is_trial ? <Badge tone="info">Trial</Badge> : null}
      {row.status === 'archived' ? <Badge>Archived</Badge> : null}
    </span>
  )
}

function StudentsCell({ row }: { row: CourseListRow }) {
  const { shown, more } = studentAvatars(row)
  if (shown.length === 0) return <span className="text-dashboard-muted">No students</span>
  return (
    <span className="flex min-w-0 items-center gap-2">
      <span className="flex -space-x-1">
        {shown.map((student) => <Avatar key={student.id} name={personName(student)} size="sm" className="ring-2 ring-dashboard-surface" />)}
      </span>
      {more > 0 ? <span className="text-dashboard-secondary text-dashboard-muted"><span aria-hidden="true">+{more}</span><span className="sr-only">and {more} more</span></span> : null}
      {row.student_count === 1 ? <span className="min-w-0 truncate">{personName(shown[0])}</span> : null}
    </span>
  )
}

/** The sample course banner above the list (CRS-01). Only admins ever get a sample id. */
export function SampleCourseBanner({ courseId }: { courseId: string }) {
  return (
    <section aria-label="Sample course" className="flex flex-wrap items-center gap-x-4 gap-y-1 rounded-dashboard-panel border border-dashboard-outline bg-dashboard-surface-subtle px-4 py-3">
      <p className="min-w-0 flex-1 text-dashboard-small text-dashboard-foreground">A sample course shows how Kanvise works. It&apos;s kept out of this list.</p>
      <Link href={`/dashboard/courses/${courseId}`} className="inline-flex min-h-11 items-center text-dashboard-small font-medium text-dashboard-primary hover:underline">Open the sample course ›</Link>
    </section>
  )
}

export type CoursesListViewProps = {
  state: CoursesListState
  filters: CourseFilters
  /** Admins and independent owners create courses and see the Tutor column; agency tutors only read. */
  canCreate: boolean
  /** Agency admins can filter and read by tutor. */
  showTutors: boolean
  tutors?: Array<{ id: string; name: string }>
  students: Array<{ id: string; name: string }>
  pathname: string
  search: string
  onFiltersChange: (next: Partial<CourseFilters>) => void
  onRetry: () => void
  onNew: () => void
}

/** Courses list (CRS-01) with its empty (CRS-02), loading, error and no-results states. */
export function CoursesListView({ state, filters, canCreate, showTutors, tutors = [], students, pathname, search, onFiltersChange, onRetry, onNew }: CoursesListViewProps) {
  const [draft, setDraft] = useState({ student_id: filters.student_id, tutor_id: filters.tutor_id, subject: filters.subject, status: filters.status })
  const [searchValue, setSearchValue] = useState(filters.q)
  const searchInputRef = useRef<HTMLInputElement>(null)
  useEffect(() => {
    if (document.activeElement !== searchInputRef.current) setSearchValue(filters.q)
  }, [filters.q])
  const ready = state.kind === 'ready' ? state.list : null
  const subjects = ready?.subjects ?? []
  const studentName = students.find((student) => student.id === filters.student_id)?.name
  const tutorName = tutors.find((tutor) => tutor.id === filters.tutor_id)?.name
  const activeFilters = [
    ...(filters.student_id ? [{ key: 'student_id', label: `Student: ${studentName ?? 'Selected'}` }] : []),
    ...(filters.tutor_id && showTutors ? [{ key: 'tutor_id', label: `Tutor: ${tutorName ?? 'Selected'}` }] : []),
    ...(filters.subject ? [{ key: 'subject', label: `Subject: ${filters.subject}` }] : []),
    ...(filters.status !== 'all' ? [{ key: 'status', label: `Status: ${STATUS_LABELS[filters.status]}` }] : []),
  ]
  const filtering = Boolean(filters.q || activeFilters.length)

  const newAction = canCreate ? <Button variant="primary" onClick={onNew}><Plus aria-hidden="true" className="size-4" />New course</Button> : undefined
  const header = (
    <PageHeader
      title="Courses"
      description="A course pairs a student with a tutor over time."
      primaryAction={newAction}
      phonePrimary="full-width"
    />
  )
  const banner = ready?.sampleCourseId ? <SampleCourseBanner courseId={ready.sampleCourseId} /> : null

  if (ready && !ready.hasCourses) {
    return (
      <div className="space-y-6">
        {header}
        {banner}
        {canCreate ? (
          <EmptyState
            entity="course"
            title="No courses yet"
            body="A course pairs a student with a tutor over time. It holds the course plan and everything you schedule, so create one before booking lessons."
            action={<Button variant="primary" onClick={onNew}>Create a course</Button>}
          />
        ) : (
          <EmptyState entity="course" title="No courses yet." body="Your admin adds you to courses. They'll show up here." />
        )}
      </div>
    )
  }

  const sortDirection = filters.sort === 'course' ? 'asc' : filters.sort === '-course' ? 'desc' : null
  const nextSort = (): CourseFilters['sort'] => (filters.sort === 'course' ? '-course' : filters.sort === '-course' ? '' : 'course')
  const clearAll = () => {
    setSearchValue('')
    setDraft({ student_id: '', tutor_id: '', subject: '', status: 'all' })
    onFiltersChange({ q: '', student_id: '', tutor_id: '', subject: '', status: 'all', page: 1 })
  }

  return (
    <div className="space-y-4">
      {header}
      {banner}
      <div className="flex flex-wrap items-center gap-2">
        <div className="relative min-w-0 flex-1 basis-full sm:max-w-md sm:basis-56">
          <Search aria-hidden="true" className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-dashboard-muted" />
          <input
            ref={searchInputRef}
            type="search"
            aria-label="Search courses"
            placeholder="Search courses…"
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
            {showTutors && tutors.length > 0 ? (
              <label className="block text-sm font-medium text-dashboard-foreground">Tutor
                <select className={`${fieldControlClassName} mt-1.5 min-h-11`} value={draft.tutor_id} onChange={(event) => setDraft((current) => ({ ...current, tutor_id: event.target.value }))}>
                  <option value="">All tutors</option>
                  {tutors.map((tutor) => <option key={tutor.id} value={tutor.id}>{tutor.name}</option>)}
                </select>
              </label>
            ) : null}
            <label className="block text-sm font-medium text-dashboard-foreground">Subject
              <select className={`${fieldControlClassName} mt-1.5 min-h-11`} value={draft.subject} onChange={(event) => setDraft((current) => ({ ...current, subject: event.target.value }))}>
                <option value="">All subjects</option>
                {subjects.map((subject) => <option key={subject} value={subject}>{subject}</option>)}
              </select>
            </label>
            <label className="block text-sm font-medium text-dashboard-foreground">Status
              <select className={`${fieldControlClassName} mt-1.5 min-h-11`} value={draft.status} onChange={(event) => setDraft((current) => ({ ...current, status: event.target.value as CourseFilters['status'] }))}>
                <option value="all">Active and trial</option>
                <option value="active">Active</option>
                <option value="trial">Trial</option>
                <option value="archived">Archived</option>
              </select>
            </label>
          </div>
        </FilterSheet>
      </div>
      <ActiveFilterChips
        filters={activeFilters}
        onRemove={(key) => {
          setDraft((current) => ({ ...current, [key]: key === 'status' ? 'all' : '' }))
          onFiltersChange({ [key]: key === 'status' ? 'all' : '', page: 1 })
        }}
        onClearAll={clearAll}
      />
      {state.kind === 'ready' && state.refreshFailed ? <StaleDataNotice message="We couldn't refresh your courses. You're seeing what was loaded before." onRetry={onRetry} /> : null}
      {state.kind === 'loading' ? (
        <SkeletonGroup label="Loading courses" className="space-y-2">
          {[0, 1, 2].map((row) => <Skeleton key={row} className="h-16 w-full rounded-dashboard-panel" />)}
        </SkeletonGroup>
      ) : state.kind === 'error' ? (
        <ErrorState message="We couldn't load your courses." onRetry={onRetry} />
      ) : state.list.rows.length === 0 ? (
        <section className="rounded-dashboard-panel border border-dashboard-outline bg-dashboard-surface px-4 py-14 text-center">
          {filtering ? (
            <>
              <p className="font-medium text-dashboard-foreground">No courses match.</p>
              <Button className="mt-4" variant="outline" onClick={clearAll}>Clear filters</Button>
            </>
          ) : (
            <>
              <p className="font-medium text-dashboard-foreground">No active courses.</p>
              <p className="mt-1 text-dashboard-small text-dashboard-muted">Every course is archived.</p>
              <Button className="mt-4" variant="outline" onClick={() => { setDraft((current) => ({ ...current, status: 'archived' })); onFiltersChange({ status: 'archived', page: 1 }) }}>Show archived courses</Button>
            </>
          )}
        </section>
      ) : (
        <>
          <ResponsiveTable<CourseListRow>
            caption="Courses"
            rows={state.list.rows}
            getKey={(row) => row.id}
            getHref={(row) => `/dashboard/courses/${row.id}`}
            columns={[
              { key: 'course', header: 'Course', cell: (row) => <CourseCell row={row} />, sort: { direction: sortDirection, onToggle: () => onFiltersChange({ sort: nextSort(), page: 1 }) } },
              { key: 'subject', header: 'Subject', cell: (row) => row.subject || <span className="text-dashboard-muted">None</span> },
              ...(showTutors ? [{ key: 'tutor', header: 'Tutor', cell: (row: CourseListRow) => <span className="block max-w-48 truncate">{tutorsLabel(row.tutors)}</span> }] : []),
              { key: 'students', header: 'Students', cell: (row) => <StudentsCell row={row} /> },
              // Next lesson is left out in 4a: lessons ship with 4b, and an always-empty column would not be true.
              { key: 'plan', header: 'Course plan', cell: (row) => <PlanCell row={row} /> },
            ]}
            card={{
              title: (row) => (
                <span className="inline-flex max-w-full items-center gap-2">
                  <span className="truncate">{row.name}</span>
                  {row.is_trial ? <Badge tone="info">Trial</Badge> : null}
                  {row.status === 'archived' ? <Badge>Archived</Badge> : null}
                </span>
              ),
              details: (row) => [
                [row.subject, showTutors ? tutorsLabel(row.tutors) : null, studentsLabel(row.students, row.student_count)].filter(Boolean).join(' · '),
                planProgressText(row.plan),
              ],
            }}
          />
          <Pagination page={state.list.page} pageCount={state.list.pageCount} pathname={pathname} search={search} label="Courses pages" />
        </>
      )}
    </div>
  )
}

function PlanCell({ row }: { row: CourseListRow }) {
  if (!row.plan) return <span className="text-dashboard-muted">No plan yet</span>
  const percent = row.plan.total === 0 ? 0 : Math.round((row.plan.covered / row.plan.total) * 100)
  return (
    <span className="block min-w-36">
      <span className="block text-dashboard-secondary">{planProgressText(row.plan)}</span>
      <span aria-hidden="true" className="mt-1 block h-1.5 overflow-hidden rounded-full bg-dashboard-outline">
        <span className="block h-full rounded-full bg-dashboard-primary" style={{ width: `${percent}%` }} />
      </span>
    </span>
  )
}
