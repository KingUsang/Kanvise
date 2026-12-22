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
import { crossesMidnight, formatMoment, formatShortDay, instantFromWall, lessonRangeText, wallLocal, viewerZone } from '@/lib/lessons-format'
import { useOnline } from '@/lib/offline/use-online'
import { LessonTimeFields } from './lesson-time-fields'
import { durationOf, moveStart, WIZARD_MESSAGES } from './lesson-wizard-model'
import { ClashWarning, type ClashState } from './lesson-wizard-steps'
import { useClashCheck } from './use-clash-check'

const RESCHEDULE_FAILED = "We couldn't move the lesson. Nothing was changed. Try again."
const RESCHEDULE_OFFLINE = "You're offline. You can move this lesson when you're back online."
const CANCEL_FAILED = "We couldn't cancel the lesson. Nothing was changed. Try again."

/** "Was Mon 1 Dec, 10:00 to 11:00 AM", or "Was Mon 2 Mar 11:00 PM to Tue 3 Mar 1:00 AM" when it ran past midnight. */
export function wasText(lesson: Pick<LessonDetail, 'scheduled_at' | 'ends_at' | 'timezone'>) {
  const { scheduled_at: start, ends_at: end, timezone: zone } = lesson
  if (!crossesMidnight(start, end, zone)) return `Was ${formatShortDay(start, zone)}, ${lessonRangeText(start, end, zone)}.`
  return `Was ${formatMoment(start, zone)} to ${formatMoment(end, zone)}.`
}

/** The scope choice for a lesson in a series (LP-03, LP-04). */
function ScopeChoice({ value, onChange, following, name }: { value: 'this' | 'following'; onChange: (scope: 'this' | 'following') => void; following: number; name: string }) {
  return (
    <fieldset className="space-y-1">
      <legend className="text-sm font-medium text-dashboard-foreground">This lesson is part of a series</legend>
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
  /** A time to open on instead of the lesson's own, as wall strings in the lesson's zone (a lesson dropped on a new slot in the calendar). */
  initial?: { start: string; end: string }
  /** The zone the boxes are in: the browser's, or the zone the calendar is drawn in. */
  zone?: string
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

function RescheduleForm({ lesson, viewerId, initial, zone = viewerZone(), onClose, onMoved, reschedule = rescheduleLesson, checkClashes = checkLessonClashes, preview }: RescheduleDialogProps) {
  const online = useOnline() && !preview?.offline
  // The boxes are in the viewer's browser time, like every other time on screen.
  // The server moves a lesson by its own zone's wall time, so the start is converted on the way out.
  const [values, setValues] = useState(initial ?? { start: wallLocal(lesson.scheduled_at, zone), end: wallLocal(lesson.ends_at, zone) })
  const lessonStart = values.start ? wallLocal(instantFromWall(values.start, zone), lesson.timezone) : ''
  const [scope, setScope] = useState<'this' | 'following'>('this')
  const [error, setError] = useState<string | null>(null)
  const [failure, setFailure] = useState<string | null>(preview?.failure ? RESCHEDULE_FAILED : null)
  const [pending, setPending] = useState(false)

  const length = durationOf(values, zone)
  const checkable = !preview?.clash && online && Boolean(values.start) && Boolean(values.end) && length >= 15 && length <= 240 && Boolean(lesson.course)
  const checked = useClashCheck(
    checkable ? JSON.stringify([values, scope]) : null,
    () => checkClashes({
      course_id: lesson.course?.id as string,
      ...(lesson.tutor ? { tutor_id: lesson.tutor.id } : {}),
      student_ids: lesson.students.items.map((student) => student.id),
      // 'This and following' checks every later lesson the move changes, each at its own new start.
      reschedule: { lesson_id: lesson.id, scope },
      timezone: lesson.timezone,
      starts_at_local: lessonStart,
      duration_minutes: length,
    }),
  )
  const clash = preview?.clash ?? checked

  function validate() {
    if (!values.start) return WIZARD_MESSAGES.date
    if (!values.end) return WIZARD_MESSAGES.endMissing
    if (length <= 0) return WIZARD_MESSAGES.endBeforeStart
    if (length < 15 || length > 240) return WIZARD_MESSAGES.length
    if (values.start <= wallLocal(new Date(), zone)) return WIZARD_MESSAGES.past
    return null
  }

  async function submit() {
    const problem = validate()
    setError(problem)
    setFailure(null)
    if (problem) return
    setPending(true)
    try {
      const result = await reschedule(lesson.id, { starts_at_local: lessonStart, duration_minutes: length, scope })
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
        <LessonTimeFields
          start={values.start}
          end={values.end}
          zone={zone}
          error={error}
          autoFocus
          onStart={(start) => { setValues((current) => ({ ...current, ...moveStart(current, start, zone) })); setError(null) }}
          onEnd={(end) => { setValues((current) => ({ ...current, end })); setError(null) }}
        />
        <p className="text-dashboard-small text-dashboard-muted">{wasText(lesson)}</p>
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
  // A lesson that was never started is closed off, not called off: nobody is told and there is no Undo.
  const notHeld = lesson.status === 'not_held'
  return (
    <ModalDialog
      open
      onClose={onClose}
      busy={pending}
      size="sm"
      title={notHeld ? 'Mark as cancelled?' : 'Cancel this lesson?'}
      subtitle={`${lesson.title}, ${formatMoment(lesson.scheduled_at, viewerZone())}`}
      footer={<><Button variant="outline" onClick={onClose} disabled={pending}>Keep lesson</Button><OnlineOnlyButton offlineReason={`You're offline. You can ${notHeld ? 'mark this lesson as cancelled' : 'cancel this lesson'} when you're back online.`} variant="danger" pending={pending} onClick={() => void submit()}>{notHeld ? 'Mark as cancelled' : 'Cancel lesson'}</OnlineOnlyButton></>}
    >
      <div className="space-y-4">
        {failure ? <Alert role="alert">{failure}</Alert> : null}
        <p className="text-dashboard-foreground">
          {notHeld
            ? "This lesson didn't take place. It will show as Cancelled in your lists. This can't be undone."
            : students === 0
            ? 'This lesson has no students to tell.'
            : `${students === 1 ? 'Your student gets' : 'Your students get'} a cancellation notice a few minutes after you cancel, so you can still undo.`}
        </p>
        {!notHeld && lesson.series && lesson.series.following > 0 ? <ScopeChoice value={scope} onChange={setScope} following={lesson.series.following} name="cancel-scope" /> : null}
        {notHeld ? null : (
          <Field label="Message to students (optional)">
            <textarea className={`${fieldControlClassName} min-h-24`} rows={3} maxLength={500} value={reason} onChange={(event) => setReason(event.target.value)} />
          </Field>
        )}
      </div>
    </ModalDialog>
  )
}

/** Where a time reads in the toast after a move: "Lesson moved to Tue 2 Dec, 10:00 AM." */
export function movedToastText(lesson: Pick<LessonDetail, 'scheduled_at' | 'timezone'> | null, scope: 'this' | 'following', skipped = 0) {
  if (!lesson || scope === 'following') return `Lessons moved.${skippedText(skipped)}`
  return `Lesson moved to ${formatMoment(lesson.scheduled_at, viewerZone())}.`
}

/** Said after "this and following" when a tutor's later lessons that belong to another tutor were left alone. */
export function skippedText(skipped: number) {
  if (skipped <= 0) return ''
  return ` ${skipped} later ${skipped === 1 ? 'lesson belongs' : 'lessons belong'} to another tutor and ${skipped === 1 ? 'was' : 'were'} left as ${skipped === 1 ? 'it is' : 'they are'}.`
}
