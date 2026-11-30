'use client'

import { useCallback, useState } from 'react'
import { Plus, Trash2, ChevronLeft } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { fieldControlClassName } from '@/components/ui/field'
import { QuizSettings } from './quiz-settings'
import { saveQuizDraft, validateQuizQuestions, type SaveQuizDraftBody } from '@/lib/quizzes-api'
import { toast } from '@/lib/toast'
import { useQuery } from '@tanstack/react-query'
import { authenticatedApiFetch } from '@/lib/authenticated-fetch'
import { getApiUrl } from '@/config/api'
import { useActiveAccountId } from '@/lib/account-preference'

/*
 * QZ-02 · Quiz builder (11 QZ-02). Full-page, inline title editing, left question list,
 * right question card editor. Each question must have text, >= 2 options, one correct
 * and a topic. Amber dots on incomplete questions.
 *
 * Starting check mode seam: QZ-02 Starting check mode (04 DIAG-P) is a future step.
 * Keep this component focused; a future step will wrap it with the check-mode overrides
 * from the Starting check mode table in spec 11.
 *
 * Kavi label, Regenerate and Add 5 more with Kavi: checkpoint C. The card shape accommodates them.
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

type TopicOption = { id: string; title: string; module_title: string }

function useTopics(courseId: string) {
  const accountId = useActiveAccountId()
  return useQuery<TopicOption[]>({
    queryKey: ['quiz-topics', accountId ?? null, courseId],
    queryFn: async () => {
      const response = await authenticatedApiFetch(`${getApiUrl()}/course-hub/${encodeURIComponent(courseId)}/plan-topics`)
      if (!response.ok) return []
      const body = await response.json()
      return (body.data ?? []).map((t: any) => ({ id: t.id, title: t.title, module_title: t.module_title ?? '' }))
    },
    staleTime: 120_000,
  })
}

type Props = {
  quizId: string
  courseId: string
  courseName: string
  onDone: (id: string) => void
  onCancel: () => void
}

export function QuizBuilder({ quizId, courseId, courseName, onDone, onCancel }: Props) {
  const topics = useTopics(courseId)
  const [title, setTitle] = useState('')
  const [questions, setQuestions] = useState<QuestionDraft[]>([emptyQuestion()])
  const [selectedIndex, setSelectedIndex] = useState(0)
  const [step, setStep] = useState<'build' | 'settings'>('build')
  const [saving, setSaving] = useState(false)
  const [saveError, setSaveError] = useState<string | null>(null)
  const [validationErrors, setValidationErrors] = useState<ReturnType<typeof validateQuizQuestions>>([])

  const updateQuestion = useCallback((index: number, update: Partial<QuestionDraft>) => {
    setQuestions((prev) => prev.map((q, i) => i === index ? { ...q, ...update } : q))
  }, [])

  const updateOption = useCallback((qIndex: number, oIndex: number, update: Partial<OptionDraft>) => {
    setQuestions((prev) => prev.map((q, i) => {
      if (i !== qIndex) return q
      return {
        ...q,
        options: q.options.map((o, j) => {
          if (j === oIndex) return { ...o, ...update }
          if (update.is_correct) return { ...o, is_correct: false }
          return o
        }),
      }
    }))
  }, [])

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

  async function autosave() {
    setSaveError(null)
    try {
      await saveQuizDraft({
        quiz_id: quizId,
        course_id: courseId,
        title,
        questions: questions.map((q) => ({
          id: q.id,
          body: q.body,
          topic_id: q.topic_id ?? undefined,
          explanation: q.explanation,
          kavi_drafted: q.kavi_drafted,
          checked: q.checked,
          options: q.options,
        })),
      } as SaveQuizDraftBody)
    } catch {
      setSaveError('We couldn\'t save the quiz. Check your connection.')
    }
  }

  async function handleContinue() {
    setSaveError(null)
    const errors = validateQuizQuestions(questions)
    if (errors.length) {
      setValidationErrors(errors)
      setSelectedIndex(errors[0].question_index)
      return
    }
    setValidationErrors([])
    setSaving(true)
    try {
      await autosave()
      setStep('settings')
    } finally {
      setSaving(false)
    }
  }

  if (step === 'settings') {
    return (
      <QuizSettings
        quizId={quizId}
        courseId={courseId}
        onBack={() => setStep('build')}
        onSent={(id) => onDone(id)}
      />
    )
  }

  const q = questions[selectedIndex]
  const hasErrors = (index: number) => validationErrors.some((e) => e.question_index === index)

  return (
    <div className="flex min-h-screen flex-col">
      {/* Header */}
      <div className="sticky top-0 z-10 border-b border-dashboard-outline bg-dashboard-surface px-4 py-3 flex items-center gap-3">
        <button type="button" onClick={onCancel} className="inline-flex min-h-11 items-center gap-1 text-dashboard-small font-semibold text-dashboard-muted hover:text-dashboard-foreground">
          <ChevronLeft aria-hidden="true" className="size-4" />
          Cancel
        </button>
        <input
          type="text"
          className="flex-1 rounded border-transparent px-2 py-1 text-lg font-semibold text-dashboard-foreground hover:border-dashboard-outline focus:border-dashboard-outline focus:outline-none"
          placeholder="Quiz title"
          value={title}
          onChange={(e) => setTitle(e.target.value)}
          maxLength={120}
          onBlur={() => void autosave()}
          aria-label="Quiz title"
        />
        <span className="text-dashboard-small text-dashboard-muted">Draft</span>
        <Button variant="primary" disabled={saving} onClick={() => void handleContinue()}>
          Continue
        </Button>
      </div>

      {saveError ? <p role="alert" className="bg-red-50 px-4 py-2 text-dashboard-small text-dashboard-danger">{saveError}</p> : null}

      <div className="flex flex-1">
        {/* Question list */}
        <div className="hidden w-64 shrink-0 border-r border-dashboard-outline sm:block">
          <ul className="p-2 space-y-1">
            {questions.map((question, index) => (
              <li key={index}>
                <button
                  type="button"
                  onClick={() => setSelectedIndex(index)}
                  className={`flex w-full min-h-11 items-start gap-2 rounded px-3 py-2 text-left text-dashboard-small ${selectedIndex === index ? 'bg-dashboard-primary/10 text-dashboard-primary' : 'text-dashboard-foreground hover:bg-dashboard-surface-subtle'}`}
                >
                  {hasErrors(index) ? <span aria-hidden="true" className="mt-1 size-2 shrink-0 rounded-full bg-amber-500" /> : <span className="mt-1 size-2 shrink-0" />}
                  <span className="flex-1 truncate">{index + 1}. {question.body || 'New question'}</span>
                </button>
              </li>
            ))}
          </ul>
          <button
            type="button"
            onClick={addQuestion}
            className="flex w-full min-h-11 items-center gap-2 px-5 text-dashboard-small font-semibold text-dashboard-primary hover:underline"
          >
            <Plus aria-hidden="true" className="size-4" />
            Add a question
          </button>
        </div>

        {/* Question editor */}
        <div className="flex-1 overflow-y-auto p-4 space-y-4">
          {q ? (
            <>
              <div className="space-y-1">
                <label htmlFor={`q-body-${selectedIndex}`} className="block text-dashboard-small font-semibold text-dashboard-foreground">Question</label>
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
                <legend className="text-dashboard-small font-semibold text-dashboard-foreground">Options</legend>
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
                  <button type="button" onClick={() => addOption(selectedIndex)} className="inline-flex min-h-11 items-center gap-1 text-dashboard-small font-semibold text-dashboard-primary hover:underline">
                    <Plus aria-hidden="true" className="size-4" />
                    Add an option
                  </button>
                ) : null}
              </fieldset>

              <div className="space-y-1">
                <label htmlFor={`q-topic-${selectedIndex}`} className="block text-dashboard-small font-semibold text-dashboard-foreground">Topic</label>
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

              <div className="space-y-1">
                <label htmlFor={`q-explanation-${selectedIndex}`} className="block text-dashboard-small font-semibold text-dashboard-foreground">Explanation <span className="font-normal text-dashboard-muted">(optional)</span></label>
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
