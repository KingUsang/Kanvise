'use client'

import { useState } from 'react'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { KaviMark } from '@/components/onboarding/kavi-line'
import { Button } from '@/components/ui/button'
import { Card } from '@/components/ui/card'
import { PageHeader } from '@/components/ui/page-header'
import { Skeleton, SkeletonGroup } from '@/components/ui/skeleton'
import { Badge } from '@/components/ui/badge'
import { AlertDialog } from '@/components/ui/dialog'
import { Avatar } from '@/components/ui/avatar'
import { Meter } from '@/components/ui/meter'
import { CalendarDays } from 'lucide-react'
import { ErrorState } from '@/components/dashboard/async-states'
import { setTopicStatus } from '@/lib/course-plan-api'
import { submitKaviFeedback } from '@/lib/kavi/api'
import { useKaviAvailability } from '@/lib/kavi/hooks'
import { getQuiz, closeQuiz, type QuizDetail } from '@/lib/quizzes-api'
import { toast } from '@/lib/toast'
import { useActiveAccountId } from '@/lib/account-preference'
import { QuizBuilder } from './quiz-builder'
import { QuizSettings } from './quiz-settings'

/*
 * QZ-06 · Quiz results page (11 QZ-06).
 */

function StudentAttemptRow({ student, questions }: { student: QuizDetail['students'][number]; questions: QuizDetail['questions'] }) {
  const name = `${student.first_name} ${student.last_name}`.trim() || 'A student'
  const statusText = student.status === 'done' ? 'Done' : student.status === 'in_progress' ? 'In progress' : 'Not started'
  return (
    <tr className="border-t border-dashboard-outline first:border-t-0">
      <td className="py-3 pr-4 text-dashboard-foreground">
        <span className="flex items-center gap-3">
          <Avatar name={name} size="sm" />
          <span className="min-w-0">
            <span className="block truncate">{name}</span>
            <span className="block text-dashboard-small text-dashboard-muted sm:hidden">
              {statusText}{student.is_late ? <span className="ml-2 text-dashboard-warning">Late</span> : null}
            </span>
          </span>
        </span>
      </td>
      <td className="hidden py-3 pr-4 text-dashboard-small text-dashboard-muted sm:table-cell">
        {statusText}
        {student.is_late ? <span className="ml-2 text-dashboard-warning">Late</span> : null}
      </td>
      <td className="py-3 text-right text-dashboard-small text-dashboard-foreground">
        {student.status === 'done' ? (
          <span className="inline-flex items-center justify-end gap-3">
            <span className="hidden w-24 sm:block"><Meter value={student.score ?? 0} max={questions.length} tone={questions.length > 0 && (student.score ?? 0) / questions.length < 0.5 ? 'warning' : 'success'} /></span>
            <span className="w-10 tabular-nums">{student.score ?? 0}/{questions.length}</span>
          </span>
        ) : <span className="text-dashboard-muted">–</span>}
      </td>
    </tr>
  )
}

function QuizPageReady({ quiz, onRefetch }: { quiz: QuizDetail; onRefetch: () => void }) {
  const kavi = useKaviAvailability()
  const kaviEnabled = Boolean(kavi.data?.configured)
  const [dismissedTopics, setDismissedTopics] = useState<Set<string>>(() => new Set())
  const [makingNext, setMakingNext] = useState(false)
  const [sending, setSending] = useState(false)
  const [editing, setEditing] = useState(false)
  const [confirmClose, setConfirmClose] = useState(false)
  const [closing, setClosing] = useState(false)

  const isClosed = quiz.status === 'closed'
  const totalStudents = quiz.students.length
  const doneStudents = quiz.students.filter((s) => s.status === 'done').length
  // A one-off lesson quiz has no course plan, so there is no topic to move to Next.
  const weakTopic = !quiz.course_id ? undefined : quiz.by_topic.find(
    (topic) => topic.total > 0 && topic.correct / topic.total <= 0.5 && !dismissedTopics.has(topic.topic_id),
  )

  async function handleMakeTopicNext(topicId: string) {
    if (makingNext || !quiz.course_id) return
    setMakingNext(true)
    try {
      await setTopicStatus(quiz.course_id, topicId, {
        student_id: 'everyone',
        status: 'next',
        why: 'Missed on quiz',
      })
      toast.success('Added to Next.')
      setDismissedTopics((prev) => new Set([...prev, topicId]))
      onRefetch()
    } catch {
      toast.info("We couldn't add that topic to Next. Try again.")
    } finally {
      setMakingNext(false)
    }
  }

  function handleDismissWeakTopic(topicId: string) {
    setDismissedTopics((prev) => new Set([...prev, topicId]))
    void submitKaviFeedback({
      rule_card_key: `quiz_weak_topic:${quiz.id}:${topicId}`,
      feature: 'suggestion_cards',
      rating: 'not_now',
    }).catch(() => undefined)
  }

  async function handleClose() {
    setClosing(true)
    try {
      await closeQuiz(quiz.id)
      toast.success('Quiz closed.')
      setConfirmClose(false)
      onRefetch()
    } catch {
      toast.error('We couldn\'t close the quiz. Try again.')
    } finally {
      setClosing(false)
    }
  }

  // A draft has no results yet: show its questions and the way to edit or send it (11 QZ-04), not empty results.
  if (quiz.status === 'draft') {
    if (editing) {
      return (
        <QuizBuilder
          quizId={quiz.id}
          courseId={quiz.course_id}
          lessonId={quiz.lesson_id ?? null}
          courseName=""
          initialTitle={quiz.title}
          initialQuestions={quiz.questions}
          onDone={() => { setEditing(false); onRefetch() }}
          onCancel={() => { setEditing(false); onRefetch() }}
        />
      )
    }
    return (
      <div className="space-y-5">
        <PageHeader
          title={quiz.title || 'Untitled quiz'}
          status={<Badge tone="neutral">Draft</Badge>}
          secondaryActions={sending ? undefined : [{ label: 'Edit draft', onSelect: () => setEditing(true) }]}
          primaryAction={sending ? undefined : <Button onClick={() => setSending(true)} disabled={quiz.questions.length === 0}>Send to students</Button>}
        />
        {sending ? (
          <Card>
            <QuizSettings quizId={quiz.id} courseId={quiz.course_id} lessonId={quiz.lesson_id ?? null} onBack={() => setSending(false)} onSent={() => { setSending(false); onRefetch() }} />
          </Card>
        ) : (
          <Card aria-labelledby="quiz-draft-questions">
            <div className="flex flex-wrap items-baseline justify-between gap-2">
              <h2 id="quiz-draft-questions" className="text-dashboard-section-title font-medium text-dashboard-foreground">Questions</h2>
              <p className="text-dashboard-small text-dashboard-muted">Not sent yet. Students can&apos;t see it.</p>
            </div>
            {quiz.questions.length === 0 ? <p className="mt-3 text-dashboard-muted">This draft has no questions yet.</p> : (
              <ol className="mt-3 divide-y divide-dashboard-outline">
                {quiz.questions.map((question, index) => (
                  <li key={question.id} className="flex gap-3 py-3">
                    <span className="w-6 shrink-0 text-dashboard-small text-dashboard-muted tabular-nums">{index + 1}.</span>
                    <span className="min-w-0 text-dashboard-foreground">{question.body || 'Untitled question'}</span>
                  </li>
                ))}
              </ol>
            )}
          </Card>
        )}
      </div>
    )
  }

  return (
    <div className="space-y-5">
      <PageHeader
        title={quiz.title || 'Untitled quiz'}
        status={<Badge tone={quiz.status === 'closed' ? 'neutral' : 'info'}>{quiz.status === 'closed' ? 'Closed' : 'Sent'}</Badge>}
        menuItems={!isClosed && quiz.status === 'sent' ? [{ label: 'Close', onSelect: () => setConfirmClose(true) }] : []}
      />
      <AlertDialog
        open={confirmClose}
        title="Close this quiz?"
        description="Students won't be able to start it."
        confirmLabel="Close quiz"
        onConfirm={() => void handleClose()}
        onCancel={() => setConfirmClose(false)}
        pending={closing}
      />

      <div className="grid grid-cols-[minmax(0,1fr)] gap-4 lg:grid-cols-[minmax(0,2fr)_minmax(0,1fr)]">
        <div className="space-y-4">
          <Card aria-labelledby="quiz-summary">
            <h2 id="quiz-summary" className="text-dashboard-section-title font-medium text-dashboard-foreground">Summary</h2>
            <dl className="mt-3 flex flex-wrap gap-6 text-dashboard-small">
              <div><dt className="text-dashboard-muted">Done</dt><dd className="text-dashboard-foreground">{doneStudents} of {totalStudents}</dd></div>
              {quiz.summary.avg_score !== null ? <div><dt className="text-dashboard-muted">Average score</dt><dd className="text-dashboard-foreground">{quiz.summary.avg_score}/{quiz.questions.length}</dd></div> : null}
              {quiz.due_at ? <div><dt className="text-dashboard-muted">Due</dt><dd className="inline-flex items-center gap-1.5 text-dashboard-foreground"><CalendarDays aria-hidden="true" className="size-4 text-dashboard-muted" />{new Intl.DateTimeFormat('en-GB', { weekday: 'short', day: 'numeric', month: 'short' }).format(new Date(quiz.due_at))}</dd></div> : null}
            </dl>
            {totalStudents > 0 ? <Meter value={doneStudents} max={totalStudents} className="mt-4" /> : null}
          </Card>

          <Card aria-labelledby="quiz-students">
            <h2 id="quiz-students" className="text-dashboard-section-title font-medium text-dashboard-foreground">By student</h2>
            {totalStudents === 0 ? <p className="mt-3 text-dashboard-muted">No students on this quiz.</p> : (
              <table className="mt-3 w-full text-left">
                <thead>
                  <tr className="border-b border-dashboard-outline">
                    <th className="pb-2 pr-4 text-dashboard-small font-medium text-dashboard-muted">Student</th>
                    <th className="hidden pb-2 pr-4 text-dashboard-small font-medium text-dashboard-muted sm:table-cell">Status</th>
                    <th className="pb-2 text-right text-dashboard-small font-medium text-dashboard-muted">Score</th>
                  </tr>
                </thead>
                <tbody>
                  {quiz.students.map((student) => <StudentAttemptRow key={student.id} student={student} questions={quiz.questions} />)}
                </tbody>
              </table>
            )}
          </Card>

          {quiz.by_topic.length > 0 ? (
            <Card aria-labelledby="quiz-topics">
              <h2 id="quiz-topics" className="text-dashboard-section-title font-medium text-dashboard-foreground">By topic</h2>
              <ul className="mt-3 space-y-4">
                {quiz.by_topic.map((topic) => {
                  const pct = topic.total > 0 ? Math.round((topic.correct / topic.total) * 100) : 0
                  const weak = pct < 50 && topic.total > 0
                  return (
                    <li key={topic.topic_id}>
                      <div className="flex items-baseline justify-between gap-3">
                        <span className="text-dashboard-foreground">{topic.title}</span>
                        <span className={`text-dashboard-small tabular-nums ${weak ? 'text-dashboard-warning' : 'text-dashboard-muted'}`}>{topic.correct} of {topic.total} correct</span>
                      </div>
                      <Meter value={topic.correct} max={topic.total} tone={weak ? 'warning' : 'success'} className="mt-2" />
                    </li>
                  )
                })}
              </ul>
            </Card>
          ) : null}
        </div>

        <div className="space-y-4">
          {weakTopic ? (
            <Card aria-labelledby="quiz-weak-topic-suggestion" className="border-dashboard-primary/30 bg-dashboard-primary/5">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  {kaviEnabled ? <KaviMark /> : null}
                  <h2 id="quiz-weak-topic-suggestion" className="text-dashboard-small font-medium text-dashboard-foreground">
                    {kaviEnabled ? 'Kavi suggests' : 'Suggestion'}
                  </h2>
                </div>
                {kaviEnabled ? <Badge tone="info">Kavi&apos;s pick</Badge> : null}
              </div>
              <p className="mt-2 text-dashboard-small text-dashboard-foreground">
                Most students missed {weakTopic.title}. Make it Next?
              </p>
              <div className="mt-3 flex flex-wrap gap-2">
                <Button
                  type="button"
                  variant="primary"
                  pending={makingNext}
                  onClick={() => void handleMakeTopicNext(weakTopic.topic_id)}
                >
                  Make it Next
                </Button>
                <Button
                  type="button"
                  variant="outline"
                  disabled={makingNext}
                  onClick={() => handleDismissWeakTopic(weakTopic.topic_id)}
                >
                  Not now
                </Button>
              </div>
            </Card>
          ) : null}

          <Card aria-labelledby="quiz-questions-count">
            <h2 id="quiz-questions-count" className="text-dashboard-section-title font-medium text-dashboard-foreground">Questions</h2>
            <p className="mt-1 text-dashboard-foreground">{quiz.questions.length} question{quiz.questions.length !== 1 ? 's' : ''}</p>
          </Card>
        </div>
      </div>
    </div>
  )
}

export function QuizPageClient({ quizId }: { quizId: string }) {
  const queryClient = useQueryClient()
  const accountId = useActiveAccountId()
  const { data, isLoading, isError, refetch } = useQuery({
    queryKey: ['quiz', accountId ?? null, quizId],
    queryFn: () => getQuiz(quizId),
    staleTime: 30_000,
  })

  if (isLoading) {
    return (
      <SkeletonGroup label="Loading quiz">
        <Skeleton className="h-10 w-64" />
        <Skeleton className="mt-4 h-40 w-full rounded-dashboard-panel" />
      </SkeletonGroup>
    )
  }
  if (isError || !data) {
    return <ErrorState message="We couldn't load this quiz." onRetry={() => void refetch()} />
  }

  return (
    <QuizPageReady
      quiz={data}
      onRefetch={() => { void queryClient.invalidateQueries({ queryKey: ['quiz', accountId ?? null, quizId] }) }}
    />
  )
}
