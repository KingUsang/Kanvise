'use client'

import { useEffect, useState } from 'react'
import { AlertDialog, ModalDialog } from '@/components/ui/dialog'
import { WizardNav, WizardProgress, WizardStep } from '@/components/ui/wizard'
import { ApiRequestError } from '@/lib/api-request'
import { checkLessonClashes, lessonPersonName, scheduleLessons, SCHEDULE_FAILED, type ClashInput, type LessonClash, type LessonOptionCourse, type LessonPlanOptions, type NewLessonInput } from '@/lib/lessons-api'
import { weekdayOf } from '@/lib/lessons-format'
import { useOnline } from '@/lib/offline/use-online'
import { toast } from '@/lib/toast'
import {
  courseDefaults, dayOf, durationOf, emptyWizardValues, prefillValues, toClashInput, toNewLessonInput, validateCourseStep, validateTimeStep, WIZARD_STEPS, wizardIsDirty,
  type WizardErrors, type WizardPrefill, type WizardValues,
} from './lesson-wizard-model'
import { LessonCourseStep, LessonReviewStep, LessonTimeStep, type ClashState } from './lesson-wizard-steps'
import { useClashCheck } from './use-clash-check'

const SCHEDULE_OFFLINE = "You're offline. You can schedule this lesson when you're back online."

/** Server answers that explain themselves and are safe to show; everything else gets the one fixed line (LW-3). */
const SPECIFIC_FAILURES = ['NOT_IN_FUTURE', 'TOO_MANY_LESSONS', 'COURSE_NOT_AVAILABLE', 'COURSE_ARCHIVED', 'SAMPLE_COURSE', 'STUDENT_NOT_ON_COURSE', 'TUTOR_NOT_ON_COURSE', 'TUTOR_TIME_CONFLICT']

const SUBTITLES = ["Pick a course and who's attending.", "What's this lesson about, and when is it?", 'Check the details before scheduling.']

export type LessonWizardData = {
  coursesState: 'loading' | 'error' | 'ready'
  courses: LessonOptionCourse[]
  defaults: { timezone: string; duration_minutes: number; tutor_id: string; independent: boolean } | null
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
  checkClashes?: (input: ClashInput) => Promise<{ occurrences: number; clashes: LessonClash[] }>
  /** Design preview only: open on this step with these values and states. */
  preview?: { step?: 0 | 1 | 2; values?: Partial<WizardValues>; errors?: WizardErrors; failure?: boolean; offline?: boolean; discard?: boolean; clash?: ClashState }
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
  onClose, onCreated, data, viewerId, askTutor, canCreateCourse, lockedCourseId, slot, prefill, onCourseChange, onRetryCourses,
  create = async (input) => scheduleLessons(input), checkClashes = checkLessonClashes, preview,
}: NewLessonWizardProps) {
  const online = useOnline() && !preview?.offline
  const defaults = data.defaults ?? { timezone: 'UTC', duration_minutes: 60, tutor_id: viewerId, independent: false }
  const [start] = useState<WizardValues>(() => {
    const opening = emptyWizardValues({ zone: defaults.timezone, minutes: defaults.duration_minutes, courseId: lockedCourseId, tutorId: defaults.tutor_id, date: slot?.date, start: slot?.start })
    return prefill ? { ...opening, ...prefillValues(prefill) } : opening
  })
  const [values, setValues] = useState<WizardValues>(() => ({ ...start, ...preview?.values }))
  const [step, setStep] = useState<0 | 1 | 2>(preview?.step ?? (prefill ? 1 : 0))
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

  const course = data.courses.find((item) => item.id === values.courseId)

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

  function pickCourse(courseId: string) {
    const picked = data.courses.find((item) => item.id === courseId)
    setValues((current) => ({ ...current, courseId, planTopicId: null, planTopicTitle: null, ...courseDefaults(picked, current.tutorId, defaults.tutor_id) }))
    setErrors({})
    if (courseId) onCourseChange(courseId)
  }

  // The clash check (LW-2): runs a moment after the time, the people or the repeat change, and never blocks.
  const checkable = step >= 1 && !preview?.clash && online && Boolean(values.courseId) && values.studentIds.length > 0 && Boolean(values.start) && Boolean(values.end) && durationOf(values, values.timezone) >= 15 && durationOf(values, values.timezone) <= 240
    && (values.repeat === 'none' || (values.weekdays.length > 0 && (values.endsMode === 'after' ? values.after >= 1 && values.after <= 52 : Boolean(values.until) && values.until >= dayOf(values.start))))
  const checked = useClashCheck(
    checkable ? JSON.stringify([values.courseId, values.tutorId, values.studentIds, values.timezone, values.start, values.end, values.repeat, values.weekdays, values.everyWeeks, values.endsMode, values.after, values.until]) : null,
    () => checkClashes(toClashInput(values, askTutor ? values.tutorId : '')),
  )
  const clash = preview?.clash ?? checked

  function go(next: 0 | 1 | 2, travel: 'forward' | 'back') {
    setDirection(travel)
    setStep(next)
  }

  function continueFrom() {
    if (step === 0) {
      const found = validateCourseStep(values, askTutor)
      setErrors(found)
      if (Object.keys(found).length === 0) go(1, 'forward')
      return
    }
    if (step === 1) {
      const found = validateTimeStep(values)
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
      const created = await create(toNewLessonInput(values, askTutor))
      toast.success(created.count === 1 ? 'Lesson scheduled' : `${created.count} lessons scheduled`)
      onCreated(created)
    } catch (error) {
      // Everything chosen stays; nothing was saved.
      setFailure(error instanceof ApiRequestError && error.code && SPECIFIC_FAILURES.includes(error.code) ? error.message : SCHEDULE_FAILED)
      setPending(false)
    }
  }

  const tutor = course?.tutors.find((item) => item.id === values.tutorId)
  const count = clash.kind === 'ready' ? clash.occurrences : values.repeat === 'none' ? 1 : null
  const finalLabel = count && count > 1 ? `Schedule ${count} lessons` : 'Schedule lesson'

  if (leaving) return null
  return (
    <>
      <ModalDialog
        open
        onClose={leave}
        busy={pending}
        size="sm"
        title={WIZARD_STEPS[step]}
        subtitle={SUBTITLES[step]}
        onRequestClose={() => {
          if (!wizardIsDirty(values, start, step)) return true
          setConfirmDiscard(true)
          return false
        }}
        headerExtra={<WizardProgress steps={[...WIZARD_STEPS]} current={step} label="New lesson progress" />}
        footer={data.coursesState === 'ready' && data.courses.length === 0 ? undefined : (
          <WizardNav
            current={step}
            onBack={() => go((step - 1) as 0 | 1, 'back')}
            onContinue={continueFrom}
            continueLabel={step === 2 ? finalLabel : 'Continue'}
            pending={pending}
            continueDisabledReason={step === 2 && !online ? SCHEDULE_OFFLINE : undefined}
          />
        )}
      >
        <WizardStep stepKey={step} direction={direction} title={<span className="sr-only">Step {step + 1} of 3: {WIZARD_STEPS[step]}</span>}>
          {step === 0 ? (
            <LessonCourseStep
              values={values}
              errors={errors}
              courses={data.courses}
              coursesState={data.coursesState}
              locked={locked && Boolean(course)}
              onUnlock={() => setLocked(false)}
              onCourse={pickCourse}
              onChange={change}
              askTutor={askTutor}
              canCreateCourse={canCreateCourse}
              onRetry={onRetryCourses}
            />
          ) : step === 1 ? (
            <LessonTimeStep
              values={values}
              errors={errors}
              plan={data.plan && data.plan.course_id === values.courseId ? data.plan : null}
              planState={data.plan && data.plan.course_id !== values.courseId ? 'loading' : data.planState}
              studentOptions={course?.students ?? []}
              onChange={change}
              clash={clash}
              viewerId={viewerId}
            />
          ) : (
            <LessonReviewStep
              values={values}
              course={course}
              tutorName={tutor ? lessonPersonName(tutor) : ''}
              askTutor={askTutor}
              failure={failure}
              onEdit={(target) => go(target, 'back')}
              count={count}
            />
          )}
        </WizardStep>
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
