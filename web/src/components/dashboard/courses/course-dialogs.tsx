'use client'

import { useState } from 'react'
import { emptyPaymentValues } from '../payments/payment-model'
import { Plus, Search } from 'lucide-react'
import { Alert } from '@/components/ui/alert'
import { Button } from '@/components/ui/button'
import { AlertDialog, ModalDialog } from '@/components/ui/dialog'
import { OnlineOnlyButton } from '@/components/ui/online-only-button'
import { fieldControlClassName } from '@/components/ui/field'
import { ApiRequestError } from '@/lib/api-request'
import { editCourse, futureLessonsOf, personName, type CourseDetail } from '@/lib/courses-api'
import type { StudentFormValues } from '@/lib/students-api'
import { toast } from '@/lib/toast'
import {
  filterByName, SEARCH_THRESHOLD, selectedLabel, validateNameStep,
  type WizardErrors, type WizardStudent, type WizardTutor, type WizardValues,
} from './course-wizard-model'
import { InlineAddStudent, NameStep } from './course-wizard-steps'

/** Edit course (04): CW-1's fields in one dialog, one button. */
export function EditCourseDialog({ open, course, subjects, onClose, onSaved, save = editCourse }: {
  open: boolean
  course: CourseDetail
  subjects: string[]
  onClose: () => void
  onSaved: (course: CourseDetail) => void
  save?: typeof editCourse
}) {
  return open ? <EditCourseForm course={course} subjects={subjects} onClose={onClose} onSaved={onSaved} save={save} /> : null
}

function EditCourseForm({ course, subjects, onClose, onSaved, save }: { course: CourseDetail; subjects: string[]; onClose: () => void; onSaved: (course: CourseDetail) => void; save: typeof editCourse }) {
  const [values, setValues] = useState<WizardValues>(() => ({
    name: course.name,
    subject: course.subject ?? '',
    description: course.description ?? '',
    colour: (course.colour as WizardValues['colour']) ?? 'indigo',
    isTrial: course.is_trial,
    studentIds: [],
    tutorIds: [],
    payment: emptyPaymentValues(),
    seats: 1,
  }))
  const [errors, setErrors] = useState<WizardErrors>({})
  const [failure, setFailure] = useState<string | null>(null)
  const [pending, setPending] = useState(false)
  const options = subjects.includes(course.subject ?? '') || !course.subject ? subjects : [course.subject, ...subjects]

  async function submit() {
    // A trial is only ever turned into a full course here; the name is required either way.
    const found = validateNameStep({ ...values, isTrial: false })
    setErrors(found)
    setFailure(null)
    if (Object.keys(found).length) return
    setPending(true)
    try {
      const saved = await save(course.id, {
        name: values.name.trim(),
        subject: values.subject.trim(),
        description: values.description.trim() || null,
        colour: values.colour,
        ...(course.is_trial && !values.isTrial ? { is_trial: false as const } : {}),
      })
      toast.success('Changes saved.')
      onSaved(saved)
      onClose()
    } catch (error) {
      setFailure(error instanceof ApiRequestError ? error.message : "We couldn't save these changes. Try again.")
    } finally {
      setPending(false)
    }
  }

  return (
    <ModalDialog
      open
      onClose={onClose}
      busy={pending}
      size="sm"
      title="Edit course"
      subtitle="Name, subject, description and colour."
      footer={<><Button variant="outline" onClick={onClose} disabled={pending}>Cancel</Button><OnlineOnlyButton offlineReason="You're offline. You can save these changes when you're back online." variant="primary" pending={pending} onClick={() => void submit()}>Save changes</OnlineOnlyButton></>}
    >
      <form onSubmit={(event) => { event.preventDefault(); void submit() }} noValidate className="space-y-4">
        {failure ? <Alert>{failure}</Alert> : null}
        <NameStep
          values={values}
          errors={errors}
          subjects={options}
          onChange={(patch) => { setValues((current) => ({ ...current, ...patch })); setErrors({}) }}
          trial={course.is_trial ? 'clear-only' : 'none'}
        />
        <button type="submit" className="sr-only" tabIndex={-1} aria-hidden="true">Save changes</button>
      </form>
    </ModalDialog>
  )
}

export type CourseConfirmation =
  | { kind: 'archive' }
  | { kind: 'delete' }
  | { kind: 'deleteSample' }
  | { kind: 'removeStudent'; student: { id: string; first_name: string; last_name: string } }
  | { kind: 'removeTutor'; tutor: { id: string; first_name: string; last_name: string } }

/** The confirmations on the course page: Archive course, Delete course (04, copied from Bobbin), and taking a person off the course. */
export function CourseConfirmDialog({ confirmation, course, pending, failure, futureLessons = null, onConfirm, onCancel }: {
  confirmation: CourseConfirmation | null
  course: Pick<CourseDetail, 'name'>
  pending: boolean
  /** Set after Archive was refused because lessons are still to come: the question becomes Cancel them and archive. */
  futureLessons?: number | null
  /** Shown under the question when the action failed, for example lessons still scheduled. */
  failure?: string | null
  onConfirm: () => void
  onCancel: () => void
}) {
  const copy = !confirmation ? null : confirmation.kind === 'archive' && futureLessons !== null ? {
    title: 'Cancel lessons and archive?',
    description: `${course.name} still has ${futureLessons} ${futureLessons === 1 ? 'lesson' : 'lessons'} to come. ${futureLessons === 1 ? 'It is' : 'They are'} cancelled, then the course is archived. Students get a cancellation notice.`,
    confirm: 'Cancel them and archive', tone: 'danger' as const,
  } : confirmation.kind === 'delete' ? {
    title: 'Delete course?',
    description: `This will permanently delete ${course.name} and can't be undone. Files shared to it stay in your library. A course can't be deleted once any of its lessons has started or been marked complete.`,
    confirm: 'Delete course', tone: 'danger' as const,
  } : confirmation.kind === 'archive' ? {
    title: 'Archive this course?',
    description: `${course.name} moves out of your Courses list. Find it again under Status: Archived. You can restore it at any time.`,
    confirm: 'Archive course', tone: 'primary' as const,
  } : confirmation.kind === 'deleteSample' ? {
    title: 'Delete sample data?',
    description: 'The sample course is removed and does not come back. Your own courses and students are not touched.',
    confirm: 'Delete sample data', tone: 'danger' as const,
  } : confirmation.kind === 'removeStudent' ? {
    title: `Remove ${confirmation.student.first_name || personName(confirmation.student)} from ${course.name}?`,
    description: 'Their past lessons and summaries stay.',
    confirm: 'Remove from course', tone: 'danger' as const,
  } : {
    title: `Remove ${confirmation.tutor.first_name || personName(confirmation.tutor)} from ${course.name}?`,
    description: 'They stop seeing this course. Their past lessons stay.',
    confirm: 'Remove from course', tone: 'danger' as const,
  }
  return (
    <AlertDialog
      open={Boolean(copy)}
      title={copy?.title ?? ''}
      description={copy ? <>{copy.description}{failure ? <span role="alert" className="mt-3 block font-medium text-dashboard-danger">{failure}</span> : null}</> : ''}
      confirmLabel={copy?.confirm ?? ''}
      tone={copy?.tone}
      pending={pending}
      onConfirm={onConfirm}
      onCancel={onCancel}
    />
  )
}

/** The reason Archive could not go ahead, from a 409 FUTURE_LESSONS (4b adds Cancel them). */
export function archiveFailureMessage(error: unknown) {
  const count = futureLessonsOf(error)
  if (count !== null) return `${count} ${count === 1 ? 'lesson is' : 'lessons are'} still scheduled. Cancel ${count === 1 ? 'it' : 'them'} first, then archive.`
  return error instanceof ApiRequestError ? error.message : "We couldn't archive this course. Try again."
}

/** Add tutors (04 CRS-03, Bobbin's Add tutors dialog): pick agency tutors for this course. */
export function AddTutorsDialog({ open, tutors, onClose, onAddTutor, onAdd }: {
  open: boolean
  /** Active tutors of the agency who are not on this course yet. */
  tutors: WizardTutor[]
  onClose: () => void
  /** + Add a tutor opens the Add tutor dialog (19 TM-03). */
  onAddTutor: () => void
  onAdd: (tutorIds: string[]) => Promise<void>
}) {
  return open ? <AddTutorsForm tutors={tutors} onClose={onClose} onAddTutor={onAddTutor} onAdd={onAdd} /> : null
}

function AddTutorsForm({ tutors, onClose, onAddTutor, onAdd }: { tutors: WizardTutor[]; onClose: () => void; onAddTutor: () => void; onAdd: (tutorIds: string[]) => Promise<void> }) {
  const [chosen, setChosen] = useState<string[]>([])
  const [pending, setPending] = useState(false)
  const [failure, setFailure] = useState<string | null>(null)
  async function submit() {
    setPending(true)
    setFailure(null)
    try {
      await onAdd(chosen)
      onClose()
    } catch (error) {
      setFailure(error instanceof Error ? error.message : "We couldn't add these tutors. Try again.")
    } finally {
      setPending(false)
    }
  }
  return (
    <ModalDialog
      open
      onClose={onClose}
      busy={pending}
      size="sm"
      title="Add tutors"
      subtitle="Pick tutors from your agency to add to the course."
      footer={<><Button variant="outline" onClick={onClose} disabled={pending}>Cancel</Button><OnlineOnlyButton offlineReason="You're offline. You can add tutors when you're back online." variant="primary" pending={pending} disabled={chosen.length === 0} onClick={() => void submit()}>Add tutors</OnlineOnlyButton></>}
    >
      <div className="space-y-3">
        {failure ? <Alert>{failure}</Alert> : null}
        <div className="flex items-center justify-between gap-3">
          <h3 className="text-sm font-medium text-dashboard-foreground">Tutors</h3>
          <p className="text-dashboard-secondary text-dashboard-muted" aria-live="polite">{selectedLabel(chosen.length, tutors.length)}</p>
        </div>
        {tutors.length === 0 ? <p className="text-dashboard-small text-dashboard-muted">Every tutor in your agency is already on this course.</p> : (
          <ul className="max-h-64 divide-y divide-dashboard-outline overflow-y-auto rounded-dashboard-control border border-dashboard-outline">
            {tutors.map((tutor) => (
              <li key={tutor.id}>
                <label className="flex min-h-11 cursor-pointer items-center gap-3 px-3 hover:bg-dashboard-surface-subtle">
                  <input type="checkbox" className="size-5 shrink-0 accent-[var(--dashboard-primary)]" checked={chosen.includes(tutor.id)} onChange={() => setChosen((current) => current.includes(tutor.id) ? current.filter((id) => id !== tutor.id) : [...current, tutor.id])} />
                  <span className="min-w-0 flex-1 truncate text-sm">{tutor.name}</span>
                </label>
              </li>
            ))}
          </ul>
        )}
        <button type="button" onClick={onAddTutor} className="inline-flex min-h-11 items-center gap-1 text-dashboard-small font-medium text-dashboard-primary hover:underline">
          <Plus aria-hidden="true" className="size-4" />Add a tutor
        </button>
      </div>
    </ModalDialog>
  )
}

/** The add-student picker behind the Students card's + Add (04 CRS-03). */
export function AddStudentsDialog({ open, students, state, onRetry, onClose, onAdd, defaultTimezone, defaultDialCode, independent, onStudentCreated, saveStudent }: {
  open: boolean
  /** Students who are not on this course yet. */
  students: WizardStudent[]
  state: 'loading' | 'error' | 'ready'
  onRetry: () => void
  onClose: () => void
  onAdd: (studentIds: string[]) => Promise<void>
  defaultTimezone: string
  defaultDialCode: string
  independent: boolean
  onStudentCreated: () => void
  saveStudent?: (values: StudentFormValues) => Promise<{ id: string }>
}) {
  return open ? (
    <AddStudentsForm
      students={students}
      state={state}
      onRetry={onRetry}
      onClose={onClose}
      onAdd={onAdd}
      defaultTimezone={defaultTimezone}
      defaultDialCode={defaultDialCode}
      independent={independent}
      onStudentCreated={onStudentCreated}
      saveStudent={saveStudent}
    />
  ) : null
}

function AddStudentsForm({ students, state, onRetry, onClose, onAdd, defaultTimezone, defaultDialCode, independent, onStudentCreated, saveStudent }: {
  students: WizardStudent[]
  state: 'loading' | 'error' | 'ready'
  onRetry: () => void
  onClose: () => void
  onAdd: (studentIds: string[]) => Promise<void>
  defaultTimezone: string
  defaultDialCode: string
  independent: boolean
  onStudentCreated: () => void
  saveStudent?: (values: StudentFormValues) => Promise<{ id: string }>
}) {
  const [chosen, setChosen] = useState<string[]>([])
  const [term, setTerm] = useState('')
  const [adding, setAdding] = useState(false)
  const [added, setAdded] = useState<WizardStudent[]>([])
  const [pending, setPending] = useState(false)
  const [failure, setFailure] = useState<string | null>(null)
  const everyone = [...students, ...added.filter((extra) => !students.some((student) => student.id === extra.id))]
  const visible = filterByName(everyone, term)

  async function submit() {
    setPending(true)
    setFailure(null)
    try {
      await onAdd(chosen)
      onClose()
    } catch (error) {
      setFailure(error instanceof Error ? error.message : "We couldn't add these students. Try again.")
    } finally {
      setPending(false)
    }
  }

  return (
    <ModalDialog
      open
      onClose={onClose}
      busy={pending}
      size="sm"
      title="Add students"
      subtitle="Choose students to add to this course."
      footer={<><Button variant="outline" onClick={onClose} disabled={pending}>Cancel</Button><OnlineOnlyButton offlineReason="You're offline. You can add students when you're back online." variant="primary" pending={pending} disabled={chosen.length === 0} onClick={() => void submit()}>Add students</OnlineOnlyButton></>}
    >
      <div className="space-y-3">
        {failure ? <Alert>{failure}</Alert> : null}
        <div className="flex items-center justify-between gap-3">
          <h3 className="text-sm font-medium text-dashboard-foreground">Students</h3>
          {state === 'ready' && everyone.length > 0 ? (
            <p className="flex items-center gap-2 text-dashboard-secondary text-dashboard-muted">
              <span aria-live="polite">{selectedLabel(chosen.length, everyone.length)}</span>
              {chosen.length > 0 ? <button type="button" onClick={() => setChosen([])} className="inline-flex min-h-11 min-w-11 items-center justify-center font-medium text-dashboard-primary hover:underline">Clear</button> : null}
            </p>
          ) : null}
        </div>
        {state === 'loading' ? (
          <div role="status" aria-busy="true" aria-label="Loading students" className="space-y-2">
            {[0, 1, 2].map((row) => <div key={row} aria-hidden="true" className="dashboard-shimmer animate-dashboard-shimmer h-11 rounded-dashboard-control" />)}
          </div>
        ) : state === 'error' ? (
          <Alert>
            <span className="flex flex-wrap items-center gap-x-2">
              We couldn&apos;t load your students.
              <button type="button" className="inline-flex min-h-11 items-center font-medium underline underline-offset-2" onClick={onRetry}>Try again</button>
            </span>
          </Alert>
        ) : everyone.length === 0 ? (
          <p className="text-dashboard-small text-dashboard-muted">Every student you have is already on this course.</p>
        ) : (
          <>
            {everyone.length > SEARCH_THRESHOLD ? (
              <div className="relative">
                <Search aria-hidden="true" className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-dashboard-muted" />
                <input type="search" aria-label="Search students" placeholder="Search students…" value={term} onChange={(event) => setTerm(event.target.value)} className={`${fieldControlClassName} pl-9`} />
              </div>
            ) : null}
            {visible.length === 0 ? <p className="py-3 text-dashboard-small text-dashboard-muted">No students match &ldquo;{term}&rdquo;.</p> : (
              <ul className="max-h-64 divide-y divide-dashboard-outline overflow-y-auto rounded-dashboard-control border border-dashboard-outline">
                {visible.map((student) => (
                  <li key={student.id}>
                    <label className="flex min-h-11 cursor-pointer items-center gap-3 px-3 hover:bg-dashboard-surface-subtle">
                      <input type="checkbox" className="size-5 shrink-0 accent-[var(--dashboard-primary)]" checked={chosen.includes(student.id)} onChange={() => setChosen((current) => current.includes(student.id) ? current.filter((id) => id !== student.id) : [...current, student.id])} />
                      <span className="min-w-0 flex-1 truncate text-sm">{student.name}</span>
                      {student.hasEmail ? null : <span className="shrink-0 rounded-full bg-dashboard-surface-subtle px-2.5 py-0.5 text-xs font-medium text-dashboard-muted">No email</span>}
                    </label>
                  </li>
                ))}
              </ul>
            )}
          </>
        )}
        {adding ? (
          <InlineAddStudent
            defaultTimezone={defaultTimezone}
            defaultDialCode={defaultDialCode}
            independent={independent}
            saveStudent={saveStudent}
            onCancel={() => setAdding(false)}
            onSelectExisting={(id) => { setChosen((current) => (current.includes(id) ? current : [...current, id])); setAdding(false) }}
            onSaved={(student) => {
              setAdded((current) => [...current, student])
              setChosen((current) => [...current, student.id])
              setAdding(false)
              onStudentCreated()
            }}
          />
        ) : (
          <button type="button" onClick={() => setAdding(true)} className="inline-flex min-h-11 items-center gap-1 text-dashboard-small font-medium text-dashboard-primary hover:underline">
            <Plus aria-hidden="true" className="size-4" />Add a student
          </button>
        )}
      </div>
    </ModalDialog>
  )
}
