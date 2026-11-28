'use client'

import { useState } from 'react'
import { Plus } from 'lucide-react'
import { Alert } from '@/components/ui/alert'
import { Button } from '@/components/ui/button'
import { CourseSwatch, courseColorFor } from '@/components/ui/course-swatch'
import { AlertDialog, ModalDialog } from '@/components/ui/dialog'
import { fieldControlClassName } from '@/components/ui/field'
import { ApiRequestError } from '@/lib/api-request'
import { reassignNeeded, removePerson, staffName, type CourseLink, type RemoveResult, type StaffRow } from '@/lib/team-api'

export type RemoveMode = 'remove' | 'stop' | 'team'

/** Step 1 wording for each way of taking someone off (TM-06, TM-09, TM-10). */
export function removeCopy(mode: RemoveMode, row: StaffRow, agencyName: string) {
  const name = staffName(row)
  const first = row.first_name || name
  const agency = agencyName || 'your agency'
  if (mode === 'stop') {
    return {
      title: row.is_you ? 'Stop teaching?' : `Stop ${name} teaching?`,
      body: `${row.is_you ? "You'll" : `${first} will`} no longer be a tutor, so ${row.is_you ? 'you' : 'they'} won't be chosen for courses or lessons. ${row.is_you ? "You'll" : `${first} will`} stay an admin.`,
      confirm: 'Stop teaching',
      next: 'Next: choose new tutors',
      final: 'Stop teaching and reassign',
    }
  }
  if (mode === 'team') {
    return {
      title: 'Remove from team?',
      body: `${name} will no longer be able to manage ${agency}, and an invite they haven't accepted stops working. If they aren't in another account on Kanvise, they can no longer sign in.`,
      confirm: 'Remove',
      next: 'Next: choose new tutors',
      final: 'Remove and reassign',
    }
  }
  return {
    title: `Remove ${name} from ${agency}?`,
    body: `${first} will no longer be able to sign in to ${agency}, and an invite they haven't accepted stops working. Their past lessons, summaries and students' work stay, with their name on them.`,
    confirm: 'Remove',
    next: 'Next: choose new tutors',
    final: 'Remove and reassign',
  }
}

/**
 * Remove a tutor or team member, or stop an admin teaching. Step 1 confirms.
 * When they teach courses, step 2 asks for a new tutor on each (TM-06).
 */
type RemoveProps = {
  open: boolean
  row: StaffRow
  mode: RemoveMode
  /** Tutors who can take over: active people, with the courses they teach. */
  tutors: StaffRow[]
  agencyName: string
  onClose: () => void
  onDone: (result: RemoveResult) => void
  /** Opens Add tutor on top and returns; the new tutor then appears in `tutors`. */
  onAddTutor?: () => void
  /** Design preview: open on step 2. */
  initialStep?: 1 | 2
}

export function RemoveStaffDialog(props: RemoveProps) {
  return props.open ? <RemoveStaffForm {...props} /> : null
}

function RemoveStaffForm({ open, row, mode, tutors, agencyName, onClose, onDone, onAddTutor, initialStep = 1 }: RemoveProps) {
  const candidates = tutors.filter((tutor) => tutor.kind === 'person' && tutor.status === 'active' && tutor.id !== row.id)
  const [step, setStep] = useState<1 | 2>(initialStep)
  const [needed, setNeeded] = useState<CourseLink[]>(row.courses)
  // The first other tutor on a course is preselected (TM-06 step 2).
  const [choice, setChoice] = useState<Record<string, string>>(() => Object.fromEntries(row.courses.flatMap((course) => {
    const other = candidates.find((tutor) => tutor.courses.some((item) => item.id === course.id))
    return other ? [[course.id, other.id]] : []
  })))
  const [failure, setFailure] = useState<string | null>(null)
  const [pending, setPending] = useState(false)

  const copy = removeCopy(mode, row, agencyName)
  const missing = needed.filter((course) => !choice[course.id]).length

  async function run(reassign: Record<string, string>) {
    setPending(true)
    setFailure(null)
    try {
      onDone(await removePerson(mode === 'team' ? 'team' : 'tutors', row.id, reassign))
      onClose()
    } catch (error) {
      const courses = reassignNeeded(error)
      if (courses) { setNeeded(courses); setStep(2); return }
      setFailure(error instanceof ApiRequestError ? error.message : "We couldn't do that. Try again.")
    } finally {
      setPending(false)
    }
  }

  if (step === 1) {
    const teaches = needed.length > 0
    return (
      <>
        <AlertDialog
          open={open}
          title={copy.title}
          description={<>{copy.body}{failure ? <span role="alert" className="mt-3 block font-semibold text-dashboard-danger">{failure}</span> : null}</>}
          confirmLabel={teaches ? copy.next : copy.confirm}
          pending={pending}
          onCancel={onClose}
          onConfirm={() => (teaches ? setStep(2) : void run({}))}
        />
      </>
    )
  }

  const first = row.first_name || staffName(row)
  return (
    <ModalDialog
      open={open}
      onClose={onClose}
      busy={pending}
      title={`Who teaches ${first}'s courses now?`}
      subtitle="Their upcoming lessons and unwritten summaries move with each course."
      footer={
        <>
          {missing > 0 ? <p className="mr-auto text-sm text-dashboard-muted">Choose a tutor for {missing} more {missing === 1 ? 'course' : 'courses'}.</p> : null}
          <Button variant="outline" onClick={() => setStep(1)} disabled={pending}>Back</Button>
          <Button variant="danger" pending={pending} disabled={missing > 0} onClick={() => void run(choice)}>{copy.final}</Button>
        </>
      }
    >
      <div className="space-y-4">
        {failure ? <Alert>{failure}</Alert> : null}
        {candidates.length === 0 ? <Alert tone="warning">There is no other tutor yet. Add one to take over these courses.</Alert> : null}
        <ul className="space-y-3">
          {needed.map((course) => (
            <li key={course.id} className="flex flex-wrap items-center gap-3">
              <span className="flex min-w-0 flex-1 basis-40 items-center gap-2"><CourseSwatch color={courseColorFor(course.id)} /><span className="truncate font-semibold">{course.name}</span></span>
              <select
                aria-label={`New tutor for ${course.name}`}
                className={`${fieldControlClassName} min-h-11 w-full sm:w-56`}
                value={choice[course.id] ?? ''}
                onChange={(event) => setChoice((current) => ({ ...current, [course.id]: event.target.value }))}
              >
                <option value="">Choose a tutor</option>
                {candidates.map((tutor) => <option key={tutor.id} value={tutor.id}>{staffName(tutor)}{tutor.is_admin ? ' (admin)' : ''}</option>)}
              </select>
            </li>
          ))}
        </ul>
        {candidates.length > 0 ? (
          <label className="flex items-center gap-2 text-sm">
            Use one tutor for all
            <select
              aria-label="Use one tutor for all"
              className={`${fieldControlClassName} min-h-11 w-56`}
              value=""
              onChange={(event) => { const id = event.target.value; if (id) setChoice(Object.fromEntries(needed.map((course) => [course.id, id]))) }}
            >
              <option value="">Choose a tutor</option>
              {candidates.map((tutor) => <option key={tutor.id} value={tutor.id}>{staffName(tutor)}</option>)}
            </select>
          </label>
        ) : null}
        {onAddTutor ? <Button variant="outline" onClick={onAddTutor}><Plus aria-hidden="true" className="size-4" />Add a tutor</Button> : null}
      </div>
    </ModalDialog>
  )
}
