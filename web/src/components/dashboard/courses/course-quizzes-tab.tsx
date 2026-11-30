'use client'

import Link from 'next/link'
import { useState } from 'react'
import { HelpCircle, Plus } from 'lucide-react'
import { useQuery } from '@tanstack/react-query'
import { Button } from '@/components/ui/button'
import { Badge } from '@/components/ui/badge'
import { Skeleton, SkeletonGroup } from '@/components/ui/skeleton'
import { ErrorState } from '@/components/dashboard/async-states'
import { NewQuizDialog } from '@/components/dashboard/quizzes/new-quiz-dialog'
import { listCourseQuizzes, type QuizListItem } from '@/lib/quizzes-api'

/*
 * Course Quizzes tab (11 QZ-01, QZ-06 Lists). Checked against Bobbin's empty state shape.
 */

function QuizRow({ item }: { item: QuizListItem }) {
  return (
    <tr className="border-t border-dashboard-outline first:border-t-0">
      <td className="py-3 pr-4">
        <Link href={`/dashboard/quizzes/${item.id}`} className="inline-flex min-h-11 items-center font-semibold text-dashboard-foreground hover:underline focus-visible:outline-2 focus-visible:outline-dashboard-focus">
          {item.title || 'Untitled quiz'}
        </Link>
      </td>
      <td className="hidden py-3 pr-4 text-dashboard-small text-dashboard-muted sm:table-cell">
        {item.due_at ? new Intl.DateTimeFormat('en-GB', { day: 'numeric', month: 'short' }).format(new Date(item.due_at)) : ''}
      </td>
      <td className="hidden py-3 pr-4 text-dashboard-small text-dashboard-muted md:table-cell">
        {item.attempts.done} of {item.attempts.total} done
      </td>
      <td className="py-3 text-right">
        <Badge tone={item.status === 'closed' ? 'neutral' : item.status === 'draft' ? 'neutral' : 'info'}>
          {item.status === 'closed' ? 'Closed' : item.status === 'draft' ? 'Draft' : 'Sent'}
        </Badge>
      </td>
    </tr>
  )
}

export function CourseQuizzesTab({ courseId, active }: { courseId: string; active: boolean }) {
  const [newOpen, setNewOpen] = useState(false)
  const { data, isLoading, isError, refetch } = useQuery({
    queryKey: ['course-quizzes', courseId],
    queryFn: () => listCourseQuizzes(courseId),
    staleTime: 60_000,
    enabled: active,
  })

  if (!active) return null

  return (
    <div className="space-y-3">
      <div className="flex items-center justify-end">
        <Button variant="primary" onClick={() => setNewOpen(true)}>
          <Plus aria-hidden="true" className="size-4" />
          New quiz
        </Button>
      </div>

      {isLoading ? (
        <SkeletonGroup label="Loading quizzes">
          <Skeleton className="h-12 w-full" />
          <Skeleton className="mt-2 h-12 w-full" />
        </SkeletonGroup>
      ) : isError ? (
        <ErrorState message="We couldn't load quizzes for this course." onRetry={() => void refetch()} />
      ) : (data ?? []).length === 0 ? (
        <div className="flex flex-col items-center gap-3 py-16 text-center">
          <HelpCircle className="size-10 text-dashboard-muted" aria-hidden="true" />
          <div>
            <p className="font-semibold text-dashboard-foreground">No quizzes yet.</p>
            <p className="mt-1 text-dashboard-small text-dashboard-muted">Write a short check of what your students know.</p>
          </div>
          <Button variant="primary" onClick={() => setNewOpen(true)}>New quiz</Button>
        </div>
      ) : (
        <div className="overflow-x-auto">
          <table className="w-full text-left">
            <thead className="hidden md:table-header-group">
              <tr className="border-b border-dashboard-outline">
                <th className="pb-2 pr-4 text-dashboard-small font-semibold text-dashboard-muted">Title</th>
                <th className="pb-2 pr-4 text-dashboard-small font-semibold text-dashboard-muted hidden sm:table-cell">Due</th>
                <th className="pb-2 pr-4 text-dashboard-small font-semibold text-dashboard-muted hidden md:table-cell">Progress</th>
                <th className="pb-2 text-right text-dashboard-small font-semibold text-dashboard-muted">Status</th>
              </tr>
            </thead>
            <tbody>
              {(data ?? []).map((item) => <QuizRow key={item.id} item={item} />)}
            </tbody>
          </table>
        </div>
      )}

      {newOpen ? (
        <NewQuizDialog
          open
          courseId={courseId}
          onClose={() => setNewOpen(false)}
          onCreated={(id) => { setNewOpen(false); window.location.assign(`/dashboard/quizzes/${id}`) }}
        />
      ) : null}
    </div>
  )
}
