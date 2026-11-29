'use client'

import { useState } from 'react'
import { Alert } from '@/components/ui/alert'
import { Button } from '@/components/ui/button'
import { ModalDialog } from '@/components/ui/dialog'
import { Field, fieldControlClassName } from '@/components/ui/field'
import { OnlineOnlyButton } from '@/components/ui/online-only-button'
import { ApiRequestError } from '@/lib/api-request'
import {
  cancelLesson, checkLessonClashes, rescheduleLesson,
  type ClashInput, type LessonClash, type LessonDetail,
} from '@/lib/lessons-api'
import { durationLabel, formatMoment, lessonRangeText, minutesOf, timeFromMinutes, wallLocal, wallParts } from '@/lib/lessons-format'
import { useOnline } from '@/lib/offline/use-online'
import { durationOf, WIZARD_MESSAGES } from './lesson-wizard-model'
import { ClashWarning, type ClashState } from './lesson-wizard-steps'
import { useClashCheck } from './use-clash-check'

const RESCHEDULE_FAILED = "We couldn't move the lesson. Nothing was changed. Try again."
const RESCHEDULE_OFFLINE = "You're offline. You can move this lesson when you're back online."
const CANCEL_FAILED = "We couldn't cancel the lesson. Nothing was changed. Try again."

/** The scope choice for a lesson in a series (LP-03, LP-04). */
function ScopeChoice({ value, onChange, following, name }: { value: 'this' | 'following'; onChange: (scope: 'this' | 'following') => void; following: number; name: string }) {
  return (
    <fieldset className="space-y-1">
      <legend className="text-sm font-semibold text-dashboard-foreground">This lesson is part of a series</legend>
      <label className="flex min-h-11 items-center gap-3">
        <input type="radio" name={name} className="size-5 shrink-0 accent-[var(--dashboard-primary)]" checked={value === 'this'} onChange={() => onChange('this')} />
        This lesson only
      </label>
      <label className="flex min-h-11 items-center gap-3">
        <input type="radio" name={name} className="size-5 shrink-0 accent-[var(--dashboard-primary)]" checked={value === 'following'} onChange={() => onChange('following')} />
        <span>This and following lessons{following > 0 ? <span className="text-dashboard-muted"> ({following} more)</span> : null}</span>
      </label>
    </fieldset>
  )
}

export type RescheduleDialogProps = {
  open: boolean
  lesson: LessonDetail
  /** The signed-in person, for "You already have…". */
  viewerId: string
  onClose: () => void
  /** Called after the lesson moved, with the changed lesson. */
  onMoved: (lesson: LessonDetail | null, scope: 'this' | 'following', skipped: number) => void
  reschedule?: typeof rescheduleLesson
  checkClashes?: (input: ClashInput) => Promise<{ occurrences: number; clashes: LessonClash[] }>
  preview?: { clash?: ClashState; failure?: boolean; offline?: boolean }
}

/** Reschedule lesson (LP-03): a small dialog on desktop, a sheet on phones. */
export function RescheduleDialog(props: RescheduleDialogProps) {
  return props.open ? <RescheduleForm {...props} /> : null
}

function RescheduleForm({ lesson, viewerId, onClose, onMoved, reschedule = rescheduleLesson, checkClashes = checkLessonClashes, preview }: RescheduleDialogProps) {
  const online = useOnline() && !preview?.offline
  const zone = lesson.timezone
  const was = wallParts(lesson.scheduled_at, zone)
  const wasEnd = wallParts(lesson.ends_at, zone)
  const [values, setValues] = useState({ date: was.date, start: was.time, end: wasEnd.time })
  const [scope, setScope] = useState<'this' | 'following'>('this')
  const [error, setError] = useState<string | null>(null)
  const [failure, setFailure] = useState<string | null>(preview?.failure ? RESCHEDULE_FAILED : null)
  const [pending, setPending] = useState(false)

  const length = durationOf(values)
  const checkable = !preview?.clash && online && Boolean(values.date) && length >= 15 && length <= 240 && Boolean(lesson.course)
  const checked = useClashCheck(
    checkable ? JSON.stringify(values) : null,
    () => checkClashes({
      course_id: lesson.course?.id as string,
      ...(lesson.tutor ? { tutor_id: lesson.tutor.id } : {}),
      student_ids: lesson.students.items.map((student) => student.id),
      exclude_lesson_id: lesson.id,
      timezone: zone,
      starts_at_local: `${values.date}T${values.start}`,
      duration_minutes: length,
    }),
  )
  const clash = preview?.clash ?? checked

  function validate() {
    if (!values.date) return WIZARD_MESSAGES.date
    if (length <= 0) return WIZARD_MESSAGES.endBeforeStart
    if (length < 15 || length > 240) return WIZARD_MESSAGES.length
    if (`${values.date}T${values.start}` <= wallLocal(new Date(), zone)) return WIZARD_MESSAGES.past
    return null
  }

  async function submit() {
    const problem = validate()
    setError(problem)
    setFailure(null)
    if (problem) return
    setPending(true)
    try {
      const result = await reschedule(lesson.id, { starts_at_local: `${values.date}T${values.start}`, duration_minutes: length, scope })
      onMoved(result.lesson, scope, result.skipped ?? 0)
      onClose()
    } catch (caught) {
      setFailure(caught instanceof ApiRequestError && caught.status >= 400 && caught.status < 500 ? caught.message : RESCHEDULE_FAILED)
    } finally {
      setPending(false)
    }
  }

  return (
    <ModalDialog
      open
      onClose={onClose}
      busy={pending}
      size="sm"
      title="Reschedule lesson"
      subtitle={lesson.title}
      footer={<><Button variant="outline" onClick={onClose} disabled={pending}>Keep as it is</Button>{preview?.offline
        ? <Button variant="primary" disabledReason={RESCHEDULE_OFFLINE}>Reschedule</Button>
        : <OnlineOnlyButton offlineReason={RESCHEDULE_OFFLINE} variant="primary" pending={pending} onClick={() => void submit()}>Reschedule</OnlineOnlyButton>}</>}
    >
      <form onSubmit={(event) => { event.preventDefault(); void submit() }} noValidate className="space-y-4">
        {failure ? <Alert role="alert">{failure}</Alert> : null}
        <div className="grid grid-cols-1 gap-3 min-[420px]:grid-cols-3">
          <Field label="Date">
            <input type="date" className={fieldControlClassName} value={values.date} data-autofocus="" onChange={(event) => { setValues((current) => ({ ...current, date: event.target.value })); setError(null) }} />
          </Field>
          <Field label="Starts">
            <input type="time" step={300} className={fieldControlClassName} value={values.start} onChange={(event) => { setValues((current) => ({ ...current, start: event.target.value, end: timeFromMinutes(minutesOf(event.target.value) + Math.max(durationOf(current), 15)) })); setError(null) }} />
          </Field>
          <Field label="Ends">
            <input type="time" step={300} className={fieldControlClassName} value={values.end} onChange={(event) => { setValues((current) => ({ ...current, end: event.target.value })); setError(null) }} />
          </Field>
        </div>
        {error ? <p role="alert" className="text-dashboard-small text-dashboard-danger">{error}</p> : length > 0 ? <p className="text-dashboard-small text-dashboard-muted">{durationLabel(length)}</p> : null}
        <p className="text-dashboard-small text-dashboard-muted">Was {formatMoment(lesson.scheduled_at, zone)}, {lessonRangeText(lesson.scheduled_at, lesson.ends_at, zone)}.</p>
        {lesson.series && lesson.series.following > 0 ? <ScopeChoice value={scope} onChange={setScope} following={lesson.series.following} name="reschedule-scope" /> : null}
        <ClashWarning state={clash} zone={zone} viewerId={viewerId} />
        <p className="text-dashboard-small text-dashboard-muted">Students see the new time on their Lessons page. Kanvise doesn&apos;t email them the new time yet, so tell them yourself.</p>
        <button type="submit" className="sr-only" tabIndex={-1} aria-hidden="true">Reschedule</button>
      </form>
    </ModalDialog>
  )
}

export type CancelDialogProps = {
  open: boolean
  lesson: LessonDetail
  onClose: () => void
  /** Called after the lesson is cancelled, with the ids that changed. */
  onCancelled: (result: { lesson_ids: string[]; skipped?: number }, scope: 'this' | 'following') => void
  cancel?: typeof cancelLesson
  preview?: { failure?: boolean; offline?: boolean }
}

/** Cancel this lesson? (LP-04). Students get a notice five minutes later, so Undo can stop it. */
export function CancelLessonDialog(props: CancelDialogProps) {
  return props.open ? <CancelForm {...props} /> : null
}

function CancelForm({ lesson, onClose, onCancelled, cancel = cancelLesson, preview }: CancelDialogProps) {
  const [scope, setScope] = useState<'this' | 'following'>('this')
  const [reason, setReason] = useState('')
  const [failure, setFailure] = useState<string | null>(preview?.failure ? CANCEL_FAILED : null)
  const [pending, setPending] = useState(false)

  async function submit() {
    setPending(true)
    setFailure(null)
    try {
      const result = await cancel(lesson.id, { scope, reason: reason.trim() || null })
      onCancelled(result, scope)
      onClose()
    } catch (caught) {
      setFailure(caught instanceof ApiRequestError && caught.status >= 400 && caught.status < 500 ? caught.message : CANCEL_FAILED)
      setPending(false)
    }
  }

  const students = lesson.students.count
  return (
    <ModalDialog
      open
      onClose={onClose}
      busy={pending}
      size="sm"
      title="Cancel this lesson?"
      subtitle={`${lesson.title}, ${formatMoment(lesson.scheduled_at, lesson.timezone)}`}
      footer={<><Button variant="outline" onClick={onClose} disabled={pending}>Keep lesson</Button><OnlineOnlyButton offlineReason="You're offline. You can cancel this lesson when you're back online." variant="danger" pending={pending} onClick={() => void submit()}>Cancel lesson</OnlineOnlyButton></>}
    >
      <div className="space-y-4">
        {failure ? <Alert role="alert">{failure}</Alert> : null}
        <p className="text-dashboard-foreground">
          {students === 0
            ? 'This lesson has no students to tell.'
            : `${students === 1 ? 'Your student gets' : 'Your students get'} a cancellation notice a few minutes after you cancel, so you can still undo.`}
        </p>
        {lesson.series && lesson.series.following > 0 ? <ScopeChoice value={scope} onChange={setScope} following={lesson.series.following} name="cancel-scope" /> : null}
        <Field label="Message to students (optional)">
          <textarea className={`${fieldControlClassName} min-h-24`} rows={3} maxLength={500} value={reason} onChange={(event) => setReason(event.target.value)} />
        </Field>
      </div>
    </ModalDialog>
  )
}

/** Where a time reads in the toast after a move: "Lesson moved to Tue 2 Dec, 10:00 AM." */
export function movedToastText(lesson: Pick<LessonDetail, 'scheduled_at' | 'timezone'> | null, scope: 'this' | 'following', skipped = 0) {
  if (!lesson || scope === 'following') return `Lessons moved.${skippedText(skipped)}`
  return `Lesson moved to ${formatMoment(lesson.scheduled_at, lesson.timezone)}.`
}

/** Said after "this and following" when a tutor's later lessons that belong to another tutor were left alone. */
export function skippedText(skipped: number) {
  if (skipped <= 0) return ''
  return ` ${skipped} later ${skipped === 1 ? 'lesson belongs' : 'lessons belong'} to another tutor and ${skipped === 1 ? 'was' : 'were'} left as ${skipped === 1 ? 'it is' : 'they are'}.`
}
