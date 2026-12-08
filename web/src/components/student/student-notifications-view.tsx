import Link from 'next/link'
import { Bell } from 'lucide-react'
import { EmptyState, ErrorState } from '@/components/dashboard/async-states'
import { Skeleton, SkeletonGroup } from '@/components/ui/skeleton'
import { cardClassName } from '@/components/ui/card'
import { notificationTime } from '@/lib/student-notification-time'
import type { StudentNotification } from '@/lib/student-app-api'

/**
 * SA-09: what the student was sent, newest first. Known events link to the
 * account-scoped page they describe; unknown legacy events remain readable.
 */
export function studentNotificationHref(item: Pick<StudentNotification, 'type' | 'related_entity_id'>): string | null {
  const id = item.related_entity_id
  switch (item.type) {
    case 'live_class_reminder':
    case 'lesson_reminder':
    case 'lesson_reminder_day':
    case 'lesson_started':
    case 'lesson_remind':
      return id ? `/class/${encodeURIComponent(id)}` : null
    case 'class_recap_ready':
      return id ? `/dashboard/student/classes/${encodeURIComponent(id)}/recording` : null
    case 'submission_graded':
    case 'assignment_deadline':
      return '/dashboard/student/assignments'
    case 'mock_published':
      return id ? `/dashboard/student/mocks/${encodeURIComponent(id)}` : null
    case 'mock_fully_graded':
      return id ? `/dashboard/student/mocks/result/${encodeURIComponent(id)}` : null
    case 'starting_check_sent':
    case 'starting_check_reminder':
      return id ? `/dashboard/student/starting-check/${encodeURIComponent(id)}` : null
    case 'homework_set':
    case 'homework_due_changed':
    case 'homework_reminded':
    case 'homework_marked':
    case 'homework_redo':
      return id ? `/dashboard/student/homework/${encodeURIComponent(id)}` : '/dashboard/student/homework'
    case 'quiz_set':
      return id ? `/dashboard/student/quizzes/${encodeURIComponent(id)}` : null
    case 'class_cancelled':
    case 'lesson_summary_completed':
    case 'lesson_summary_edited':
    case 'lesson_missed':
    case 'recording_ready':
      return id ? `/dashboard/student/lessons/${encodeURIComponent(id)}` : null
    default:
      return null
  }
}

export function StudentNotificationsView({ items, loading, error, onRetry, readError, onRetryRead, now }: {
  items: StudentNotification[]
  loading?: boolean
  error?: boolean
  onRetry?: () => void
  readError?: boolean
  onRetryRead?: () => void
  now?: Date
}) {
  return (
    <div className="w-full max-w-4xl space-y-4 px-dashboard-gutter py-6 sm:py-8">
      <h1 className="text-dashboard-page-title font-medium text-dashboard-foreground md:text-dashboard-page-title-desktop">Notifications</h1>
      {loading ? (
        <SkeletonGroup label="Loading notifications" className="space-y-3">
          {[0, 1, 2].map((row) => <Skeleton key={row} className="h-16 w-full rounded-dashboard-panel" />)}
        </SkeletonGroup>
      ) : error ? <ErrorState size="card" message="We couldn't load your notifications." onRetry={onRetry ?? (() => undefined)} />
        : items.length === 0 ? (
          <EmptyState icon={<Bell aria-hidden="true" className="size-6" />} title="You're all caught up." body="When your tutor books a lesson or sends something, it will show up here." />
        ) : (
          <ul className={cardClassName({ padding: 'none', className: 'divide-y divide-dashboard-outline' })}>
            {items.map((item) => (
              <li key={item.id} data-unread={item.is_read ? undefined : 'true'} className="flex items-start gap-3 px-5 py-4">
                <span aria-hidden="true" className={`mt-2 size-2 shrink-0 rounded-full ${item.is_read ? 'bg-transparent' : 'bg-dashboard-primary'}`} />
                <div className="min-w-0 flex-1">
                  <p className={`text-sm text-dashboard-foreground ${item.is_read ? '' : 'font-medium'}`}>{item.title}</p>
                  {item.body ? <p className="mt-0.5 text-dashboard-small text-dashboard-muted">{item.body}</p> : null}
                </div>
                {/* Time and Open share one right-hand column so every row's time lines up. */}
                <div className="flex shrink-0 flex-col items-end">
                  <time dateTime={item.created_at} className="text-dashboard-small text-dashboard-muted">{notificationTime(item.created_at, now)}</time>
                  {studentNotificationHref(item) ? <Link className="-mr-2 inline-flex min-h-11 items-center rounded-lg px-2 text-sm font-medium text-dashboard-primary underline-offset-2 hover:underline focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2" href={studentNotificationHref(item)!}>Open</Link> : null}
                </div>
              </li>
            ))}
          </ul>
        )}
      {readError ? <div role="alert" className="flex flex-wrap items-center justify-between gap-3 rounded-dashboard-panel border border-dashboard-danger/30 bg-dashboard-danger/5 px-4 py-3 text-dashboard-small text-dashboard-danger"><span>Couldn&apos;t mark your notifications as read. Try again.</span><button type="button" onClick={onRetryRead} className="inline-flex min-h-11 items-center rounded-dashboard-control px-3 font-medium underline underline-offset-2">Try again</button></div> : null}
    </div>
  )
}
