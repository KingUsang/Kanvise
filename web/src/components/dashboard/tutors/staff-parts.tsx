'use client'

import { Avatar } from '@/components/ui/avatar'
import { Badge } from '@/components/ui/badge'
import { CourseSwatch, courseColorFor } from '@/components/ui/course-swatch'
import { staffName, type StaffRow } from '@/lib/team-api'

/** Chips beside a name on Tutors and Team: invite state first, then You, Admin, Teaches too. */
export function StaffChips({ row, page }: { row: StaffRow; page: 'tutors' | 'team' }) {
  return (
    <>
      {row.status === 'invited' ? <Badge tone="warning">Invite not accepted</Badge> : null}
      {row.status === 'declined' ? <Badge tone="warning">Invite declined</Badge> : null}
      {row.status === 'removed' ? <Badge>Removed</Badge> : null}
      {row.is_you ? <Badge tone="info">You</Badge> : null}
      {page === 'tutors' && row.is_admin && row.kind === 'person' ? <Badge>Admin</Badge> : null}
      {page === 'team' && row.teaches && row.kind === 'person' ? <Badge>Teaches too</Badge> : null}
    </>
  )
}

export function StaffNameCell({ row, page }: { row: StaffRow; page: 'tutors' | 'team' }) {
  const name = staffName(row)
  return (
    <span className="flex min-w-0 items-center gap-3">
      <Avatar name={name} size="sm" />
      <span className="min-w-0">
        <span className="flex flex-wrap items-center gap-x-2 gap-y-1">
          <span className="truncate">{name}</span>
          <StaffChips row={row} page={page} />
        </span>
        <span className="block truncate text-dashboard-secondary font-normal text-dashboard-muted">{row.email}</span>
      </span>
    </span>
  )
}

/** Course count with the first two swatches (TM-01 Courses column). */
export function CoursesCell({ row }: { row: StaffRow }) {
  if (row.courses.length === 0) return <span className="text-dashboard-muted">None</span>
  return (
    <span className="inline-flex items-center gap-2">
      <span className="inline-flex items-center gap-1">
        {row.courses.slice(0, 2).map((course) => <CourseSwatch key={course.id} color={courseColorFor(course.id)} />)}
      </span>
      <span>{row.courses.length} {row.courses.length === 1 ? 'course' : 'courses'}</span>
    </span>
  )
}
