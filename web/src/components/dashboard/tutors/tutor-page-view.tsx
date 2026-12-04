'use client'

import Link from 'next/link'
import { CourseSwatch, courseColorOf } from '@/components/ui/course-swatch'
import { Mail } from 'lucide-react'
import { Avatar } from '@/components/ui/avatar'
import { Button } from '@/components/ui/button'
import { PageHeader } from '@/components/ui/page-header'
import { Skeleton, SkeletonGroup } from '@/components/ui/skeleton'
import { ErrorState } from '@/components/dashboard/async-states'
import { staffName, type StaffRow } from '@/lib/team-api'
import { localTimeIn } from '@/lib/student-format'
import { StaffChips } from './staff-parts'
import type { TutorRowAction } from './tutors-list-view'

export type TutorPageState =
  | { kind: 'loading' }
  | { kind: 'error' }
  | { kind: 'ready'; row: StaffRow }

/** Actions ▾ of the tutor page (TM-04). Edit is its own button. */
export function tutorPageActions(row: StaffRow, onAction: (action: TutorRowAction, row: StaffRow) => void) {
  const item = (label: string, action: TutorRowAction, tone?: 'danger') => ({ label, tone, onSelect: () => onAction(action, row) })
  if (row.status === 'removed') return [item('Invite again', 'invite-again')]
  if (row.status === 'declined') return [item('Invite again', 'invite-again'), item('Remove', 'remove', 'danger')]
  return [
    ...(row.status === 'invited' ? [item('Resend invite', 'resend')] : []),
    row.is_admin && row.kind === 'person' ? item('Stop teaching', 'stop-teaching', 'danger') : item(row.kind === 'invitation' ? 'Remove' : 'Remove from agency', 'remove', 'danger'),
  ]
}

/** Tutor page (TM-04). Only the Summary tab exists until lessons, summaries and attendance ship, so there is no tab strip. */
export function TutorPageView({ state, onAction, onRetry }: {
  state: TutorPageState
  onAction: (action: TutorRowAction, row: StaffRow) => void
  onRetry: () => void
}) {
  if (state.kind === 'loading') {
    return (
      <SkeletonGroup label="Loading tutor" className="space-y-5">
        <div className="flex items-center gap-4 border-b border-dashboard-outline pb-5">
          <Skeleton className="size-14 rounded-full" />
          <div className="flex-1 space-y-2.5"><Skeleton className="h-7 w-56 max-w-full" /><Skeleton className="h-4 w-72 max-w-full" /></div>
        </div>
        <div className="grid grid-cols-[minmax(0,1fr)] gap-4 lg:grid-cols-2">
          {[2, 3].map((lines) => (
            <div key={lines} className="rounded-dashboard-panel border border-dashboard-outline bg-dashboard-surface p-4">
              <Skeleton className="mb-4 h-4 w-28" />
              <div className="space-y-2.5">{Array.from({ length: lines }, (_, i) => <Skeleton key={i} className={`h-4 ${i === lines - 1 ? 'w-2/3' : 'w-full'}`} />)}</div>
            </div>
          ))}
        </div>
      </SkeletonGroup>
    )
  }
  if (state.kind === 'error') return <ErrorState message="Couldn't load this tutor. Try again." onRetry={onRetry} />
  const { row } = state
  const name = staffName(row)
  const clock = localTimeIn(row.timezone)
  return (
    <div className="space-y-6">
      <p><Link href="/dashboard/tutors" className="text-dashboard-small font-medium text-dashboard-primary hover:underline">Tutors</Link></p>
      <PageHeader
        title={name}
        leading={<Avatar name={name} size="lg" />}
        status={<span className="flex flex-wrap gap-2"><StaffChips row={row} page="tutors" /></span>}
        primaryAction={row.status === 'removed' ? undefined : <Button variant="outline" onClick={() => onAction('edit', row)}>Edit</Button>}
        phonePrimary="full-width"
        menuItems={tutorPageActions(row, onAction)}
      />
      <div className="grid gap-6 lg:grid-cols-[minmax(0,2fr)_minmax(0,1fr)]">
        <section aria-labelledby="tutor-courses" className="rounded-dashboard-panel border border-dashboard-outline bg-dashboard-surface p-5">
          <h2 id="tutor-courses" className="text-dashboard-section-title font-medium text-dashboard-foreground">Courses</h2>
          {row.courses.length === 0 ? (
            <p className="mt-3 text-dashboard-small text-dashboard-muted">No courses yet.</p>
          ) : (
            <ul className="mt-3 divide-y divide-dashboard-outline">
              {row.courses.map((course) => (
                <li key={course.id} className="flex items-center gap-3 py-3">
                  <CourseSwatch color={courseColorOf(course)} />
                  <Link href={`/dashboard/courses/${course.id}`} className="min-w-0 flex-1 truncate font-medium hover:underline">{course.name}</Link>
                </li>
              ))}
            </ul>
          )}
        </section>
        <section aria-labelledby="tutor-contact" className="rounded-dashboard-panel border border-dashboard-outline bg-dashboard-surface p-5">
          <h2 id="tutor-contact" className="text-dashboard-section-title font-medium text-dashboard-foreground">Contact</h2>
          <p className="mt-3 flex items-center gap-2 text-dashboard-small">
            <Mail aria-hidden="true" className="size-4 text-dashboard-muted" />
            <a href={`mailto:${row.email}`} className="min-w-0 truncate text-dashboard-primary hover:underline">{row.email}</a>
          </p>
          {clock ? <p className="mt-2 text-dashboard-small text-dashboard-muted">{clock}</p> : null}
        </section>
      </div>
    </div>
  )
}
