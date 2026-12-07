'use client'

import { useState } from 'react'
import { Alert } from '@/components/ui/alert'
import { Button } from '@/components/ui/button'
import { ModalDialog } from '@/components/ui/dialog'
import { Field, fieldControlClassName } from '@/components/ui/field'
import { NewStudentForm } from './lesson-wizard-steps'
import { OnlineOnlyButton } from '@/components/ui/online-only-button'
import { ApiRequestError } from '@/lib/api-request'
import { lessonPersonName, setLessonStudents, setLessonTutor, type LessonDetail, type LessonOptionCourse } from '@/lib/lessons-api'

type StudentChoices = {
  /** A one-off lesson: every student of the account, instead of the course's students. */
  people?: Array<{ id: string; first_name: string; last_name: string }>
  /** A one-off lesson may be left with nobody on it. */
  allowEmpty?: boolean
  onCreateStudent?: (input: { first_name: string; last_name: string; email: string }) => Promise<string>
}

/** Edit students: untick someone who is away (05 LW-1). On a course lesson only people on the course can be ticked. */
export function EditLessonStudentsDialog({ open, lesson, course, state, onRetry, onClose, onSaved, save = setLessonStudents, people, allowEmpty, onCreateStudent }: StudentChoices & {
  open: boolean
  lesson: LessonDetail
  course: LessonOptionCourse | undefined
  state: 'loading' | 'error' | 'ready'
  onRetry: () => void
  onClose: () => void
  onSaved: (lesson: LessonDetail) => void
  save?: typeof setLessonStudents
}) {
  return open ? <StudentsForm lesson={lesson} course={course} state={state} onRetry={onRetry} onClose={onClose} onSaved={onSaved} save={save} people={people} allowEmpty={allowEmpty} onCreateStudent={onCreateStudent} /> : null
}

function StudentsForm({ lesson, course, state, onRetry, onClose, onSaved, save, people: everyone, allowEmpty = false, onCreateStudent }: StudentChoices & {
  lesson: LessonDetail
  course: LessonOptionCourse | undefined
  state: 'loading' | 'error' | 'ready'
  onRetry: () => void
  onClose: () => void
  onSaved: (lesson: LessonDetail) => void
  save: typeof setLessonStudents
}) {
  const [ticked, setTicked] = useState<string[]>(() => lesson.students.items.map((student) => student.id))
  const [error, setError] = useState<string | null>(null)
  const [failure, setFailure] = useState<string | null>(null)
  const [pending, setPending] = useState(false)
  const people = everyone ?? (course?.students ?? []).filter((student) => student.state === 'enrolled')

  async function submit() {
    if (ticked.length === 0 && !allowEmpty) { setError('Choose at least one student.'); return }
    setPending(true)
    setFailure(null)
    try {
      onSaved(await save(lesson.id, ticked))
      onClose()
    } catch (caught) {
      setFailure(caught instanceof ApiRequestError && caught.status >= 400 && caught.status < 500 ? caught.message : "We couldn't save the students. Try again.")
      setPending(false)
    }
  }

  return (
    <ModalDialog
      open
      onClose={onClose}
      busy={pending}
      size="sm"
      title="Edit students"
      subtitle={allowEmpty ? "Tick who's in this lesson." : 'Untick anyone who is away for this lesson.'}
      footer={<><Button variant="outline" onClick={onClose} disabled={pending}>Cancel</Button><OnlineOnlyButton offlineReason="You're offline. You can save this when you're back online." variant="primary" pending={pending} disabled={state !== 'ready'} onClick={() => void submit()}>Save students</OnlineOnlyButton></>}
    >
      <div className="space-y-3">
        {failure ? <Alert role="alert">{failure}</Alert> : null}
        {state === 'loading' ? <p role="status" className="text-dashboard-muted">Loading students…</p> : null}
        {state === 'error' ? (
          <div className="space-y-2"><Alert>We couldn&apos;t load the students on this course.</Alert><Button variant="outline" onClick={onRetry}>Try again</Button></div>
        ) : null}
        {state === 'ready' ? (
          <fieldset>
            <legend className="sr-only">Students</legend>
            <ul>
              {people.map((student) => (
                <li key={student.id}>
                  <label className="flex min-h-11 cursor-pointer items-center gap-3 rounded-dashboard-control px-2 hover:bg-dashboard-surface-subtle">
                    <input
                      type="checkbox"
                      className="size-5 shrink-0 accent-[var(--dashboard-primary)]"
                      checked={ticked.includes(student.id)}
                      onChange={() => { setError(null); setTicked((current) => (current.includes(student.id) ? current.filter((id) => id !== student.id) : [...current, student.id])) }}
                    />
                    <span className="min-w-0 flex-1 truncate">{lessonPersonName(student)}</span>
                  </label>
                </li>
              ))}
            </ul>
            {error ? <p role="alert" className="mt-1 text-dashboard-small text-dashboard-danger">{error}</p> : null}
            {onCreateStudent ? <div className="mt-2"><NewStudentForm onCreate={async (input) => {
              const id = await onCreateStudent(input)
              setTicked((current) => [...current, id])
            }} /></div> : null}
          </fieldset>
        ) : null}
      </div>
    </ModalDialog>
  )
}

/** Change the tutor of one lesson to another tutor of its course (admins). */
export function ChangeLessonTutorDialog({ open, lesson, course, state, onRetry, onClose, onSaved, save = setLessonTutor }: {
  open: boolean
  lesson: LessonDetail
  course: LessonOptionCourse | undefined
  state: 'loading' | 'error' | 'ready'
  onRetry: () => void
  onClose: () => void
  onSaved: (lesson: LessonDetail) => void
  save?: typeof setLessonTutor
}) {
  return open ? <TutorForm lesson={lesson} course={course} state={state} onRetry={onRetry} onClose={onClose} onSaved={onSaved} save={save} /> : null
}

function TutorForm({ lesson, course, state, onRetry, onClose, onSaved, save }: {
  lesson: LessonDetail
  course: LessonOptionCourse | undefined
  state: 'loading' | 'error' | 'ready'
  onRetry: () => void
  onClose: () => void
  onSaved: (lesson: LessonDetail) => void
  save: typeof setLessonTutor
}) {
  const others = (course?.tutors ?? []).filter((tutor) => tutor.id !== lesson.tutor?.id)
  const [tutorId, setTutorId] = useState('')
  const [error, setError] = useState<string | null>(null)
  const [failure, setFailure] = useState<string | null>(null)
  const [pending, setPending] = useState(false)

  async function submit() {
    if (!tutorId) { setError('Choose a tutor.'); return }
    setPending(true)
    setFailure(null)
    try {
      onSaved(await save(lesson.id, tutorId))
      onClose()
    } catch (caught) {
      setFailure(caught instanceof ApiRequestError && caught.status >= 400 && caught.status < 500 ? caught.message : "We couldn't change the tutor. Try again.")
      setPending(false)
    }
  }

  return (
    <ModalDialog
      open
      onClose={onClose}
      busy={pending}
      size="sm"
      title="Change tutor"
      subtitle="Choose another tutor of this course for this lesson."
      footer={<><Button variant="outline" onClick={onClose} disabled={pending}>Cancel</Button><OnlineOnlyButton offlineReason="You're offline. You can save this when you're back online." variant="primary" pending={pending} disabled={state !== 'ready'} onClick={() => void submit()}>Change tutor</OnlineOnlyButton></>}
    >
      <div className="space-y-3">
        {failure ? <Alert role="alert">{failure}</Alert> : null}
        {state === 'loading' ? <p role="status" className="text-dashboard-muted">Loading tutors…</p> : null}
        {state === 'error' ? (
          <div className="space-y-2"><Alert>We couldn&apos;t load the tutors on this course.</Alert><Button variant="outline" onClick={onRetry}>Try again</Button></div>
        ) : null}
        {state === 'ready' && others.length === 0 ? <p className="text-dashboard-muted">No other tutor is on this course. Add one on the course page first.</p> : null}
        {state === 'ready' && others.length > 0 ? (
          <Field label="Tutor" error={error}>
            <select className={fieldControlClassName} value={tutorId} onChange={(event) => { setTutorId(event.target.value); setError(null) }}>
              <option value="">Choose a tutor</option>
              {others.map((tutor) => <option key={tutor.id} value={tutor.id}>{lessonPersonName(tutor)}</option>)}
            </select>
          </Field>
        ) : null}
      </div>
    </ModalDialog>
  )
}
