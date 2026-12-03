'use client'

import { useId } from 'react'
import { X } from 'lucide-react'
import { Field, fieldControlClassName } from '@/components/ui/field'
import type { StudentFormErrors } from '@/lib/student-form'
import type { StudentFormValues } from '@/lib/students-api'
import { allTimezones } from '@/lib/student-format'

/**
 * The STU-03 fields, shared by Add student and Edit student (STU-07). Edit
 * leaves out Course and the consent checkbox, and can show every detail of a
 * student who has already joined as read-only.
 */
export function StudentFields({ values, errors, onChange, courses, showCourse, showConsent, emailLocked, emailHint, emailAutoFocus, readOnly }: {
  values: StudentFormValues
  errors: StudentFormErrors
  onChange: (patch: Partial<StudentFormValues>) => void
  courses?: Array<{ id: string; name: string }>
  showCourse?: boolean
  showConsent?: boolean
  /** Shown instead of a changeable email for a student who signs in with it. */
  emailLocked?: string
  /** Replaces the default line under the email field while the email can still be changed. */
  emailHint?: string
  emailAutoFocus?: boolean
  /** Name, email, phone and timezone shown but not editable: the student keeps them up to date on their own Me page. */
  readOnly?: boolean
}) {
  return (
    <div className="space-y-4">
      <div className="grid gap-4 sm:grid-cols-2">
        <Field label="First name (optional)" error={errors.name}>
          <input className={fieldControlClassName} autoComplete="off" value={values.first_name} disabled={readOnly} onChange={(event) => onChange({ first_name: event.target.value })} maxLength={100} />
        </Field>
        <Field label="Last name (optional)">
          <input className={fieldControlClassName} autoComplete="off" value={values.last_name} disabled={readOnly} onChange={(event) => onChange({ last_name: event.target.value })} maxLength={100} />
        </Field>
      </div>
      <Field
        label="Email (optional)"
        error={errors.email}
        hint={emailLocked ?? emailHint ?? "Leave blank for a student with no email of their own. Without an email they get no invite and can't sign in. They can still join lessons from the links you send them."}
      >
        <input
          type="email"
          className={fieldControlClassName}
          autoComplete="off"
          autoFocus={emailAutoFocus}
          value={values.email}
          disabled={readOnly || Boolean(emailLocked)}
          onChange={(event) => onChange({ email: event.target.value })}
        />
      </Field>
      <Field
        label="Phone (optional)"
        error={errors.phone}
        hint="Used for the WhatsApp buttons you see, for example to send a join link. Kanvise never messages it on its own."
      >
        <input type="tel" inputMode="tel" className={fieldControlClassName} autoComplete="off" value={values.phone} disabled={readOnly} onChange={(event) => onChange({ phone: event.target.value })} />
      </Field>
      <Field label="Timezone" hint="Lesson times are shown to them in this timezone.">
        <TimezoneInput value={values.timezone} disabled={readOnly} onChange={(timezone) => onChange({ timezone })} />
      </Field>
      {showCourse ? (
        <Field label="Course (optional)">
          <select className={fieldControlClassName} value={values.course_id} onChange={(event) => onChange({ course_id: event.target.value })}>
            <option value="">Put on a course now</option>
            {(courses || []).map((course) => <option key={course.id} value={course.id}>{course.name}</option>)}
          </select>
        </Field>
      ) : null}
      {showConsent ? (
        <label className="flex items-start gap-3">
          <input type="checkbox" className="mt-1 size-5 shrink-0 accent-[var(--dashboard-primary)]" checked={values.recording_consent} onChange={(event) => onChange({ recording_consent: event.target.checked })} />
          <span className="min-w-0">
            <span className="block text-sm font-semibold text-dashboard-foreground">Recording consent already given</span>
            <span className="mt-0.5 block text-xs text-dashboard-muted">Tick only if the student, or their family for a child, has agreed to lessons being recorded. Leave it unticked if they haven&apos;t yet: their lessons won&apos;t be recorded until you record consent on their page.</span>
          </span>
        </label>
      ) : null}
    </div>
  )
}

/** A searchable timezone box (a list of zones to type into) with a clear button. Takes the id and aria props Field passes. */
export function TimezoneInput({ value, onChange, id, disabled, ...aria }: { value: string; onChange: (value: string) => void; id?: string; disabled?: boolean; 'aria-describedby'?: string; 'aria-invalid'?: boolean }) {
  const listId = useId()
  const zones = allTimezones()
  return (
    <span className="relative block">
      <input id={id} {...aria} list={listId} disabled={disabled} className={`${fieldControlClassName} pr-10`} autoComplete="off" value={value} onChange={(event) => onChange(event.target.value)} />
      {value && !disabled ? (
        <button type="button" aria-label="Clear timezone" onClick={() => onChange('')} className="absolute right-1 top-1/2 inline-flex size-11 -translate-y-1/2 items-center justify-center rounded-full text-dashboard-muted hover:bg-dashboard-surface-subtle">
          <X aria-hidden="true" className="size-4" />
        </button>
      ) : null}
      <datalist id={listId}>{zones.map((zone) => <option key={zone} value={zone} />)}</datalist>
    </span>
  )
}
