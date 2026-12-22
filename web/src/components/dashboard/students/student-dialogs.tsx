'use client'

import { useEffect, useState } from 'react'
import { Alert } from '@/components/ui/alert'
import { Button } from '@/components/ui/button'
import { AlertDialog, ModalDialog } from '@/components/ui/dialog'
import { Field, fieldControlClassName } from '@/components/ui/field'
import { ApiRequestError } from '@/lib/api-request'
import { emptyStudentForm, phoneToSend, validateStudentForm, type StudentFormErrors } from '@/lib/student-form'
import { duplicateStudentOf, updateStudent, type StudentDetail, type StudentFormValues } from '@/lib/students-api'
import { StudentFields } from './student-fields'

/** Edit student (STU-07). Course and the consent checkbox are left out: consent has its own buttons. */
export function EditStudentDialog({ open, student, focusEmail, initialEmail, onClose, onSaved }: {
  open: boolean
  student: StudentDetail
  focusEmail?: boolean
  /** Preview only: start with this address already typed in the email field. */
  initialEmail?: string
  onClose: () => void
  onSaved: (student: StudentDetail, invited: boolean) => void
}) {
  const start = (): StudentFormValues => emptyStudentForm({
    first_name: student.first_name, last_name: student.last_name, email: initialEmail ?? student.email ?? '', phone: student.phone ?? '', timezone: student.timezone ?? '',
  })
  const [values, setValues] = useState<StudentFormValues>(start)
  const [errors, setErrors] = useState<StudentFormErrors>({})
  const [failure, setFailure] = useState<string | null>(null)
  const [pending, setPending] = useState(false)
  useEffect(() => {
    if (open) { setValues(start()); setErrors({}); setFailure(null) }
    // Reset only when the dialog opens.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open])

  const first = student.first_name || 'them'
  const joined = student.status === 'joined'
  // Same note for every joined student: it never says whether they use Kanvise elsewhere.
  const lockedName = student.first_name || 'This student'
  const adding = !student.email && values.email.trim() !== '' && !errors.email
  // An invite was sent to the old address: say what a new address does. Never differs by who the person is.
  const reinviting = !joined && Boolean(student.email) && Boolean(student.invited_at) && values.email.trim() !== '' && !errors.email
    && values.email.trim().toLowerCase() !== student.email?.toLowerCase()
  const emailHint = reinviting
    ? `We'll send ${first} a new invite at this address. The link we sent before stops working.`
    : student.email ? 'Invites and lesson emails go to this address.' : undefined

  async function save() {
    if (joined) return
    const found = validateStudentForm(values)
    setErrors(found)
    setFailure(null)
    if (Object.keys(found).length) return
    setPending(true)
    try {
      const result = await updateStudent(student.id, {
        first_name: values.first_name, last_name: values.last_name, phone: phoneToSend(values.phone), timezone: values.timezone,
        email: values.email.trim(),
      })
      onSaved(result.data, result.invited)
      onClose()
    } catch (error) {
      const dup = duplicateStudentOf(error)
      setFailure(dup ? `${dup.name} is already a student.` : error instanceof ApiRequestError ? error.message : "We couldn't save these changes. Try again.")
    } finally {
      setPending(false)
    }
  }

  return (
    <ModalDialog
      open={open}
      onClose={onClose}
      busy={pending}
      title="Edit student"
      subtitle={joined ? "This student's details." : "Update this student's details."}
      footer={joined
        ? <Button variant="primary" onClick={onClose}>Close</Button>
        : <><Button variant="outline" onClick={onClose} disabled={pending}>Cancel</Button><Button variant="primary" pending={pending} onClick={() => void save()}>Save changes</Button></>}
    >
      <form onSubmit={(event) => { event.preventDefault(); void save() }} noValidate className="space-y-4">
        {failure ? <Alert>{failure}</Alert> : null}
        {joined ? <p className="rounded-lg bg-dashboard-surface-subtle px-3 py-2 text-sm text-dashboard-muted">{lockedName} keeps these details up to date on their own Me page, so you can&apos;t change them here.</p> : null}
        <StudentFields
          values={values}
          errors={errors}
          onChange={(patch) => setValues((current) => ({ ...current, ...patch }))}
          emailAutoFocus={focusEmail && !joined}
          readOnly={joined}
          emailLocked={joined ? `${lockedName} signs in with this email. They can change it in their own settings.` : undefined}
          emailHint={joined ? undefined : emailHint}
        />
        {adding ? <p className="text-sm text-dashboard-muted">We&apos;ll email {first} an invite to set a password and sign in. Their lessons, attendance and summaries stay with them.</p> : null}
        {joined ? null : <button type="submit" className="sr-only" tabIndex={-1} aria-hidden="true">Save changes</button>}
      </form>
    </ModalDialog>
  )
}

/** The goal on the Summary tab, edited on its own. */
export function GoalDialog({ open, student, onClose, onSaved }: {
  open: boolean
  student: StudentDetail
  onClose: () => void
  onSaved: (student: StudentDetail) => void
}) {
  const [goal, setGoal] = useState(student.goal ?? '')
  const [failure, setFailure] = useState<string | null>(null)
  const [pending, setPending] = useState(false)
  useEffect(() => { if (open) { setGoal(student.goal ?? ''); setFailure(null) } }, [open, student.goal])
  async function save() {
    setPending(true)
    setFailure(null)
    try {
      onSaved((await updateStudent(student.id, { goal: goal.trim() || null })).data)
      onClose()
    } catch (error) {
      setFailure(error instanceof Error ? error.message : "We couldn't save the goal. Try again.")
    } finally {
      setPending(false)
    }
  }
  return (
    <ModalDialog
      open={open}
      onClose={onClose}
      busy={pending}
      title="Goal"
      subtitle={`What ${student.first_name || 'this student'} is working towards.`}
      footer={<><Button variant="outline" onClick={onClose} disabled={pending}>Cancel</Button><Button variant="primary" pending={pending} onClick={() => void save()}>Save</Button></>}
    >
      <div className="space-y-3">
        {failure ? <Alert>{failure}</Alert> : null}
        <Field label="Goal" hint="For example: Ready for the end-of-term test">
          <input className={fieldControlClassName} maxLength={300} value={goal} onChange={(event) => setGoal(event.target.value)} />
        </Field>
      </div>
    </ModalDialog>
  )
}

/** Add to a course: the Courses card's + Add to a course. */
export function AddToCourseDialog({ open, courses, taken, onClose, onAdd }: {
  open: boolean
  courses: Array<{ id: string; name: string }>
  taken: string[]
  onClose: () => void
  onAdd: (courseId: string) => Promise<void>
}) {
  const options = courses.filter((course) => !taken.includes(course.id))
  const [courseId, setCourseId] = useState('')
  const [failure, setFailure] = useState<string | null>(null)
  const [pending, setPending] = useState(false)
  useEffect(() => { if (open) { setCourseId(''); setFailure(null) } }, [open])
  async function add() {
    setPending(true)
    setFailure(null)
    try {
      await onAdd(courseId)
      onClose()
    } catch (error) {
      setFailure(error instanceof Error ? error.message : "We couldn't add this student to the course. Try again.")
    } finally {
      setPending(false)
    }
  }
  return (
    <ModalDialog
      open={open}
      onClose={onClose}
      busy={pending}
      title="Add to a course"
      subtitle="Choose the course this student joins."
      footer={<><Button variant="outline" onClick={onClose} disabled={pending}>Cancel</Button><Button variant="primary" pending={pending} disabled={!courseId} onClick={() => void add()}>Add to course</Button></>}
    >
      <div className="space-y-3">
        {failure ? <Alert>{failure}</Alert> : null}
        {options.length === 0 ? <p className="text-dashboard-muted">There are no other courses to add them to.</p> : (
          <Field label="Course">
            <select className={fieldControlClassName} value={courseId} onChange={(event) => setCourseId(event.target.value)}>
              <option value="">Choose a course</option>
              {options.map((course) => <option key={course.id} value={course.id}>{course.name}</option>)}
            </select>
          </Field>
        )}
      </div>
    </ModalDialog>
  )
}

export type StudentConfirmation =
  | { kind: 'record' }
  | { kind: 'withdraw' }
  | { kind: 'remove' }
  | { kind: 'removeCourse'; course: { id: string; name: string } }

/** The small confirmations: STU-05 consent, STU-09 remove, and taking a student off a course. */
export function StudentConfirmDialog({ confirmation, student, pending, onConfirm, onCancel }: {
  confirmation: StudentConfirmation | null
  student: Pick<StudentDetail, 'first_name' | 'last_name'>
  pending: boolean
  onConfirm: () => void
  onCancel: () => void
}) {
  const full = `${student.first_name} ${student.last_name}`.trim()
  const first = student.first_name || full
  const copy = !confirmation ? null : confirmation.kind === 'record' ? {
    title: `Record consent for ${first}?`,
    description: `Only do this once ${first}, or their family for a child, has agreed to lessons being recorded. Lessons from now on can be recorded.`,
    confirm: 'Record consent', tone: 'primary' as const,
  } : confirmation.kind === 'withdraw' ? {
    title: `Withdraw consent for ${first}?`,
    description: `Lessons with ${first} won't be recorded from now on, including group lessons. Recordings already made stay until they expire. You can delete them from the lesson's Session tab.`,
    confirm: 'Withdraw consent', tone: 'primary' as const,
  } : confirmation.kind === 'remove' ? {
    title: `Remove ${full}?`,
    description: `${first} will lose access to your courses straight away. Their past lessons, summaries and work stay in your records.`,
    confirm: 'Remove student', tone: 'danger' as const,
  } : {
    title: `Remove ${first} from ${confirmation.course.name}?`,
    description: 'Their past lessons and summaries stay.',
    confirm: 'Remove from course', tone: 'danger' as const,
  }
  return (
    <AlertDialog
      open={Boolean(copy)}
      title={copy?.title ?? ''}
      description={copy?.description ?? ''}
      confirmLabel={copy?.confirm ?? ''}
      tone={copy?.tone}
      pending={pending}
      onConfirm={onConfirm}
      onCancel={onCancel}
    />
  )
}
