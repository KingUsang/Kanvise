'use client'

import { useState } from 'react'
import { useQuery } from '@tanstack/react-query'
import { KaviMark } from '@/components/onboarding/kavi-line'
import { Button } from '@/components/ui/button'
import { ModalDialog } from '@/components/ui/dialog'
import { fieldControlClassName } from '@/components/ui/field'
import { getApiUrl } from '@/config/api'
import { useActiveAccountId } from '@/lib/account-preference'
import { authenticatedApiFetch } from '@/lib/authenticated-fetch'
import { useKaviAvailability } from '@/lib/kavi/hooks'
import { saveQuizDraft } from '@/lib/quizzes-api'
import { QuizBuilder } from './quiz-builder'

/*
 * QZ-01 · New quiz start dialog (11 QZ-01).
 */

type CourseOption = { id: string; name: string }
type TopicOption = { id: string; title: string; module_title: string }

function useCourses() {
  const accountId = useActiveAccountId()
  return useQuery<CourseOption[]>({
    queryKey: ['quiz-courses', accountId ?? null],
    queryFn: async () => {
      const response = await authenticatedApiFetch(`${getApiUrl()}/courses?kind=course&status=active&include_students=false`)
      if (!response.ok) return []
      const body = await response.json()
      return (body.data ?? []).map((c: any) => ({ id: c.id, name: c.name }))
    },
    staleTime: 60_000,
  })
}

function useCourseTopics(courseId: string, enabled: boolean) {
  const accountId = useActiveAccountId()
  return useQuery<TopicOption[]>({
    queryKey: ['quiz-topics', accountId ?? null, courseId],
    queryFn: async () => {
      const response = await authenticatedApiFetch(`${getApiUrl()}/course-hub/${encodeURIComponent(courseId)}/plan-topics`)
      if (!response.ok) return []
      const body = await response.json()
      return (body.data ?? []).map((t: any) => ({ id: t.id, title: t.title, module_title: t.module_title ?? '' }))
    },
    enabled: enabled && Boolean(courseId),
    staleTime: 120_000,
  })
}

type Props = {
  open: boolean
  onClose: () => void
  onCreated: (id: string) => void
  /** Pre-fills and locks the course when opened from a course context. */
  courseId?: string
  courseName?: string
  /** The lesson the quiz is set from, kept on the new quiz. */
  lessonId?: string
  /** Kavi writes questions from course plan topics, so a one-off lesson (no plan) leaves it out. */
  allowKavi?: boolean
  /** A one-off lesson: no course to pick, the quiz goes to the students in that lesson (lessonId). */
  oneOff?: boolean
}

export function NewQuizDialog({ open, onClose, onCreated, courseId, courseName, lessonId, allowKavi = true, oneOff = false }: Props) {
  const courses = useCourses()
  const kavi = useKaviAvailability(open)
  const canGenerateQuiz = Boolean(allowKavi && !oneOff && kavi.data?.features.quiz_questions)

  const [step, setStep] = useState<'start' | 'kavi-config' | 'build'>('start')
  const [selectedCourse, setSelectedCourse] = useState(courseId ?? '')
  const [quizId, setQuizId] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)

  const [selectedTopics, setSelectedTopics] = useState<string[]>([])
  const [questionCount, setQuestionCount] = useState<5 | 10 | 15>(5)
  const [difficulty, setDifficulty] = useState<'easier' | 'mixed' | 'harder'>('mixed')
  const [initialKaviGenerate, setInitialKaviGenerate] = useState<{
    topic_ids: string[]
    count: 5 | 10 | 15
    difficulty: 'easier' | 'mixed' | 'harder'
  } | null>(null)

  const targetCourseId = selectedCourse || courseId || ''
  const topics = useCourseTopics(targetCourseId, open && step === 'kavi-config')
  const course = courses.data?.find((c) => c.id === targetCourseId)

  async function handleWriteMyOwn() {
    setError(null)
    if (!oneOff && !targetCourseId) { setError('Choose a course.'); return }
    setBusy(true)
    try {
      const result = await saveQuizDraft({
        course_id: oneOff ? null : targetCourseId,
        ...(lessonId ? { lesson_id: lessonId } : {}),
        title: '',
        questions: [{
          body: '',
          options: [
            { body: '', is_correct: false },
            { body: '', is_correct: false },
            { body: '', is_correct: false },
            { body: '', is_correct: false },
          ],
        }],
      })
      setInitialKaviGenerate(null)
      setQuizId(result.id)
      setStep('build')
    } catch {
      setError('We couldn\'t create the quiz. Try again.')
    } finally {
      setBusy(false)
    }
  }

  async function handleGenerateWithKaviStart() {
    setError(null)
    if (!targetCourseId) { setError('Choose a course.'); return }
    if (selectedTopics.length === 0) { setError('Pick at least one topic.'); return }
    setBusy(true)
    try {
      const result = await saveQuizDraft({
        course_id: targetCourseId,
        ...(lessonId ? { lesson_id: lessonId } : {}),
        title: '',
        questions: [],
      })
      setInitialKaviGenerate({
        topic_ids: selectedTopics,
        count: questionCount,
        difficulty,
      })
      setQuizId(result.id)
      setStep('build')
    } catch {
      setError('We couldn\'t start the quiz. Try again.')
    } finally {
      setBusy(false)
    }
  }

  if (step === 'build' && quizId && (oneOff || targetCourseId)) {
    return (
      <QuizBuilder
        quizId={quizId}
        courseId={oneOff ? null : targetCourseId}
        lessonId={oneOff ? lessonId ?? null : null}
        courseName={course?.name ?? courseName ?? ''}
        initialKaviGenerate={initialKaviGenerate ?? undefined}
        onDone={(id) => onCreated(id)}
        onCancel={onClose}
      />
    )
  }

  const toggleTopic = (id: string) => {
    setSelectedTopics((prev) => (prev.includes(id) ? prev.filter((item) => item !== id) : [...prev, id]))
  }

  return (
    <ModalDialog
      open={open}
      onClose={onClose}
      title={step === 'kavi-config' ? 'Generate quiz with Kavi' : 'New quiz'}
      subtitle={
        step === 'kavi-config'
          ? 'Pick topics from the course plan and Kavi drafts the questions. You check every one before sending.'
          : oneOff && courseName
            ? `A short multiple-choice check for the students in ${courseName}.`
            : course
            ? `A short multiple-choice check for ${course.name}.`
            : 'A short multiple-choice check.'
      }
      size="md"
    >
      {step === 'kavi-config' ? (
        <div className="space-y-4">
          {topics.isPending ? (
            <p className="text-dashboard-small text-dashboard-muted">Loading course plan topics…</p>
          ) : (topics.data?.length ?? 0) === 0 ? (
            <div className="space-y-3 rounded-dashboard-panel border border-dashboard-outline p-4">
              <p className="text-dashboard-small text-dashboard-foreground">
                This course has no plan yet. Add one on the course page, or write your own questions.
              </p>
              <div className="flex flex-wrap gap-2">
                <Button type="button" variant="outline" onClick={() => setStep('start')}>Back</Button>
                <Button type="button" variant="primary" disabled={busy} onClick={() => void handleWriteMyOwn()}>
                  Write my own
                </Button>
              </div>
            </div>
          ) : (
            <>
              <fieldset className="space-y-2">
                <legend className="text-dashboard-small font-medium text-dashboard-foreground">Topics</legend>
                <div className="max-h-48 space-y-1 overflow-y-auto rounded-dashboard-panel border border-dashboard-outline p-2">
                  {(topics.data ?? []).map((topic) => (
                    <label key={topic.id} className="flex min-h-11 items-center gap-3 px-2">
                      <input
                        type="checkbox"
                        checked={selectedTopics.includes(topic.id)}
                        onChange={() => toggleTopic(topic.id)}
                        className="size-4 accent-dashboard-primary"
                      />
                      <span>
                        <span className="block text-dashboard-small text-dashboard-foreground">{topic.title}</span>
                        {topic.module_title ? (
                          <span className="text-xs text-dashboard-muted">{topic.module_title}</span>
                        ) : null}
                      </span>
                    </label>
                  ))}
                </div>
              </fieldset>

              <div className="grid gap-3 sm:grid-cols-2">
                <div className="space-y-1">
                  <label htmlFor="kavi-quiz-count" className="block text-dashboard-small font-medium text-dashboard-foreground">
                    How many questions?
                  </label>
                  <select
                    id="kavi-quiz-count"
                    value={questionCount}
                    onChange={(e) => setQuestionCount(Number(e.target.value) as 5 | 10 | 15)}
                    className={fieldControlClassName}
                  >
                    <option value={5}>5</option>
                    <option value={10}>10</option>
                    <option value={15}>15</option>
                  </select>
                </div>

                <div className="space-y-1">
                  <label htmlFor="kavi-quiz-difficulty" className="block text-dashboard-small font-medium text-dashboard-foreground">
                    Difficulty
                  </label>
                  <select
                    id="kavi-quiz-difficulty"
                    value={difficulty}
                    onChange={(e) => setDifficulty(e.target.value as 'easier' | 'mixed' | 'harder')}
                    className={fieldControlClassName}
                  >
                    <option value="easier">Easier</option>
                    <option value="mixed">Mixed</option>
                    <option value="harder">Harder</option>
                  </select>
                </div>
              </div>

              {error ? <p role="alert" className="text-dashboard-small text-dashboard-danger">{error}</p> : null}

              <div className="flex flex-col-reverse gap-2 border-t border-dashboard-outline pt-4 sm:flex-row sm:justify-between">
                <Button type="button" variant="outline" onClick={() => { setError(null); setStep('start') }} disabled={busy}>
                  Back
                </Button>
                <Button
                  type="button"
                  variant="primary"
                  disabled={busy || selectedTopics.length === 0}
                  onClick={() => void handleGenerateWithKaviStart()}
                  className="gap-2"
                >
                  <KaviMark />
                  Generate quiz
                </Button>
              </div>
            </>
          )}
        </div>
      ) : (
        <div className="space-y-4">
          {!courseId && !oneOff ? (
            <div className="space-y-1">
              <label htmlFor="quiz-course" className="block text-dashboard-small font-medium text-dashboard-foreground">Course</label>
              <select
                id="quiz-course"
                className={fieldControlClassName}
                value={selectedCourse}
                onChange={(e) => setSelectedCourse(e.target.value)}
              >
                <option value="">Choose a course</option>
                {(courses.data ?? []).map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
              </select>
            </div>
          ) : null}

          <div className={`grid grid-cols-1 gap-3 ${canGenerateQuiz ? 'sm:grid-cols-2' : ''}`}>
            {/* Write my own - primary (QZ-01 says Write my own first) */}
            <button
              type="button"
              onClick={() => void handleWriteMyOwn()}
              disabled={busy}
              className="flex flex-col items-start gap-2 rounded-dashboard-panel border-2 border-dashboard-primary bg-dashboard-primary/5 p-4 text-left hover:bg-dashboard-primary/10 focus-visible:outline-2 focus-visible:outline-dashboard-focus disabled:opacity-50"
            >
              <span className="font-medium text-dashboard-foreground">Write my own</span>
              <span className="text-dashboard-small text-dashboard-muted">Start with an empty quiz and add your questions.</span>
            </button>

            {canGenerateQuiz ? (
              <button
                type="button"
                disabled={busy}
                onClick={() => {
                  setError(null)
                  if (!targetCourseId) { setError('Choose a course.'); return }
                  setSelectedTopics([])
                  setStep('kavi-config')
                }}
                className="flex flex-col items-start gap-2 rounded-dashboard-panel border border-dashboard-outline p-4 text-left hover:bg-dashboard-surface-hover focus-visible:outline-2 focus-visible:outline-dashboard-focus disabled:opacity-50"
              >
                <span className="flex items-center gap-2 font-medium text-dashboard-foreground">
                  <KaviMark />
                  Generate with Kavi
                </span>
                <span className="text-dashboard-small text-dashboard-muted">
                  Pick topics from the course plan and Kavi drafts the questions. You check every one before sending.
                </span>
              </button>
            ) : null}
          </div>

          {error ? <p role="alert" className="text-dashboard-small text-dashboard-danger">{error}</p> : null}
        </div>
      )}
    </ModalDialog>
  )
}
