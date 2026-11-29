'use client'

import Link from 'next/link'
import { CalendarDays, ChevronLeft } from 'lucide-react'
import { CourseSwatch, courseColorOf } from '@/components/ui/course-swatch'
import { PageHeader } from '@/components/ui/page-header'
import { Skeleton, SkeletonGroup } from '@/components/ui/skeleton'
import { StatusChip } from '@/components/ui/status-chip'
import { Avatar } from '@/components/ui/avatar'
import { Card } from '@/components/ui/card'
import { EmptyState, ErrorState, StaleDataNotice } from '@/components/dashboard/async-states'
import { chipStatus } from '@/lib/lessons-format'
import { StudentSummaryBody } from '@/components/dashboard/lessons/summary/summary-preview'
import { viewFromStudent } from '@/components/dashboard/lessons/summary/summary-model'
import { longDay, OFFLINE_LESSON, studentTimeRange, tutorTimeLine, tutorFirst, tutorFullName, type StudentLessonDetail } from '@/lib/student-lessons'

export type StudentLessonState =
  | { kind: 'loading' }
  | { kind: 'error' }
  | { kind: 'notFound' }
  | { kind: 'ready'; lesson: StudentLessonDetail; refreshFailed?: boolean }

export function StudentLessonSkeleton() {
  return (
    <SkeletonGroup label="Loading lesson" className="space-y-4">
      <Skeleton className="h-8 w-56 max-w-full" />
      <Skeleton className="h-5 w-40 max-w-full" />
      <Skeleton className="h-40 w-full rounded-dashboard-panel" />
    </SkeletonGroup>
  )
}

/** The line under the facts for the states that need one (09 SA-05). */
function notice(lesson: StudentLessonDetail) {
  const tutor = tutorFirst(lesson.tutor)
  switch (lesson.status) {
    case 'cancelled': return { title: 'This lesson was cancelled.', body: lesson.cancel_reason }
    case 'not_held': return { title: "This lesson didn't go ahead.", body: `${tutor} will be in touch about a new time.` }
    case 'missed': return { title: 'You missed this lesson.', body: null }
    case 'awaiting_summary': return { title: `${tutor} hasn't added a summary yet.`, body: null }
    default: return null
  }
}

function Fact({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div className="flex flex-col gap-0.5 py-3 sm:flex-row sm:gap-4">
      <dt className="w-28 shrink-0 text-dashboard-small text-dashboard-muted">{label}</dt>
      <dd className="min-w-0 break-words text-dashboard-foreground">{children}</dd>
    </div>
  )
}

/** SA-05. The summary shows once the tutor has completed it. The Recording card is here (step 5). No calendar file or homework card: those arrive with later steps. */
export function StudentLessonView({ state, onRetry, online = true, zone, recording }: {
  state: StudentLessonState
  onRetry: () => void
  online?: boolean
  zone?: string
  /** The Recording card (17 REC-08), made by the page that can load it. Shown only once the lesson has ended. */
  recording?: React.ReactNode
}) {
  const back = (
    <Link href="/dashboard/student/lessons" className="inline-flex min-h-11 items-center gap-1 text-dashboard-small font-semibold text-dashboard-primary hover:underline focus-visible:outline-2 focus-visible:outline-dashboard-focus">
      <ChevronLeft aria-hidden="true" className="size-4" />Lessons
    </Link>
  )
  const frame = (children: React.ReactNode) => <div className="mx-auto w-full max-w-3xl space-y-4 px-dashboard-gutter py-4 sm:py-6">{back}{children}</div>
  if (state.kind === 'loading') return frame(<StudentLessonSkeleton />)
  if (state.kind === 'notFound') return frame(<EmptyState entity="lesson" title="We couldn't find that lesson." body="It may have been removed, or it isn't one of yours." />)
  if (state.kind === 'error') return frame(<ErrorState message={online ? "We couldn't load this lesson." : OFFLINE_LESSON} onRetry={onRetry} />)
  const { lesson } = state
  const note = notice(lesson)
  const tutor = tutorFullName(lesson.tutor)
  const theirTime = tutorTimeLine(lesson, zone)
  const cancelled = lesson.status === 'cancelled'
  return frame(
    <>
      {!online ? <p role="status" className="text-dashboard-secondary text-dashboard-warning">You&apos;re offline. You&apos;re seeing what was loaded before.</p> : null}
      {state.refreshFailed && online ? <StaleDataNotice onRetry={onRetry} /> : null}
      <PageHeader
        title={<span className={cancelled ? 'line-through' : ''}>{lesson.topic?.title ?? lesson.title}</span>}
        leading={<CourseSwatch color={courseColorOf({ id: lesson.course?.id ?? lesson.id, colour: lesson.course?.colour ?? null })} size="lg" />}
        status={<StatusChip status={chipStatus(lesson)} />}
      />
      {note ? (
        <Card role="status" aria-label={note.title} className="space-y-1">
          <p className="font-semibold text-dashboard-foreground">{note.title}</p>
          {note.body ? <p className="text-dashboard-small text-dashboard-muted">{note.body}</p> : null}
        </Card>
      ) : null}
      <Card padding="none" className="px-4">
        <dl className="divide-y divide-dashboard-outline">
          <Fact label="Date"><span className="inline-flex items-center gap-2"><CalendarDays aria-hidden="true" className="size-4 text-dashboard-muted" />{longDay(lesson.scheduled_at, zone)}</span></Fact>
          <Fact label="Time">{studentTimeRange(lesson, zone)}{theirTime ? ' your time' : ''}{theirTime ? <span className="block text-dashboard-small text-dashboard-muted">{theirTime}</span> : null}</Fact>
          {lesson.course ? <Fact label="Course"><Link href={`/dashboard/student/courses/${lesson.course.id}`} className="inline-flex min-h-11 items-center font-semibold text-dashboard-primary hover:underline focus-visible:outline-2 focus-visible:outline-dashboard-focus">{lesson.course.name}</Link></Fact> : null}
          {tutor ? <Fact label="Tutor"><span className="inline-flex items-center gap-2"><Avatar name={tutor} size="sm" />{tutor}</span></Fact> : null}
        </dl>
      </Card>
      {lesson.status === 'complete' && lesson.summary && typeof lesson.summary === 'object' ? (
        <Card aria-labelledby="student-summary" className="space-y-4">
          <div>
            <h2 id="student-summary" className="text-dashboard-section-title font-semibold text-dashboard-foreground">Summary</h2>
            {lesson.summary.edited_at ? <p className="text-dashboard-small text-dashboard-muted">Edited {new Date(lesson.summary.edited_at).toLocaleString('en-US', { day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit', timeZone: zone })}</p> : null}
          </div>
          <StudentSummaryBody view={viewFromStudent(lesson.summary, lesson.topic?.title ?? lesson.title, longDay(lesson.scheduled_at, zone))} />
        </Card>
      ) : null}
      {lesson.status === 'awaiting_summary' || lesson.status === 'complete' ? recording : null}
    </>,
  )
}
