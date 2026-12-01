'use client'

import Link from 'next/link'
import { useEffect, useRef, useState } from 'react'
import { CheckCircle2, ChevronLeft, HelpCircle, XCircle } from 'lucide-react'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { Alert } from '@/components/ui/alert'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Card } from '@/components/ui/card'
import { ModalDialog } from '@/components/ui/dialog'
import { Skeleton, SkeletonGroup } from '@/components/ui/skeleton'
import { OnlineOnlyButton } from '@/components/ui/online-only-button'
import { EmptyState, ErrorState } from '@/components/dashboard/async-states'
import { useActiveAccountId } from '@/lib/account-preference'
import { useOnline } from '@/lib/offline/use-online'
import {
  finishStudentQuiz, getStudentQuiz, saveStudentQuizAnswer, startStudentQuiz, studentQuizKeys,
  type StudentQuizFinishResult, type StudentQuizQuestion,
} from '@/lib/quizzes-api'

function QuizSkeleton() {
  return (
    <SkeletonGroup label="Loading quiz" className="space-y-4">
      <Skeleton className="h-8 w-56 max-w-full" />
      <Skeleton className="h-5 w-36 max-w-full" />
      <Skeleton className="h-44 w-full rounded-dashboard-panel" />
    </SkeletonGroup>
  )
}

function formatDue(iso: string): string {
  return new Intl.DateTimeFormat('en-GB', { weekday: 'short', day: 'numeric', month: 'short' }).format(new Date(iso))
}

/** QZ-05: Start screen -> one question per screen -> unanswered check -> confirm -> result. */
export function StudentQuizClient({ quizId }: { quizId: string }) {
  const accountId = useActiveAccountId()
  const online = useOnline()
  const queryClient = useQueryClient()

  const quizQuery = useQuery({
    queryKey: studentQuizKeys.detail(accountId, quizId),
    queryFn: () => getStudentQuiz(quizId),
  })

  const [questions, setQuestions] = useState<StudentQuizQuestion[] | null>(null)
  const [answers, setAnswers] = useState<Record<string, string>>({})
  const [pendingOffline, setPendingOffline] = useState<Record<string, string>>({})
  const [index, setIndex] = useState(0)
  const [reviewing, setReviewing] = useState(false)
  const [confirmOpen, setConfirmOpen] = useState(false)
  const [result, setResult] = useState<StudentQuizFinishResult | null>(null)
  const [actionError, setActionError] = useState<string | null>(null)
  const syncingRef = useRef(false)

  useEffect(() => {
    if (!online || syncingRef.current) return
    const entries = Object.entries(pendingOffline)
    if (!entries.length) return
    syncingRef.current = true
    void (async () => {
      const remaining = { ...pendingOffline }
      for (const [qId, optId] of entries) {
        try {
          await saveStudentQuizAnswer(quizId, qId, optId)
          delete remaining[qId]
        } catch {
          break
        }
      }
      setPendingOffline(remaining)
      syncingRef.current = false
    })()
  }, [online, pendingOffline, quizId])

  const startMutation = useMutation({
    mutationFn: () => startStudentQuiz(quizId),
    onSuccess: (data) => {
      setActionError(null)
      if (data.finished) {
        void quizQuery.refetch()
        return
      }
      const initial: Record<string, string> = {}
      for (const q of data.questions) {
        if (q.saved_option_id) initial[q.id] = q.saved_option_id
      }
      setAnswers(initial)
      setQuestions(data.questions)
      setIndex(0)
      setReviewing(false)
    },
    onError: (err) => {
      setActionError(err instanceof Error ? err.message : 'Could not start quiz.')
    },
  })

  const finishMutation = useMutation({
    mutationFn: () => finishStudentQuiz(quizId),
    onSuccess: (res) => {
      setConfirmOpen(false)
      setActionError(null)
      setResult(res)
      setQuestions(null)
      void queryClient.invalidateQueries({ queryKey: studentQuizKeys.all })
    },
    onError: (err) => {
      setConfirmOpen(false)
      setActionError(err instanceof Error ? err.message : 'Could not hand in quiz.')
    },
  })

  const backLink = (courseId?: string) => (
    <Link
      href={courseId ? `/dashboard/student/courses/${courseId}?tab=quizzes` : '/dashboard/student'}
      className="inline-flex min-h-11 items-center gap-1 text-dashboard-small font-semibold text-dashboard-primary hover:underline focus-visible:outline-2 focus-visible:outline-dashboard-focus"
    >
      <ChevronLeft aria-hidden="true" className="size-4" />{courseId ? 'Back to course' : 'Home'}
    </Link>
  )
  const frame = (children: React.ReactNode, courseId?: string) => (
    <div className="mx-auto w-full max-w-2xl space-y-5 px-dashboard-gutter py-4 sm:py-6">
      {backLink(courseId)}
      {children}
    </div>
  )

  if (quizQuery.isPending) return frame(<QuizSkeleton />)
  if (quizQuery.isError && quizQuery.error instanceof Error && quizQuery.error.message === 'NOT_FOUND') {
    return frame(<EmptyState entity="quiz" title="We couldn't find that quiz." body="It may have been closed or isn't assigned to you." />)
  }
  if (quizQuery.isError && !quizQuery.data) {
    return frame(
      <ErrorState
        message={online ? "We couldn't load this quiz." : "You're offline. Connect to open this quiz."}
        onRetry={() => void quizQuery.refetch()}
      />,
    )
  }

  const quiz = quizQuery.data!

  async function selectOption(questionId: string, optionId: string) {
    setAnswers((prev) => ({ ...prev, [questionId]: optionId }))
    if (!online) {
      setPendingOffline((prev) => ({ ...prev, [questionId]: optionId }))
      return
    }
    try {
      await saveStudentQuizAnswer(quizId, questionId, optionId)
    } catch {
      setPendingOffline((prev) => ({ ...prev, [questionId]: optionId }))
    }
  }

  if (result || quiz.attempt?.finished_at) {
    const score = result?.score ?? quiz.attempt?.score ?? null
    const total = result?.total ?? quiz.attempt?.total ?? quiz.question_count
    return frame(
      <div className="space-y-4">
        <Card className="space-y-2">
          <Badge tone="success">Done</Badge>
          <h1 className="text-dashboard-page-title font-medium text-dashboard-foreground">{quiz.title}</h1>
          {quiz.show_answers && score != null ? (
            <p className="text-lg font-semibold text-dashboard-foreground">
              You got {score} out of {total}
            </p>
          ) : (
            <p className="text-dashboard-small text-dashboard-muted">
              Quiz handed in. Your tutor will review your answers.
            </p>
          )}
        </Card>

        {quiz.show_answers && result?.questions?.length ? (
          <ul className="space-y-3">
            {result.questions.map((q, idx) => (
              <li key={q.id}>
                <Card className="space-y-2">
                  <div className="flex items-start gap-2">
                    {q.is_correct ? (
                      <CheckCircle2 aria-hidden="true" className="mt-0.5 size-5 shrink-0 text-dashboard-success" />
                    ) : (
                      <XCircle aria-hidden="true" className="mt-0.5 size-5 shrink-0 text-dashboard-danger" />
                    )}
                    <p className="font-semibold text-dashboard-foreground">
                      {idx + 1}. {q.body}
                    </p>
                  </div>
                  {!q.is_correct ? (
                    <p className="text-dashboard-small text-dashboard-foreground">
                      Correct answer: <span className="font-semibold">{q.correct_option_body}</span>
                    </p>
                  ) : null}
                  {q.explanation ? (
                    <p className="text-dashboard-small text-dashboard-muted">{q.explanation}</p>
                  ) : null}
                </Card>
              </li>
            ))}
          </ul>
        ) : null}
      </div>,
      quiz.course_id,
    )
  }

  if (questions) {
    const totalQ = questions.length
    const unanswered = questions.map((q, i) => ({ q, i })).filter(({ q }) => !answers[q.id])
    const current = questions[index]
    const pct = totalQ > 0 ? Math.round(((index + 1) / totalQ) * 100) : 0
    const offlineSaved = !online || Object.keys(pendingOffline).length > 0

    return frame(
      <div className="space-y-4">
        {actionError ? <Alert role="alert">{actionError}</Alert> : null}
        {offlineSaved ? (
          <Alert tone="warning">
            You&apos;re offline. Your answers are saved and will send when you&apos;re back.
          </Alert>
        ) : null}

        {reviewing ? (
          <Card className="space-y-4">
            <h1 className="text-dashboard-section-title font-semibold text-dashboard-foreground">Check your answers</h1>
            {unanswered.length > 0 ? (
              <div className="space-y-2">
                <p className="text-dashboard-small text-dashboard-muted">
                  You haven&apos;t answered {unanswered.length} {unanswered.length === 1 ? 'question' : 'questions'}. Tap one to go back:
                </p>
                <div className="flex flex-wrap gap-2">
                  {unanswered.map(({ i }) => (
                    <Button
                      key={i}
                      variant="outline"
                      onClick={() => { setIndex(i); setReviewing(false) }}
                    >
                      Question {i + 1}
                    </Button>
                  ))}
                </div>
              </div>
            ) : (
              <p className="text-dashboard-small text-dashboard-muted">
                All {totalQ} questions answered. Ready to hand in?
              </p>
            )}
            <div className="flex flex-wrap justify-between gap-2 pt-2">
              <Button variant="outline" onClick={() => setReviewing(false)}>Back</Button>
              <OnlineOnlyButton
                variant="primary"
                offlineReason="Connect to hand in your quiz."
                pending={finishMutation.isPending}
                onClick={() => setConfirmOpen(true)}
              >
                Hand in
              </OnlineOnlyButton>
            </div>
          </Card>
        ) : current ? (
          <Card className="space-y-5">
            <div className="space-y-2">
              <div className="flex items-center justify-between text-dashboard-secondary text-dashboard-muted">
                <span>Question {index + 1} of {totalQ}</span>
                <span>{pct}%</span>
              </div>
              <div className="h-2 overflow-hidden rounded-full bg-dashboard-outline">
                <div className="h-full rounded-full bg-dashboard-primary transition-all" style={{ width: `${pct}%` }} />
              </div>
            </div>

            <h1 className="text-lg font-medium text-dashboard-foreground">{current.body}</h1>

            <div className="space-y-2.5" role="radiogroup" aria-label={current.body}>
              {current.options.map((opt) => {
                const selected = answers[current.id] === opt.id
                return (
                  <button
                    key={opt.id}
                    type="button"
                    role="radio"
                    aria-checked={selected}
                    onClick={() => void selectOption(current.id, opt.id)}
                    className={`flex min-h-12 w-full items-center rounded-dashboard-control border px-4 py-3 text-left text-dashboard-small transition-colors focus-visible:outline-2 focus-visible:outline-dashboard-focus ${
                      selected
                        ? 'border-dashboard-primary bg-dashboard-primary/10 font-semibold text-dashboard-foreground'
                        : 'border-dashboard-outline bg-dashboard-surface text-dashboard-foreground hover:bg-dashboard-surface-hover'
                    }`}
                  >
                    {opt.body}
                  </button>
                )
              })}
            </div>

            <div className="flex justify-between gap-2 pt-2">
              <Button
                variant="outline"
                disabled={index === 0}
                onClick={() => setIndex((i) => Math.max(0, i - 1))}
              >
                Back
              </Button>
              {index < totalQ - 1 ? (
                <Button variant="primary" onClick={() => setIndex((i) => Math.min(totalQ - 1, i + 1))}>
                  Next
                </Button>
              ) : (
                <Button variant="primary" onClick={() => setReviewing(true)}>
                  Hand in
                </Button>
              )}
            </div>
          </Card>
        ) : null}

        <ModalDialog
          open={confirmOpen}
          onClose={() => setConfirmOpen(false)}
          busy={finishMutation.isPending}
          size="sm"
          title="Hand in your quiz?"
          subtitle={quiz.title}
          footer={
            <>
              <Button variant="outline" onClick={() => setConfirmOpen(false)} disabled={finishMutation.isPending}>Cancel</Button>
              <Button variant="primary" pending={finishMutation.isPending} onClick={() => finishMutation.mutate()}>
                Hand in
              </Button>
            </>
          }
        >
          <p className="text-dashboard-small text-dashboard-muted">
            You can&apos;t change your answers after this.
          </p>
        </ModalDialog>
      </div>,
      quiz.course_id,
    )
  }

  const isClosed = quiz.status === 'closed' && !quiz.attempt?.started_at
  const inProgress = Boolean(quiz.attempt?.started_at && !quiz.attempt?.finished_at)

  return frame(
    <Card className="space-y-4">
      {actionError ? <Alert role="alert">{actionError}</Alert> : null}
      <div className="flex items-start gap-3">
        <span aria-hidden="true" className="flex size-10 shrink-0 items-center justify-center rounded-full bg-dashboard-highlight text-dashboard-primary">
          <HelpCircle className="size-5" />
        </span>
        <div className="min-w-0 flex-1 space-y-1">
          <h1 className="text-dashboard-page-title font-medium text-dashboard-foreground">{quiz.title}</h1>
          <p className="text-dashboard-small text-dashboard-muted">
            {quiz.question_count} {quiz.question_count === 1 ? 'question' : 'questions'}
            {quiz.due_at ? ` · Due ${formatDue(quiz.due_at)}` : ''}
          </p>
        </div>
      </div>

      {quiz.due_at && new Date(quiz.due_at).getTime() < Date.now() && !isClosed ? (
        <Alert tone="warning">This quiz is past its due date. You can still take it.</Alert>
      ) : null}

      {isClosed ? (
        <Alert tone="info">This quiz is closed.</Alert>
      ) : (
        <div className="pt-1">
          <OnlineOnlyButton
            variant="primary"
            offlineReason="Connect to start this quiz."
            pending={startMutation.isPending}
            onClick={() => startMutation.mutate()}
          >
            {inProgress ? 'Resume quiz' : 'Start quiz'}
          </OnlineOnlyButton>
        </div>
      )}
    </Card>,
    quiz.course_id,
  )
}
