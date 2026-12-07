'use client'

import { useEffect, useRef, useState } from 'react'
import { Check, Ellipsis, Search, Upload, UserPlus } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Avatar } from '@/components/ui/avatar'
import { Badge } from '@/components/ui/badge'
import { ResponsiveTable } from '@/components/ui/data-list'
import { ActiveFilterChips, FilterSheet } from '@/components/ui/filter-sheet'
import { Menu } from '@/components/ui/menu'
import { PageHeader } from '@/components/ui/page-header'
import { Pagination, PAGE_SIZE } from '@/components/ui/pagination'
import { Skeleton, SkeletonGroup } from '@/components/ui/skeleton'
import { TabPanel, UnderlineTabs } from '@/components/ui/tabs'
import { EmptyState, ErrorState } from '@/components/dashboard/async-states'
import { fieldControlClassName } from '@/components/ui/field'
import { courseSummary, daysAgo, formatNextLesson, studentName, studentStatusLabel } from '@/lib/student-format'
import type { StudentFilters, StudentList, StudentListRow, StudentStatus } from '@/lib/students-api'

export type StudentsListState =
  | { kind: 'loading' }
  | { kind: 'error' }
  | { kind: 'ready'; list: StudentList }

const TABS: Array<{ id: 'all' | StudentStatus; label: string }> = [
  { id: 'all', label: 'All' },
  { id: 'joined', label: 'Joined' },
  { id: 'invited', label: 'Invited' },
  { id: 'no_email', label: 'No email' },
]

/** Joined (green tick), Invited (amber, with how long ago) or No email (grey). */
export function StudentStatusBadge({ status, invitedAt }: { status: StudentStatus; invitedAt?: string | null }) {
  if (status === 'joined') {
    return <Badge tone="success" className="inline-flex items-center gap-1"><Check aria-hidden="true" className="size-3.5" />{studentStatusLabel(status)}</Badge>
  }
  if (status === 'invited') {
    const ago = daysAgo(invitedAt ?? null)
    return <Badge tone="warning">{studentStatusLabel(status)}{ago ? ` · ${ago}` : ''}</Badge>
  }
  return <Badge>{studentStatusLabel(status)}</Badge>
}

function RecordingBadge({ consented }: { consented: boolean }) {
  return consented
    ? <Badge tone="success" className="inline-flex items-center gap-1"><Check aria-hidden="true" className="size-3.5" />Consented</Badge>
    : <Badge>No consent</Badge>
}

function NameCell({ student }: { student: StudentListRow }) {
  return (
    <span className="flex min-w-0 items-center gap-3">
      <Avatar name={studentName(student)} size="sm" />
      <span className="min-w-0">
        <span className="block truncate">{studentName(student)}</span>
        {student.email
          ? <span className="block truncate text-dashboard-secondary font-normal text-dashboard-muted">{student.email}</span>
          : <Badge className="mt-0.5">No email</Badge>}
      </span>
    </span>
  )
}

function CoursesCell({ student }: { student: StudentListRow }) {
  const { shown, more } = courseSummary(student.courses)
  if (shown.length === 0) return <span className="text-dashboard-muted">None</span>
  return (
    <span className="flex flex-wrap items-center gap-x-3 gap-y-1">
      {shown.map((course) => (
        <span key={course.id} className="inline-flex min-w-0 items-center gap-1.5">
          <span className="truncate">{course.name}</span>
        </span>
      ))}
      {more > 0 ? <span className="text-dashboard-muted">+{more}</span> : null}
    </span>
  )
}

export type StudentsListViewProps = {
  state: StudentsListState
  filters: StudentFilters
  /** Admins and independent owners add, import and export; agency tutors only read. */
  canManage: boolean
  /** Agency admins can filter by tutor. */
  tutors?: Array<{ id: string; name: string }>
  courses: Array<{ id: string; name: string }>
  pathname: string
  search: string
  onFiltersChange: (next: Partial<StudentFilters>) => void
  onRetry: () => void
  onAdd: () => void
  onImport: () => void
  onExport: () => void
  /** Highlights the row just added for a moment (STU-03). */
  highlightId?: string | null
}

/** Students list (STU-01) with its empty (STU-02), loading, error and no-results states. */
export function StudentsListView({
  state, filters, canManage, tutors = [], courses, pathname, search, onFiltersChange, onRetry, onAdd, onImport, onExport, highlightId,
}: StudentsListViewProps) {
  const [draft, setDraft] = useState({ course_id: filters.course_id, tutor_id: filters.tutor_id })
  const [searchValue, setSearchValue] = useState(filters.q)
  const searchInputRef = useRef<HTMLInputElement>(null)
  useEffect(() => {
    if (document.activeElement !== searchInputRef.current) setSearchValue(filters.q)
  }, [filters.q])
  const ready = state.kind === 'ready' ? state.list : null
  const accountEmpty = Boolean(ready && !ready.hasStudents)
  const courseName = courses.find((course) => course.id === filters.course_id)?.name
  const tutorName = tutors.find((tutor) => tutor.id === filters.tutor_id)?.name
  const activeFilters = [
    ...(filters.course_id ? [{ key: 'course_id', label: `Course: ${courseName ?? 'Selected'}` }] : []),
    ...(filters.tutor_id ? [{ key: 'tutor_id', label: `Tutor: ${tutorName ?? 'Selected'}` }] : []),
  ]

  const addAction = canManage ? <Button variant="primary" onClick={onAdd}><UserPlus aria-hidden="true" className="size-4" />Add student</Button> : undefined
  const header = (
    <PageHeader
      title="Students"
      description={canManage ? 'The people you teach. Add them here, then put them on a course.' : 'The students on your courses.'}
      primaryAction={addAction}
      phonePrimary="full-width"
      secondaryActions={canManage ? [{ label: 'Import a list', onSelect: onImport, icon: <Upload aria-hidden="true" className="size-4" /> }] : []}
    />
  )

  if (accountEmpty && ready) {
    return (
      <div className="space-y-6">
        {header}
        {canManage ? (
          <EmptyState
            entity="student"
            title="No students yet"
            body="Students are the people you teach. Add one at a time, or bring in a whole list from a spreadsheet."
            action={<div className="flex flex-wrap justify-center gap-3"><Button variant="primary" onClick={onAdd}>Add student</Button><Button variant="outline" onClick={onImport}>Import a list</Button></div>}
          />
        ) : (
          <EmptyState entity="student" title="No students on your courses yet." body="An admin adds students and puts them on your courses." />
        )}
      </div>
    )
  }

  const filtering = Boolean(filters.q || filters.status !== 'all' || activeFilters.length)
  return (
    <div className="space-y-4">
      {header}
      <UnderlineTabs
        label="Student status"
        idPrefix="students"
        items={TABS}
        value={filters.status}
        onChange={(id) => onFiltersChange({ status: id as StudentFilters['status'], page: 1 })}
      />
      <div className="flex flex-wrap items-center gap-2">
        <div className="relative min-w-0 flex-1 basis-full sm:max-w-md sm:basis-56">
          <Search aria-hidden="true" className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-dashboard-muted" />
          <input
            ref={searchInputRef}
            type="search"
            aria-label="Search students"
            placeholder="Search by name or email…"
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
          onApply={() => onFiltersChange({ course_id: draft.course_id, tutor_id: draft.tutor_id, page: 1 })}
        >
          <div className="space-y-4">
            <label className="block text-sm font-medium text-dashboard-foreground">Course
              <select className={`${fieldControlClassName} mt-1.5 min-h-11`} value={draft.course_id} onChange={(event) => setDraft((current) => ({ ...current, course_id: event.target.value }))}>
                <option value="">All courses</option>
                {courses.map((course) => <option key={course.id} value={course.id}>{course.name}</option>)}
              </select>
            </label>
            {tutors.length > 0 ? (
              <label className="block text-sm font-medium text-dashboard-foreground">Tutor
                <select className={`${fieldControlClassName} mt-1.5 min-h-11`} value={draft.tutor_id} onChange={(event) => setDraft((current) => ({ ...current, tutor_id: event.target.value }))}>
                  <option value="">All tutors</option>
                  {tutors.map((tutor) => <option key={tutor.id} value={tutor.id}>{tutor.name}</option>)}
                </select>
              </label>
            ) : null}
          </div>
        </FilterSheet>
        {canManage ? (
          <Menu
            label="List actions"
            triggerVariant="outline"
            trigger={<Ellipsis aria-hidden="true" className="size-5" />}
            items={[{ label: 'Export as CSV', onSelect: onExport }]}
          />
        ) : null}
      </div>
      <ActiveFilterChips
        filters={activeFilters}
        onRemove={(key) => { setDraft((current) => ({ ...current, [key]: '' })); onFiltersChange({ [key]: '', page: 1 }) }}
      />
      <TabPanel idPrefix="students" id={filters.status} active>
        {state.kind === 'loading' ? (
          <SkeletonGroup label="Loading students" className="space-y-2">
            {[0, 1, 2].map((row) => <Skeleton key={row} className="h-16 w-full rounded-dashboard-panel" />)}
          </SkeletonGroup>
        ) : state.kind === 'error' ? (
          <ErrorState message="We couldn't load your students." onRetry={onRetry} />
        ) : state.list.rows.length === 0 ? (
          <section className="rounded-dashboard-panel border border-dashboard-outline bg-dashboard-surface px-4 py-14 text-center">
            <p className="font-medium text-dashboard-foreground">{filters.q ? `No students match "${filters.q}".` : filtering ? 'No students match these filters.' : 'No students here.'}</p>
            <Button className="mt-4" variant="outline" onClick={() => { setSearchValue(''); setDraft({ course_id: '', tutor_id: '' }); onFiltersChange({ q: '', status: 'all', course_id: '', tutor_id: '', page: 1 }) }}>
              {filters.q ? 'Clear search' : 'Clear filters'}
            </Button>
          </section>
        ) : (
          <>
            <ResponsiveTable<StudentListRow>
              caption="Students"
              rows={state.list.rows}
              getKey={(row) => row.id}
              getHref={(row) => `/dashboard/students/${row.id}`}
              columns={[
                { key: 'student', header: 'Student', cell: (row) => <NameCell student={row} /> },
                { key: 'courses', header: 'Courses', cell: (row) => <CoursesCell student={row} /> },
                { key: 'next', header: 'Next lesson', cell: (row) => <span className={row.next_lesson_at ? '' : 'text-dashboard-muted'}>{formatNextLesson(row.next_lesson_at)}</span> },
                { key: 'recording', header: 'Recording', cell: (row) => <RecordingBadge consented={row.recording_consent} /> },
                { key: 'status', header: 'Status', cell: (row) => <StudentStatusBadge status={row.status} invitedAt={row.invited_at} /> },
              ]}
              card={{
                title: (row) => studentName(row),
                details: (row) => [row.courses.length ? courseSummary(row.courses).shown.map((course) => course.name).join(', ') : 'No course', formatNextLesson(row.next_lesson_at)],
                status: (row) => <StudentStatusBadge status={row.status} invitedAt={row.invited_at} />,
              }}
            />
            {highlightId ? <p className="sr-only" role="status">{studentName(state.list.rows.find((row) => row.id === highlightId) ?? { first_name: 'Student', last_name: '' })} added to the list.</p> : null}
            <p className="mt-4 text-dashboard-small text-dashboard-muted">
              Showing {(state.list.page - 1) * PAGE_SIZE + 1}–{(state.list.page - 1) * PAGE_SIZE + state.list.rows.length} of {state.list.total}
            </p>
            <Pagination page={state.list.page} pageCount={state.list.pageCount} pathname={pathname} search={search} label="Students pages" />
          </>
        )}
      </TabPanel>
    </div>
  )
}
