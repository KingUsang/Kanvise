'use client'

import { useState } from 'react'
import { AlertDialog, ModalDialog } from '@/components/ui/dialog'
import { WizardNav, WizardProgress, WizardStep } from '@/components/ui/wizard'
import { useOnline } from '@/lib/offline/use-online'
import { ApiRequestError } from '@/lib/api-request'
import { createCourse, type NewCourseInput } from '@/lib/courses-api'
import type { StudentFormValues } from '@/lib/students-api'
import { toast } from '@/lib/toast'
import {
  emptyWizardValues, pickStartColour, toNewCourseInput, validateNameStep, validatePeopleStep, WIZARD_STEPS, wizardIsDirty,
  type WizardErrors, type WizardStudent, type WizardTutor, type WizardValues,
} from './course-wizard-model'
import { NameStep, PeopleStep, ReviewStep } from './course-wizard-steps'

export const CREATE_FAILED = "We couldn't create the course. Nothing was saved. Try again."
const CREATE_OFFLINE = "You're offline. You can create this course when you're back online."

/** Server answers that explain themselves and are safe to show; everything else gets the one fixed line (CW-3). */
const SPECIFIC_FAILURES = ['TEACHING_OFF', 'STUDENT_NOT_FOUND', 'TUTOR_NOT_FOUND']

const SUBTITLES = ['Name, subject, description and colour.', 'Add students and tutors to the course.', 'Check the details before creating.']

export type WizardData = {
  students: WizardStudent[]
  studentsState: 'loading' | 'error' | 'ready'
  tutors: WizardTutor[]
  /** Onboarding subjects first (ONB-05), then the others. */
  subjects: string[]
  /** Colours the account's active courses use, so the start colour is one nobody uses. */
  usedColours: Array<string | null>
  /** ONB-04: "One-to-one" teaching starts with a single-student picker. */
  oneToOne: boolean
  /** A tutor just added from this wizard who can teach at once: ticked for the person. */
  justAddedTutorId?: string | null
}

export type NewCourseWizardProps = {
  open: boolean
  onClose: () => void
  onCreated: (course: { id: string; name: string }) => void
  /** Independent tutors have no Tutors section: they are the tutor. */
  independent: boolean
  data: WizardData
  defaultTimezone: string
  defaultDialCode: string
  onRetryStudents: () => void
  onStudentAdded: (student: WizardStudent) => void
  onAddTutor: () => void
  /** Replaced in tests and the design preview. */
  create?: (input: NewCourseInput) => Promise<{ id: string; name: string }>
  saveStudent?: (values: StudentFormValues) => Promise<{ id: string }>
  /** Design preview only: open on this step with these values and states. */
  preview?: { step?: 0 | 1 | 2; values?: Partial<WizardValues>; errors?: WizardErrors; failure?: boolean; addingStudent?: boolean; offline?: boolean; discard?: boolean }
}

/**
 * The New course wizard (CW-1 to CW-3): a 448px dialog with a three-part
 * progress bar on desktop, a full-height sheet on phones. Closing with
 * anything typed asks "Discard this course?".
 */
export function NewCourseWizard(props: NewCourseWizardProps) {
  // Mounts only while open, so each opening starts blank (and picks a fresh colour).
  return props.open ? <WizardBody {...props} /> : null
}

function WizardBody({ onClose, onCreated, independent, data, defaultTimezone, defaultDialCode, onRetryStudents, onStudentAdded, onAddTutor, create = createCourse, saveStudent, preview }: NewCourseWizardProps) {
  const online = useOnline() && !preview?.offline
  const askTutors = !independent
  // Picked once, when the wizard opens.
  const [start] = useState(() => emptyWizardValues(pickStartColour(data.usedColours)))
  const [values, setValues] = useState<WizardValues>(() => ({ ...start, ...preview?.values }))
  const [step, setStep] = useState<0 | 1 | 2>(preview?.step ?? 0)
  const [direction, setDirection] = useState<'forward' | 'back'>('forward')
  const [errors, setErrors] = useState<WizardErrors>(preview?.errors ?? {})
  const [failure, setFailure] = useState<string | null>(preview?.failure ? CREATE_FAILED : null)
  const [pending, setPending] = useState(false)
  const [confirmDiscard, setConfirmDiscard] = useState(Boolean(preview?.discard))
  // Open comes from the URL, which takes a moment to change: hide at once so the
  // dialog doesn't linger behind a closing confirmation.
  const [leaving, setLeaving] = useState(false)
  const leave = () => { setLeaving(true); onClose() }

  // Typing into one step clears that step's old errors only when the field changes.
  const change = (patch: Partial<WizardValues>) => {
    setValues((current) => ({ ...current, ...patch }))
    setErrors((current) => {
      const next = { ...current }
      if ('name' in patch || 'isTrial' in patch) delete next.name
      if ('subject' in patch) delete next.subject
      if ('studentIds' in patch) delete next.students
      if ('tutorIds' in patch) delete next.tutors
      return next
    })
  }

  // Add student creates the student at once; keep them selectable and pre-ticked even if the wizard is closed.
  const [extraStudents, setExtraStudents] = useState<WizardStudent[]>([])
  const students = [...data.students, ...extraStudents.filter((added) => !data.students.some((student) => student.id === added.id))]

  // A tutor who just joined from Add tutor is ticked for the person. Adjusting state while rendering, keyed on the id, avoids an effect.
  const [seenTutor, setSeenTutor] = useState<string | null>(null)
  const justAdded = data.justAddedTutorId ?? null
  if (justAdded && justAdded !== seenTutor && data.tutors.some((tutor) => tutor.id === justAdded)) {
    setSeenTutor(justAdded)
    setValues((current) => (current.tutorIds.includes(justAdded) ? current : { ...current, tutorIds: [...current.tutorIds, justAdded] }))
  }

  function go(next: 0 | 1 | 2, travel: 'forward' | 'back') {
    setDirection(travel)
    setStep(next)
  }

  function continueFrom() {
    if (step === 0) {
      const found = validateNameStep(values)
      setErrors(found)
      if (Object.keys(found).length === 0) go(1, 'forward')
      return
    }
    if (step === 1) {
      const found = validatePeopleStep(values, askTutors)
      setErrors(found)
      if (Object.keys(found).length === 0) go(2, 'forward')
      return
    }
    void submit()
  }

  async function submit() {
    setPending(true)
    setFailure(null)
    try {
      const created = await create(toNewCourseInput(values, students, askTutors))
      toast.success('Course created')
      onCreated(created)
    } catch (error) {
      // Everything typed stays; nothing was saved.
      setFailure(error instanceof ApiRequestError && error.code && SPECIFIC_FAILURES.includes(error.code) ? error.message : CREATE_FAILED)
      setPending(false)
    }
  }

  if (leaving) return null
  return (
    <>
      <ModalDialog
        open
        onClose={leave}
        busy={pending}
        size="sm"
        title={step === 0 ? 'New course' : step === 1 ? 'People' : 'Review and create'}
        subtitle={step === 1 && independent ? 'Add students to the course.' : SUBTITLES[step]}
        onRequestClose={() => {
          if (!wizardIsDirty(values, start, step)) return true
          setConfirmDiscard(true)
          return false
        }}
        headerExtra={<WizardProgress steps={[...WIZARD_STEPS]} current={step} label="New course progress" />}
        footer={(
          <WizardNav
            current={step}
            onBack={() => go((step - 1) as 0 | 1, 'back')}
            onContinue={continueFrom}
            continueLabel={step === 2 ? 'Create course' : 'Continue'}
            pending={pending}
            continueDisabledReason={step === 2 && !online ? CREATE_OFFLINE : undefined}
          />
        )}
      >
        <WizardStep stepKey={step} direction={direction} title={<span className="sr-only">Step {step + 1} of 3: {WIZARD_STEPS[step]}</span>}>
          {step === 0 ? (
            <NameStep values={values} errors={errors} subjects={data.subjects} onChange={change} />
          ) : step === 1 ? (
            <PeopleStep
              values={values}
              errors={errors}
              students={students}
              studentsState={data.studentsState}
              onRetryStudents={onRetryStudents}
              tutors={data.tutors}
              askTutors={askTutors}
              independent={independent}
              oneToOne={data.oneToOne}
              defaultTimezone={defaultTimezone}
              defaultDialCode={defaultDialCode}
              onChange={change}
              onStudentAdded={(student) => { setExtraStudents((current) => [...current, student]); onStudentAdded(student) }}
              onAddTutor={onAddTutor}
              saveStudent={saveStudent}
              startAdding={preview?.addingStudent}
            />
          ) : (
            <ReviewStep values={values} students={students} tutors={data.tutors} askTutors={askTutors} failure={failure} onEdit={(target) => go(target, 'back')} />
          )}
        </WizardStep>
      </ModalDialog>
      <AlertDialog
        open={confirmDiscard}
        title="Discard this course?"
        description="What you typed will be lost."
        confirmLabel="Discard"
        cancelLabel="Keep editing"
        onCancel={() => setConfirmDiscard(false)}
        onConfirm={() => { setConfirmDiscard(false); leave() }}
      />
    </>
  )
}
