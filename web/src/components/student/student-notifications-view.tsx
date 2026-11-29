import { Bell } from 'lucide-react'
import { EmptyState, ErrorState } from '@/components/dashboard/async-states'
import { Skeleton, SkeletonGroup } from '@/components/ui/skeleton'
import { cardClassName } from '@/components/ui/card'
import { notificationTime } from '@/lib/student-notification-time'
import type { StudentNotification } from '@/lib/student-app-api'

/**
 * SA-09: what the student was sent, newest first. Only events that exist are
 * listed; each row says what happened and nothing links to a later-step page.
 */
export function StudentNotificationsView({ items, loading, error, onRetry, now }: {
  items: StudentNotification[]
  loading?: boolean
  error?: boolean
  onRetry?: () => void
  now?: Date
}) {
  return (
    <div className="mx-auto w-full max-w-3xl space-y-4 px-dashboard-gutter py-6 sm:py-8">
      <h1 className="text-dashboard-page-title font-medium text-dashboard-foreground md:text-dashboard-page-title-desktop">Notifications</h1>
      {loading ? (
        <SkeletonGroup label="Loading notifications" className="space-y-3">
          {[0, 1, 2].map((row) => <Skeleton key={row} className="h-16 w-full rounded-dashboard-panel" />)}
        </SkeletonGroup>
      ) : error ? <ErrorState size="card" message="We couldn't load your notifications." onRetry={onRetry ?? (() => undefined)} />
        : items.length === 0 ? (
          <EmptyState icon={<Bell aria-hidden="true" className="size-6" />} title="Nothing new yet." body="When your tutor books a lesson or sends something, it will show up here." />
        ) : (
          <ul className={cardClassName({ padding: 'none', className: 'divide-y divide-dashboard-outline' })}>
            {items.map((item) => (
              <li key={item.id} data-unread={item.is_read ? undefined : 'true'} className="flex items-start gap-3 px-5 py-4">
                <span aria-hidden="true" className={`mt-2 size-2 shrink-0 rounded-full ${item.is_read ? 'bg-transparent' : 'bg-dashboard-primary'}`} />
                <div className="min-w-0 flex-1">
                  <p className="text-sm font-semibold text-dashboard-foreground">{item.title}</p>
                  {item.body ? <p className="mt-0.5 text-dashboard-small text-dashboard-muted">{item.body}</p> : null}
                </div>
                <time dateTime={item.created_at} className="shrink-0 text-dashboard-small text-dashboard-muted">{notificationTime(item.created_at, now)}</time>
              </li>
            ))}
          </ul>
        )}
    </div>
  )
}
