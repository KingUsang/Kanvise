'use client'

import { useState } from 'react'
import { Button } from '@/components/ui/button'
import { ModalDialog } from '@/components/ui/dialog'
import { fieldControlClassName } from '@/components/ui/field'
import { QuizBuilder } from './quiz-builder'
import { saveQuizDraft } from '@/lib/quizzes-api'
import { useQuery } from '@tanstack/react-query'
import { authenticatedApiFetch } from '@/lib/authenticated-fetch'
import { getApiUrl } from '@/config/api'
import { useActiveAccountId } from '@/lib/account-preference'

/*
 * QZ-01 · New quiz start dialog (11 QZ-01). "Write my own first" is the default.
 * "Generate with Kavi" is deferred to checkpoint C (keep the card, grey out without Kavi).
 */

type CourseOption = { id: string; name: string }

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

type Props = {
  open: boolean
  onClose: () => void
  onCreated: (id: string) => void
  /** Pre-fills and locks the course when opened from a course context. */
  courseId?: string
  courseName?: string
}

export function NewQuizDialog({ open, onClose, onCreated, courseId, courseName }: Props) {
  const courses = useCourses()
  const [step, setStep] = useState<'start' | 'build'>('start')
  const [selectedCourse, setSelectedCourse] = useState(courseId ?? '')
  const [quizId, setQuizId] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)

  const course = courses.data?.find((c) => c.id === (selectedCourse || courseId))

  async function handleWriteMyOwn() {
    setError(null)
    const cid = selectedCourse || courseId
    if (!cid) { setError('Choose a course.'); return }
    setBusy(true)
    try {
      const result = await saveQuizDraft({ course_id: cid, title: '', questions: [{ body: '', options: [{ body: '', is_correct: false }, { body: '', is_correct: false }, { body: '', is_correct: false }, { body: '', is_correct: false }] }] })
      setQuizId(result.id)
      setStep('build')
    } catch {
      setError('We couldn\'t create the quiz. Try again.')
    } finally {
      setBusy(false)
    }
  }

  if (step === 'build' && quizId && (selectedCourse || courseId)) {
    return (
      <QuizBuilder
        quizId={quizId}
        courseId={selectedCourse || courseId!}
        courseName={course?.name ?? courseName ?? ''}
        onDone={(id) => onCreated(id)}
        onCancel={onClose}
      />
    )
  }

  return (
    <ModalDialog
      open={open}
      onClose={onClose}
      title="New quiz"
      subtitle={course ? `A short multiple-choice check for ${course.name}.` : 'A short multiple-choice check.'}
      size="md"
    >
      <div className="space-y-4">
        {!courseId ? (
          <div className="space-y-1">
            <label htmlFor="quiz-course" className="block text-dashboard-small font-semibold text-dashboard-foreground">Course</label>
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

        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
          {/* Write my own - primary (QZ-01 says Write my own first) */}
          <button
            type="button"
            onClick={() => void handleWriteMyOwn()}
            disabled={busy}
            className="flex flex-col items-start gap-2 rounded-dashboard-panel border-2 border-dashboard-primary bg-dashboard-primary/5 p-4 text-left hover:bg-dashboard-primary/10 focus-visible:outline-2 focus-visible:outline-dashboard-focus disabled:opacity-50"
          >
            <span className="font-semibold text-dashboard-foreground">Write my own</span>
            <span className="text-dashboard-small text-dashboard-muted">Start with an empty quiz and add your questions.</span>
          </button>

          {/* Generate with Kavi - deferred to checkpoint C */}
          <div
            aria-disabled="true"
            className="flex flex-col items-start gap-2 rounded-dashboard-panel border border-dashboard-outline p-4 text-left opacity-50"
          >
            <span className="font-semibold text-dashboard-foreground">Generate with Kavi</span>
            <span className="text-dashboard-small text-dashboard-muted">Pick topics from the course plan and Kavi drafts the questions. You check every one before sending.</span>
          </div>
        </div>

        {error ? <p role="alert" className="text-dashboard-small text-dashboard-danger">{error}</p> : null}
      </div>
    </ModalDialog>
  )
}
