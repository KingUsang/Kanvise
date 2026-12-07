'use client'

import { useState } from 'react'
import { AlertDialog, ModalDialog } from '@/components/ui/dialog'
import { WizardNav, WizardProgress, WizardStep } from '@/components/ui/wizard'
import { useOnline } from '@/lib/offline/use-online'
import { ApiRequestError } from '@/lib/api-request'
import { createCourse, type NewCourseInput } from '@/lib/courses-api'
import { createPaymentLink, type PaymentLink } from '@/lib/payments-api'
import { PaymentLinkSuccess } from '../payments/payment-link-success'
import type { PayoutState } from '../payments/payment-fields'
import { toLinkInput } from '../payments/payment-model'
import { CoursePriceStep } from './course-price-step'
import type { StudentFormValues } from '@/lib/students-api'
import { toast } from '@/lib/toast'
import {
  emptyWizardValues, pickStartColour, toNewCourseInput, validateNameStep, validatePeopleStep, validatePriceStep, defaultSeats, WIZARD_STEPS, wizardIsDirty,
  type WizardErrors, type WizardStudent, type WizardTutor, type WizardValues,
} from './course-wizard-model'
import { NameStep, PeopleStep, ReviewStep } from './course-wizard-steps'

export const CREATE_FAILED = "We couldn't create the course. Nothing was saved. Try again."
const CREATE_OFFLINE = "You're offline. You can create this course when you're back online."

/** Server answers that explain themselves and are safe to show; everything else gets the one fixed line (CW-3). */
const SPECIFIC_FAILURES = ['TEACHING_OFF', 'STUDENT_NOT_FOUND', 'TUTOR_NOT_FOUND']

const SUBTITLES = ['Name, subject, description and colour.', 'Add students and tutors to the course.', 'Free, or paid by the student or their parent.', 'Check the details before creating.']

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
  /** The onboarding answer, to start paid courses with the right number of seats. */
  classFormat?: string | null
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
  payout?: PayoutState
  onAddPayout?: () => void
  onRetryPayout?: () => void
  /** Replaced in tests and the design preview. */
  create?: (input: NewCourseInput) => Promise<{ id: string; name: string }>
  createLink?: (input: ReturnType<typeof toLinkInput>) => Promise<PaymentLink & { emailed: boolean }>
  saveStudent?: (values: StudentFormValues) => Promise<{ id: string }>
  /** Design preview only: open on this step with these values and states. */
  preview?: { step?: number; values?: Partial<WizardValues>; errors?: WizardErrors; failure?: boolean; addingStudent?: boolean; offline?: boolean; discard?: boolean }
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

function WizardBody({ onClose, onCreated, independent, data, defaultTimezone, defaultDialCode, onRetryStudents, onStudentAdded, onAddTutor, payout = { state: 'none' }, onAddPayout = () => {}, onRetryPayout = () => {}, create = createCourse, createLink = createPaymentLink, saveStudent, preview }: NewCourseWizardProps) {
  const online = useOnline() && !preview?.offline
  const askTutors = !independent
  // Picked once, when the wizard opens.
  const [start] = useState(() => emptyWizardValues(pickStartColour(data.usedColours), defaultSeats(data.classFormat)))
  const [values, setValues] = useState<WizardValues>(() => ({ ...start, ...preview?.values }))
  const [step, setStep] = useState<number>(preview?.step ?? 0)
  const [done, setDone] = useState<null | { course: { id: string; name: string }; link: (PaymentLink & { emailed: boolean }) | null; failure: string | null }>(null)
  const [retrying, setRetrying] = useState(false)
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
      if ('payment' in patch || 'seats' in patch) { delete next.price; delete next.clientEmail; delete next.seats; delete next.students }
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

  function go(next: number, travel: 'forward' | 'back') {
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
      const found = validatePeopleStep(values, askTutors, { allowEmpty: true })
      setErrors(found)
      if (Object.keys(found).length === 0) go(2, 'forward')
      return
    }
    if (step === 2) {
      const found = validatePriceStep(values)
      if (found.students) { setErrors({ students: found.students }); go(1, 'back'); return }
      setErrors(found)
      if (Object.keys(found).length > 0) return
      if (values.payment.paid && payout.state !== 'ready') return
      go(3, 'forward')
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
      if (values.payment.paid) {
        // The course exists now. If the link cannot be made, the dialog says so and offers just that step again.
        setDone({ course: created, link: null, failure: null })
        await makeLink(created)
        setPending(false)
        return
      }
      onCreated(created)
    } catch (error) {
      // Everything typed stays; nothing was saved.
      setFailure(error instanceof ApiRequestError && error.code && SPECIFIC_FAILURES.includes(error.code) ? error.message : CREATE_FAILED)
      setPending(false)
    }
  }

  async function makeLink(created: { id: string; name: string }) {
    setRetrying(true)
    try {
      const link = await createLink(toLinkInput(values.payment, { courseId: created.id }, created.name))
      setDone({ course: created, link, failure: null })
    } catch (error) {
      setDone({ course: created, link: null, failure: error instanceof Error ? `The course is created, but ${error.message.charAt(0).toLowerCase()}${error.message.slice(1)}` : "The course is created, but we couldn't make the payment link." })
    } finally {
      setRetrying(false)
    }
  }

  const finalLabel = values.payment.paid ? (values.payment.emailLink && values.payment.clientEmail.trim() ? 'Create and send link' : 'Create and get link') : 'Create course'

  if (leaving) return null
  return (
    <>
      <ModalDialog
        open
        onClose={leave}
        busy={pending}
        size="sm"
        title={done ? 'Course created' : step === 0 ? 'New course' : step === 1 ? 'People' : step === 2 ? 'Price' : 'Review and create'}
        subtitle={done ? undefined : step === 1 && independent ? 'Add students to the course.' : SUBTITLES[step]}
        onRequestClose={() => {
          if (done) { onCreated(done.course); return true }
          if (!wizardIsDirty(values, start, step)) return true
          setConfirmDiscard(true)
          return false
        }}
        headerExtra={done ? undefined : <WizardProgress steps={[...WIZARD_STEPS]} current={step} label="New course progress" />}
        footer={done ? undefined : (
          <WizardNav
            current={step}
            onBack={() => go(step - 1, 'back')}
            onContinue={continueFrom}
            continueLabel={step === 3 ? finalLabel : 'Continue'}
            pending={pending}
            continueDisabledReason={step === 3 && !online ? CREATE_OFFLINE : step === 2 && values.payment.paid && payout.state !== 'ready' ? (payout.state === 'loading' ? 'Checking your bank account…' : payout.state === 'error' ? "We couldn't check your bank account." : 'Add your bank account to continue.') : undefined}
          />
        )}
      >
        {done ? (
          <PaymentLinkSuccess
            heading="Course created"
            link={done.link}
            emailed={Boolean(done.link?.emailed)}
            failure={done.failure}
            retrying={retrying}
            onRetry={() => void makeLink(done.course)}
            viewHref={`/dashboard/courses/${done.course.id}`}
            onDone={() => onCreated(done.course)}
            shareMessage={`Join ${done.course.name}:`}
          />
        ) : (
        <WizardStep stepKey={step} direction={direction} title={<span className="sr-only">Step {step + 1} of {WIZARD_STEPS.length}: {WIZARD_STEPS[step]}</span>}>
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
          ) : step === 2 ? (
            <CoursePriceStep
              payment={values.payment}
              seats={values.seats}
              errors={errors}
              studentCount={values.studentIds.length}
              onPayment={(patch) => change({ payment: { ...values.payment, ...patch } })}
              onSeats={(seats) => change({ seats })}
              payout={payout}
              onAddPayout={onAddPayout}
              onRetryPayout={onRetryPayout}
            />
          ) : (
            <ReviewStep values={values} students={students} tutors={data.tutors} askTutors={askTutors} failure={failure} onEdit={(target) => go(target, 'back')} />
          )}
        </WizardStep>
        )}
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
