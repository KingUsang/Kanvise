'use client'

import { useEffect, useRef, useState } from 'react'
import { AlertDialog, ModalDialog } from '@/components/ui/dialog'
import { WizardNav, WizardProgress, WizardStep } from '@/components/ui/wizard'
import { Field, fieldControlClassName } from '@/components/ui/field'
import { Button } from '@/components/ui/button'
import { BookingLinkForm, type NewBookingLink } from '@/components/booking/new-booking-link-sheet'
import { createBookingPage, type BookingPages } from '@/lib/booking-pages-api'
import { BookingLinkReady, BookingTimesNote, WhoPicksSwitch, type WhoPicks } from './who-picks'
import { ApiRequestError } from '@/lib/api-request'
import { checkLessonClashes, lessonPersonName, scheduleLessons, scheduleOneOffLesson, SCHEDULE_FAILED, type ClashInput, type LessonClash, type LessonOptionCourse, type LessonPlanOptions, type NewLessonInput, type OneOffLessonInput } from '@/lib/lessons-api'
import { createStudent } from '@/lib/students-api'
import { createPaymentLink, type NewPaymentLink, type PaymentLink } from '@/lib/payments-api'
import { PaymentFields, type PayoutState } from '../payments/payment-fields'
import { PaymentLinkSuccess } from '../payments/payment-link-success'
import { priceSummary, toLinkInput, validatePayment, type PaymentErrors } from '../payments/payment-model'
import { viewerZone, weekdayOf } from '@/lib/lessons-format'
import { useOnline } from '@/lib/offline/use-online'
import { toast } from '@/lib/toast'
import {
  courseDefaults, dayOf, durationOf, emptyWizardValues, prefillValues, startsNow, toClashInput, toNewLessonInput, toOneOffInput, validateStudentStep, validateTimeStep, WIZARD_MESSAGES, WIZARD_STEPS, WIZARD_STEPS_WITH_PAYMENT, wizardIsDirty,
  type WizardErrors, type WizardPrefill, type WizardValues,
} from './lesson-wizard-model'
import { LessonCourseStep, LessonModeCards, LessonOneOffStep, LessonReviewStep, LessonTimeStep, type ClashState, type OneOffStudent } from './lesson-wizard-steps'
import { useClashCheck } from './use-clash-check'
import { LessonLinkReady } from './open-link'
import { fetchOpenLink } from '@/lib/classroom-api'
import { useTour } from '@/components/tour/tour-context'
import { TourHint } from '@/components/tour/tour-hint'

const SCHEDULE_OFFLINE = "You're offline. You can schedule this lesson when you're back online."

/** Server answers that explain themselves and are safe to show; everything else gets the one fixed line (LW-3). */
const SPECIFIC_FAILURES = ['NOT_IN_FUTURE', 'TOO_MANY_LESSONS', 'COURSE_NOT_AVAILABLE', 'COURSE_ARCHIVED', 'SAMPLE_COURSE', 'STUDENT_NOT_ON_COURSE', 'TUTOR_NOT_ON_COURSE', 'TUTOR_TIME_CONFLICT', 'TEACHING_OFF', 'TUTOR_NOT_FOUND', 'STUDENT_NOT_FOUND']

const SUBTITLES: Record<string, string> = {
  Lesson: "What's it about, and when?",
  'Free or paid': 'Free, or paid by the student or their parent.',
  Students: "Who's it for?",
  Review: 'Check the details before creating it.',
}

export type LessonWizardData = {
  /** Every student of the account, for the One lesson path. */
  students?: OneOffStudent[]
  studentsState?: 'loading' | 'error' | 'ready'
  coursesState: 'loading' | 'error' | 'ready'
  courses: LessonOptionCourse[]
  defaults: { timezone: string; duration_minutes: number; tutor_id: string; independent: boolean; record_lessons?: boolean } | null
  plan: LessonPlanOptions | null
  planState: 'loading' | 'ready' | 'error'
}

export type NewLessonWizardProps = {
  open: boolean
  onClose: () => void
  onCreated: (result: { first_lesson_id: string | null; count: number }) => void
  data: LessonWizardData
  /** The signed-in person, for "You already have…" in the clash warning. */
  viewerId: string
  /** Admins of an agency choose the tutor; everyone else is the tutor. */
  askTutor: boolean
  canCreateCourse: boolean
  /** Admins can schedule a lesson with no course. Others only schedule into their courses. */
  canOneOff?: boolean
  /** Admins set prices. Everyone else schedules free lessons. */
  canPrice?: boolean
  /** People who teach can let the student pick the time, which makes a booking link instead of a lesson. */
  canBook?: boolean
  /** Opens on "The student". */
  startWho?: WhoPicks
  /** Whether students would see the default hours or the tutor's own. */
  bookingHours?: BookingPages['hours']
  /** Agency admins: who the link can be for. Empty means it is for yourself. */
  bookingTutors?: Array<{ id: string; name: string }>
  /**
   * Agency admins: everyone on the team who can teach (tutors, and admins who added themselves as a tutor), for a
   * one-off lesson. Left out, the tutors of the courses are offered.
   */
  teamTutors?: Array<{ id: string; first_name: string; last_name: string }>
  teamTutorsState?: 'loading' | 'error' | 'ready'
  onRetryTeamTutors?: () => void
  /** Add me as a tutor (TM-10), offered when nobody on the team teaches yet. */
  onAddMeAsTutor?: () => Promise<void>
  /** Opens Add tutor over the wizard. */
  onAddTutor?: () => void
  /** Admins can put a price on a booking link. */
  canChargeBooking?: boolean
  createBooking?: (input: { title: string; duration_minutes: number; price?: number; currency?: string; tutor_id?: string }) => Promise<{ url: string }>
  onBookingCreated?: () => void
  payout?: PayoutState
  onAddPayout?: () => void
  onRetryPayout?: () => void
  onRetryStudents?: () => void
  /** Opened from a course page: the course is chosen and locked, with a Change link. */
  lockedCourseId?: string
  /** Duplicate: opens on Topic and time with the course, students, tutor, topic and length of another lesson, one week later. */
  prefill?: WizardPrefill
  /** Opened from a calendar slot. */
  slot?: { date: string; start: string }
  onCourseChange: (courseId: string) => void
  onRetryCourses: () => void
  /** Replaced in tests and the design preview. */
  create?: (input: NewLessonInput) => Promise<{ first_lesson_id: string | null; count: number }>
  createOneOff?: (input: OneOffLessonInput) => Promise<{ first_lesson_id: string | null; count: number }>
  createLink?: (input: NewPaymentLink) => Promise<PaymentLink & { emailed: boolean }>
  addStudent?: (input: { first_name: string; last_name: string; email: string }) => Promise<string>
  /** The one link of a lesson made with nobody on it. */
  openLink?: (lessonId: string) => Promise<{ url: string | null; record?: boolean }>
  /** A student was made inside the wizard, so the lists read elsewhere are out of date. */
  onStudentAdded?: () => void
  checkClashes?: (input: ClashInput) => Promise<{ occurrences: number; clashes: LessonClash[] }>
  /** Design preview only: open on this step with these values and states. */
  preview?: { step?: number; values?: Partial<WizardValues>; errors?: WizardErrors; failure?: boolean; offline?: boolean; discard?: boolean; clash?: ClashState }
}

/**
 * The New lesson wizard (LW-1 to LW-3): a 448px dialog with a three-part
 * progress bar on desktop, a full-height sheet on phones. Closing with
 * anything chosen asks "Discard this lesson?".
 */
export function NewLessonWizard(props: NewLessonWizardProps) {
  // Mounts only while open and ready, so each opening starts fresh.
  const ready = props.data.coursesState !== 'ready' || Boolean(props.data.defaults)
  return props.open && ready ? <WizardBody {...props} /> : null
}

function WizardBody({
  onClose, onCreated, data, viewerId, askTutor, canCreateCourse, canOneOff = false, canPrice = false, payout = { state: 'none' }, onAddPayout = () => {}, onRetryPayout = () => {}, onRetryStudents = () => {}, onStudentAdded = () => {}, lockedCourseId, slot, prefill, onCourseChange, onRetryCourses,
  openLink = fetchOpenLink, create = async (input) => scheduleLessons(input), createOneOff = async (input) => scheduleOneOffLesson(input), createLink = createPaymentLink, checkClashes = checkLessonClashes, preview,
  canBook = false, startWho = 'me', bookingHours, canChargeBooking = false, bookingTutors = [], createBooking = createBookingPage, onBookingCreated = () => {},
  teamTutors, teamTutorsState = 'ready', onRetryTeamTutors = () => {}, onAddMeAsTutor, onAddTutor,
  addStudent = async (input) => (await createStudent({ ...input, phone: '', timezone: '', course_id: '', recording_consent: false, invite: false })).id,
}: NewLessonWizardProps) {
  const online = useOnline() && !preview?.offline
  // Guidance for a first lesson (23 TOUR-03). Read once, so it stays up while the lesson that ends it is being made.
  const tour = useTour()
  const [firstLesson] = useState(() => Boolean(tour?.active && tour.steps.some((step) => step.id === 'lesson' && step.state === 'todo')))
  const defaults = data.defaults ?? { timezone: viewerZone(), duration_minutes: 60, tutor_id: viewerId, independent: false }
  const [start] = useState<WizardValues>(() => {
    // The course is fixed when the wizard opens from a course or from a course lesson; anywhere else a lesson stands alone.
    const opening = emptyWizardValues({ zone: defaults.timezone, minutes: defaults.duration_minutes, courseId: lockedCourseId, tutorId: defaults.tutor_id, date: slot?.date, start: slot?.start, mode: canOneOff && !lockedCourseId && !prefill ? 'one_off' : 'course' })
    return prefill ? { ...opening, ...prefillValues(prefill) } : opening
  })
  const [values, setValues] = useState<WizardValues>(() => ({ ...start, ...preview?.values }))
  const [step, setStep] = useState<number>(preview?.step ?? 0)
  const [paymentErrors, setPaymentErrors] = useState<PaymentErrors>({})
  // After a paid lesson is made, the dialog shows the payment link instead of the steps.
  const [done, setDone] = useState<null | { created: { first_lesson_id: string | null; count: number }; link: (PaymentLink & { emailed: boolean }) | null; failure: string | null; share?: boolean }>(null)
  const [retrying, setRetrying] = useState(false)
  const steps = canPrice ? WIZARD_STEPS_WITH_PAYMENT : WIZARD_STEPS
  const stepName: string = steps[step] ?? steps[0]
  const lastStep = steps.length - 1
  const [direction, setDirection] = useState<'forward' | 'back'>('forward')
  const [errors, setErrors] = useState<WizardErrors>(preview?.errors ?? {})
  const [failure, setFailure] = useState<string | null>(preview?.failure ? SCHEDULE_FAILED : null)
  const [pending, setPending] = useState(false)
  const [confirmDiscard, setConfirmDiscard] = useState(Boolean(preview?.discard))
  // Open comes from the URL, which takes a moment to change: hide at once so the
  // dialog doesn't linger behind a closing confirmation.
  const [leaving, setLeaving] = useState(false)
  const leave = () => { setLeaving(true); onClose() }
  const [locked, setLocked] = useState(Boolean(lockedCourseId))
  // "The student" picks the time: one screen that ends in a booking link, with no lesson made yet.
  const offerBooking = canBook && !lockedCourseId && !prefill && !slot
  const [who, setWho] = useState<WhoPicks>(offerBooking ? startWho : 'me')
  // The session can finish loading after the wizard opens from a link, so booking is offered late: apply the requested tab then, unless they have already chosen one.
  const pickedWho = useRef(false)
  useEffect(() => { if (offerBooking && !pickedWho.current) setWho(startWho) }, [offerBooking, startWho])
  const booking = offerBooking && who === 'student' && step === 0
  const [bookingLink, setBookingLink] = useState<null | { url: string; title: string }>(null)
  const [bookingFailure, setBookingFailure] = useState<string | null>(null)

  // Yourself if you are on the list, otherwise the admin says who.
  const [pickedTutor, setPickedTutor] = useState('')
  const bookingTutor = pickedTutor || (bookingTutors.some((tutor) => tutor.id === viewerId) ? viewerId : '')

  async function makeBookingLink(link: NewBookingLink) {
    if (!online) { setBookingFailure("You're offline. Make this link when you're back online."); return }
    if (bookingTutors.length > 0 && !bookingTutor) { setBookingFailure('Choose who teaches.'); return }
    setPending(true)
    setBookingFailure(null)
    try {
      const page = await createBooking({ title: link.title, duration_minutes: link.durationMinutes, ...(bookingTutor && bookingTutor !== viewerId ? { tutor_id: bookingTutor } : {}), ...(link.price !== null ? { price: link.price, currency: link.currency } : {}) })
      setBookingLink({ url: page.url, title: link.title })
      onBookingCreated()
    } catch (error) {
      setBookingFailure(error instanceof Error ? error.message : "We couldn't make the booking link. Try again.")
    } finally {
      setPending(false)
    }
  }

  const oneOff = values.mode === 'one_off'
  const course = oneOff ? undefined : data.courses.find((item) => item.id === values.courseId)
  // A student made inside the wizard is not in the list read when it opened, so keep them here until it is.
  const [added, setAdded] = useState<OneOffStudent[]>([])
  const roster = [...(data.students ?? []), ...added.filter((extra) => !(data.students ?? []).some((student) => student.id === extra.id))]
  // Who can teach a one-off lesson: the team, when it was read; never "Me" for an admin who does not teach.
  const tutorChoices = teamTutors ?? [...new Map(data.courses.flatMap((item) => item.tutors).map((tutor) => [tutor.id, tutor])).values()]
  // The tutor a one-off lesson goes to: the one chosen if they can teach, else the only person who can.
  const oneOffTutorId = tutorChoices.some((item) => item.id === values.tutorId) ? values.tutorId : tutorChoices.length === 1 ? tutorChoices[0].id : ''
  const forSending = (current: WizardValues): WizardValues => (current.mode === 'one_off' && askTutor ? { ...current, tutorId: oneOffTutorId } : current)

  // A locked course arrives with its students ticked once the course list is here. Adjusting state while rendering, keyed on `seeded`, avoids an effect.
  const [seeded, setSeeded] = useState(false)
  if (!seeded && lockedCourseId && course && !preview?.values?.studentIds) {
    setSeeded(true)
    setValues((current) => ({ ...current, ...courseDefaults(course, current.tutorId, defaults.tutor_id) }))
  }
  // The plan of the locked course is read as soon as the wizard opens.
  useEffect(() => {
    const opened = lockedCourseId ?? prefill?.courseId
    if (opened) onCourseChange(opened)
    // Runs once for the course the wizard was opened on.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [lockedCourseId])

  const change = (patch: Partial<WizardValues>) => {
    setValues((current) => {
      const next = { ...current, ...patch }
      // The start day stays the one ticked day until the person picks others (LW-2).
      if (patch.start && dayOf(patch.start) !== dayOf(current.start) && current.weekdays.length === 1 && current.weekdays[0] === weekdayOf(dayOf(current.start)) && !patch.weekdays) next.weekdays = [weekdayOf(dayOf(patch.start))]
      return next
    })
    setErrors((current) => {
      const next = { ...current }
      if ('studentIds' in patch) delete next.students
      if ('tutorId' in patch) delete next.tutor
      if ('topic' in patch) delete next.topic
      if ('start' in patch || 'end' in patch) delete next.time
      if ('repeat' in patch || 'weekdays' in patch || 'after' in patch || 'until' in patch || 'endsMode' in patch) delete next.repeat
      return next
    })
  }

  function pickMode(mode: WizardValues['mode']) {
    if (mode === values.mode) return
    setValues((current) => ({ ...current, mode, studentIds: [], planTopicId: null, planTopicTitle: null, repeat: 'none' }))
    setErrors({})
  }

  function pickCourse(courseId: string) {
    const picked = data.courses.find((item) => item.id === courseId)
    setValues((current) => ({ ...current, courseId, planTopicId: null, planTopicTitle: null, ...courseDefaults(picked, current.tutorId, defaults.tutor_id) }))
    setErrors({})
    if (courseId) onCourseChange(courseId)
  }

  // The clash check (LW-2): runs a moment after the time, the people or the repeat change, and never blocks.
  const checkable = !oneOff && !preview?.clash && online && Boolean(values.courseId) && values.studentIds.length > 0 && Boolean(values.start) && Boolean(values.end) && durationOf(values, values.timezone) >= 15 && durationOf(values, values.timezone) <= 240
    && (values.repeat === 'none' || (values.weekdays.length > 0 && (values.endsMode === 'after' ? values.after >= 1 && values.after <= 52 : Boolean(values.until) && values.until >= dayOf(values.start))))
  const checked = useClashCheck(
    checkable ? JSON.stringify([values.courseId, values.tutorId, values.studentIds, values.timezone, values.start, values.end, values.repeat, values.weekdays, values.everyWeeks, values.endsMode, values.after, values.until]) : null,
    () => checkClashes(toClashInput(values, askTutor ? values.tutorId : '')),
  )
  const clash = preview?.clash ?? checked

  function go(next: number, travel: 'forward' | 'back') {
    setDirection(travel)
    setStep(next)
  }

  function continueFrom() {
    if (step === lastStep) { void submit(); return }
    if (stepName === 'Free or paid') {
      const found = validatePayment(values.payment)
      setPaymentErrors(found)
      if (Object.keys(found).length > 0 || (values.payment.paid && payout.state !== 'ready')) return
    } else {
      const found = stepName === 'Lesson' ? validateTimeStep(values) : validateStudentStep(forSending(values), askTutor)
      if (found.tutor && oneOff && tutorChoices.length === 0) found.tutor = WIZARD_MESSAGES.noTutor
      setErrors(found)
      if (Object.keys(found).length > 0) return
    }
    go(step + 1, 'forward')
  }

  async function submit() {
    setPending(true)
    setFailure(null)
    try {
      const created = oneOff ? await createOneOff(toOneOffInput(forSending(values), askTutor)) : await create(toNewLessonInput(values, askTutor))
      toast.success(created.count === 1 ? 'Lesson scheduled' : `${created.count} lessons scheduled`)
      if (values.payment.paid && created.first_lesson_id) {
        // The lesson exists now. If the link cannot be made, the dialog says so and offers just that step again.
        setDone({ created, link: null, failure: null })
        await makeLink(created)
        setPending(false)
        return
      }
      // Nobody on it yet: show the link to share before leaving.
      if (oneOff && values.studentIds.length === 0 && created.first_lesson_id) {
        setDone({ created, link: null, failure: null, share: true })
        setPending(false)
        return
      }
      onCreated(created)
    } catch (error) {
      // Everything chosen stays; nothing was saved.
      setFailure(error instanceof ApiRequestError && error.code && SPECIFIC_FAILURES.includes(error.code) ? error.message : SCHEDULE_FAILED)
      setPending(false)
    }
  }

  async function makeLink(created: { first_lesson_id: string | null; count: number }) {
    if (!created.first_lesson_id) return
    setRetrying(true)
    try {
      // With one student whose email is known, "Send by email" afterwards is one tap.
      const link = await createLink(toLinkInput({ ...values.payment, clientEmail: (values.studentIds.length === 1 ? roster.find((student) => student.id === values.studentIds[0])?.email : '') ?? '', emailLink: false }, { lessonId: created.first_lesson_id as string }, values.topic.trim()))
      setDone({ created, link, failure: null })
    } catch (error) {
      setDone({ created, link: null, failure: error instanceof Error ? `The lesson is scheduled, but ${error.message.charAt(0).toLowerCase()}${error.message.slice(1)}` : "The lesson is scheduled, but we couldn't make the payment link." })
    } finally {
      setRetrying(false)
    }
  }

  const tutor = oneOff ? tutorChoices.find((item) => item.id === oneOffTutorId) : (course?.tutors ?? []).find((item) => item.id === values.tutorId)
  const count = clash.kind === 'ready' ? clash.occurrences : values.repeat === 'none' ? 1 : null
  const paidFlow = values.payment.paid
  const finalLabel = paidFlow ? 'Create and get link' : oneOff ? 'Create lesson' : count && count > 1 ? `Schedule ${count} lessons` : 'Schedule lesson'
  const skipping = stepName === 'Students' && oneOff && values.studentIds.length === 0
  const stepOf = (part: 'lesson' | 'price' | 'students') => steps.indexOf((part === 'lesson' ? 'Lesson' : part === 'price' ? 'Free or paid' : 'Students') as never)

  const courseProps = {
    values, errors, courses: data.courses, coursesState: data.coursesState, locked: locked && Boolean(course),
    onUnlock: () => setLocked(false), onCourse: pickCourse, onChange: change, askTutor, canCreateCourse, onRetry: onRetryCourses,
  }

  if (leaving) return null
  return (
    <>
      <ModalDialog
        open
        onClose={leave}
        busy={pending}
        size="sm"
        title={bookingLink ? 'Booking link created' : done ? 'Lesson created' : step === lastStep ? 'Review' : stepName === 'Lesson' ? 'New lesson' : stepName}
        subtitle={done || bookingLink ? undefined : booking ? "Share one link and they choose a time. They don't need an account." : SUBTITLES[stepName]}
        onRequestClose={() => {
          if (bookingLink) return true
          if (done) { onCreated(done.created); return true }
          if (!wizardIsDirty(values, start, step)) return true
          setConfirmDiscard(true)
          return false
        }}
        headerExtra={done || booking ? undefined : <WizardProgress steps={[...steps]} current={step} label="New lesson progress" />}
        footer={bookingLink ? undefined : booking ? (
          <Button type="submit" form="new-lesson-booking" className="w-full" icon={false} pending={pending} pendingLabel="Creating…">Create link</Button>
        ) : done || (!oneOff && data.coursesState === 'ready' && data.courses.length === 0) ? undefined : (
          <WizardNav
            current={step}
            onBack={() => go(step - 1, 'back')}
            onContinue={continueFrom}
            continueLabel={step === lastStep ? finalLabel : skipping ? 'Skip' : 'Continue'}
            pending={pending}
            continueDisabledReason={step === lastStep && !online ? SCHEDULE_OFFLINE : stepName === 'Free or paid' && values.payment.paid && payout.state !== 'ready' ? (payout.state === 'loading' ? 'Checking your bank account…' : payout.state === 'error' ? "We couldn't check your bank account." : 'Add your bank account to continue.') : undefined}
          />
        )}
      >
        {bookingLink ? (
          <BookingLinkReady url={bookingLink.url} title={bookingLink.title} onDone={leave} />
        ) : done?.share ? (
          <LessonLinkReady
            lessonId={done.created.first_lesson_id as string}
            title={values.topic.trim()}
            now={startsNow(values)}
            load={openLink}
            onDone={() => onCreated(done.created)}
          />
        ) : done ? (
          <div className="space-y-4">
          <TourHint show={firstLesson && Boolean(done.link)}>
            Send this link so they can pay for the lesson.
          </TourHint>
          <PaymentLinkSuccess
            heading={done.link || done.failure ? 'Lesson created' : 'Making the payment link…'}
            link={done.link}
            emailed={Boolean(done.link?.emailed)}
            failure={done.failure}
            retrying={retrying}
            onRetry={() => void makeLink(done.created)}
            viewHref={done.created.first_lesson_id ? `/dashboard/lessons/${done.created.first_lesson_id}` : undefined}
            onDone={() => onCreated(done.created)}
            shareMessage={`Pay for ${values.topic.trim()}:`}
          />
          </div>
        ) : (
        <WizardStep stepKey={step} direction={direction} title={<span className="sr-only">Step {step + 1} of {steps.length}: {stepName}</span>}>
          {stepName === 'Lesson' ? (
            <div className="space-y-5">
              {offerBooking ? <WhoPicksSwitch value={who} onChange={(next) => { pickedWho.current = true; setWho(next); setBookingFailure(null) }} /> : null}
              {booking ? (
                <div key="student" className="animate-dashboard-step-forward">
                  <BookingLinkForm
                    id="new-lesson-booking"
                    title={values.topic}
                    onTitleChange={(topic) => change({ topic })}
                    onCreate={(link) => void makeBookingLink(link)}
                    canCharge={canChargeBooking}
                    failure={bookingFailure}
                    payout={payout}
                    onAddPayout={onAddPayout}
                    onRetryPayout={onRetryPayout}
                    note={<BookingTimesNote hours={bookingHours} tutorName={bookingTutor && bookingTutor !== viewerId ? bookingTutors.find((tutor) => tutor.id === bookingTutor)?.name : undefined} />}
                    extra={bookingTutors.length > 0 ? (
                      <Field label="Who teaches?">
                        <select value={bookingTutor} onChange={(event) => { setPickedTutor(event.target.value); setBookingFailure(null) }} className={fieldControlClassName}>
                          <option value="">Choose a tutor</option>
                          {bookingTutors.map((tutor) => <option key={tutor.id} value={tutor.id}>{tutor.id === viewerId ? `${tutor.name} (me)` : tutor.name}</option>)}
                        </select>
                      </Field>
                    ) : undefined}
                  />
                </div>
              ) : (
              <>
              {canOneOff && !lockedCourseId && !locked ? <LessonModeCards mode={values.mode} onMode={pickMode} /> : null}
              {oneOff ? null : <LessonCourseStep {...courseProps} part="course" />}
              {!oneOff && (data.coursesState !== 'ready' || data.courses.length === 0) ? null : (
                <LessonTimeStep
                  values={values}
                  errors={errors}
                  plan={data.plan && data.plan.course_id === values.courseId ? data.plan : null}
                  planState={data.plan && data.plan.course_id !== values.courseId ? 'loading' : data.planState}
                  studentOptions={course?.students ?? []}
                  onChange={change}
                  clash={clash}
                  viewerId={viewerId}
                  oneOff={oneOff}
                />
              )}
              </>
              )}
            </div>
          ) : stepName === 'Students' && oneOff ? (
            <div className="space-y-5">
            <TourHint show={firstLesson}>
              {askTutor
                ? 'Pick the student and who teaches it. The lesson appears on that tutor’s dashboard.'
                : tour?.data.hasStudentsAnswer
                  ? 'Add one student for now, or skip. You can import the rest from Students later.'
                  : 'Add your student, or skip. A free lesson with nobody on it gets one link you can share.'}
            </TourHint>
            <LessonOneOffStep
              values={values}
              errors={errors}
              students={roster}
              studentsState={data.studentsState ?? 'ready'}
              onChange={change}
              onRetry={onRetryStudents}
              onCreateStudent={async (input) => {
                const id = await addStudent(input)
                setAdded((current) => [...current, { id, first_name: input.first_name, last_name: input.last_name, email: input.email || null }])
                onStudentAdded()
                return id
              }}
              askTutor={askTutor}
              tutors={tutorChoices}
              tutorId={oneOffTutorId}
              tutorsState={teamTutors ? teamTutorsState : 'ready'}
              onRetryTutors={onRetryTeamTutors}
              onAddMeAsTutor={onAddMeAsTutor}
              onAddTutor={onAddTutor}
            />
            </div>
          ) : stepName === 'Students' ? (
            <LessonCourseStep {...courseProps} part="people" />
          ) : stepName === 'Free or paid' ? (
            <div className="space-y-5">
            <TourHint show={firstLesson && canPrice}>Teaching for free? Carry on. Charging? Choose Paid, and you get a payment link to send.</TourHint>
            <PaymentFields
              values={values.payment}
              errors={paymentErrors}
              onChange={(patch) => { setValues((current) => ({ ...current, payment: { ...current.payment, ...patch } })); setPaymentErrors({}) }}
              payout={payout}
              onAddPayout={onAddPayout}
              onRetryPayout={onRetryPayout}
              noun="lesson"
              askClient={false}
            />
            </div>
          ) : (
            <LessonReviewStep
              values={values}
              course={course}
              tutorName={tutor ? lessonPersonName(tutor) : ''}
              askTutor={askTutor}
              failure={failure}
              onEdit={(part) => go(stepOf(part), 'back')}
              count={count}
              people={roster}
              // Only a free lesson with nobody on it yet is joined by the shared link.
              onRecord={oneOff && !values.payment.paid && values.studentIds.length === 0 && defaults.record_lessons !== false ? (record) => change({ record }) : undefined}
              priceText={canPrice ? priceSummary(values.payment) : undefined}
            />
          )}
        </WizardStep>
        )}
      </ModalDialog>
      <AlertDialog
        open={confirmDiscard}
        title="Discard this lesson?"
        description="What you chose will be lost."
        confirmLabel="Discard"
        cancelLabel="Keep editing"
        onCancel={() => setConfirmDiscard(false)}
        onConfirm={() => { setConfirmDiscard(false); leave() }}
      />
    </>
  )
}
