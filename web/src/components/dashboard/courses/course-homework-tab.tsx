'use client'

import Link from 'next/link'
import { useState } from 'react'
import { ClipboardList, Plus } from 'lucide-react'
import { useQuery } from '@tanstack/react-query'
import { Button } from '@/components/ui/button'
import { Badge } from '@/components/ui/badge'
import { Skeleton, SkeletonGroup } from '@/components/ui/skeleton'
import { ErrorState } from '@/components/dashboard/async-states'
import { SetHomeworkDialog } from '@/components/dashboard/homework/set-homework-dialog'
import { listCourseHomework, dueDateLabel, type HomeworkListItem } from '@/lib/homework-api'

/*
 * Course Homework tab (10 HW-02). List of homework for this course.
 * Checked against Bobbin's tutor-course-homework-settled.png and tutor-course-homework-tab.png.
 */

function HomeworkRow({ item }: { item: HomeworkListItem }) {
  const { text: dueText, overdue } = dueDateLabel(item.deadline_at)
  return (
    <tr className="border-t border-dashboard-outline first:border-t-0">
      <td className="py-3 pr-4">
        <Link href={`/dashboard/homework/${item.id}`} className="inline-flex min-h-11 items-center font-semibold text-dashboard-foreground hover:underline focus-visible:outline-2 focus-visible:outline-dashboard-focus">
          {item.title}
        </Link>
      </td>
      <td className="hidden py-3 pr-4 text-dashboard-small sm:table-cell">
        <span className={overdue ? 'font-semibold text-dashboard-danger' : 'text-dashboard-muted'}>{dueText}</span>
      </td>
      <td className="hidden py-3 pr-4 text-dashboard-small text-dashboard-foreground md:table-cell">
        {item.handed_in}
      </td>
      <td className="hidden py-3 pr-4 text-dashboard-small md:table-cell">
        {item.to_mark > 0 ? <span className="font-semibold text-dashboard-primary">{item.to_mark}</span> : <span className="text-dashboard-muted">0</span>}
      </td>
      <td className="py-3 text-right">
        <Badge tone={item.status === 'closed' ? 'neutral' : item.status === 'past_due' ? 'warning' : 'info'}>
          {item.status === 'closed' ? 'Closed' : item.status === 'past_due' ? 'Past due' : 'Open'}
        </Badge>
      </td>
    </tr>
  )
}

export function CourseHomeworkTab({ courseId, active }: { courseId: string; active: boolean }) {
  const [setOpen, setSetOpen] = useState(false)
  const { data, isLoading, isError, refetch } = useQuery({
    queryKey: ['course-homework', courseId],
    queryFn: () => listCourseHomework(courseId),
    staleTime: 60_000,
    enabled: active,
  })

  if (!active) return null

  return (
    <div className="space-y-3">
      <div className="flex items-center justify-end">
        <Button variant="primary" onClick={() => setSetOpen(true)}>
          <Plus aria-hidden="true" className="size-4" />
          Set homework
        </Button>
      </div>

      {isLoading ? (
        <SkeletonGroup label="Loading homework">
          <Skeleton className="h-12 w-full" />
          <Skeleton className="mt-2 h-12 w-full" />
        </SkeletonGroup>
      ) : isError ? (
        <ErrorState message="We couldn't load homework for this course." onRetry={() => void refetch()} />
      ) : (data ?? []).length === 0 ? (
        <div className="flex flex-col items-center gap-3 py-16 text-center">
          <ClipboardList className="size-10 text-dashboard-muted" aria-hidden="true" />
          <div>
            <p className="font-semibold text-dashboard-foreground">No homework set yet.</p>
            <p className="mt-1 text-dashboard-small text-dashboard-muted">Set homework and your students hand in their work here, instead of by WhatsApp.</p>
          </div>
          <Button variant="primary" onClick={() => setSetOpen(true)}>Set homework</Button>
        </div>
      ) : (
        <div className="overflow-x-auto">
          <table className="w-full text-left">
            <thead className="hidden md:table-header-group">
              <tr className="border-b border-dashboard-outline">
                <th className="pb-2 pr-4 text-dashboard-small font-semibold text-dashboard-muted">Title</th>
                <th className="pb-2 pr-4 text-dashboard-small font-semibold text-dashboard-muted hidden sm:table-cell">Due</th>
                <th className="pb-2 pr-4 text-dashboard-small font-semibold text-dashboard-muted hidden md:table-cell">Handed in</th>
                <th className="pb-2 pr-4 text-dashboard-small font-semibold text-dashboard-muted hidden md:table-cell">To mark</th>
                <th className="pb-2 text-right text-dashboard-small font-semibold text-dashboard-muted">Status</th>
              </tr>
            </thead>
            <tbody>
              {(data ?? []).map((item) => <HomeworkRow key={item.id} item={item} />)}
            </tbody>
          </table>
        </div>
      )}

      {setOpen ? (
        <SetHomeworkDialog
          open
          courseId={courseId}
          onClose={() => setSetOpen(false)}
          onSuccess={() => { void refetch(); setSetOpen(false) }}
        />
      ) : null}
    </div>
  )
}
