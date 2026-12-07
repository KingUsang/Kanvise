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
import { Avatar } from '@/components/ui/avatar'
import { Meter } from '@/components/ui/meter'
import { CalendarDays } from 'lucide-react'
import { ErrorState } from '@/components/dashboard/async-states'
import { useActiveAccountId } from '@/lib/account-preference'
import { MarkingSheet } from './marking-sheet'
import { HomeworkFileList } from './homework-file-list'
import { getHomework, closeHomework, remindStudent, dueDateLabel, type HomeworkDetail } from '@/lib/homework-api'
import { toast } from '@/lib/toast'

type StudentStatus = HomeworkDetail['students'][number]['status']

function studentStatusText(status: StudentStatus, isLate: boolean, days: number): string {
  if (status === 'not_handed_in') return 'Not handed in'
  if (status === 'redo_asked') return 'Redo asked'
  if (status === 'marked') return isLate ? `Marked · ${days} day${days !== 1 ? 's' : ''} late` : 'Marked'
  return isLate ? `Handed in · ${days} day${days !== 1 ? 's' : ''} late` : 'Handed in · on time'
}

function StudentRow({ student, deadlineAt, maxMark, onMark, onRemind, reminding, homeworkClosed }: {
  student: HomeworkDetail['students'][number]
  deadlineAt: string
  maxMark: number | null
  onMark: () => void
  onRemind: () => void
  reminding: boolean
  homeworkClosed: boolean
}) {
  const name = `${student.first_name} ${student.last_name}`.trim() || 'A student'
  // Days late are counted from the deadline to the hand-in, never from today.
  const days = student.submitted_at ? Math.max(1, Math.ceil((new Date(student.submitted_at).getTime() - new Date(deadlineAt).getTime()) / 86_400_000)) : 0
  const statusText = studentStatusText(student.status, student.is_late, days)

  return (
    <li className="flex items-center gap-3 border-t border-dashboard-outline py-3 first:border-t-0">
      <Avatar name={name} size="sm" />
      <span className="min-w-0 flex-1">
        <span className="block truncate text-dashboard-foreground">{name}</span>
        <span className={`block text-dashboard-small ${student.is_late ? 'text-dashboard-warning' : 'text-dashboard-muted'}`}>{statusText}</span>
      </span>
      <div className="flex shrink-0 gap-2">
        {student.status === 'marked' && student.score !== null && maxMark ? (
          <span className="text-dashboard-small text-dashboard-foreground tabular-nums">{student.score}/{maxMark}</span>
        ) : null}
        {student.status === 'handed_in' || student.status === 'redo_asked' ? (
          <Button variant="outline" onClick={onMark}>Mark</Button>
        ) : null}
        {student.status === 'not_handed_in' && !homeworkClosed ? (
          <Button variant="outline" pending={reminding} onClick={onRemind}>Remind</Button>
        ) : null}
      </div>
    </li>
  )
}

// One-to-one (00 decision 1): one student, so no list, counts or averages; their hand-in is the page.
function SoloStudentCard({ student, deadlineAt, maxMark, onMark, homeworkClosed }: {
  student: HomeworkDetail['students'][number]
  deadlineAt: string
  maxMark: number | null
  onMark: () => void
  homeworkClosed: boolean
}) {
  const name = `${student.first_name} ${student.last_name}`.trim() || 'A student'
  const days = student.submitted_at ? Math.max(1, Math.ceil((new Date(student.submitted_at).getTime() - new Date(deadlineAt).getTime()) / 86_400_000)) : 0
  const statusText = studentStatusText(student.status, student.is_late, days)
  const when = (iso: string | null) => iso ? new Intl.DateTimeFormat('en-GB', { weekday: 'short', day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit' }).format(new Date(iso)) : null
  const canMark = student.status === 'handed_in' || student.status === 'redo_asked'
  return (
    <Card aria-labelledby="hw-solo-student">
      <div className="flex items-center gap-3">
        <Avatar name={name} />
        <span className="min-w-0">
          <h2 id="hw-solo-student" className="truncate text-dashboard-section-title font-medium text-dashboard-foreground">{name}</h2>
          <span className={`block text-dashboard-small ${student.is_late ? 'text-dashboard-warning' : 'text-dashboard-muted'}`}>{statusText}</span>
        </span>
      </div>
      <dl className="mt-4 space-y-2 border-t border-dashboard-outline pt-4 text-dashboard-small">
        {student.submitted_at ? <div className="flex justify-between gap-3"><dt className="text-dashboard-muted">Handed in</dt><dd className="text-dashboard-foreground">{when(student.submitted_at)}</dd></div> : null}
        {student.status === 'marked' && student.score !== null && maxMark ? <div className="flex justify-between gap-3"><dt className="text-dashboard-muted">Mark</dt><dd className="text-dashboard-foreground tabular-nums">{student.score}/{maxMark}</dd></div> : null}
        {!student.submitted_at ? <p className="text-dashboard-muted">{homeworkClosed ? 'Closed before anything was handed in.' : 'Nothing handed in yet.'}</p> : null}
      </dl>
      {student.status === 'marked' && student.score !== null && maxMark ? <Meter value={student.score} max={maxMark} tone="success" className="mt-3" /> : null}
      {student.feedback ? (
        <div className="mt-4 rounded-dashboard-control bg-dashboard-surface-hover px-3 py-2.5">
          <p className="text-xs font-medium uppercase tracking-wider text-dashboard-muted">{student.status === 'redo_asked' ? 'Asked to redo' : 'Your feedback'}</p>
          <p className="mt-1 text-dashboard-small text-dashboard-foreground">{student.feedback}</p>
        </div>
      ) : null}
      {canMark ? <Button variant="outline" className="mt-4 w-full" onClick={onMark}>Open hand-in</Button> : null}
      {student.status === 'marked' ? <Button variant="outline" className="mt-4 w-full" onClick={onMark}>View marked work</Button> : null}
    </Card>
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

  const [remindingId, setRemindingId] = useState<string | null>(null)

  async function handleRemind(studentId: string) {
    if (remindingId === studentId) return
    setRemindingId(studentId)
    try {
      await remindStudent(homework.id, studentId)
      toast.success('Reminder sent.')
    } catch {
      toast.error('We couldn\'t send the reminder. Try again.')
    } finally {
      setRemindingId((current) => (current === studentId ? null : current))
    }
  }

  const handed = homework.students.filter((s) => s.status !== 'not_handed_in').length
  const toMark = homework.students.filter((s) => s.status === 'handed_in' || s.status === 'redo_asked').length
  const nextUnmarked = homework.students.find((s) => s.status === 'handed_in' || s.status === 'redo_asked')
  const marked = homework.students.filter((s) => s.status === 'marked' && s.score !== null)
  const solo = homework.students.length === 1 ? homework.students[0] : null
  const maxMark = homework.marking_mode === 'mark' ? homework.max_mark : null
  const avgMark = !solo && homework.marking_mode === 'mark' && marked.length > 0
    ? Math.round((marked.reduce((sum, s) => sum + (s.score ?? 0), 0) / marked.length) * 10) / 10
    : null

  return (
    <div className="space-y-5">
      <PageHeader
        title={homework.title}
        description={solo ? `For ${`${solo.first_name} ${solo.last_name}`.trim() || 'one student'}` : undefined}
        status={<Badge tone={isClosed ? 'neutral' : overdue ? 'warning' : 'info'}>{isClosed ? 'Closed' : overdue ? 'Past due' : 'Open'}</Badge>}
        primaryAction={nextUnmarked
          ? <Button variant="primary" onClick={() => setMarkingStudent(nextUnmarked)}>{solo ? 'Mark' : 'Mark next'}</Button>
          : solo && solo.status === 'not_handed_in' && !isClosed
            ? <Button variant="primary" pending={remindingId === solo.id} onClick={() => void handleRemind(solo.id)}>Remind {solo.first_name || 'them'}</Button>
            : undefined}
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
              <div><dt className="text-dashboard-muted">Due</dt><dd className={`inline-flex items-center gap-1.5 ${overdue ? 'text-dashboard-danger' : 'text-dashboard-foreground'}`}><CalendarDays aria-hidden="true" className="size-4 text-dashboard-muted" />{dueText.replace(/^Due /, '')}</dd></div>
              <div><dt className="text-dashboard-muted">Marking</dt><dd className="text-dashboard-foreground">{homework.marking_mode === 'mark' ? `Out of ${homework.max_mark}` : 'Feedback only'}</dd></div>
              {!solo ? <div><dt className="text-dashboard-muted">Handed in</dt><dd className="text-dashboard-foreground">{handed} of {homework.students.length}</dd></div> : null}
              {!solo && toMark > 0 ? <div><dt className="text-dashboard-muted">To mark</dt><dd className="text-dashboard-primary">{toMark}</dd></div> : null}
              {avgMark !== null ? <div><dt className="text-dashboard-muted">Average mark</dt><dd className="text-dashboard-foreground tabular-nums">{avgMark}/{homework.max_mark}</dd></div> : null}
            </dl>
            {homework.description ? (
              <div className="mt-4 border-t border-dashboard-outline pt-4">
                <h2 className="text-xs font-medium uppercase tracking-wider text-dashboard-muted">Instructions</h2>
                <p className="mt-2 whitespace-pre-line text-dashboard-foreground">{homework.description}</p>
              </div>
            ) : null}
            {homework.files?.length ? (
              <div className="mt-4 border-t border-dashboard-outline pt-4">
                <h2 className="text-xs font-medium uppercase tracking-wider text-dashboard-muted">Files for students</h2>
                <div className="mt-2"><HomeworkFileList files={homework.files} /></div>
              </div>
            ) : null}
          </Card>
        </div>

        <div className="space-y-4">
          {solo ? (
            <SoloStudentCard
              student={solo}
              deadlineAt={homework.deadline_at}
              maxMark={maxMark}
              onMark={() => setMarkingStudent(solo)}
              homeworkClosed={isClosed}
            />
          ) : (
          <Card aria-labelledby="hw-students">
            <div className="flex items-baseline justify-between gap-2">
              <h2 id="hw-students" className="text-dashboard-section-title font-medium text-dashboard-foreground">Students</h2>
              <span className="text-dashboard-small text-dashboard-muted tabular-nums">{handed} of {homework.students.length} handed in</span>
            </div>
            {homework.students.length > 0 ? <Meter value={handed} max={homework.students.length} className="mt-3" /> : null}
            {homework.students.length === 0 ? (
              <p className="mt-3 text-dashboard-muted">No students on this homework.</p>
            ) : (
              <ul className="mt-3">
                {homework.students.map((student) => (
                  <StudentRow
                    key={student.id}
                    student={student}
                    deadlineAt={homework.deadline_at}
                    maxMark={maxMark}
                    onMark={() => setMarkingStudent(student)}
                    onRemind={() => void handleRemind(student.id)}
                    reminding={remindingId === student.id}
                    homeworkClosed={isClosed}
                  />
                ))}
              </ul>
            )}
          </Card>
          )}
        </div>
      </div>

      {markingStudent ? (
        <MarkingSheet
          key={markingStudent.id}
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
