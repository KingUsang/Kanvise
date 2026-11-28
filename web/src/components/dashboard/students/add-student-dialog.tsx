'use client'

import { useEffect, useState, type ComponentProps } from 'react'
import Link from 'next/link'
import { Alert } from '@/components/ui/alert'
import { Button } from '@/components/ui/button'
import { ModalDialog } from '@/components/ui/dialog'
import { UnderlineTabs } from '@/components/ui/tabs'
import { ApiRequestError } from '@/lib/api-request'
import { toast } from '@/lib/toast'
import { emptyStudentForm, inviteLine, phoneToSend, validateStudentForm, type StudentFormErrors } from '@/lib/student-form'
import { addStudentSuccessMessage, createStudent, duplicateStudentOf, type StudentFormValues } from '@/lib/students-api'
import { ImportStudentsPanel } from './import-students-panel'
import { StudentFields } from './student-fields'

export type AddStudentTab = 'one' | 'import'

/**
 * The Add student dialog: One student (STU-03) and Import a list (STU-04).
 * Only independent tutors and agency admins ever see it.
 */
export function AddStudentDialog({ open, tab, onTabChange, onClose, onAdded, courses, defaultTimezone, defaultDialCode, independent, preview, importPreview }: {
  open: boolean
  tab: AddStudentTab
  onTabChange: (tab: AddStudentTab) => void
  onClose: () => void
  /** Called after a student is saved so the list can refresh and highlight the row. */
  onAdded: (studentId: string) => void
  courses: Array<{ id: string; name: string }>
  defaultTimezone: string
  defaultDialCode: string
  /** Independent tutors read "one of your students"; agency admins read "a student in your agency". */
  independent: boolean
  /** Design preview only: start with these values, errors or duplicate showing. */
  importPreview?: ComponentProps<typeof ImportStudentsPanel>['initialStep']
  preview?: { values?: Partial<StudentFormValues>; errors?: StudentFormErrors; duplicate?: { studentId: string; name: string } }
}) {
  const blank = () => emptyStudentForm({ timezone: defaultTimezone, phone: defaultDialCode === '+' ? '' : defaultDialCode })
  const [values, setValues] = useState<StudentFormValues>(blank)
  const [errors, setErrors] = useState<StudentFormErrors>({})
  const [failure, setFailure] = useState<string | null>(null)
  const [duplicate, setDuplicate] = useState<{ studentId: string; name: string } | null>(null)
  const [pending, setPending] = useState<'add' | 'another' | null>(null)

  useEffect(() => {
    if (open) { setValues({ ...blank(), ...preview?.values }); setErrors(preview?.errors ?? {}); setFailure(null); setDuplicate(preview?.duplicate ?? null) }
    // The form starts clean each time the dialog opens.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open])

  async function submit(another: boolean) {
    const found = validateStudentForm(values)
    setErrors(found)
    setFailure(null)
    setDuplicate(null)
    if (Object.keys(found).length) return
    setPending(another ? 'another' : 'add')
    try {
      const created = await createStudent({ ...values, email: values.email.trim(), phone: phoneToSend(values.phone) })
      toast.success(addStudentSuccessMessage(created, values.first_name))
      onAdded(created.id)
      if (another) setValues(emptyStudentForm({ timezone: values.timezone, phone: defaultDialCode === '+' ? '' : defaultDialCode, course_id: values.course_id }))
      else onClose()
    } catch (error) {
      const dup = duplicateStudentOf(error)
      if (dup) setDuplicate(dup)
      else setFailure(error instanceof ApiRequestError ? error.message : "We couldn't add this student. Try again.")
    } finally {
      setPending(null)
    }
  }

  const invite = inviteLine(values)
  const busy = pending !== null
  return (
    <ModalDialog
      open={open}
      onClose={onClose}
      busy={busy}
      size="lg"
      title="Add student"
      subtitle="Add a student and, if you like, put them on a course."
      headerExtra={
        <UnderlineTabs
          label="How to add students"
          idPrefix="add-student"
          items={[{ id: 'one', label: 'One student' }, { id: 'import', label: 'Import a list' }]}
          value={tab}
          onChange={(id) => onTabChange(id as AddStudentTab)}
        />
      }
      footer={tab === 'one' ? (
        <>
          <Button variant="outline" onClick={onClose} disabled={busy}>Cancel</Button>
          <Button variant="outline" onClick={() => void submit(true)} pending={pending === 'another'} disabled={busy}>Add and add another</Button>
          <Button variant="primary" onClick={() => void submit(false)} pending={pending === 'add'} disabled={busy}>Add student</Button>
        </>
      ) : undefined}
    >
      {tab === 'one' ? (
        <form onSubmit={(event) => { event.preventDefault(); void submit(false) }} className="space-y-4" noValidate>
          {duplicate ? (
            <Alert tone="warning">
              {duplicate.name} is already {independent ? 'one of your students' : 'a student in your agency'}.{' '}
              <Link href={`/dashboard/students/${duplicate.studentId}`} onClick={onClose} className="font-semibold underline underline-offset-2">Open their page</Link>
            </Alert>
          ) : null}
          {failure ? <Alert>{failure}</Alert> : null}
          <StudentFields values={values} errors={errors} onChange={(patch) => setValues((current) => ({ ...current, ...patch }))} courses={courses} showCourse showConsent />
          {invite ? <p className="text-sm text-dashboard-muted">{invite}</p> : null}
          <button type="submit" className="sr-only" tabIndex={-1} aria-hidden="true">Add student</button>
        </form>
      ) : (
        <ImportStudentsPanel courses={courses} onClose={onClose} initialStep={importPreview} />
      )}
    </ModalDialog>
  )
}
