'use client'

import { CourseSwatch, courseColors, type CourseColor } from '@/components/ui/course-swatch'
import { useState } from 'react'
import { Check, Plus, Search } from 'lucide-react'
import { Alert } from '@/components/ui/alert'
import { Button } from '@/components/ui/button'
import { Field, fieldControlClassName } from '@/components/ui/field'
import { Tooltip } from '@/components/ui/tooltip'
import { StudentFields } from '@/components/dashboard/students/student-fields'
import { ApiRequestError } from '@/lib/api-request'
import { emptyStudentForm, inviteLine, phoneToSend, validateStudentForm, type StudentFormErrors } from '@/lib/student-form'
import { createStudent, duplicateStudentOf, type StudentFormValues } from '@/lib/students-api'
import { toast } from '@/lib/toast'
import {
  DESCRIPTION_MAX, filterByName, NAME_MAX, SEARCH_THRESHOLD, selectedLabel, SUBJECT_MAX,
  effectiveName,
  type WizardErrors, type WizardStudent, type WizardTutor, type WizardValues,
} from './course-wizard-model'
import { priceSummary } from '../payments/payment-model'

const ADD_SUBJECT = '__add__'

/** CW-1: name, subject, description, colour, trial switch. */
export function NameStep({ values, errors, subjects, onChange, trial = 'switch' }: {
  values: WizardValues
  errors: WizardErrors
  /** Onboarding subjects first. */
  subjects: string[]
  onChange: (patch: Partial<WizardValues>) => void
  /**
   * `switch`: the This is a trial switch (the wizard). `clear-only`: Edit course
   * on a trial shows it so the person can turn the trial into a full course.
   * `none`: Edit course on a full course.
   */
  trial?: 'switch' | 'clear-only' | 'none'
}) {
  // A subject that is not in the list was typed under "Add a subject".
  const [adding, setAdding] = useState(() => Boolean(values.subject) && !subjects.includes(values.subject))
  return (
    <div className="space-y-4">
      <Field label={values.isTrial && trial === 'switch' ? 'Course name (optional)' : 'Course name'} error={errors.name}>
        <input
          className={fieldControlClassName}
          autoComplete="off"
          placeholder="e.g. Algebra 1"
          maxLength={NAME_MAX}
          data-autofocus=""
          value={values.name}
          onChange={(event) => onChange({ name: event.target.value })}
        />
      </Field>
      {adding ? (
        <Field label="Subject" error={errors.subject} hint="Type the subject. It is saved with this course, and you can pick it again next time.">
          <input
            className={fieldControlClassName}
            autoComplete="off"
            maxLength={SUBJECT_MAX}
            value={values.subject}
            onChange={(event) => onChange({ subject: event.target.value })}
          />
        </Field>
      ) : (
        <Field label="Subject" error={errors.subject}>
          <select
            className={fieldControlClassName}
            value={values.subject}
            onChange={(event) => {
              if (event.target.value === ADD_SUBJECT) { setAdding(true); onChange({ subject: '' }) } else onChange({ subject: event.target.value })
            }}
          >
            <option value="">Choose a subject</option>
            {subjects.map((subject) => <option key={subject} value={subject}>{subject}</option>)}
            <option value={ADD_SUBJECT}>Add a subject</option>
          </select>
        </Field>
      )}
      {adding ? (
        <button type="button" className="-mt-2 inline-flex min-h-11 items-center text-dashboard-small font-medium text-dashboard-primary hover:underline" onClick={() => { setAdding(false); onChange({ subject: '' }) }}>
          Choose from the list instead
        </button>
      ) : null}
      <Field label="Description (optional)">
        <textarea
          className={`${fieldControlClassName} min-h-24`}
          rows={3}
          placeholder="What does this course cover?"
          maxLength={DESCRIPTION_MAX}
          value={values.description}
          onChange={(event) => onChange({ description: event.target.value })}
        />
      </Field>
      <ColourPicker value={values.colour} onChange={(colour) => onChange({ colour })} />
      {trial === 'none' ? null : (
      <div className="rounded-dashboard-control border border-dashboard-outline p-3">
        <label className="flex min-h-11 cursor-pointer items-center justify-between gap-3">
          <span className="text-sm font-medium text-dashboard-foreground">This is a trial</span>
          <input
            type="checkbox"
            role="switch"
            aria-checked={values.isTrial}
            checked={values.isTrial}
            onChange={(event) => onChange({ isTrial: event.target.checked })}
            className="relative h-6 w-11 shrink-0 cursor-pointer appearance-none rounded-full bg-dashboard-outline-strong transition-colors before:absolute before:left-0.5 before:top-0.5 before:size-5 before:rounded-full before:bg-white before:shadow-sm before:transition-transform checked:bg-dashboard-primary checked:before:translate-x-5 motion-reduce:transition-none motion-reduce:before:transition-none"
          />
        </label>
        {values.isTrial ? <p className="mt-1 text-dashboard-small text-dashboard-muted">A short course for a first lesson. You can turn it into a full course later.</p> : null}
        {!values.isTrial && trial === 'clear-only' ? <p className="mt-1 text-dashboard-small text-dashboard-muted">This becomes a full course when you save.</p> : null}
      </div>
      )}
    </div>
  )
}

/** The 11 swatches in a row (CW-1). Each is a radio with the colour name as its label. */
export function ColourPicker({ value, onChange, label = 'Colour' }: { value: CourseColor; onChange: (colour: CourseColor) => void; label?: string }) {
  return (
    <fieldset>
      <legend className="text-sm font-medium text-dashboard-foreground">{label}</legend>
      <div className="mt-2 flex flex-wrap gap-x-1 gap-y-1">
        {courseColors.map((colour) => {
          const selected = colour === value
          return (
            <label key={colour} className="relative inline-flex size-11 cursor-pointer items-center justify-center rounded-full has-[:focus-visible]:outline-2 has-[:focus-visible]:outline-offset-2 has-[:focus-visible]:outline-dashboard-focus">
              <input type="radio" name="course-colour" value={colour} checked={selected} onChange={() => onChange(colour)} className="peer sr-only" aria-label={colour[0].toUpperCase() + colour.slice(1)} />
              <span className={`inline-flex size-8 items-center justify-center rounded-full ring-2 ring-offset-2 ${selected ? 'ring-dashboard-foreground' : 'ring-transparent'}`}>
                <CourseSwatch color={colour} size="md" className="!size-7" />
                {selected ? <Check aria-hidden="true" className="absolute size-4 text-white" strokeWidth={3} /> : null}
              </span>
            </label>
          )
        })}
      </div>
      <p className="mt-1 text-xs text-dashboard-muted">Shown next to the course name on its page.</p>
    </fieldset>
  )
}

function NoEmailChip() {
  return (
    <Tooltip content="They can't sign in yet. You'll send them their lesson links yourself." side="top">
      <button type="button" className="inline-flex min-h-11 shrink-0 items-center rounded-full px-1 outline-none focus-visible:outline-2 focus-visible:outline-dashboard-focus">
        <span className="rounded-full bg-dashboard-surface-subtle px-2.5 py-0.5 text-xs font-medium text-dashboard-muted">No email</span>
      </button>
    </Tooltip>
  )
}

/** The inline Add a student form (CW-2): the STU-03 fields without Course, consent unticked. */
export function InlineAddStudent({ defaultTimezone, defaultDialCode, independent, onSaved, onCancel, onSelectExisting, saveStudent }: {
  defaultTimezone: string
  defaultDialCode: string
  independent: boolean
  onSaved: (student: WizardStudent) => void
  onCancel: () => void
  onSelectExisting: (studentId: string) => void
  saveStudent?: (values: StudentFormValues) => Promise<{ id: string }>
}) {
  const [values, setValues] = useState<StudentFormValues>(() => emptyStudentForm({ timezone: defaultTimezone, phone: defaultDialCode === '+' ? '' : defaultDialCode }))
  const [errors, setErrors] = useState<StudentFormErrors>({})
  const [failure, setFailure] = useState<string | null>(null)
  const [duplicate, setDuplicate] = useState<{ studentId: string; name: string } | null>(null)
  const [pending, setPending] = useState(false)
  const save = saveStudent ?? (async (form: StudentFormValues) => createStudent(form))

  async function submit() {
    const found = validateStudentForm(values)
    setErrors(found)
    setFailure(null)
    setDuplicate(null)
    if (Object.keys(found).length) return
    setPending(true)
    try {
      const email = values.email.trim()
      const created = await save({ ...values, email, phone: phoneToSend(values.phone), course_id: '' })
      toast.success('Student added.')
      onSaved({
        id: created.id,
        name: [values.first_name.trim(), values.last_name.trim()].filter(Boolean).join(' '),
        hasEmail: Boolean(email),
      })
    } catch (error) {
      const dup = duplicateStudentOf(error)
      if (dup) setDuplicate(dup)
      else setFailure(error instanceof ApiRequestError ? error.message : "We couldn't add this student. Try again.")
    } finally {
      setPending(false)
    }
  }

  const invite = inviteLine(values)
  return (
    <div role="group" aria-label="Add a student" className="space-y-4 rounded-dashboard-control border border-dashboard-outline p-4">
      <h4 className="text-sm font-medium text-dashboard-foreground">Add a student</h4>
      {duplicate ? (
        <Alert tone="warning">
          {duplicate.name} is already {independent ? 'one of your students' : 'a student in your agency'}.{' '}
          <button type="button" className="font-medium underline underline-offset-2" onClick={() => onSelectExisting(duplicate.studentId)}>Choose them for this course</button>
        </Alert>
      ) : null}
      {failure ? <Alert>{failure}</Alert> : null}
      <StudentFields values={values} errors={errors} onChange={(patch) => setValues((current) => ({ ...current, ...patch }))} showConsent />
      {invite ? <p className="text-sm text-dashboard-muted">{invite}</p> : null}
      <div className="flex flex-wrap justify-end gap-3">
        <Button variant="outline" onClick={onCancel} disabled={pending}>Cancel</Button>
        <Button variant="primary" onClick={() => void submit()} pending={pending}>Add student</Button>
      </div>
    </div>
  )
}

export type PeopleStepProps = {
  values: WizardValues
  errors: WizardErrors
  students: WizardStudent[]
  studentsState: 'loading' | 'error' | 'ready'
  onRetryStudents: () => void
  tutors: WizardTutor[]
  /** Agency admins choose tutors; an independent tutor is the tutor. */
  askTutors: boolean
  independent: boolean
  /** The ONB-04 answer: one student by default, with Add another student. */
  oneToOne: boolean
  defaultTimezone: string
  defaultDialCode: string
  onChange: (patch: Partial<WizardValues>) => void
  onStudentAdded: (student: WizardStudent) => void
  onAddTutor: () => void
  saveStudent?: (values: StudentFormValues) => Promise<{ id: string }>
  /** Design preview only: open the inline form to start with. */
  startAdding?: boolean
}

/** CW-2: students (checkbox list, or one-to-one picker), inline Add a student, and tutors for agency admins. */
export function PeopleStep(props: PeopleStepProps) {
  const { values, errors, students, studentsState, tutors, askTutors, independent, oneToOne, onChange } = props
  const [adding, setAdding] = useState(Boolean(props.startAdding))
  const [term, setTerm] = useState('')
  const [slots, setSlots] = useState(() => Math.max(1, values.studentIds.length))

  const toggle = (id: string) => onChange({ studentIds: values.studentIds.includes(id) ? values.studentIds.filter((item) => item !== id) : [...values.studentIds, id] })
  const selectStudent = (id: string) => {
    if (!values.studentIds.includes(id)) onChange({ studentIds: [...values.studentIds, id] })
    setAdding(false)
  }
  const visible = filterByName(students, term)
  const showSearch = students.length > SEARCH_THRESHOLD

  const studentList = studentsState === 'loading' ? (
    <div role="status" aria-busy="true" aria-label="Loading students" className="space-y-2">
      {[0, 1, 2].map((row) => <div key={row} aria-hidden="true" className="dashboard-shimmer animate-dashboard-shimmer h-11 rounded-dashboard-control" />)}
    </div>
  ) : studentsState === 'error' ? (
    <Alert>
      <span className="flex flex-wrap items-center gap-x-2">
        We couldn&apos;t load your students.
        <button type="button" className="inline-flex min-h-11 items-center font-medium underline underline-offset-2" onClick={props.onRetryStudents}>Try again</button>
      </span>
    </Alert>
  ) : oneToOne ? (
    <OneToOnePicker students={students} chosen={values.studentIds} slots={slots} onSlots={setSlots} onChange={(ids) => onChange({ studentIds: ids })} />
  ) : students.length === 0 ? (
    <p className="text-dashboard-small text-dashboard-muted">You have no students yet. Add one below.</p>
  ) : (
    <>
      {showSearch ? (
        <div className="relative mb-2">
          <Search aria-hidden="true" className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-dashboard-muted" />
          <input type="search" aria-label="Search students" placeholder="Search students…" value={term} onChange={(event) => setTerm(event.target.value)} className={`${fieldControlClassName} pl-9`} />
        </div>
      ) : null}
      {visible.length === 0 ? <p className="py-3 text-dashboard-small text-dashboard-muted">No students match &ldquo;{term}&rdquo;.</p> : (
        <ul className="max-h-64 divide-y divide-dashboard-outline overflow-y-auto rounded-dashboard-control border border-dashboard-outline">
          {visible.map((student) => (
            <li key={student.id} className="flex items-center gap-1 pr-2">
              <label className="flex min-h-11 min-w-0 flex-1 cursor-pointer items-center gap-3 px-3 hover:bg-dashboard-surface-subtle">
                <input type="checkbox" className="size-5 shrink-0 accent-[var(--dashboard-primary)]" checked={values.studentIds.includes(student.id)} onChange={() => toggle(student.id)} />
                <span className="min-w-0 flex-1 truncate text-sm">{student.name}</span>
              </label>
              {student.hasEmail ? null : <NoEmailChip />}
            </li>
          ))}
        </ul>
      )}
    </>
  )

  return (
    <div className="space-y-6">
      <section aria-labelledby="wizard-students" className="space-y-2">
        <div className="flex items-center justify-between gap-3">
          <h4 id="wizard-students" className="text-sm font-medium text-dashboard-foreground">Students</h4>
          {!oneToOne && studentsState === 'ready' && students.length > 0 ? (
            <p className="flex items-center gap-2 text-dashboard-secondary text-dashboard-muted">
              <span aria-live="polite">{selectedLabel(values.studentIds.length, students.length)}</span>
              {values.studentIds.length > 0 ? <button type="button" onClick={() => onChange({ studentIds: [] })} className="inline-flex min-h-11 min-w-11 items-center justify-center font-medium text-dashboard-primary hover:underline">Clear</button> : null}
            </p>
          ) : null}
        </div>
        {studentList}
        {errors.students ? <p role="alert" className="text-xs text-dashboard-danger">{errors.students}</p> : null}
        {adding ? (
          <InlineAddStudent
            defaultTimezone={props.defaultTimezone}
            defaultDialCode={props.defaultDialCode}
            independent={independent}
            saveStudent={props.saveStudent}
            onCancel={() => setAdding(false)}
            onSelectExisting={selectStudent}
            onSaved={(student) => {
              props.onStudentAdded(student)
              if (oneToOne) {
                const open = values.studentIds.length < slots
                onChange({ studentIds: [...values.studentIds, student.id] })
                if (!open) setSlots(slots + 1)
              } else onChange({ studentIds: [...values.studentIds, student.id] })
              setAdding(false)
            }}
          />
        ) : (
          <button type="button" onClick={() => setAdding(true)} className="inline-flex min-h-11 items-center gap-1 text-dashboard-small font-medium text-dashboard-primary hover:underline">
            <Plus aria-hidden="true" className="size-4" />Add a student
          </button>
        )}
      </section>
      {askTutors ? (
        <section aria-labelledby="wizard-tutors" className="space-y-2">
          <div className="flex items-center justify-between gap-3">
            <h4 id="wizard-tutors" className="text-sm font-medium text-dashboard-foreground">Tutors</h4>
            <p className="text-dashboard-secondary text-dashboard-muted" aria-live="polite">{selectedLabel(values.tutorIds.length, tutors.length)}</p>
          </div>
          {tutors.length === 0 ? <p className="text-dashboard-small text-dashboard-muted">No tutors have joined yet.</p> : (
            <ul className="max-h-48 divide-y divide-dashboard-outline overflow-y-auto rounded-dashboard-control border border-dashboard-outline">
              {tutors.map((tutor) => (
                <li key={tutor.id}>
                  <label className="flex min-h-11 cursor-pointer items-center gap-3 px-3 hover:bg-dashboard-surface-subtle">
                    <input
                      type="checkbox"
                      className="size-5 shrink-0 accent-[var(--dashboard-primary)]"
                      checked={values.tutorIds.includes(tutor.id)}
                      onChange={() => onChange({ tutorIds: values.tutorIds.includes(tutor.id) ? values.tutorIds.filter((id) => id !== tutor.id) : [...values.tutorIds, tutor.id] })}
                    />
                    <span className="min-w-0 flex-1 truncate text-sm">{tutor.name}</span>
                  </label>
                </li>
              ))}
            </ul>
          )}
          {errors.tutors ? <p role="alert" className="text-xs text-dashboard-danger">{errors.tutors}</p> : null}
          <button type="button" onClick={props.onAddTutor} className="inline-flex min-h-11 items-center gap-1 text-dashboard-small font-medium text-dashboard-primary hover:underline">
            <Plus aria-hidden="true" className="size-4" />Add a tutor
          </button>
        </section>
      ) : null}
    </div>
  )
}

/** One student by default, with a link to add another (ONB-04 One-to-one, CW-2). */
function OneToOnePicker({ students, chosen, slots, onSlots, onChange }: {
  students: WizardStudent[]
  chosen: string[]
  slots: number
  onSlots: (count: number) => void
  onChange: (ids: string[]) => void
}) {
  const pick = (index: number, id: string) => {
    const next = [...chosen]
    if (id) next[index] = id
    else next.splice(index, 1)
    onChange(next.filter(Boolean))
  }
  return (
    <div className="space-y-2">
      {Array.from({ length: slots }, (_, index) => (
        <select
          key={index}
          aria-label={index === 0 ? 'Student' : `Student ${index + 1}`}
          className={fieldControlClassName}
          value={chosen[index] ?? ''}
          onChange={(event) => pick(index, event.target.value)}
        >
          <option value="">Choose a student</option>
          {students
            .filter((student) => student.id === chosen[index] || !chosen.includes(student.id))
            .map((student) => <option key={student.id} value={student.id}>{student.name}</option>)}
        </select>
      ))}
      <button
        type="button"
        onClick={() => onSlots(slots + 1)}
        disabled={chosen.length < slots}
        className="inline-flex min-h-11 items-center text-dashboard-small font-medium text-dashboard-primary hover:underline disabled:cursor-not-allowed disabled:text-dashboard-muted disabled:no-underline"
      >
        Add another student
      </button>
      {chosen.length >= 2 ? <p className="text-dashboard-small text-dashboard-muted">This will be a group course.</p> : null}
    </div>
  )
}

/** CW-3: a bordered table, one row per item, each with an Edit link back to its step. */
export function ReviewStep({ values, students, tutors, askTutors, onEdit, failure }: {
  values: WizardValues
  students: WizardStudent[]
  tutors: WizardTutor[]
  askTutors: boolean
  onEdit: (step: 0 | 1 | 2) => void
  failure: string | null
}) {
  const chosenStudents = values.studentIds.map((id) => students.find((student) => student.id === id)?.name).filter(Boolean) as string[]
  const chosenTutors = values.tutorIds.map((id) => tutors.find((tutor) => tutor.id === id)?.name).filter(Boolean) as string[]
  const rows: Array<{ key: string; label: string; value: React.ReactNode; step: 0 | 1 | 2 }> = [
    { key: 'name', label: 'Name', step: 0, value: <span className="inline-flex min-w-0 items-center gap-2"><span className="truncate">{effectiveName(values, students)}</span></span> },
    { key: 'subject', label: 'Subject', step: 0, value: values.subject },
    { key: 'description', label: 'Description', step: 0, value: values.description.trim() || <span className="text-dashboard-muted">None</span> },
    { key: 'students', label: 'Students', step: 1, value: chosenStudents.length > 0 ? chosenStudents.join(', ') : values.payment.paid ? 'Whoever pays' : '' },
    ...(askTutors ? [{ key: 'tutors', label: 'Tutors', step: 1 as const, value: chosenTutors.join(', ') }] : []),
    ...(values.isTrial ? [{ key: 'trial', label: 'Trial', step: 0 as const, value: 'Yes' }] : []),
    { key: 'price', label: 'Price', step: 2 as const, value: values.payment.paid ? `${priceSummary(values.payment)} · ${values.seats === 1 ? 'one-to-one' : `${values.seats} seats`}` : 'Free' },
  ]
  return (
    <div className="space-y-4">
      <table className="w-full border-collapse overflow-hidden rounded-dashboard-control border border-dashboard-outline text-left text-dashboard-small">
        <caption className="sr-only">Course details</caption>
        <tbody>
          {rows.map((row) => (
            <tr key={row.key} className="border-b border-dashboard-outline last:border-b-0">
              <th scope="row" className="w-1/4 px-3 py-3 align-top font-medium text-dashboard-muted">{row.label}</th>
              <td className="min-w-0 break-words px-3 py-3 align-top text-dashboard-foreground">{row.value}</td>
              <td className="px-1 py-1 text-right align-top">
                <button type="button" onClick={() => onEdit(row.step)} aria-label={`Edit ${row.label.toLowerCase()}`} className="inline-flex min-h-11 items-center px-2 font-medium text-dashboard-primary hover:underline">
                  Edit
                </button>
              </td>
            </tr>
          ))}
        </tbody>
      </table>
      {failure ? <Alert>{failure}</Alert> : null}
    </div>
  )
}
