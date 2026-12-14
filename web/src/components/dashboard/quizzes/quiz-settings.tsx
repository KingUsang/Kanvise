'use client'

import { PeoplePicker } from '@/components/ui/people-picker'
import { useEffect, useRef, useState } from 'react'
import { ChevronLeft } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { fieldControlClassName } from '@/components/ui/field'
import { sendQuiz } from '@/lib/quizzes-api'
import { toast } from '@/lib/toast'
import { useQuery } from '@tanstack/react-query'
import { authenticatedApiFetch } from '@/lib/authenticated-fetch'
import { getApiUrl } from '@/config/api'
import { useActiveAccountId } from '@/lib/account-preference'
import { fetchLesson } from '@/lib/lessons-api'

/*
 * QZ-03 / QZ-04 · Settings and Send (11 QZ-03, QZ-04). Side panel over the builder.
 */

type StudentOption = { id: string; first_name: string; last_name: string; has_email: boolean }

/** The course's students, or for a one-off lesson (no course) the students in that lesson. */
function useCourseStudents(courseId: string | null, lessonId: string | null) {
  const accountId = useActiveAccountId()
  return useQuery<StudentOption[]>({
    queryKey: ['quiz-students', accountId ?? null, courseId, lessonId],
    queryFn: async () => {
      if (!courseId) {
        if (!lessonId) return []
        const lesson = await fetchLesson(lessonId)
        return lesson.students.items.map((s) => ({ id: s.id, first_name: s.first_name ?? '', last_name: s.last_name ?? '', has_email: s.has_email }))
      }
      const response = await authenticatedApiFetch(`${getApiUrl()}/courses/${encodeURIComponent(courseId)}/students`)
      if (!response.ok) return []
      const body = await response.json()
      return (body.data ?? []).map((s: any) => ({
        id: s.id,
        first_name: s.first_name ?? '',
        last_name: s.last_name ?? '',
        has_email: Boolean(s.email),
      }))
    },
    staleTime: 60_000,
  })
}

type Props = {
  quizId: string
  courseId: string | null
  /** The one-off lesson a quiz with no course is for. */
  lessonId?: string | null
  onBack: () => void
  onSent: (id: string) => void
}

export function QuizSettings({ quizId, courseId, lessonId = null, onBack, onSent }: Props) {
  const students = useCourseStudents(courseId, lessonId)
  const [selectedIds, setSelectedIds] = useState<Set<string>>(new Set())
  const [dueAt, setDueAt] = useState('')
  const [showAnswers, setShowAnswers] = useState(true)
  const [shuffleOptions, setShuffleOptions] = useState(true)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)

  const didInitSelection = useRef(false)
  // Pre-select all students with email once loaded
  const studentsReady = students.data
  useEffect(() => {
    if (didInitSelection.current || !studentsReady) return
    didInitSelection.current = true
    const withEmail = studentsReady.filter((s) => s.has_email).map((s) => s.id)
    if (withEmail.length > 0) setSelectedIds(new Set(withEmail))
  }, [studentsReady])

  async function handleSend() {
    setError(null)
    if (selectedIds.size === 0) { setError('Choose at least one student.'); return }
    setBusy(true)
    try {
      await sendQuiz(quizId, {
        student_ids: [...selectedIds],
        due_at: dueAt ? new Date(dueAt).toISOString() : null,
        show_answers: showAnswers,
        shuffle_options: shuffleOptions,
      })
      toast.success(`Quiz sent to ${selectedIds.size} student${selectedIds.size !== 1 ? 's' : ''}.`)
      onSent(quizId)
    } catch (err) {
      const msg = (err as Error).message
      setError(
        msg === 'QUIZ_INCOMPLETE' ? 'Some questions are still missing information. Go back to fix them.' :
        msg === 'NO_STUDENTS' ? (courseId ? 'At least one student must be on the course.' : 'At least one student must be in the lesson.') :
        'We couldn\'t send the quiz. It\'s saved as a draft. Try again.',
      )
    } finally {
      setBusy(false)
    }
  }

  return (
    <div className="mx-auto max-w-xl space-y-6 p-4">
      <div className="flex items-center gap-3">
        <button type="button" onClick={onBack} className="inline-flex min-h-11 items-center gap-1 text-dashboard-small font-medium text-dashboard-muted hover:text-dashboard-foreground">
          <ChevronLeft aria-hidden="true" className="size-4" />
          Back
        </button>
        <h1 className="text-lg font-medium text-dashboard-foreground">Review and send</h1>
      </div>

      <div className="space-y-4 rounded-dashboard-panel border border-dashboard-outline p-4">
        <div className="space-y-3">
          <div className="space-y-1">
            <span className="block text-dashboard-small font-medium text-dashboard-foreground">Students</span>
            {students.isLoading ? <p className="text-dashboard-small text-dashboard-muted">Loading…</p> : (
              <PeoplePicker
                label="Students"
                noun="student"
                selected={[...selectedIds]}
                onChange={(ids) => setSelectedIds(new Set(ids))}
                options={(students.data ?? []).map((student) => ({ id: student.id, name: `${student.first_name} ${student.last_name}`.trim() || 'A student', disabled: !student.has_email, tag: student.has_email ? undefined : 'No email' }))}
              />
            )}
          </div>

          <div className="space-y-1">
            <label htmlFor="quiz-due" className="block text-dashboard-small font-medium text-dashboard-foreground">
              Due <span className="font-normal text-dashboard-muted">(optional)</span>
            </label>
            <input
              id="quiz-due"
              type="datetime-local"
              className={fieldControlClassName}
              value={dueAt}
              onChange={(e) => setDueAt(e.target.value)}
            />
            <p className="text-dashboard-secondary text-dashboard-muted">Shown in each student's timezone.</p>
          </div>

          <div className="space-y-1">
            <span className="block text-dashboard-small font-medium text-dashboard-foreground">After they finish, show</span>
            <label className="flex min-h-11 items-center gap-2 text-dashboard-small">
              <input type="radio" name="show" value="answers" checked={showAnswers} onChange={() => setShowAnswers(true)} />
              Score and correct answers
            </label>
            <label className="flex min-h-11 items-center gap-2 text-dashboard-small">
              <input type="radio" name="show" value="score-only" checked={!showAnswers} onChange={() => setShowAnswers(false)} />
              Score only
            </label>
          </div>

          <label className="flex min-h-11 items-center gap-3 text-dashboard-small">
            <input type="checkbox" checked={shuffleOptions} onChange={(e) => setShuffleOptions(e.target.checked)} className="size-4 accent-dashboard-primary" />
            Shuffle the order of the options
          </label>
        </div>

        {error ? <p role="alert" className="text-dashboard-small text-dashboard-danger">{error}</p> : null}

        <p className="text-dashboard-secondary text-dashboard-muted">Students get a notification in their app.</p>
        <div className="flex gap-2">
          <Button variant="primary" disabled={busy} onClick={() => void handleSend()}>{busy ? 'Sending…' : 'Send to students'}</Button>
          <Button variant="outline" disabled={busy} onClick={onBack}>Save as draft</Button>
        </div>
      </div>
    </div>
  )
}
