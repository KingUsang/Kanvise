'use client'

import { useCallback, useEffect, useRef, useState, useSyncExternalStore } from 'react'
import { createPortal } from 'react-dom'
import { Plus, Trash2, ChevronLeft } from 'lucide-react'
import { KaviDraftFooter } from '@/components/kavi/kavi-draft-footer'
import { KaviStreamBanner } from '@/components/kavi/kavi-stream-banner'
import { KaviMark } from '@/components/onboarding/kavi-line'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { fieldControlClassName } from '@/components/ui/field'
import { QuizSettings } from './quiz-settings'
import { saveQuizDraft, validateQuizQuestions, type QuizQuestion, type SaveQuizDraftBody } from '@/lib/quizzes-api'
import { streamKaviFeature, updateKaviDraftStatus } from '@/lib/kavi/api'
import { useKaviAvailability, useKaviStream } from '@/lib/kavi/hooks'
import type { QuizQuestionDraft, QuizQuestionsDraft, SkippedTopic } from '@/lib/kavi/types'
import { useQuery } from '@tanstack/react-query'
import { authenticatedApiFetch } from '@/lib/authenticated-fetch'
import { getApiUrl } from '@/config/api'
import { useActiveAccountId } from '@/lib/account-preference'

/*
 * QZ-02 · Quiz builder (11 QZ-02). Full-page, inline title editing, left question list,
 * right question card editor. Each question must have text, >= 2 options, one correct
 * and, on a course quiz, a topic (a one-off lesson has no course plan). Amber dots on incomplete questions.
 */

type OptionDraft = { id?: string; body: string; is_correct: boolean }
type QuestionDraft = {
  id?: string
  body: string
  topic_id: string | null
  explanation: string
  kavi_drafted: boolean
  checked: boolean
  options: OptionDraft[]
}

function emptyQuestion(): QuestionDraft {
  return {
    body: '',
    topic_id: null,
    explanation: '',
    kavi_drafted: false,
    checked: false,
    options: [
      { body: '', is_correct: false },
      { body: '', is_correct: false },
      { body: '', is_correct: false },
      { body: '', is_correct: false },
    ],
  }
}

function fromKaviQuestion(q: QuizQuestionDraft): QuestionDraft {
  return {
    body: q.stem,
    topic_id: q.topic_id,
    explanation: q.explanation,
    kavi_drafted: true,
    checked: false,
    options: q.options.map((body, idx) => ({
      body,
      is_correct: idx === q.correct_index,
    })),
  }
}

type TopicOption = { id: string; title: string; module_title: string }

function useTopics(courseId: string | null) {
  const accountId = useActiveAccountId()
  return useQuery<TopicOption[]>({
    enabled: Boolean(courseId),
    queryKey: ['quiz-topics', accountId ?? null, courseId],
    queryFn: async () => {
      const response = await authenticatedApiFetch(`${getApiUrl()}/course-hub/${encodeURIComponent(courseId ?? '')}/plan-topics`)
      if (!response.ok) return []
      const body = await response.json()
      return (body.data ?? []).map((t: any) => ({ id: t.id, title: t.title, module_title: t.module_title ?? '' }))
    },
    staleTime: 120_000,
  })
}

const subscribeNothing = () => () => {}

function fromSavedQuestion(q: QuizQuestion): QuestionDraft {
  return {
    id: q.id,
    body: q.body,
    topic_id: q.topic_id,
    explanation: q.explanation,
    kavi_drafted: q.kavi_drafted,
    checked: q.checked,
    options: q.options.length > 0
      ? q.options.map((opt) => ({ id: opt.id, body: opt.body, is_correct: opt.is_correct }))
      : emptyQuestion().options,
  }
}

type Props = {
  quizId: string
  /** Null for a quiz on a one-off lesson: no course plan, so no topics and no Kavi questions. */
  courseId: string | null
  /** The one-off lesson the quiz is for, when there is no course. */
  lessonId?: string | null
  courseName: string
  initialTitle?: string
  initialQuestions?: QuizQuestion[]
  initialKaviGenerate?: {
    topic_ids: string[]
    count: 5 | 10 | 15
    difficulty: 'easier' | 'mixed' | 'harder'
  }
  onDone: (id: string) => void
  onCancel: () => void
}

export function QuizBuilder({ quizId, courseId, lessonId = null, courseName, initialTitle, initialQuestions, initialKaviGenerate, onDone, onCancel }: Props) {
  const topics = useTopics(courseId)
  const kavi = useKaviAvailability()
  const hasCourse = Boolean(courseId)
  const canUseKavi = hasCourse && Boolean(kavi.data?.features.quiz_questions)
  const kaviStream = useKaviStream<QuizQuestionsDraft, QuizQuestionDraft | SkippedTopic>('quiz_questions')
  const canPortal = useSyncExternalStore(subscribeNothing, () => true, () => false)

  const [title, setTitle] = useState(initialTitle ?? '')
  const [questions, setQuestions] = useState<QuestionDraft[]>(() => {
    if (initialQuestions && initialQuestions.length > 0) return initialQuestions.map(fromSavedQuestion)
    return initialKaviGenerate ? [] : [emptyQuestion()]
  })
  const [selectedIndex, setSelectedIndex] = useState(0)
  const [step, setStep] = useState<'build' | 'settings'>('build')
  const [saving, setSaving] = useState(false)
  const [saveError, setSaveError] = useState<string | null>(null)
  const [validationErrors, setValidationErrors] = useState<ReturnType<typeof validateQuizQuestions>>([])
  const [kaviDraftId, setKaviDraftId] = useState<string | null>(null)
  const [editedAfterKavi, setEditedAfterKavi] = useState(false)
  const [skippedTopics, setSkippedTopics] = useState<SkippedTopic[]>([])
  const [regenBusy, setRegenBusy] = useState(false)
  const [regenError, setRegenError] = useState<string | null>(null)

  const initialTriggered = useRef(false)

  const persistSnapshot = useCallback(async (nextTitle: string, nextQuestions: QuestionDraft[]): Promise<boolean> => {
    setSaveError(null)
    try {
      await saveQuizDraft({
        quiz_id: quizId,
        course_id: courseId || null,
        title: nextTitle,
        questions: nextQuestions.map((q) => ({
          id: q.id,
          body: q.body,
          topic_id: q.topic_id ?? undefined,
          explanation: q.explanation,
          kavi_drafted: q.kavi_drafted,
          checked: q.checked,
          options: q.options,
        })),
      } as SaveQuizDraftBody)
      return true
    } catch {
      setSaveError("We couldn't save the quiz. Check your connection.")
      return false
    }
  }, [quizId, courseId])

  const startInitialGeneration = useCallback(() => {
    if (!initialKaviGenerate) return
    setSkippedTopics([])
    void kaviStream.start(
      {
        course_id: courseId,
        topic_ids: initialKaviGenerate.topic_ids,
        count: initialKaviGenerate.count,
        difficulty: initialKaviGenerate.difficulty,
      },
      {
        onDone: (draft, draftId) => {
          const nextTitle = title.trim() ? title : draft.suggested_title
          const mapped = draft.questions.map(fromKaviQuestion)
          const nextQs = mapped.length ? mapped : [emptyQuestion()]
          setTitle(nextTitle)
          setQuestions(nextQs)
          setSelectedIndex(0)
          setKaviDraftId(draftId)
          setEditedAfterKavi(false)
          setSkippedTopics(draft.skipped_topics)
          void persistSnapshot(nextTitle, nextQs)
        },
      },
    )
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [courseId, initialKaviGenerate])

  useEffect(() => {
    if (initialKaviGenerate && !initialTriggered.current) {
      initialTriggered.current = true
      startInitialGeneration()
    }
  }, [initialKaviGenerate, startInitialGeneration])

  const updateQuestion = useCallback((index: number, update: Partial<QuestionDraft>) => {
    setQuestions((prev) => prev.map((q, i) => {
      if (i !== index) return q
      const markChecked = q.kavi_drafted && update.checked === undefined ? { checked: true } : {}
      return { ...q, ...update, ...markChecked }
    }))
    if (questions[index]?.kavi_drafted && update.checked === undefined) {
      setEditedAfterKavi(true)
    }
  }, [questions])

  const updateOption = useCallback((qIndex: number, oIndex: number, update: Partial<OptionDraft>) => {
    if (questions[qIndex]?.kavi_drafted) setEditedAfterKavi(true)
    setQuestions((prev) => prev.map((q, i) => {
      if (i !== qIndex) return q
      return {
        ...q,
        ...(q.kavi_drafted ? { checked: true } : {}),
        options: q.options.map((o, j) => {
          if (j === oIndex) return { ...o, ...update }
          if (update.is_correct) return { ...o, is_correct: false }
          return o
        }),
      }
    }))
  }, [questions])

  const addQuestion = () => {
    setQuestions((prev) => [...prev, emptyQuestion()])
    setSelectedIndex(questions.length)
  }

  const deleteQuestion = (index: number) => {
    if (questions.length === 1) return
    const next = questions.filter((_, i) => i !== index)
    setQuestions(next)
    setSelectedIndex(Math.min(selectedIndex, next.length - 1))
  }

  const addOption = (qIndex: number) => {
    if (questions[qIndex].options.length >= 6) return
    updateQuestion(qIndex, { options: [...questions[qIndex].options, { body: '', is_correct: false }] })
  }

  const removeOption = (qIndex: number, oIndex: number) => {
    if (questions[qIndex].options.length <= 2) return
    updateQuestion(qIndex, { options: questions[qIndex].options.filter((_, i) => i !== oIndex) })
  }

  async function regenerateCurrentQuestion() {
    const target = questions[selectedIndex]
    if (!target || !target.topic_id || regenBusy) return
    setRegenBusy(true)
    setRegenError(null)
    try {
      let replacement: QuizQuestionDraft | null = null
      let failed = false
      await streamKaviFeature<QuizQuestionsDraft, QuizQuestionDraft>({
        feature: 'quiz_questions',
        body: {
          course_id: courseId,
          topic_ids: [target.topic_id],
          count: 1,
          difficulty: initialKaviGenerate?.difficulty ?? 'mixed',
          regenerate_single: {
            topic_id: target.topic_id,
            avoid_stems: target.body.trim() ? [target.body.trim()] : [],
          },
        },
        handlers: {
          onDone: (ev) => {
            replacement = ev.draft.questions[0] ?? null
          },
          onError: () => {
            failed = true
          },
        },
      })
      if (failed || !replacement) {
        setRegenError("Couldn't regenerate. The question is unchanged.")
      } else {
        const nextQuestion = fromKaviQuestion(replacement)
        setQuestions((prev) => prev.map((item, idx) => (idx === selectedIndex ? nextQuestion : item)))
        setEditedAfterKavi(true)
      }
    } catch {
      setRegenError("Couldn't regenerate. The question is unchanged.")
    } finally {
      setRegenBusy(false)
    }
  }

  function addFiveMoreWithKavi() {
    const existingTopicIds = Array.from(
      new Set(
        questions
          .map((item) => item.topic_id)
          .filter((id): id is string => Boolean(id)),
      ),
    )
    const fallbackTopicIds = (topics.data ?? []).slice(0, 3).map((t) => t.id)
    const topicIds = existingTopicIds.length > 0 ? existingTopicIds : initialKaviGenerate?.topic_ids ?? fallbackTopicIds
    if (topicIds.length === 0) return

    void kaviStream.start(
      {
        course_id: courseId,
        topic_ids: topicIds,
        count: 5,
        difficulty: initialKaviGenerate?.difficulty ?? 'mixed',
      },
      {
        onDone: (draft, draftId) => {
          const appended = draft.questions.map(fromKaviQuestion)
          const nextQs = [...questions, ...appended]
          setQuestions(nextQs)
          setKaviDraftId(draftId)
          setSkippedTopics((prev) => [...prev, ...draft.skipped_topics])
          void persistSnapshot(title, nextQs)
        },
      },
    )
  }

  async function autosave() {
    return persistSnapshot(title, questions)
  }

  async function handleContinue() {
    setSaveError(null)
    const errors = validateQuizQuestions(questions, { topicsRequired: hasCourse })
    if (errors.length) {
      setValidationErrors(errors)
      setSelectedIndex(errors[0].question_index)
      return
    }
    setValidationErrors([])
    setSaving(true)
    try {
      const saved = await autosave()
      if (saved) setStep('settings')
    } finally {
      setSaving(false)
    }
  }

  const wrapOverlay = (content: React.ReactNode) => {
    const overlay = (
      <div className="fixed inset-0 z-[99990] flex flex-col overflow-y-auto bg-dashboard-page">
        {content}
      </div>
    )
    return canPortal ? createPortal(overlay, document.body) : overlay
  }

  if (step === 'settings') {
    return wrapOverlay(
      <div className="mx-auto w-full max-w-2xl px-4 py-6">
        <QuizSettings
          quizId={quizId}
          courseId={courseId || null}
          lessonId={lessonId}
          onBack={() => setStep('build')}
          onSent={(id) => {
            if (kaviDraftId) {
              void updateKaviDraftStatus(kaviDraftId, editedAfterKavi ? 'partly_used' : 'used').catch(() => undefined)
            }
            onDone(id)
          }}
        />
      </div>,
    )
  }

  const q = questions[selectedIndex]
  const hasErrors = (index: number) => validationErrors.some((e) => e.question_index === index)
  const hasUncheckedKavi = questions.some((item) => item.kavi_drafted && !item.checked)
  const isStreaming = kaviStream.phase === 'preparing' || kaviStream.phase === 'retrying'
  const canAddFiveMore =
    canUseKavi &&
    !isStreaming &&
    ((questions.some((item) => Boolean(item.topic_id))) || (topics.data?.length ?? 0) > 0)

  return wrapOverlay(
    <div className="flex min-h-dvh flex-col">
      {/* Header */}
      <div className="sticky top-0 z-10 flex items-center gap-3 border-b border-dashboard-outline bg-dashboard-surface px-4 py-3">
        <button type="button" onClick={onCancel} className="inline-flex min-h-11 items-center gap-1 text-dashboard-small font-medium text-dashboard-muted hover:text-dashboard-foreground">
          <ChevronLeft aria-hidden="true" className="size-4" />
          Cancel
        </button>
        <input
          type="text"
          className="flex-1 rounded border-transparent px-2 py-1 text-lg font-medium text-dashboard-foreground hover:border-dashboard-outline focus:border-dashboard-outline focus:outline-none"
          placeholder="Quiz title"
          value={title}
          onChange={(e) => setTitle(e.target.value)}
          maxLength={120}
          onBlur={() => void autosave()}
          aria-label="Quiz title"
        />
        <span className="text-dashboard-small text-dashboard-muted">Draft</span>
        <Button variant="primary" disabled={saving || isStreaming || questions.length === 0} onClick={() => void handleContinue()}>
          Continue
        </Button>
      </div>

      {kaviStream.phase !== 'idle' && kaviStream.phase !== 'done' ? (
        <div className="border-b border-dashboard-outline px-4 py-3">
          <KaviStreamBanner
            phase={kaviStream.phase}
            preparingLabel={`Kavi is writing ${initialKaviGenerate?.count ?? 5} questions…`}
            itemCount={kaviStream.items.length}
            expectedItems={kaviStream.expectedItems}
            errorMessage={kaviStream.errorMessage}
            retryable={kaviStream.retryable}
            onStop={() => void kaviStream.stop()}
            onRetry={startInitialGeneration}
          />
          {kaviStream.phase === 'error' && questions.length === 0 ? (
            <div className="mt-2">
              <Button
                type="button"
                variant="outline"
                onClick={() => {
                  kaviStream.reset()
                  setQuestions([emptyQuestion()])
                }}
              >
                Write my own instead
              </Button>
            </div>
          ) : null}
        </div>
      ) : null}

      {hasUncheckedKavi ? (
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-dashboard-outline bg-dashboard-primary/5 px-4 py-2.5">
          <div className="flex items-center gap-2 text-dashboard-small font-medium text-dashboard-foreground">
            <KaviMark />
            <span>Check Kavi&apos;s questions before sending. Kavi can get things wrong.</span>
          </div>
          {kaviDraftId ? (
            <KaviDraftFooter draftId={kaviDraftId} feature="quiz_questions" compact />
          ) : null}
        </div>
      ) : null}

      {skippedTopics.length > 0 ? (
        <div role="alert" className="border-b border-dashboard-outline bg-dashboard-surface-subtle px-4 py-2 text-dashboard-small text-dashboard-foreground">
          {skippedTopics.map((topic) => (
            <p key={topic.topic_id}>
              Kavi couldn&apos;t write a question for &ldquo;{topic.topic_title}&rdquo;. Add an objective or write it yourself.
            </p>
          ))}
        </div>
      ) : null}

      {saveError ? <p role="alert" className="bg-red-50 px-4 py-2 text-dashboard-small text-dashboard-danger">{saveError}</p> : null}

      {/* Mobile question switcher & add controls */}
      <div className="flex items-center gap-2 overflow-x-auto border-b border-dashboard-outline bg-dashboard-surface px-4 py-2 sm:hidden">
        {questions.map((_, index) => (
          <button
            key={index}
            type="button"
            onClick={() => {
              setSelectedIndex(index)
              setRegenError(null)
            }}
            className={`relative inline-flex min-h-11 min-w-11 shrink-0 items-center justify-center rounded-dashboard-control border px-3 text-dashboard-small font-medium ${
              selectedIndex === index
                ? 'border-dashboard-primary bg-dashboard-primary/10 text-dashboard-primary'
                : 'border-dashboard-outline bg-dashboard-surface text-dashboard-foreground'
            }`}
          >
            {index + 1}
            {hasErrors(index) ? <span aria-hidden="true" className="absolute right-1.5 top-1.5 size-2 rounded-full bg-amber-500" /> : null}
          </button>
        ))}
        <button
          type="button"
          onClick={addQuestion}
          className="inline-flex min-h-11 shrink-0 items-center gap-1 rounded-dashboard-control border border-dashed border-dashboard-outline px-3 text-dashboard-small font-medium text-dashboard-primary"
        >
          <Plus aria-hidden="true" className="size-4" />
          Add
        </button>
        {canAddFiveMore ? (
          <button
            type="button"
            onClick={addFiveMoreWithKavi}
            className="inline-flex min-h-11 shrink-0 items-center gap-1 rounded-dashboard-control border border-dashboard-outline px-3 text-dashboard-small font-medium text-dashboard-primary"
          >
            <KaviMark />
            +5 Kavi
          </button>
        ) : null}
      </div>

      <div className="flex flex-1">
        {/* Question list */}
        <div className="hidden w-64 shrink-0 border-r border-dashboard-outline sm:block">
          <ul className="p-2 space-y-1">
            {questions.map((question, index) => (
              <li key={index}>
                <button
                  type="button"
                  onClick={() => {
                    setSelectedIndex(index)
                    setRegenError(null)
                  }}
                  className={`flex w-full min-h-11 items-start gap-2 rounded px-3 py-2 text-left text-dashboard-small ${selectedIndex === index ? 'bg-dashboard-primary/10 text-dashboard-primary' : 'text-dashboard-foreground hover:bg-dashboard-surface-subtle'}`}
                >
                  {hasErrors(index) ? <span aria-hidden="true" className="mt-1 size-2 shrink-0 rounded-full bg-amber-500" /> : <span className="mt-1 size-2 shrink-0" />}
                  <span className="flex-1 truncate">{index + 1}. {question.body || 'New question'}</span>
                  {question.kavi_drafted && !question.checked ? (
                    <Badge tone="info">Kavi</Badge>
                  ) : null}
                </button>
              </li>
            ))}
          </ul>
          <button
            type="button"
            onClick={addQuestion}
            className="flex w-full min-h-11 items-center gap-2 px-5 text-dashboard-small font-medium text-dashboard-primary hover:underline"
          >
            <Plus aria-hidden="true" className="size-4" />
            Add a question
          </button>
          {canAddFiveMore ? (
            <button
              type="button"
              onClick={addFiveMoreWithKavi}
              className="flex w-full min-h-11 items-center gap-2 px-5 text-dashboard-small font-medium text-dashboard-primary hover:underline"
            >
              <KaviMark />
              Add 5 more with Kavi
            </button>
          ) : null}
        </div>

        {/* Question editor */}
        <div className="flex-1 overflow-y-auto p-4 space-y-4">
          {q ? (
            <>
              {q.kavi_drafted ? (
                <div className="flex flex-wrap items-center justify-between gap-2 rounded-dashboard-control border border-dashboard-primary/30 bg-dashboard-primary/5 px-3 py-2">
                  <div className="flex items-center gap-2">
                    <Badge tone="info">{q.checked ? 'Checked' : 'Kavi'}</Badge>
                    {!q.checked ? (
                      <Button
                        type="button"
                        variant="outline"
                        onClick={() => updateQuestion(selectedIndex, { checked: true })}
                      >
                        Mark checked
                      </Button>
                    ) : null}
                  </div>
                  {canUseKavi && q.topic_id ? (
                    <Button
                      type="button"
                      variant="outline"
                      pending={regenBusy}
                      onClick={() => void regenerateCurrentQuestion()}
                    >
                      Regenerate
                    </Button>
                  ) : null}
                </div>
              ) : null}

              {regenError ? <p role="alert" className="text-dashboard-small text-dashboard-danger">{regenError}</p> : null}

              <div className="space-y-1">
                <label htmlFor={`q-body-${selectedIndex}`} className="block text-dashboard-small font-medium text-dashboard-foreground">Question</label>
                <textarea
                  id={`q-body-${selectedIndex}`}
                  className={`${fieldControlClassName} min-h-24`}
                  rows={3}
                  maxLength={3000}
                  placeholder="Write the question text here."
                  value={q.body}
                  onChange={(e) => updateQuestion(selectedIndex, { body: e.target.value })}
                  onBlur={() => void autosave()}
                />
                {validationErrors.some((e) => e.question_index === selectedIndex && e.kind === 'missing_body')
                  ? <p className="text-dashboard-small text-dashboard-danger">Write a question.</p> : null}
              </div>

              <fieldset className="space-y-2">
                <legend className="text-dashboard-small font-medium text-dashboard-foreground">Options</legend>
                <p className="text-dashboard-secondary text-dashboard-muted">Pick the correct answer.</p>
                {q.options.map((option, oIndex) => (
                  <div key={oIndex} className="flex items-center gap-2">
                    <input
                      type="radio"
                      name={`q-correct-${selectedIndex}`}
                      checked={option.is_correct}
                      onChange={() => updateOption(selectedIndex, oIndex, { is_correct: true })}
                      aria-label={`Mark option ${oIndex + 1} as correct`}
                      className="mt-0.5 shrink-0"
                    />
                    <input
                      type="text"
                      className={fieldControlClassName}
                      placeholder={`Option ${oIndex + 1}`}
                      value={option.body}
                      maxLength={500}
                      onChange={(e) => updateOption(selectedIndex, oIndex, { body: e.target.value })}
                      onBlur={() => void autosave()}
                    />
                    {q.options.length > 2 ? (
                      <button type="button" onClick={() => removeOption(selectedIndex, oIndex)} aria-label="Remove option" className="inline-flex size-9 items-center justify-center rounded text-dashboard-muted hover:text-dashboard-danger">
                        <Trash2 aria-hidden="true" className="size-4" />
                      </button>
                    ) : null}
                  </div>
                ))}
                {validationErrors.some((e) => e.question_index === selectedIndex && (e.kind === 'missing_options' || e.kind === 'missing_correct'))
                  ? <p className="text-dashboard-small text-dashboard-danger">{validationErrors.find((e) => e.question_index === selectedIndex && e.kind === 'missing_correct') ? 'Choose the correct answer.' : 'Add at least two options.'}</p> : null}
                {q.options.length < 6 ? (
                  <button type="button" onClick={() => addOption(selectedIndex)} className="inline-flex min-h-11 items-center gap-1 text-dashboard-small font-medium text-dashboard-primary hover:underline">
                    <Plus aria-hidden="true" className="size-4" />
                    Add an option
                  </button>
                ) : null}
              </fieldset>

              {hasCourse ? (
              <div className="space-y-1">
                <label htmlFor={`q-topic-${selectedIndex}`} className="block text-dashboard-small font-medium text-dashboard-foreground">Topic</label>
                <select
                  id={`q-topic-${selectedIndex}`}
                  className={fieldControlClassName}
                  value={q.topic_id ?? ''}
                  onChange={(e) => { updateQuestion(selectedIndex, { topic_id: e.target.value || null }); void autosave() }}
                >
                  <option value="">Choose a topic from the course plan</option>
                  {(topics.data ?? []).map((t) => (
                    <option key={t.id} value={t.id}>{t.module_title ? `${t.module_title}: ${t.title}` : t.title}</option>
                  ))}
                </select>
                {validationErrors.some((e) => e.question_index === selectedIndex && e.kind === 'missing_topic')
                  ? <p className="text-dashboard-small text-dashboard-danger">Choose a topic for this question.</p> : null}
              </div>
              ) : null}

              <div className="space-y-1">
                <label htmlFor={`q-explanation-${selectedIndex}`} className="block text-dashboard-small font-medium text-dashboard-foreground">Explanation <span className="font-normal text-dashboard-muted">(optional)</span></label>
                <textarea
                  id={`q-explanation-${selectedIndex}`}
                  className={fieldControlClassName}
                  rows={2}
                  maxLength={2000}
                  placeholder="Shown to the student after the quiz."
                  value={q.explanation}
                  onChange={(e) => updateQuestion(selectedIndex, { explanation: e.target.value })}
                  onBlur={() => void autosave()}
                />
              </div>

              <div className="flex gap-2 pt-2">
                {questions.length > 1 ? (
                  <Button variant="outline" onClick={() => deleteQuestion(selectedIndex)}>
                    <Trash2 aria-hidden="true" className="size-4" />
                    Delete question
                  </Button>
                ) : null}
              </div>
            </>
          ) : null}
        </div>
      </div>
    </div>
  )
}
