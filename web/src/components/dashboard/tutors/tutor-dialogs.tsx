'use client'

import { useState } from 'react'
import { Alert } from '@/components/ui/alert'
import { Button } from '@/components/ui/button'
import { CourseSwatch, courseColorFor } from '@/components/ui/course-swatch'
import { AlertDialog, ModalDialog } from '@/components/ui/dialog'
import { Field, fieldControlClassName } from '@/components/ui/field'
import { ApiRequestError } from '@/lib/api-request'
import { localTimeIn } from '@/lib/student-format'
import {
  addTutor, adminConfirmOf, editTutor, existingPersonOf, staffName,
  type AddPersonValues, type AddResult, type CourseChoice, type StaffRow,
} from '@/lib/team-api'
import { TimezoneInput } from '@/components/dashboard/students/student-fields'

const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/

export type PersonErrors = { last_name?: string; email?: string }

/** TM-03 wording: "Add a last name." and "Check the email address." */
export function validatePerson(values: Pick<AddPersonValues, 'last_name' | 'email'>): PersonErrors {
  const errors: PersonErrors = {}
  if (!values.last_name.trim()) errors.last_name = 'Add a last name.'
  if (!EMAIL.test(values.email.trim())) errors.email = 'Check the email address.'
  return errors
}

export function emptyPerson(timezone = ''): AddPersonValues {
  return { first_name: '', last_name: '', email: '', timezone, course_ids: [] }
}

/** Invite line under the email field (TM-03, TM-08). */
export function inviteLine(firstName: string, agencyName = '') {
  return `We'll email ${firstName.trim() || 'them'} an invite to join ${agencyName.trim() || 'your agency'}.`
}

/** "Lagos (WAT) · 4:02 PM" style hint for the timezone field (CFG-P style). */
export function timezoneHint(timezone: string) {
  return timezone ? localTimeIn(timezone) ?? undefined : undefined
}

export function NameAndEmailFields({ values, errors, onChange, emailLocked, autoFocus, agencyName }: {
  values: Pick<AddPersonValues, 'first_name' | 'last_name' | 'email'>
  errors: PersonErrors
  onChange: (patch: Partial<AddPersonValues>) => void
  emailLocked?: string
  autoFocus?: boolean
  agencyName?: string
}) {
  return (
    <>
      <div className="grid gap-4 sm:grid-cols-2">
        <Field label="First name (optional)">
          <input className={fieldControlClassName} autoComplete="off" data-autofocus={autoFocus ? '' : undefined} value={values.first_name} onChange={(event) => onChange({ first_name: event.target.value })} />
        </Field>
        <Field label="Last name" error={errors.last_name}>
          <input className={fieldControlClassName} autoComplete="off" value={values.last_name} onChange={(event) => onChange({ last_name: event.target.value })} />
        </Field>
      </div>
      <Field label="Email" error={errors.email} hint={emailLocked ?? inviteLine(values.first_name, agencyName)}>
        <input
          type="email"
          className={fieldControlClassName}
          placeholder="tutor@example.com"
          autoComplete="off"
          disabled={Boolean(emailLocked)}
          value={values.email}
          onChange={(event) => onChange({ email: event.target.value })}
        />
      </Field>
    </>
  )
}

/** The wording of a failed add, for the inline alert. */
export function addFailureMessage(error: unknown, fallback: string) {
  return error instanceof ApiRequestError ? error.message : fallback
}

/** Add tutor (TM-03), and the admin confirm of TM-10 when the email is an admin's. */
type AddTutorProps = {
  open: boolean
  courses: CourseChoice[]
  defaultTimezone: string
  agencyName: string
  onClose: () => void
  onAdded: (result: AddResult, name: string) => void
  onOpenPerson: (id: string) => void
}

/** The form mounts only while open, so each opening starts empty. */
export function AddTutorDialog(props: AddTutorProps) {
  return props.open ? <AddTutorForm {...props} /> : null
}

function AddTutorForm({ open, courses, defaultTimezone, agencyName, onClose, onAdded, onOpenPerson }: AddTutorProps) {
  const [values, setValues] = useState<AddPersonValues>(() => emptyPerson(defaultTimezone))
  const [errors, setErrors] = useState<PersonErrors>({})
  const [failure, setFailure] = useState<string | null>(null)
  const [existing, setExisting] = useState<string | null>(null)
  const [confirm, setConfirm] = useState<{ name: string; isSelf: boolean } | null>(null)
  const [pending, setPending] = useState(false)
  async function submit(confirmAdmin = false) {
    const found = validatePerson(values)
    setErrors(found)
    setFailure(null)
    setExisting(null)
    if (Object.keys(found).length) return
    setPending(true)
    try {
      const result = await addTutor(values, confirmAdmin)
      onAdded(result, `${values.first_name} ${values.last_name}`.trim())
      onClose()
    } catch (error) {
      const admin = adminConfirmOf(error)
      if (admin) { setConfirm({ name: admin.name, isSelf: admin.isSelf }); return }
      setConfirm(null)
      setExisting(existingPersonOf(error))
      setFailure(addFailureMessage(error, "We couldn't add this tutor. Try again."))
    } finally {
      setPending(false)
    }
  }

  function toggle(id: string) {
    setValues((current) => ({
      ...current,
      course_ids: current.course_ids.includes(id) ? current.course_ids.filter((item) => item !== id) : [...current.course_ids, id],
    }))
  }

  if (confirm) {
    return (
      <AlertDialog
        open={open}
        tone="primary"
        pending={pending}
        title={confirm.isSelf ? 'Add yourself as a tutor?' : `${confirm.name} is already an admin here. Add them as a tutor too?`}
        description={confirm.isSelf ? "You're already an admin here. You keep your own name and no invitation is sent." : `They keep their own name and no invitation is sent.`}
        confirmLabel={confirm.isSelf ? 'Add me as a tutor' : 'Add as a tutor'}
        onCancel={() => setConfirm(null)}
        onConfirm={() => void submit(true)}
      />
    )
  }

  return (
    <ModalDialog
      open={open}
      onClose={onClose}
      busy={pending}
      title="Add tutor"
      subtitle={`Add a tutor to ${agencyName || 'your agency'}.`}
      footer={<><Button variant="outline" onClick={onClose} disabled={pending}>Cancel</Button><Button variant="primary" pending={pending} onClick={() => void submit()}>Add tutor</Button></>}
    >
      <form onSubmit={(event) => { event.preventDefault(); void submit() }} noValidate className="space-y-4">
        {failure ? (
          <Alert>
            {failure}
            {existing ? <> <button type="button" className="font-semibold underline" onClick={() => onOpenPerson(existing)}>Open their page</button></> : null}
          </Alert>
        ) : null}
        <NameAndEmailFields values={values} errors={errors} onChange={(patch) => setValues((current) => ({ ...current, ...patch }))} autoFocus agencyName={agencyName} />
        <Field label="Timezone" hint={timezoneHint(values.timezone)}>
          <TimezoneInput value={values.timezone} onChange={(timezone) => setValues((current) => ({ ...current, timezone }))} />
        </Field>
        <fieldset className="space-y-2">
          <legend className="text-sm font-semibold text-dashboard-foreground">Courses (optional)</legend>
          <p className="text-xs text-dashboard-muted">They&apos;ll see only the courses you give them.</p>
          {courses.length === 0 ? <p className="text-sm text-dashboard-muted">No courses yet.</p> : (
            <ul className="max-h-48 space-y-1 overflow-y-auto rounded-dashboard-control border border-dashboard-outline p-2">
              {courses.map((course) => (
                <li key={course.id}>
                  <label className="flex min-h-11 cursor-pointer items-center gap-3 rounded px-2 hover:bg-dashboard-surface-subtle">
                    <input type="checkbox" className="size-4" checked={values.course_ids.includes(course.id)} onChange={() => toggle(course.id)} />
                    <CourseSwatch color={courseColorFor(course.id)} />
                    <span className="min-w-0 flex-1 truncate text-sm">{course.name}</span>
                    {course.otherTutors[0] ? <span className="shrink-0 text-xs text-dashboard-muted">{course.otherTutors[0]} also teaches this</span> : null}
                  </label>
                </li>
              ))}
            </ul>
          )}
        </fieldset>
        <button type="submit" className="sr-only" tabIndex={-1} aria-hidden="true">Add tutor</button>
      </form>
    </ModalDialog>
  )
}

/** Confirm for Add me as a tutor (TM-10): no email, no invitation. */
export function AddMeDialog({ open, pending, onCancel, onConfirm }: { open: boolean; pending?: boolean; onCancel: () => void; onConfirm: () => void }) {
  return (
    <AlertDialog
      open={open}
      tone="primary"
      pending={pending}
      title="Add yourself as a tutor?"
      description="You're already an admin here. You keep your own name and no invitation is sent."
      confirmLabel="Add me as a tutor"
      onCancel={onCancel}
      onConfirm={onConfirm}
    />
  )
}

/** Edit tutor (TM-05). The email changes only while the invitation is not accepted. */
type EditTutorProps = { open: boolean; row: StaffRow; onClose: () => void; onSaved: () => void }

export function EditTutorDialog(props: EditTutorProps) {
  return props.open ? <EditTutorForm {...props} /> : null
}

function EditTutorForm({ open, row, onClose, onSaved }: EditTutorProps) {
  const start = (): AddPersonValues => ({ first_name: row.first_name, last_name: row.last_name, email: row.email, timezone: row.timezone ?? '', course_ids: [] })
  const [values, setValues] = useState(start)
  const [errors, setErrors] = useState<PersonErrors>({})
  const [failure, setFailure] = useState<string | null>(null)
  const [pending, setPending] = useState(false)
  const joined = row.kind === 'person'
  const first = row.first_name || 'This tutor'

  async function save() {
    const found = validatePerson(values)
    setErrors(found)
    setFailure(null)
    if (Object.keys(found).length) return
    setPending(true)
    try {
      await editTutor(row.id, { first_name: values.first_name, last_name: values.last_name, timezone: values.timezone, ...(joined ? {} : { email: values.email.trim() }) })
      onSaved()
      onClose()
    } catch (error) {
      setFailure(addFailureMessage(error, "We couldn't save these changes. Try again."))
    } finally {
      setPending(false)
    }
  }

  return (
    <ModalDialog
      open={open}
      onClose={onClose}
      busy={pending}
      title="Edit tutor"
      subtitle={`Update ${staffName(row)}'s details.`}
      footer={<><Button variant="outline" onClick={onClose} disabled={pending}>Cancel</Button><Button variant="primary" pending={pending} onClick={() => void save()}>Save changes</Button></>}
    >
      <form onSubmit={(event) => { event.preventDefault(); void save() }} noValidate className="space-y-4">
        {failure ? <Alert>{failure}</Alert> : null}
        <NameAndEmailFields
          values={values}
          errors={errors}
          onChange={(patch) => setValues((current) => ({ ...current, ...patch }))}
          emailLocked={joined ? `${first} manages their own email now.` : undefined}
        />
        <Field label="Timezone" hint={timezoneHint(values.timezone)}>
          <TimezoneInput value={values.timezone} onChange={(timezone) => setValues((current) => ({ ...current, timezone }))} />
        </Field>
        <button type="submit" className="sr-only" tabIndex={-1} aria-hidden="true">Save changes</button>
      </form>
    </ModalDialog>
  )
}
