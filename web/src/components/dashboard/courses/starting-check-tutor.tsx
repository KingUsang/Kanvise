'use client'

import { useMemo, useState } from 'react'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { KaviDraftFooter } from '@/components/kavi/kavi-draft-footer'
import { KaviStreamBanner } from '@/components/kavi/kavi-stream-banner'
import { KaviMark } from '@/components/onboarding/kavi-line'
import { useActiveAccountId } from '@/lib/account-preference'
import { Button } from '@/components/ui/button'
import { Card } from '@/components/ui/card'
import { ModalDialog } from '@/components/ui/dialog'
import { Field, fieldControlClassName } from '@/components/ui/field'
import { ErrorState } from '@/components/dashboard/async-states'
import { fetchCoursePlan } from '@/lib/course-plan-api'
import { coursePlanQueryKeys } from '@/lib/course-plan-query-keys'
import { streamKaviFeature, updateKaviDraftStatus } from '@/lib/kavi/api'
import { useKaviAvailability, useKaviStream } from '@/lib/kavi/hooks'
import type {
  SkippedTopic,
  StartingCheckQuestionDraft,
  StartingCheckQuestionsDraft,
} from '@/lib/kavi/types'
import {
  acceptStartingCheckResults,
  createStartingCheck,
  fetchCourseStartingChecks,
  fetchStartingCheckResults,
  remindStartingCheck,
  saveStartingCheck,
  sendStartingCheck,
  type StartingCheckAttemptResult,
  type StartingCheckQuestion,
} from '@/lib/starting-checks-api'
import { toast } from '@/lib/toast'
import type { CourseStudent } from '@/lib/courses-api'
import { KaviSuggestedOrderCard } from './kavi-suggested-order-card'

type Topic = { id: string; title: string; module: string }
type DraftQuestion = StartingCheckQuestion & { id: string }
type Props = { courseId: string; courseName: string; students: CourseStudent[]; disabled?: boolean }

const blankQuestion = (topic: Topic, position: number): DraftQuestion => ({
  id: `${topic.id}-${position}`,
  topic_id: topic.id,
  position,
  body: '',
  options: ['', '', '', ''],
  correct_option: 0,
})

function topicsFromPlan(data: Awaited<ReturnType<typeof fetchCoursePlan>> | undefined): Topic[] {
  return (data?.modules ?? []).flatMap((module) => module.topics.map((topic) => ({ id: topic.id, title: topic.title, module: module.title })))
}

function outcomeLabel(result: string) {
  if (result === 'knows_it' || result === 'knew') return 'Knew it'
  if (result === 'needs_work' || result === 'didnt_know') return "Didn't know it"
  if (result === 'skipped') return 'Skipped'
  return 'Not sure yet'
}

export function StartingCheckCard({ courseId, courseName, students, disabled }: Props) {
  const [open, setOpen] = useState(false)
  const [initialCheckId, setInitialCheckId] = useState<string | null>(null)
  const checksQuery = useQuery({
    queryKey: ['course-starting-checks', courseId],
    queryFn: () =>
      typeof fetchCourseStartingChecks === 'function'
        ? fetchCourseStartingChecks(courseId)
        : Promise.resolve([]),
    enabled: Boolean(courseId),
    retry: false,
  })
  const sentCheck = (checksQuery.data ?? []).find((c) => c.status === 'sent') ?? null

  return (
    <Card aria-labelledby="starting-check-card" className="border-dashboard-primary/30 bg-dashboard-primary/5">
      <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
        <div className="min-w-0">
          <h2 id="starting-check-card" className="text-dashboard-section-title font-semibold text-dashboard-foreground">Find out what they know</h2>
          <p className="mt-1 max-w-prose text-dashboard-small text-dashboard-muted">Send a short starting check so you can see what each Student already knows before the first lesson.</p>
        </div>
        <div className="flex flex-wrap gap-2 shrink-0">
          {sentCheck ? (
            <Button
              type="button"
              variant="outline"
              onClick={() => {
                setInitialCheckId(sentCheck.id)
                setOpen(true)
              }}
            >
              View results
            </Button>
          ) : null}
          <Button
            type="button"
            variant="primary"
            onClick={() => {
              setInitialCheckId(null)
              setOpen(true)
            }}
            disabled={disabled || students.length === 0}
          >
            Send a starting check
          </Button>
        </div>
      </div>
      {students.length === 0 ? <p className="mt-3 text-dashboard-small text-dashboard-muted">Add a Student to this course before sending a check.</p> : null}
      <StartingCheckFlow
        open={open}
        onClose={() => {
          setOpen(false)
          setInitialCheckId(null)
        }}
        courseId={courseId}
        courseName={courseName}
        students={students}
        initialCheckId={initialCheckId}
      />
    </Card>
  )
}

export function StartingCheckFlow({
  open,
  onClose,
  courseId,
  courseName,
  students,
  initialCheckId = null,
}: Props & { open: boolean; onClose: () => void; initialCheckId?: string | null }) {
  const accountId = useActiveAccountId()
  const queryClient = useQueryClient()
  const kavi = useKaviAvailability(open)
  const canDraftQuestions = Boolean(kavi.data?.features.starting_check_questions)
  const canSuggestOrder = Boolean(kavi.data?.features.suggested_topic_order)

  const plan = useQuery({ queryKey: ['starting-check-plan', courseId], queryFn: () => fetchCoursePlan(courseId), enabled: open })
  const [step, setStep] = useState<'send' | 'questions' | 'results'>(initialCheckId ? 'results' : 'send')
  const [length, setLength] = useState<'quick' | 'standard' | 'full'>('standard')
  const [studentIds, setStudentIds] = useState<string[]>(students.filter((student) => student.state === 'enrolled' && !student.is_demo).map((student) => student.id))
  const [topicIds, setTopicIds] = useState<string[]>([])
  const [questions, setQuestions] = useState<DraftQuestion[]>([])
  const [checkId, setCheckId] = useState<string | null>(initialCheckId)
  const [sentLinks, setSentLinks] = useState<Array<{ id: string; name: string; link: string | null; message: string | null; whatsapp_url: string | null }>>([])
  const [selectedQuestion, setSelectedQuestion] = useState(0)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [kaviDraftId, setKaviDraftId] = useState<string | null>(null)
  const [editedAfterKavi, setEditedAfterKavi] = useState(false)
  const [skippedTopics, setSkippedTopics] = useState<SkippedTopic[]>([])
  const [regenBusy, setRegenBusy] = useState(false)
  const [regenError, setRegenError] = useState<string | null>(null)

  const kaviStream = useKaviStream<
    StartingCheckQuestionsDraft,
    StartingCheckQuestionDraft | SkippedTopic
  >('starting_check_questions')

  const topics = useMemo(() => topicsFromPlan(plan.data), [plan.data])
  const selectedTopics = topics.filter((topic) => topicIds.includes(topic.id))
  const topicTitleById = useMemo(() => new Map(topics.map((t) => [t.id, t.title])), [topics])
  const activeCheckId = checkId ?? initialCheckId
  const activeStep = initialCheckId && !checkId ? 'results' : step
  const complete = questions.length === topicIds.length * 2 && questions.every((question) => question.body.trim() && question.options.every(Boolean))

  function reset() {
    kaviStream.reset()
    setStep('send')
    setCheckId(null)
    setSentLinks([])
    setError(null)
    setQuestions([])
    setTopicIds([])
    setSelectedQuestion(0)
    setKaviDraftId(null)
    setEditedAfterKavi(false)
    setSkippedTopics([])
    setRegenError(null)
  }
  function close() { if (!busy && !regenBusy) { reset(); onClose() } }

  function chooseTopics(ids: string[]) {
    setTopicIds(ids)
    setQuestions(ids.flatMap((id) => { const topic = topics.find((item) => item.id === id); return topic ? [blankQuestion(topic, 1), blankQuestion(topic, 2)] : [] }))
  }

  function applyDraftQuestions(incoming: StartingCheckQuestionDraft[]) {
    setQuestions((current) => {
      const next = [...current]
      for (const item of incoming) {
        const idx = next.findIndex((q) => q.topic_id === item.topic_id && q.position === item.question_index)
        if (idx >= 0) {
          next[idx] = {
            ...next[idx],
            body: item.stem,
            options: [...item.options],
            correct_option: item.correct_index,
          }
        }
      }
      return next
    })
  }

  function startKaviPreview() {
    setStep('questions')
    setError(null)
    setRegenError(null)
    setSkippedTopics([])
    setKaviDraftId(null)
    setEditedAfterKavi(false)
    void kaviStream.start(
      { course_id: courseId, topic_ids: topicIds },
      {
        onDone: (completedDraft, completedDraftId) => {
          setKaviDraftId(completedDraftId)
          applyDraftQuestions(completedDraft.questions)
          setSkippedTopics(completedDraft.skipped_topics)
        },
      },
    )
  }

  function updateQuestion(next: Partial<DraftQuestion>) {
    if (kaviDraftId) setEditedAfterKavi(true)
    setQuestions((current) => current.map((question, index) => index === selectedQuestion ? { ...question, ...next } : question))
  }

  function updateOption(index: number, value: string) {
    const current = questions[selectedQuestion]
    if (!current) return
    updateQuestion({ options: current.options.map((option, optionIndex) => optionIndex === index ? value : option) })
  }

  async function regenerateSingle() {
    const target = questions[selectedQuestion]
    if (!target || regenBusy) return
    setRegenBusy(true)
    setRegenError(null)
    try {
      let updated: StartingCheckQuestionDraft | null = null
      let failed = false
      await streamKaviFeature<StartingCheckQuestionsDraft, StartingCheckQuestionDraft>({
        feature: 'starting_check_questions',
        body: {
          course_id: courseId,
          topic_ids: topicIds,
          regenerate_single: {
            topic_id: target.topic_id,
            question_index: target.position as 1 | 2,
            avoid_stems: target.body.trim() ? [target.body.trim()] : [],
          },
        },
        handlers: {
          onDone: (ev) => {
            updated =
              ev.draft.questions.find(
                (q) => q.topic_id === target.topic_id && q.question_index === target.position,
              ) ?? ev.draft.questions[0] ?? null
          },
          onError: () => {
            failed = true
          },
        },
      })
      if (failed || !updated) {
        setRegenError("Couldn't regenerate. The question is unchanged.")
      } else {
        applyDraftQuestions([updated])
        setEditedAfterKavi(true)
      }
    } catch {
      setRegenError("Couldn't regenerate. The question is unchanged.")
    } finally {
      setRegenBusy(false)
    }
  }

  async function saveAndSend() {
    if (!complete || studentIds.length === 0 || topicIds.length === 0) return
    setBusy(true); setError(null)
    try {
      const input = { course_id: courseId, topic_ids: topicIds, student_ids: studentIds, length, questions }
      const saved = activeCheckId ? await saveStartingCheck(activeCheckId, input) : await createStartingCheck(input)
      // Retain the draft identity before delivery starts. A failed send must
      // retry the same draft instead of creating a duplicate check.
      setCheckId(saved.id)
      const delivery = await sendStartingCheck(saved.id)
      if (kaviDraftId) {
        void updateKaviDraftStatus(kaviDraftId, editedAfterKavi ? 'partly_used' : 'used').catch(() => undefined)
      }
      setSentLinks(delivery.students.map((student) => ({ id: student.id, name: student.name, link: student.link, message: student.message, whatsapp_url: student.whatsapp_url })))
      setStep('results')
      toast.success('Starting check sent.')
      void queryClient.invalidateQueries({ queryKey: ['course-starting-checks', courseId] })
      void queryClient.invalidateQueries({ queryKey: ['starting-check-results', saved.id] })
    } catch (cause) { setError(cause instanceof Error ? cause.message : "We couldn't send the check. Your questions are saved. Try again.") } finally { setBusy(false) }
  }

  const resultQuery = useQuery({
    queryKey: ['starting-check-results', activeCheckId],
    queryFn: () => fetchStartingCheckResults(activeCheckId as string),
    enabled: open && activeStep === 'results' && Boolean(activeCheckId),
  })
  const selected = questions[selectedQuestion]
  const subtitle = activeStep === 'send'
    ? 'Find out what each Student already knows before you teach it.'
    : activeStep === 'questions'
      ? 'Write two questions for each topic. Students will see four answers and Not sure.'
      : 'Review responses and send a reminder when a Student has not finished.'

  return <ModalDialog open={open} onClose={close} title={activeStep === 'questions' ? 'Write the questions' : activeStep === 'results' ? 'Starting check sent' : 'Send a starting check'} subtitle={subtitle} size="lg" busy={busy}>
    {activeStep === 'send' ? (
      <SendStep
        courseName={courseName}
        students={students}
        studentIds={studentIds}
        setStudentIds={setStudentIds}
        topics={topics}
        topicIds={topicIds}
        chooseTopics={chooseTopics}
        length={length}
        setLength={setLength}
        plan={plan}
        error={error}
        canDraftQuestions={canDraftQuestions}
        onWrite={() => setStep('questions')}
        onPreviewWithKavi={startKaviPreview}
      />
    ) : null}
    {activeStep === 'questions' ? (
      <QuestionStep
        topics={selectedTopics}
        questions={questions}
        selected={selected}
        selectedIndex={selectedQuestion}
        setSelectedIndex={(idx: number) => {
          setSelectedQuestion(idx)
          setRegenError(null)
        }}
        updateQuestion={updateQuestion}
        updateOption={updateOption}
        complete={complete}
        error={error}
        canDraftQuestions={canDraftQuestions}
        kaviStream={kaviStream}
        kaviDraftId={kaviDraftId}
        skippedTopics={skippedTopics}
        regenBusy={regenBusy}
        regenError={regenError}
        onRegenerateSingle={() => void regenerateSingle()}
        onRetryKavi={startKaviPreview}
        onBack={() => setStep('send')}
        onSend={() => void saveAndSend()}
      />
    ) : null}
    {activeStep === 'results' ? (
      <ResultsStep
        courseId={courseId}
        checkId={activeCheckId}
        students={students}
        topicTitleById={topicTitleById}
        canSuggestOrder={canSuggestOrder}
        links={sentLinks}
        results={resultQuery.data ?? []}
        loading={resultQuery.isPending}
        error={resultQuery.isError ? "We couldn't load responses yet. Try again." : null}
        onClose={close}
        onRetry={() => void resultQuery.refetch()}
        onAccepted={() => {
          void queryClient.invalidateQueries({ queryKey: coursePlanQueryKeys(accountId).course(courseId) })
          void resultQuery.refetch()
        }}
        onRemind={async (studentId: string) => {
          const outcome = await remindStartingCheck(activeCheckId as string, studentId)
          if (!outcome.sent) throw new Error(outcome.message || 'This Student has no email address. Use their personal link or WhatsApp.')
          toast.success('Reminder sent.')
        }}
      />
    ) : null}
  </ModalDialog>
}

function SendStep({ courseName, students, studentIds, setStudentIds, topics, topicIds, chooseTopics, length, setLength, plan, error, canDraftQuestions, onWrite, onPreviewWithKavi }: any) {
  const toggle = (id: string) => setStudentIds((current: string[]) => current.includes(id) ? current.filter((item) => item !== id) : [...current, id])
  const disabled = studentIds.length === 0 || topicIds.length === 0
  return <div className="space-y-6">
    {plan.isPending ? <div role="status" aria-busy="true" className="text-dashboard-muted">Loading course topics…</div> : null}
    {plan.isError ? <ErrorState message="We couldn't load the course topics." onRetry={() => void plan.refetch()} /> : null}
    <fieldset className="space-y-2"><legend className="text-dashboard-small font-semibold text-dashboard-foreground">Students</legend><p className="text-dashboard-small text-dashboard-muted">For {courseName}. All selected Students are on this course.</p>{students.filter((student: CourseStudent) => !student.is_demo).map((student: CourseStudent) => <label key={student.id} className="flex min-h-11 items-center gap-3"><input type="checkbox" checked={studentIds.includes(student.id)} onChange={() => toggle(student.id)} className="size-5" /><span>{[student.first_name, student.last_name].filter(Boolean).join(' ') || 'Student'}</span>{!student.has_email ? <span className="text-dashboard-small text-dashboard-muted">No email · link</span> : null}</label>)}</fieldset>
    <fieldset className="space-y-2"><legend className="text-dashboard-small font-semibold text-dashboard-foreground">Topics</legend><p className="text-dashboard-small text-dashboard-muted">Choose the topics to check, in course-plan order.</p><div className="max-h-48 space-y-1 overflow-y-auto rounded-dashboard-panel border border-dashboard-outline p-2">{topics.map((topic: Topic) => <label key={topic.id} className="flex min-h-11 items-center gap-3 px-2"><input type="checkbox" checked={topicIds.includes(topic.id)} onChange={() => chooseTopics(topicIds.includes(topic.id) ? topicIds.filter((id: string) => id !== topic.id) : [...topicIds, topic.id])} className="size-5" /><span><span className="block">{topic.title}</span><span className="text-dashboard-small text-dashboard-muted">{topic.module}</span></span></label>)}</div></fieldset>
    <Field label="Check length" hint="Standard checks about 12 topics and 24 questions."><select className={fieldControlClassName} value={length} onChange={(event) => setLength(event.target.value)}><option value="quick">Quick · about 10 minutes</option><option value="standard">Standard · about 20 minutes</option><option value="full">Full · about 35 minutes</option></select></Field>
    {canDraftQuestions ? (
      <p className="text-dashboard-small text-dashboard-muted">
        Kavi will write two questions for each topic. You can edit every question before it&apos;s sent.
      </p>
    ) : null}
    {error ? <p role="alert" className="text-dashboard-small text-dashboard-danger">{error}</p> : null}
    <div className="flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
      {canDraftQuestions ? (
        <>
          <Button type="button" variant="outline" onClick={onWrite} disabled={disabled}>Write them myself</Button>
          <Button type="button" variant="primary" onClick={onPreviewWithKavi} disabled={disabled} className="gap-2">
            <KaviMark />
            Preview questions
          </Button>
        </>
      ) : (
        <Button type="button" variant="primary" onClick={onWrite} disabled={disabled}>Write the questions</Button>
      )}
    </div>
  </div>
}

function QuestionStep({
  topics,
  questions,
  selected,
  selectedIndex,
  setSelectedIndex,
  updateQuestion,
  updateOption,
  complete,
  error,
  canDraftQuestions,
  kaviStream,
  kaviDraftId,
  skippedTopics,
  regenBusy,
  regenError,
  onRegenerateSingle,
  onRetryKavi,
  onBack,
  onSend,
}: any) {
  return <div className="space-y-5">
    {canDraftQuestions ? (
      <KaviStreamBanner
        phase={kaviStream.phase}
        preparingLabel={`Kavi is writing ${topics.length * 2} questions…`}
        itemCount={kaviStream.items.length}
        expectedItems={kaviStream.expectedItems}
        errorMessage={kaviStream.errorMessage}
        retryable={kaviStream.retryable}
        onStop={() => void kaviStream.stop()}
        onRetry={onRetryKavi}
      />
    ) : null}
    {skippedTopics.length > 0 ? (
      <div role="alert" className="space-y-1 rounded-dashboard-panel border border-dashboard-outline bg-dashboard-surface-subtle p-3 text-dashboard-small text-dashboard-foreground">
        {skippedTopics.map((topic: SkippedTopic) => (
          <p key={topic.topic_id}>
            Kavi couldn&apos;t write questions for &ldquo;{topic.topic_title}&rdquo;. Add an objective or write them yourself.
          </p>
        ))}
      </div>
    ) : null}
    <div className="grid gap-4 md:grid-cols-[minmax(180px,0.8fr)_minmax(0,1.4fr)]">
      <nav aria-label="Questions" className="space-y-1 rounded-dashboard-panel border border-dashboard-outline p-2">{topics.map((topic: Topic) => <div key={topic.id}><p className="px-2 py-1 text-dashboard-small font-semibold text-dashboard-muted">{topic.module} · {topic.title}</p>{questions.filter((question: DraftQuestion) => question.topic_id === topic.id).map((question: DraftQuestion) => { const index = questions.indexOf(question); return <button type="button" key={question.id} onClick={() => setSelectedIndex(index)} className={`flex min-h-11 w-full items-center gap-2 rounded-dashboard-control px-2 text-left text-dashboard-small focus-visible:outline-2 focus-visible:outline-dashboard-focus ${index === selectedIndex ? 'bg-dashboard-primary/10 font-semibold text-dashboard-primary' : 'text-dashboard-foreground'}`}><span className={`size-2 rounded-full ${question.body && question.options.every(Boolean) ? 'bg-dashboard-success' : 'bg-dashboard-warning'}`} aria-hidden="true" />Question {question.position}</button> })}</div>)}</nav>
      {selected ? (
        <div className="space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <p className="text-dashboard-small text-dashboard-muted">{selected.topic_id && topics.find((topic: Topic) => topic.id === selected.topic_id)?.title}</p>
            {canDraftQuestions ? (
              <Button type="button" variant="outline" pending={regenBusy} onClick={onRegenerateSingle}>
                Regenerate
              </Button>
            ) : null}
          </div>
          {regenError ? <p role="alert" className="text-dashboard-small text-dashboard-danger">{regenError}</p> : null}
          <Field label="Question"><textarea className={`${fieldControlClassName} min-h-24`} value={selected.body} onChange={(event) => updateQuestion({ body: event.target.value })} placeholder="What should the Student think about?" /></Field>
          <fieldset className="space-y-2"><legend className="text-sm font-semibold text-dashboard-foreground">Four answer options</legend>{selected.options.map((option: string, index: number) => <div key={index} className="flex items-center gap-2"><input aria-label={`Answer option ${index + 1}`} className={`${fieldControlClassName} flex-1`} value={option} onChange={(event) => updateOption(index, event.target.value)} /><label className="flex min-h-11 items-center gap-1 text-dashboard-small text-dashboard-muted"><input type="radio" name={`correct-${selected.id}`} checked={selected.correct_option === index} onChange={() => updateQuestion({ correct_option: index })} />Correct</label></div>)}</fieldset>
          <p className="rounded-dashboard-panel bg-dashboard-surface-subtle p-3 text-dashboard-small text-dashboard-muted"><strong>Not sure</strong> is added automatically for Students.</p>
        </div>
      ) : <p className="text-dashboard-muted">Choose a question to begin.</p>}
    </div>
    {kaviDraftId ? <KaviDraftFooter draftId={kaviDraftId} feature="starting_check_questions" compact /> : null}
    {error ? <p role="alert" className="text-dashboard-small text-dashboard-danger">{error}</p> : null}
    <div className="flex flex-col-reverse gap-2 border-t border-dashboard-outline pt-4 sm:flex-row sm:justify-between"><Button type="button" variant="outline" onClick={onBack}>Back</Button><Button type="button" variant="primary" onClick={onSend} disabled={!complete}>Send starting check</Button></div>
  </div>
}

function ResultsStep({
  courseId,
  checkId,
  students,
  topicTitleById,
  canSuggestOrder,
  links,
  results,
  loading,
  error,
  onClose,
  onRetry,
  onAccepted,
  onRemind,
}: {
  courseId: string
  checkId: string | null
  students: CourseStudent[]
  topicTitleById: Map<string, string>
  canSuggestOrder: boolean
  links: Array<{
    id: string
    name: string
    link: string | null
    message: string | null
    whatsapp_url: string | null
  }>
  results: StartingCheckAttemptResult[]
  loading: boolean
  error: string | null
  onClose: () => void
  onRetry: () => void
  onAccepted: () => void
  onRemind: (studentId: string) => Promise<void>
}) {
  const [acceptingAttemptId, setAcceptingAttemptId] = useState<string | null>(null)
  const [acceptedIds, setAcceptedIds] = useState<Set<string>>(() => new Set())
  const [remindingStudentId, setRemindingStudentId] = useState<string | null>(null)
  const [reminderError, setReminderError] = useState<string | null>(null)
  const studentMap = useMemo(
    () =>
      new Map(
        students.map((s) => [s.id, [s.first_name, s.last_name].filter(Boolean).join(' ') || 'Student']),
      ),
    [students],
  )

  const handleAccept = async (attempt: StartingCheckAttemptResult) => {
    if (!checkId || acceptingAttemptId) return
    const topicIds = attempt.results
      .filter((r) => r.result === 'knows_it' || r.result === 'needs_work')
      .map((r) => r.topic_id)
    if (topicIds.length === 0) return

    setAcceptingAttemptId(attempt.id)
    try {
      await acceptStartingCheckResults(checkId, {
        student_id: attempt.student_id,
        attempt_id: attempt.id,
        topic_ids: topicIds,
      })
      setAcceptedIds((prev) => new Set([...prev, attempt.id]))
      toast.success('Course plan updated.')
      onAccepted()
    } catch {
      toast.info("We couldn't update the course plan. Try again.")
    } finally {
      setAcceptingAttemptId(null)
    }
  }
  const handleRemind = async (studentId: string) => {
    setRemindingStudentId(studentId)
    setReminderError(null)
    try {
      await onRemind(studentId)
    } catch (cause) {
      setReminderError(cause instanceof Error ? cause.message : "We couldn't send the reminder.")
    } finally {
      setRemindingStudentId(null)
    }
  }

  const resultByStudent = new Map(results.map((attempt) => [attempt.student_id, attempt]))

  return (
    <div className="space-y-5">
      {links.length > 0 ? (
        <div role="status" aria-live="polite" className="rounded-dashboard-panel bg-dashboard-surface-subtle p-4 text-dashboard-small">
          The check is ready. Students with no email have a personal message to copy or send on WhatsApp.
        </div>
      ) : null}
      {links.length ? (
        <ul className="space-y-2">
          {links.map((item) => {
            const link = item.link
            return (
            <li key={item.id} className="flex flex-wrap items-center justify-between gap-3 rounded-dashboard-panel border border-dashboard-outline p-3">
                <span className="font-semibold">{item.name}</span>
                {link ? (
                  <span className="flex flex-wrap items-center gap-2">
                    <button
                      type="button"
                      className="min-h-11 rounded-dashboard-control px-3 text-dashboard-primary underline focus-visible:outline-2 focus-visible:outline-dashboard-focus"
                      onClick={() =>
                        void navigator.clipboard
                          ?.writeText(item.message || link)
                          .then(() => toast.success(item.message ? 'Message copied.' : 'Link copied.'))
                          .catch(() => toast.info("We couldn't copy the message. Try again."))
                      }
                    >
                      {item.message ? 'Copy message' : 'Copy link'}
                    </button>
                    {item.whatsapp_url ? <a href={item.whatsapp_url} target="_blank" rel="noopener noreferrer" className="inline-flex min-h-11 items-center rounded-dashboard-control px-3 text-dashboard-primary underline focus-visible:outline-2 focus-visible:outline-dashboard-focus">WhatsApp</a> : null}
                  </span>
                ) : resultByStudent.get(item.id)?.finished_at ? (
                  <span className="text-dashboard-small text-dashboard-muted">Finished</span>
                ) : (
                  <span className="flex flex-wrap items-center gap-2">
                    <span className="text-dashboard-small text-dashboard-muted">Email delivery queued</span>
                    <Button type="button" variant="outline" pending={remindingStudentId === item.id} onClick={() => void handleRemind(item.id)}>
                      {remindingStudentId === item.id ? 'Sending…' : 'Send a reminder'}
                    </Button>
                  </span>
                )}
              </li>
            )
          })}
        </ul>
      ) : null}
      {reminderError ? <p role="alert" className="text-dashboard-small text-dashboard-danger">{reminderError}</p> : null}
      <section aria-labelledby="starting-results-heading" className="space-y-3">
        <h3 id="starting-results-heading" className="font-semibold">Results</h3>
        {loading ? (
          <p role="status" aria-busy="true" className="text-dashboard-muted">Waiting for responses…</p>
        ) : error ? (
          <div role="alert" className="space-y-2 text-dashboard-danger">
            <p>{error}</p>
            <Button type="button" variant="outline" onClick={onRetry}>Try again</Button>
          </div>
        ) : results.length ? (
          <div className="space-y-4">
            {results.map((attempt) => {
              const studentName = studentMap.get(attempt.student_id) ?? 'Student'
              const finished = Boolean(attempt.finished_at)
              const hasAcceptable = attempt.results.some(
                (r) => r.result === 'knows_it' || r.result === 'needs_work',
              )
              const hasActionable = attempt.results.some(
                (r) => r.result !== 'knows_it' && r.result !== 'knew',
              )
              return (
                <div key={attempt.id} className="space-y-3 rounded-dashboard-panel border border-dashboard-outline p-4">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <p className="font-semibold text-dashboard-foreground">{studentName}</p>
                    <span className="text-dashboard-small text-dashboard-muted">
                      {finished ? 'Finished' : 'In progress'}
                    </span>
                  </div>
                  {attempt.results.length > 0 ? (
                    <ul className="space-y-1.5 text-dashboard-small">
                      {attempt.results.map((res) => (
                        <li key={res.topic_id} className="flex flex-wrap items-center justify-between gap-2">
                          <span>{topicTitleById.get(res.topic_id) ?? 'Topic'}</span>
                          <span className="rounded-full border border-dashboard-outline px-2.5 py-0.5 text-xs font-semibold text-dashboard-foreground">
                            {outcomeLabel(res.result)}
                          </span>
                        </li>
                      ))}
                    </ul>
                  ) : null}
                  {finished && hasAcceptable && !acceptedIds.has(attempt.id) && checkId ? (
                    <div>
                      <Button
                        type="button"
                        variant="outline"
                        pending={acceptingAttemptId === attempt.id}
                        onClick={() => void handleAccept(attempt)}
                      >
                        Accept results
                      </Button>
                    </div>
                  ) : null}
                  {finished && checkId ? (
                    <KaviSuggestedOrderCard
                      courseId={courseId}
                      checkId={checkId}
                      attemptId={attempt.id}
                      studentId={attempt.student_id}
                      studentName={studentName}
                      topicTitleById={topicTitleById}
                      hasActionableTopics={hasActionable}
                      enabled={canSuggestOrder}
                    />
                  ) : null}
                </div>
              )
            })}
          </div>
        ) : (
          <p className="text-dashboard-muted">No responses yet. Results appear when a Student finishes.</p>
        )}
      </section>
      <div className="flex justify-end"><Button type="button" variant="primary" onClick={onClose}>Done</Button></div>
    </div>
  )
}
