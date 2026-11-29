'use client'

import Link from 'next/link'
import { ChevronRight } from 'lucide-react'
import { CourseSwatch, courseColorOf } from '@/components/ui/course-swatch'
import { fieldControlClassName } from '@/components/ui/field'
import { PageTitle } from '@/components/ui/page-title'
import { Skeleton, SkeletonGroup } from '@/components/ui/skeleton'
import { EmptyState, ErrorState, StaleDataNotice } from '@/components/dashboard/async-states'
import {
  ALL_TUTORS, filterByTutor, groupByAccount, NO_COURSES_TITLE, progressLine, tutorNames,
  type StudentCourseAccount, type StudentCourseCard,
} from '@/lib/student-courses'

export type StudentCoursesState =
  | { kind: 'loading' }
  | { kind: 'error' }
  | { kind: 'ready'; courses: StudentCourseCard[]; refreshFailed?: boolean }

export const OFFLINE_COURSES = "You're offline. Connect to see your courses."

/** Skeleton from the first paint (SH-09). */
export function StudentCoursesSkeleton() {
  return (
    <SkeletonGroup label="Loading courses" className="space-y-4">
      <Skeleton className="h-8 w-40 max-w-full" />
      {[0, 1, 2].map((n) => <Skeleton key={n} className="h-28 w-full rounded-dashboard-panel" />)}
    </SkeletonGroup>
  )
}

function CourseCardLink({ course }: { course: StudentCourseCard }) {
  const tutors = tutorNames(course.tutors)
  return (
    <li>
      <Link
        href={`/dashboard/student/courses/${course.id}`}
        className="flex min-h-11 items-center gap-3 rounded-dashboard-panel border border-dashboard-outline bg-dashboard-surface p-4 shadow-dashboard-card hover:bg-dashboard-surface-hover focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-dashboard-focus"
      >
        <CourseSwatch color={courseColorOf({ id: course.id, colour: course.colour })} size="lg" />
        <span className="min-w-0 flex-1">
          <span className="block truncate font-semibold text-dashboard-foreground">{course.name}</span>
          {tutors ? <span className="block truncate text-dashboard-secondary text-dashboard-muted">{tutors}</span> : null}
          <span className="mt-1 block text-dashboard-small text-dashboard-foreground">{course.progress ? progressLine(course.progress) : 'No plan yet'}</span>
          {course.next_topic ? <span className="block truncate text-dashboard-small text-dashboard-muted">Next: {course.next_topic}</span> : null}
        </span>
        <ChevronRight aria-hidden="true" className="size-5 shrink-0 text-dashboard-muted" />
      </Link>
    </li>
  )
}

/** SA-07: a card per course, grouped under each tutor or agency when there are several, with the tutor filter above. */
export function StudentCoursesView({ state, selectedTutor, onSelectTutor, onRetry, online = true }: {
  state: StudentCoursesState
  /** The tutor or agency chosen in Me (an account id), or null for All tutors. */
  selectedTutor: string | null
  onSelectTutor: (accountId: string | null) => void
  onRetry: () => void
  online?: boolean
}) {
  const shell = (children: React.ReactNode) => <div className="mx-auto w-full max-w-3xl space-y-5 px-dashboard-gutter py-6 sm:py-8">{children}</div>
  if (state.kind === 'loading') return shell(<StudentCoursesSkeleton />)
  if (state.kind === 'error') {
    return shell(<><PageTitle>Courses</PageTitle><ErrorState message={online ? "We couldn't load your courses." : OFFLINE_COURSES} onRetry={onRetry} /></>)
  }
  const { courses } = state
  const accounts: StudentCourseAccount[] = groupByAccount(courses).map((group) => group.account)
  const shown = filterByTutor(courses, selectedTutor)
  const groups = groupByAccount(shown)
  const chosen = accounts.some((account) => account.id === selectedTutor) ? selectedTutor : null
  return shell(
    <>
      <PageTitle>Courses</PageTitle>
      {!online ? <p role="status" className="text-dashboard-secondary text-dashboard-warning">You&apos;re offline. You&apos;re seeing what was loaded before.</p> : null}
      {state.refreshFailed && online ? <StaleDataNotice onRetry={onRetry} /> : null}
      {courses.length === 0 ? (
        <EmptyState entity="course" title={NO_COURSES_TITLE} body="When your tutor adds you to a course, it shows up here with what you're learning." />
      ) : (
        <>
          {accounts.length > 1 ? (
            <label className="block">
              <span className="mb-1 block text-dashboard-small font-semibold text-dashboard-foreground">Tutor</span>
              <select
                value={chosen ?? ''}
                onChange={(event) => onSelectTutor(event.target.value || null)}
                className={`${fieldControlClassName} min-h-11 w-full sm:w-72`}
              >
                <option value="">{ALL_TUTORS}</option>
                {accounts.map((account) => <option key={account.id} value={account.id}>{account.name}</option>)}
              </select>
            </label>
          ) : null}
          {groups.map((group) => (
            <section key={group.account.id} aria-label={groups.length > 1 || accounts.length > 1 ? group.account.name : 'Your courses'} className="space-y-3">
              {accounts.length > 1 ? <h2 className="text-dashboard-section-title font-semibold text-dashboard-foreground">{group.account.name}</h2> : null}
              <ul className="space-y-3">{group.courses.map((course) => <CourseCardLink key={course.id} course={course} />)}</ul>
            </section>
          ))}
        </>
      )}
    </>,
  )
}
