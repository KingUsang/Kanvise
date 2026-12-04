'use client'

import Link from 'next/link'
import { useState } from 'react'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { Button, LinkButton } from '@/components/ui/button'
import { Card } from '@/components/ui/card'
import { PageHeader } from '@/components/ui/page-header'
import { Skeleton, SkeletonGroup } from '@/components/ui/skeleton'
import { Badge } from '@/components/ui/badge'
import { AlertDialog } from '@/components/ui/dialog'
import { ErrorState } from '@/components/dashboard/async-states'
import { useActiveAccountId } from '@/lib/account-preference'
import { MarkingSheet } from './marking-sheet'
import { getHomework, closeHomework, remindStudent, dueDateLabel, type HomeworkDetail } from '@/lib/homework-api'
import { toast } from '@/lib/toast'

type StudentStatus = HomeworkDetail['students'][number]['status']

function studentStatusText(status: StudentStatus, isLate: boolean, days: number): string {
  if (status === 'not_handed_in') return 'Not handed in'
  if (status === 'redo_asked') return 'Redo asked'
  if (status === 'marked') return isLate ? `Marked · ${days} day${days !== 1 ? 's' : ''} late` : 'Marked'
  return isLate ? `Handed in · ${days} day${days !== 1 ? 's' : ''} late` : 'Handed in · on time'
}

function StudentRow({ student, deadlineAt, onMark, onRemind, homeworkClosed }: {
  student: HomeworkDetail['students'][number]
  deadlineAt: string
  onMark: () => void
  onRemind: () => void
  homeworkClosed: boolean
}) {
  const name = `${student.first_name} ${student.last_name}`.trim() || 'A student'
  // Days late are counted from the deadline to the hand-in, never from today.
  const days = student.submitted_at ? Math.max(1, Math.ceil((new Date(student.submitted_at).getTime() - new Date(deadlineAt).getTime()) / 86_400_000)) : 0
  const statusText = studentStatusText(student.status, student.is_late, days)

  return (
    <li className="flex items-center justify-between gap-3 border-t border-dashboard-outline py-3 first:border-t-0">
      <span className="min-w-0">
        <span className="block truncate font-medium text-dashboard-foreground">{name}</span>
        <span className="block text-dashboard-small text-dashboard-muted">{statusText}</span>
      </span>
      <div className="flex shrink-0 gap-2">
        {student.status === 'handed_in' || student.status === 'redo_asked' ? (
          <Button variant="outline" onClick={onMark}>Mark</Button>
        ) : null}
        {student.status === 'not_handed_in' && !homeworkClosed ? (
          <Button variant="outline" onClick={onRemind}>Remind</Button>
        ) : null}
      </div>
    </li>
  )
}

function HomeworkPageReady({ homework, onRefetch }: { homework: HomeworkDetail; onRefetch: () => void }) {
  const [markingStudent, setMarkingStudent] = useState<HomeworkDetail['students'][number] | null>(null)
  const { text: dueText, overdue } = dueDateLabel(homework.deadline_at)
  const isClosed = homework.status === 'closed'
  const [confirmClose, setConfirmClose] = useState(false)
  const [closing, setClosing] = useState(false)

  async function handleClose() {
    setClosing(true)
    try {
      await closeHomework(homework.id)
      toast.success('Homework closed.')
      setConfirmClose(false)
      onRefetch()
    } catch {
      toast.error('We couldn\'t close the homework. Try again.')
    } finally {
      setClosing(false)
    }
  }

  async function handleRemind(studentId: string) {
    try {
      await remindStudent(homework.id, studentId)
      toast.success('Reminder sent.')
    } catch {
      toast.error('We couldn\'t send the reminder. Try again.')
    }
  }

  const handed = homework.students.filter((s) => s.status !== 'not_handed_in').length
  const toMark = homework.students.filter((s) => s.status === 'handed_in' || s.status === 'redo_asked').length
  const nextUnmarked = homework.students.find((s) => s.status === 'handed_in' || s.status === 'redo_asked')

  return (
    <div className="space-y-5">
      <PageHeader
        title={homework.title}
        status={<Badge tone={isClosed ? 'neutral' : overdue ? 'warning' : 'info'}>{isClosed ? 'Closed' : overdue ? 'Past due' : 'Open'}</Badge>}
        primaryAction={nextUnmarked ? <Button variant="primary" onClick={() => setMarkingStudent(nextUnmarked)}>Mark next</Button> : undefined}
        menuItems={!isClosed ? [{ label: 'Close', onSelect: () => setConfirmClose(true) }] : []}
      />
      <AlertDialog
        open={confirmClose}
        title="Close this homework?"
        description="No more hand-ins will be accepted."
        confirmLabel="Close homework"
        onConfirm={() => void handleClose()}
        onCancel={() => setConfirmClose(false)}
        pending={closing}
      />

      <div className="grid grid-cols-[minmax(0,1fr)] gap-4 lg:grid-cols-[minmax(0,2fr)_minmax(0,1fr)]">
        <div className="space-y-4">
          <Card aria-labelledby="hw-details">
            <dl className="flex flex-wrap gap-x-6 gap-y-2 text-dashboard-small">
              <div><dt className="text-dashboard-muted">Due</dt><dd className={overdue ? 'font-medium text-dashboard-danger' : 'text-dashboard-foreground'}>{dueText.replace(/^Due /, '')}</dd></div>
              <div><dt className="text-dashboard-muted">Marking</dt><dd className="text-dashboard-foreground">{homework.marking_mode === 'mark' ? `Out of ${homework.max_mark}` : 'Feedback only'}</dd></div>
              <div><dt className="text-dashboard-muted">Handed in</dt><dd className="text-dashboard-foreground">{handed} of {homework.students.length}</dd></div>
              {toMark > 0 ? <div><dt className="text-dashboard-muted">To mark</dt><dd className="font-medium text-dashboard-primary">{toMark}</dd></div> : null}
            </dl>
            {homework.description ? (
              <div className="mt-4 border-t border-dashboard-outline pt-4">
                <p className="whitespace-pre-line text-dashboard-foreground">{homework.description}</p>
              </div>
            ) : null}
          </Card>
        </div>

        <div className="space-y-4">
          <Card aria-labelledby="hw-students">
            <h2 id="hw-students" className="text-dashboard-section-title font-medium text-dashboard-foreground">Students</h2>
            {homework.students.length === 0 ? (
              <p className="mt-3 text-dashboard-muted">No students on this homework.</p>
            ) : (
              <ul className="mt-3">
                {homework.students.map((student) => (
                  <StudentRow
                    key={student.id}
                    student={student}
                    deadlineAt={homework.deadline_at}
                    onMark={() => setMarkingStudent(student)}
                    onRemind={() => void handleRemind(student.id)}
                    homeworkClosed={isClosed}
                  />
                ))}
              </ul>
            )}
          </Card>
        </div>
      </div>

      {markingStudent ? (
        <MarkingSheet
          homework={homework}
          student={markingStudent}
          onClose={() => { setMarkingStudent(null); onRefetch() }}
          onNext={() => {
            const idx = homework.students.indexOf(markingStudent)
            const remaining = homework.students.slice(idx + 1).find((s) => s.status === 'handed_in' || s.status === 'redo_asked')
            if (remaining) { setMarkingStudent(remaining); onRefetch() }
            else { setMarkingStudent(null); onRefetch() }
          }}
        />
      ) : null}
    </div>
  )
}

export function HomeworkPageClient({ homeworkId }: { homeworkId: string }) {
  const queryClient = useQueryClient()
  const accountId = useActiveAccountId()
  const { data, isLoading, isError, refetch } = useQuery({
    queryKey: ['homework', accountId ?? null, homeworkId],
    queryFn: () => getHomework(homeworkId),
    staleTime: 30_000,
  })

  if (isLoading) {
    return (
      <SkeletonGroup label="Loading homework">
        <Skeleton className="h-10 w-64" />
        <Skeleton className="mt-4 h-40 w-full rounded-dashboard-panel" />
      </SkeletonGroup>
    )
  }
  if (isError || !data) {
    return <ErrorState message="We couldn't load this homework." onRetry={() => void refetch()} />
  }

  return (
    <HomeworkPageReady
      homework={data}
      onRefetch={() => { void queryClient.invalidateQueries({ queryKey: ['homework', accountId ?? null, homeworkId] }) }}
    />
  )
}
