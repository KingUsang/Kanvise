'use client'

import Link from 'next/link'
import { useEffect, useState } from 'react'
import { CalendarDays, Layers, Link2, Plus, Search, Unlink, Zap } from 'lucide-react'
import { Alert } from '@/components/ui/alert'
import { Toggle } from '../settings/setting-controls'
import { Button } from '@/components/ui/button'
import { Field, fieldControlClassName } from '@/components/ui/field'
import { Skeleton, SkeletonGroup } from '@/components/ui/skeleton'
import { useQuery } from '@tanstack/react-query'
import { useActiveAccountId } from '@/lib/account-preference'
import { availabilityKeys, calendlyKeys, fetchAvailability, fetchCalendlyStatus } from '@/lib/payments-api'
import {
  lessonPersonName, type LessonClash, type LessonOptionCourse, type LessonPlanOptions,
} from '@/lib/lessons-api'
import { DAY_LABELS, dayName, durationLabel, endsDayNote, formatClock, formatDay, instantFromWall, lessonRangeText, repeatText, wallAfter } from '@/lib/lessons-format'
import { LessonTimeFields } from './lesson-time-fields'
import {
  clockChangeNotices, dayOf, durationOf, moveStart, studentTimeRows, nextTopicsLine, repeatOf, selectedLabel, TITLE_MAX, MAX_SERIES, tickableStudents, NOW_LENGTHS, startsNow,
  type RepeatKind, type WizardErrors, type WizardValues,
} from './lesson-wizard-model'

const SEARCH_THRESHOLD = 8

const rowClass = 'flex min-h-11 cursor-pointer items-center gap-3 rounded-dashboard-control px-2 py-1.5 hover:bg-dashboard-surface-subtle has-[:focus-visible]:outline-2 has-[:focus-visible]:outline-dashboard-focus'

/** The course of a course lesson (part "course"), then its students and, for admins, the tutor (part "people"). */
export function LessonCourseStep(props: {
  part: 'course' | 'people'
  values: WizardValues
  errors: WizardErrors
  courses: LessonOptionCourse[]
  coursesState: 'loading' | 'error' | 'ready'
  locked: boolean
  onUnlock: () => void
  onCourse: (courseId: string) => void
  onChange: (patch: Partial<WizardValues>) => void
  askTutor: boolean
  canCreateCourse: boolean
  onRetry: () => void
}) {
  const { part, values, errors, courses, coursesState, locked, onUnlock, onCourse, onChange, askTutor, canCreateCourse, onRetry } = props
  const [term, setTerm] = useState('')
  const course = courses.find((item) => item.id === values.courseId)

  if (coursesState === 'loading') {
    return (
      <SkeletonGroup label="Loading your courses" className="space-y-3">
        <Skeleton className="h-11 w-full" />
        <Skeleton className="h-32 w-full" />
      </SkeletonGroup>
    )
  }
  if (coursesState === 'error') {
    return (
      <div className="space-y-3">
        <Alert>We couldn&apos;t load your courses.</Alert>
        <Button variant="outline" onClick={onRetry}>Try again</Button>
      </div>
    )
  }
  if (courses.length === 0) {
    return (
      <div className="space-y-3 py-4 text-center">
        <p className="font-medium text-dashboard-foreground">You need a course first.</p>
        {canCreateCourse ? (
          <>
            <p className="text-dashboard-small text-dashboard-muted">Lessons belong to a course. Create one, then come back to schedule.</p>
            <Link href="/dashboard/courses?new=1" className="inline-flex min-h-11 items-center justify-center rounded-dashboard-control bg-dashboard-primary px-4 font-medium text-on-primary">Create a course</Link>
          </>
        ) : (
          <p className="text-dashboard-small text-dashboard-muted">Ask your admin to add you to a course.</p>
        )}
      </div>
    )
  }

  const everyone = course?.students ?? []
  const people = tickableStudents(course)
  const shown = term.trim() ? everyone.filter((student) => lessonPersonName(student).toLowerCase().includes(term.trim().toLowerCase())) : everyone
  const toggle = (id: string) => onChange({ studentIds: values.studentIds.includes(id) ? values.studentIds.filter((item) => item !== id) : [...values.studentIds, id] })

  return (
    <div className="space-y-5">
      {part !== 'course' ? null : locked && course ? (
        <div>
          <p className="text-sm font-medium text-dashboard-foreground">Course</p>
          <div className="flex min-h-11 items-center gap-3">
            
            <span className="min-w-0 flex-1 truncate font-medium text-dashboard-foreground">{course.name}</span>
            <button type="button" onClick={onUnlock} className="inline-flex min-h-11 items-center px-2 text-dashboard-small font-medium text-dashboard-primary hover:underline">Change</button>
          </div>
        </div>
      ) : (
        <div className="flex items-end gap-3">
          
          <div className="min-w-0 flex-1">
            <Field label="Course" error={errors.course}>
              <select className={fieldControlClassName} value={values.courseId} onChange={(event) => onCourse(event.target.value)} data-autofocus="">
                <option value="">Choose a course</option>
                {courses.map((item) => <option key={item.id} value={item.id}>{item.name}</option>)}
              </select>
            </Field>
          </div>
        </div>
      )}

      {part === 'people' && course ? (
        <fieldset aria-describedby={errors.students ? 'lesson-students-error' : undefined}>
          <legend className="flex w-full items-center justify-between gap-2 text-sm font-medium text-dashboard-foreground">
            <span>Students</span>
            <span className="flex items-center gap-1 text-dashboard-secondary font-normal text-dashboard-muted">
              <span aria-live="polite">{selectedLabel(values.studentIds.length, people.length)}</span>
              {values.studentIds.length > 0 ? <button type="button" onClick={() => onChange({ studentIds: [] })} className="inline-flex min-h-11 items-center px-2 font-medium text-dashboard-primary hover:underline">Clear</button> : null}
            </span>
          </legend>
          {everyone.length === 0 ? (
            <p className="mt-2 text-dashboard-muted">No students on this course yet. Add students on the course page, then come back.</p>
          ) : (
            <>
              {everyone.length > SEARCH_THRESHOLD ? (
                <div className="relative mt-2">
                  <Search aria-hidden="true" className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-dashboard-muted" />
                  <input type="search" aria-label="Search students" placeholder="Search students…" value={term} onChange={(event) => setTerm(event.target.value)} className={`${fieldControlClassName} pl-9`} />
                </div>
              ) : null}
              <ul className="mt-2 max-h-64 overflow-y-auto">
                {shown.map((student) => {
                  const pending = student.state !== 'enrolled'
                  return (
                    <li key={student.id}>
                      <label className={`${rowClass} ${pending ? 'cursor-not-allowed opacity-70' : ''}`}>
                        <input
                          type="checkbox"
                          className="size-5 shrink-0 accent-[var(--dashboard-primary)]"
                          checked={values.studentIds.includes(student.id)}
                          disabled={pending}
                          onChange={() => toggle(student.id)}
                        />
                        <span className="min-w-0 flex-1">
                          <span className="block truncate font-medium text-dashboard-foreground">{lessonPersonName(student)}</span>
                          {pending ? <span className="block text-dashboard-secondary text-dashboard-muted">Invite not accepted. They can join a lesson once they accept.</span> : null}
                        </span>
                      </label>
                    </li>
                  )
                })}
                {shown.length === 0 ? <li className="px-2 py-3 text-dashboard-muted">No students match.</li> : null}
              </ul>
            </>
          )}
          {errors.students ? <p id="lesson-students-error" role="alert" className="mt-1 text-dashboard-small text-dashboard-danger">{errors.students}</p> : null}
        </fieldset>
      ) : null}

      {part === 'people' && course && askTutor ? (
        course.tutors.length === 0 ? (
          <p className="text-dashboard-muted">No tutor on this course yet. Add one on the course page.</p>
        ) : (
          <Field label="Tutor" error={errors.tutor}>
            <select className={fieldControlClassName} value={values.tutorId} onChange={(event) => onChange({ tutorId: event.target.value })}>
              {course.tutors.map((tutor) => <option key={tutor.id} value={tutor.id}>{lessonPersonName(tutor)}</option>)}
            </select>
          </Field>
        )
      ) : null}
    </div>
  )
}

export type ClashState =
  | { kind: 'idle' }
  | { kind: 'checking' }
  | { kind: 'error' }
  | { kind: 'ready'; clashes: LessonClash[]; occurrences: number }

/** "You already have Algebra 1 from 10:00 to 11:00 AM." One line per clash (05 LW-2). */
export function clashLine(clash: LessonClash, zone: string, viewerId: string) {
  const range = lessonRangeText(clash.scheduled_at, clash.ends_at, zone)
  const day = formatDay(clash.scheduled_at, zone)
  const what = clash.title ? `${clash.title}${clash.course_name && clash.course_name !== clash.title ? ` (${clash.course_name})` : ''}` : 'a lesson'
  if (clash.kind === 'student') return `${clash.student ? lessonPersonName(clash.student) : 'A student'} already has ${clash.title ? what : 'a lesson'} on ${day}, ${range}.`
  const own = !clash.tutor || clash.tutor.id === viewerId
  if (own) return `You already have ${what} on ${day}, ${range}.`
  return `${lessonPersonName(clash.tutor as { first_name: string; last_name: string })} already has ${what} on ${day}, ${range}.`
}

export function ClashWarning({ state, zone, viewerId }: { state: ClashState; zone: string; viewerId: string }) {
  if (state.kind === 'checking') return <p className="text-dashboard-small text-dashboard-muted" role="status">Checking for clashes…</p>
  if (state.kind === 'error') return <p className="text-dashboard-small text-dashboard-muted">We couldn&apos;t check for clashes. You can still schedule the lesson.</p>
  if (state.kind !== 'ready' || state.clashes.length === 0) return null
  const shown = state.clashes.slice(0, 3)
  return (
    <Alert tone="warning" role="status">
      <ul className="space-y-1">
        {shown.map((clash, index) => <li key={`${clash.kind}-${clash.scheduled_at}-${index}`}>{clashLine(clash, zone, viewerId)}</li>)}
      </ul>
      {state.clashes.length > shown.length ? <p className="mt-1">and {state.clashes.length - shown.length} more.</p> : null}
      <p className="mt-1">You can still schedule this lesson. <Link href="/dashboard/schedule" className="font-medium underline underline-offset-2">See calendar</Link></p>
    </Alert>
  )
}

function WhenChoice({ now, onChange }: { now: boolean; onChange: (now: boolean) => void }) {
  return (
    <fieldset>
      <legend className="text-sm font-medium text-dashboard-foreground">When</legend>
      <div className="mt-2 grid grid-cols-2 gap-1 rounded-dashboard-control border border-dashboard-outline p-1">
        {([[false, 'Pick a time', CalendarDays], [true, 'Now', Zap]] as const).map(([value, label, Icon]) => (
          <label key={label} className={`inline-flex min-h-11 cursor-pointer items-center justify-center gap-2 rounded-[calc(var(--dashboard-radius-control,8px)-2px)] font-medium transition-colors duration-200 has-[:focus-visible]:outline-2 has-[:focus-visible]:outline-offset-2 has-[:focus-visible]:outline-dashboard-focus ${now === value ? 'bg-dashboard-primary text-on-primary' : 'text-dashboard-foreground hover:bg-dashboard-surface-subtle'}`}>
            <input type="radio" name="lesson-when" className="sr-only" checked={now === value} onChange={() => onChange(value)} />
            <Icon aria-hidden="true" className="size-4" />{label}
          </label>
        ))}
      </div>
    </fieldset>
  )
}

const REPEAT_LABELS: Record<RepeatKind, string> = { none: "Doesn't repeat", weekly: 'Every week', biweekly: 'Every 2 weeks', custom: 'Custom…' }

/** LW-2: topic and time, the clash warning, and Repeat. */
export function LessonTimeStep({ values, errors, plan, planState, studentOptions, onChange, clash, viewerId, oneOff = false }: {
  values: WizardValues
  errors: WizardErrors
  plan: LessonPlanOptions | null
  planState: 'loading' | 'ready' | 'error'
  /** The people on the course, to name each student's Next topic. */
  studentOptions: Array<{ id: string; first_name: string; last_name: string }>
  onChange: (patch: Partial<WizardValues>) => void
  clash: ClashState
  viewerId: string
  /** A one-off lesson has no course plan and does not repeat. */
  oneOff?: boolean
}) {
  const [browsing, setBrowsing] = useState(false)
  const chips = (plan?.next ?? []).filter((item) => item.student_ids.some((id) => values.studentIds.includes(id))).slice(0, 3)
  const planActive = plan?.status === 'active'
  const differing = nextTopicsLine(plan?.next ?? [], studentOptions, values.studentIds)

  const link = (topicId: string, title: string) => onChange({ topic: title, planTopicId: topicId, planTopicTitle: title })

  return (
    <div className="space-y-5">
      <div className="space-y-2">
        <Field label="Lesson topic" error={errors.topic}>
          <input
            className={fieldControlClassName}
            autoComplete="off"
            placeholder="e.g. Quadratic equations"
            maxLength={TITLE_MAX}
            data-autofocus=""
            value={values.topic}
            onChange={(event) => {
              const topic = event.target.value
              // Typing something other than the linked topic unlinks it.
              onChange(values.planTopicId && topic !== values.planTopicTitle ? { topic, planTopicId: null, planTopicTitle: null } : { topic })
            }}
          />
        </Field>
        {!oneOff && values.planTopicId ? (
          <p className="flex flex-wrap items-center gap-2 text-dashboard-small text-dashboard-muted">
            <Link2 aria-hidden="true" className="size-4" />
            <span>Linked to the course plan.</span>
            <button type="button" onClick={() => onChange({ planTopicId: null, planTopicTitle: null })} className="inline-flex min-h-11 items-center gap-1 font-medium text-dashboard-primary hover:underline">
              <Unlink aria-hidden="true" className="size-4" />Unlink
            </button>
          </p>
        ) : null}
        {!oneOff && planState === 'loading' ? <Skeleton className="h-8 w-48" /> : null}
        {!oneOff && planState === 'ready' && planActive ? (
          <div className="space-y-2">
            {chips.length > 0 ? (
              <div className="flex flex-wrap items-center gap-2">
                <span className="text-dashboard-small text-dashboard-muted">From the course plan:</span>
                {chips.map((item) => (
                  <button key={item.topic_id} type="button" onClick={() => link(item.topic_id, item.title)} className="inline-flex min-h-11 items-center rounded-full border border-dashboard-outline px-3 text-dashboard-small font-medium text-dashboard-foreground hover:bg-dashboard-surface-subtle">{item.title}</button>
                ))}
              </div>
            ) : null}
            {differing ? <p className="text-dashboard-small text-dashboard-muted">{differing}</p> : null}
            {(plan?.topics.length ?? 0) > 0 ? (
              browsing ? (
                <PlanTopicBrowser
                  topics={plan?.topics ?? []}
                  nextIds={new Set((plan?.next ?? []).filter((item) => item.student_ids.some((id) => values.studentIds.includes(id))).map((item) => item.topic_id))}
                  linkedId={values.planTopicId}
                  onPick={(topic) => { link(topic.id, topic.title); setBrowsing(false) }}
                  onClose={() => setBrowsing(false)}
                />
              ) : (
                <button type="button" onClick={() => setBrowsing(true)} className="inline-flex min-h-11 items-center text-dashboard-small font-medium text-dashboard-primary hover:underline">Browse the plan</button>
              )
            ) : null}
          </div>
        ) : null}
        {!oneOff && planState === 'ready' && !planActive ? <p className="text-dashboard-small text-dashboard-muted">Add a course plan to pick topics from it.</p> : null}
      </div>

      <div className="space-y-3">
        {oneOff ? <WhenChoice now={values.startNow} onChange={(startNow) => onChange({ startNow })} /> : null}
        {oneOff && values.startNow ? (
          <div className="animate-dashboard-expand-in">
            <Field label="How long">
              <select className={fieldControlClassName} value={durationOf(values, values.timezone)} onChange={(event) => onChange({ end: wallAfter(values.start, Number(event.target.value), values.timezone) })}>
                {[...new Set([...NOW_LENGTHS, durationOf(values, values.timezone)])].filter(Boolean).sort((a, b) => a - b).map((minutes) => <option key={minutes} value={minutes}>{durationLabel(minutes)}</option>)}
              </select>
            </Field>
          </div>
        ) : (
          <LessonTimeFields start={values.start} end={values.end} zone={values.timezone} error={errors.time} onStart={(start) => onChange(moveStart(values, start, values.timezone))} onEnd={(end) => onChange({ end })} />
        )}
      </div>

      {oneOff ? null : <div className="space-y-3">
        <Field label="Repeat" error={errors.repeat}>
          <select
            className={fieldControlClassName}
            value={values.repeat}
            onChange={(event) => onChange({ repeat: event.target.value as RepeatKind, ...(event.target.value === 'biweekly' ? { everyWeeks: 2 } : event.target.value === 'weekly' ? { everyWeeks: 1 } : {}) })}
          >
            {(Object.keys(REPEAT_LABELS) as RepeatKind[]).map((kind) => <option key={kind} value={kind}>{REPEAT_LABELS[kind]}</option>)}
          </select>
        </Field>
        {values.repeat !== 'none' ? (
          <div className="space-y-3 rounded-dashboard-control border border-dashboard-outline p-3">
            {values.repeat === 'custom' ? (
              <label className="block text-dashboard-small font-medium text-dashboard-foreground">Repeat every
                <select className={`${fieldControlClassName} mt-1.5`} value={values.everyWeeks} onChange={(event) => onChange({ everyWeeks: Number(event.target.value) })}>
                  {[1, 2, 3, 4, 5, 6, 7, 8].map((count) => <option key={count} value={count}>{count === 1 ? '1 week' : `${count} weeks`}</option>)}
                </select>
              </label>
            ) : null}
            <fieldset>
              <legend className="text-dashboard-small font-medium text-dashboard-foreground">On</legend>
              <div className="mt-1 flex flex-wrap gap-1.5">
                {DAY_LABELS.map((label, index) => {
                  const weekday = index + 1
                  const on = values.weekdays.includes(weekday)
                  return (
                    <label key={label} className="relative inline-flex min-h-11 min-w-11 cursor-pointer items-center justify-center">
                      <input
                        type="checkbox"
                        className="peer sr-only"
                        aria-label={dayName(weekday)}
                        checked={on}
                        onChange={() => onChange({ weekdays: on ? values.weekdays.filter((day) => day !== weekday) : [...values.weekdays, weekday] })}
                      />
                      <span aria-hidden="true" className="inline-flex size-11 items-center justify-center rounded-full border border-dashboard-outline text-dashboard-small font-medium text-dashboard-foreground peer-checked:border-dashboard-primary peer-checked:bg-dashboard-primary peer-checked:text-on-primary peer-focus-visible:outline-2 peer-focus-visible:outline-offset-2 peer-focus-visible:outline-dashboard-focus">{label}</span>
                    </label>
                  )
                })}
              </div>
            </fieldset>
            <fieldset className="space-y-2">
              <legend className="text-dashboard-small font-medium text-dashboard-foreground">Ends</legend>
              <label className="flex min-h-11 items-center gap-3">
                <input type="radio" name="lesson-repeat-end" className="size-5 shrink-0 accent-[var(--dashboard-primary)]" checked={values.endsMode === 'after'} onChange={() => onChange({ endsMode: 'after' })} />
                <span>After</span>
                <input
                  type="number"
                  min={1}
                  max={MAX_SERIES}
                  aria-label="Number of lessons"
                  className={`${fieldControlClassName} w-24`}
                  value={values.after}
                  onFocus={() => onChange({ endsMode: 'after' })}
                  onChange={(event) => onChange({ after: Number(event.target.value) })}
                />
                <span>lessons</span>
              </label>
              <label className="flex min-h-11 items-center gap-3">
                <input type="radio" name="lesson-repeat-end" className="size-5 shrink-0 accent-[var(--dashboard-primary)]" checked={values.endsMode === 'on'} onChange={() => onChange({ endsMode: 'on' })} />
                <span>On</span>
                <input type="date" aria-label="End date" className={`${fieldControlClassName} w-auto`} value={values.until} min={dayOf(values.start)} onFocus={() => onChange({ endsMode: 'on' })} onChange={(event) => onChange({ until: event.target.value })} />
              </label>
            </fieldset>
            <p className="text-dashboard-small text-dashboard-muted">At most {MAX_SERIES} lessons in one series. Each keeps the same time of day.</p>
          </div>
        ) : null}
      </div>}

      <ClashWarning state={clash} zone={values.timezone} viewerId={viewerId} />
    </div>
  )
}

function ReviewRow({ label, children, onEdit, editLabel }: { label: string; children: React.ReactNode; onEdit?: () => void; editLabel?: string }) {
  return (
    <div className="flex items-start gap-3 border-b border-dashboard-outline px-3 py-2.5 last:border-b-0">
      <dt className="w-24 shrink-0 text-dashboard-small text-dashboard-muted">{label}</dt>
      <dd className="flex min-w-0 flex-1 items-start gap-3">
        <span className="min-w-0 flex-1 break-words text-dashboard-foreground">{children}</span>
        {onEdit ? <button type="button" onClick={onEdit} aria-label={editLabel ?? `Edit ${label.toLowerCase()}`} className="-my-2 inline-flex min-h-11 shrink-0 items-center px-2 text-dashboard-small font-medium text-dashboard-primary hover:underline">Edit</button> : null}
      </dd>
    </div>
  )
}

/** LW-3: the details with Edit links, and what students will and will not get. */
export function LessonReviewStep({ values, course, tutorName, askTutor, failure, onEdit, count, people, priceText, pickText, onRecord }: {
  values: WizardValues
  course: LessonOptionCourse | undefined
  /** One-off lessons: the students chosen from the whole roster. */
  people?: Array<{ id: string; first_name: string; last_name: string; timezone?: string | null }>
  tutorName: string
  askTutor: boolean
  failure: string | null
  onEdit: (part: 'lesson' | 'price' | 'students') => void
  /** "Free" or the price, shown with an Edit link when the wizard has a Payment step. */
  priceText?: string
  /** Set when the payer picks the time: shown instead of Starts and Ends. */
  pickText?: string
  /** The number of lessons the repeat makes, when known. */
  count: number | null
  /** Set when the lesson will be joined by a shared link: shows Record this lesson. */
  onRecord?: (record: boolean) => void
}) {
  const oneOff = values.mode === 'one_off'
  const pool = oneOff ? (people ?? []) : (course?.students ?? [])
  const names = pool.filter((student) => values.studentIds.includes(student.id)).map(lessonPersonName)
  const start = instantFromWall(values.start, values.timezone).toISOString()
  const end = instantFromWall(values.end, values.timezone).toISOString()
  const endsDay = endsDayNote(values.start, values.end)
  const zoneRows = studentTimeRows(values, pool)
  const notices = clockChangeNotices(values, pool)
  const repeat = repeatText(repeatOf(values))
  return (
    <div className="space-y-4">
      {failure ? <Alert role="alert">{failure}</Alert> : null}
      <dl className="rounded-dashboard-control border border-dashboard-outline">
        <ReviewRow label="Topic" onEdit={() => onEdit('lesson')}>
          {values.topic.trim()}
          {!oneOff && values.planTopicId ? <span className="block text-dashboard-small text-dashboard-muted">From the course plan</span> : null}
        </ReviewRow>
        <ReviewRow label={oneOff ? 'Type' : 'Course'} onEdit={() => onEdit('lesson')}>{oneOff ? 'One lesson' : (course?.name ?? '')}</ReviewRow>
        {askTutor ? <ReviewRow label="Tutor" onEdit={() => onEdit('students')}>{tutorName}</ReviewRow> : null}
        <ReviewRow label="Students" onEdit={() => onEdit('students')}>{names.length === 0 ? (values.payment.paid ? 'Whoever pays' : 'Anyone with the lesson link') : names.length <= 2 ? names.join(' and ') : `${names.length} students`}</ReviewRow>
        {priceText ? <ReviewRow label="Price" onEdit={() => onEdit('price')}>{priceText}</ReviewRow> : null}
        {pickText ? <ReviewRow label="When" onEdit={() => onEdit('price')}>{pickText}</ReviewRow> : null}
        {!pickText && startsNow(values) ? <ReviewRow label="When" onEdit={() => onEdit('lesson')}>Now, for {durationLabel(durationOf(values, values.timezone))}</ReviewRow> : null}
        {pickText || startsNow(values) ? null : <ReviewRow label="Starts" onEdit={() => onEdit('lesson')}>{formatDay(start, values.timezone)}, {formatClock(start, values.timezone)}</ReviewRow>}
        {pickText || startsNow(values) ? null : <ReviewRow label="Ends" onEdit={() => onEdit('lesson')}>
          {endsDay ? `${formatDay(end, values.timezone)}, ` : ''}{formatClock(end, values.timezone)} <span className="text-dashboard-muted">{durationLabel(durationOf(values, values.timezone))}</span>
          {endsDay ? <span className="block text-dashboard-small text-dashboard-muted">{endsDay}</span> : null}
        </ReviewRow>}
        {zoneRows.length > 0 ? (
          <ReviewRow label="Their time">
            <span className="block space-y-0.5">{zoneRows.map((row) => <span key={row} className="block">{row}</span>)}</span>
          </ReviewRow>
        ) : null}
        {oneOff ? null : <ReviewRow label="Repeats" onEdit={() => onEdit('lesson')}>{repeat || "Doesn't repeat"}{count && count > 1 ? <span className="block text-dashboard-small text-dashboard-muted">{count} lessons</span> : null}</ReviewRow>}
      </dl>
      {notices.length > 0 ? (
        <Alert tone="warning" role="status">
          <ul className="space-y-1">{notices.map((notice) => <li key={notice}>{notice}</li>)}</ul>
        </Alert>
      ) : null}
      {onRecord ? (
        <div className={`flex items-center justify-between gap-3 rounded-dashboard-control border px-3 py-2 transition-colors motion-reduce:transition-none ${values.record ? 'border-dashboard-primary/15 bg-dashboard-primary/5' : 'border-dashboard-outline'}`}>
          <span className="min-w-0">
            <span className="block text-dashboard-small font-medium text-dashboard-foreground">Record this lesson</span>
            <span className="block text-dashboard-secondary text-dashboard-muted">{values.record ? 'Each person agrees before they join.' : 'Off. Nothing is recorded.'}</span>
          </span>
          <Toggle label="Record this lesson" checked={values.record} onChange={onRecord} />
        </div>
      ) : null}
      <p className="text-dashboard-small text-dashboard-muted">{names.length > 0
        ? "Students with an email get their join link by email. For anyone else, copy their link from the lesson."
        : values.payment.paid
          ? 'Whoever pays becomes the student and gets their join link by email.'
          : "Next you'll get one link to share. People type their name to join."}</p>
    </div>
  )
}

type PlanTopicOption = { id: string; title: string; module_title: string }

/**
 * Browse the plan (05 LW-2): the plan's topics by module, searchable, with the
 * students' Next topics marked. Choosing one fills the topic and links it.
 */
export function PlanTopicBrowser({ topics, nextIds, linkedId, onPick, onClose }: {
  topics: PlanTopicOption[]
  nextIds: Set<string>
  linkedId: string | null
  onPick: (topic: PlanTopicOption) => void
  onClose: () => void
}) {
  const [query, setQuery] = useState('')
  const needle = query.trim().toLowerCase()
  const shown = needle ? topics.filter((topic) => `${topic.title} ${topic.module_title}`.toLowerCase().includes(needle)) : topics
  const modules: Array<{ title: string; topics: PlanTopicOption[] }> = []
  for (const topic of shown) {
    const last = modules[modules.length - 1]
    if (last && last.title === topic.module_title) last.topics.push(topic)
    else modules.push({ title: topic.module_title, topics: [topic] })
  }
  return (
    <div className="animate-dashboard-menu-in overflow-hidden rounded-dashboard-control border border-dashboard-outline">
      <div className="flex items-center gap-2 border-b border-dashboard-outline px-3">
        <Search aria-hidden="true" className="size-4 shrink-0 text-dashboard-muted" />
        <input
          type="search"
          aria-label="Search the plan's topics"
          placeholder="Search topics"
          autoFocus
          value={query}
          onChange={(event) => setQuery(event.target.value)}
          onKeyDown={(event) => { if (event.key === 'Escape') { event.stopPropagation(); onClose() } }}
          className="min-h-11 min-w-0 flex-1 bg-transparent text-dashboard-small text-dashboard-foreground outline-none placeholder:text-dashboard-muted"
        />
        <button type="button" onClick={onClose} className="inline-flex min-h-11 items-center text-dashboard-small font-medium text-dashboard-primary hover:underline">Close</button>
      </div>
      <div className="max-h-64 overflow-y-auto py-1" role="group" aria-label="Topics in the course plan">
        {modules.length === 0 ? <p className="px-3 py-3 text-dashboard-small text-dashboard-muted">No topic matches “{query.trim()}”.</p> : null}
        {modules.map((module, index) => (
          <div key={`${module.title}-${index}`}>
            {module.title ? <p className="px-3 pb-1 pt-2 text-dashboard-secondary text-dashboard-muted">{module.title}</p> : null}
            <ul>
              {module.topics.map((topic) => {
                const linked = topic.id === linkedId
                return (
                  <li key={topic.id}>
                    <button
                      type="button"
                      onClick={() => onPick(topic)}
                      aria-current={linked ? 'true' : undefined}
                      className="flex min-h-11 w-full items-center gap-2 px-3 text-left text-dashboard-small text-dashboard-foreground transition-colors hover:bg-dashboard-surface-hover focus-visible:bg-dashboard-surface-hover focus-visible:outline-none"
                    >
                      <span className="min-w-0 flex-1 truncate">{topic.title}</span>
                      {nextIds.has(topic.id) ? <span className="shrink-0 rounded-full bg-dashboard-surface-subtle px-2 py-0.5 text-dashboard-secondary text-dashboard-muted">Next</span> : null}
                      {linked ? <Link2 aria-label="Linked" className="size-4 shrink-0 text-dashboard-primary" /> : null}
                    </button>
                  </li>
                )
              })}
            </ul>
          </div>
        ))}
      </div>
    </div>
  )
}

// ---------------------------------------------------------------------------
// One lesson or part of a course (22 payments and booking)
// ---------------------------------------------------------------------------

/** The first choice of the wizard: a lesson on its own, or one that belongs to a course. */
export function LessonModeCards({ mode, onMode }: { mode: WizardValues['mode']; onMode: (mode: WizardValues['mode']) => void }) {
  const options = [
    { value: 'one_off' as const, label: 'One lesson', hint: 'No course needed. Great for trials and one-off sessions.', Icon: CalendarDays },
    { value: 'course' as const, label: 'Part of a course', hint: 'Follows a course plan, with homework and progress.', Icon: Layers },
  ]
  return (
    <fieldset>
      <legend className="text-sm font-medium text-dashboard-foreground">What are you scheduling?</legend>
      <div role="radiogroup" aria-label="What are you scheduling?" className="mt-2 grid gap-2 sm:grid-cols-2">
        {options.map(({ value, label, hint, Icon }) => {
          const on = mode === value
          return (
            <label key={value} className={`relative flex min-h-11 cursor-pointer items-start gap-3 rounded-dashboard-control border p-3 has-[:focus-visible]:outline-2 has-[:focus-visible]:outline-offset-2 has-[:focus-visible]:outline-dashboard-focus ${on ? 'border-dashboard-primary bg-dashboard-surface-subtle' : 'border-dashboard-outline hover:bg-dashboard-surface-subtle'}`}>
              <input type="radio" name="lesson-mode" className="sr-only" checked={on} onChange={() => onMode(value)} />
              <Icon aria-hidden="true" className={`mt-0.5 size-5 shrink-0 ${on ? 'text-dashboard-primary' : 'text-dashboard-muted'}`} />
              <span className="min-w-0">
                <span className="block font-medium text-dashboard-foreground">{label}</span>
                <span className="block text-dashboard-small text-dashboard-muted">{hint}</span>
              </span>
            </label>
          )
        })}
      </div>
    </fieldset>
  )
}

export type OneOffStudent = { id: string; first_name: string; last_name: string; email: string | null; timezone?: string | null }

/** Who the lesson is for, picked from every student of the account, with an inline New student. */
export function LessonOneOffStep(props: {
  values: WizardValues
  errors: WizardErrors
  students: OneOffStudent[]
  studentsState: 'loading' | 'error' | 'ready'
  onChange: (patch: Partial<WizardValues>) => void
  onRetry: () => void
  /** Creates the student and returns their id. Throws a message the form shows. */
  onCreateStudent: (input: { first_name: string; last_name: string; email: string }) => Promise<string>
  askTutor: boolean
  tutors: Array<{ id: string; first_name: string; last_name: string }>
}) {
  const { values, errors, students, studentsState, onChange, onRetry, onCreateStudent, askTutor, tutors } = props
  const [term, setTerm] = useState('')

  const shown = term.trim() ? students.filter((student) => lessonPersonName(student).toLowerCase().includes(term.trim().toLowerCase())) : students
  const toggle = (id: string) => onChange({ studentIds: values.studentIds.includes(id) ? values.studentIds.filter((item) => item !== id) : [...values.studentIds, id] })

  if (studentsState === 'loading') {
    return (
      <SkeletonGroup label="Loading your students" className="space-y-3">
        <Skeleton className="h-11 w-full" />
        <Skeleton className="h-32 w-full" />
      </SkeletonGroup>
    )
  }
  if (studentsState === 'error') {
    return (
      <div className="space-y-3">
        <Alert>We couldn&apos;t load your students.</Alert>
        <Button variant="outline" onClick={onRetry}>Try again</Button>
      </div>
    )
  }

  return (
    <div className="space-y-5">
      <fieldset aria-describedby={errors.students ? 'lesson-students-error' : undefined}>
        <legend className="flex w-full items-center justify-between gap-2 text-sm font-medium text-dashboard-foreground">
          <span>Students</span>
          <span className="flex items-center gap-1 font-normal text-dashboard-muted">
            <span aria-live="polite">{selectedLabel(values.studentIds.length, students.length)}</span>
            {values.studentIds.length > 0 ? <button type="button" onClick={() => onChange({ studentIds: [] })} className="inline-flex min-h-11 items-center px-2 font-medium text-dashboard-primary hover:underline">Clear</button> : null}
          </span>
        </legend>
        {students.length > SEARCH_THRESHOLD ? (
          <div className="relative mt-2">
            <Search aria-hidden="true" className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-dashboard-muted" />
            <input type="search" aria-label="Search students" placeholder="Search students…" value={term} onChange={(event) => setTerm(event.target.value)} className={`${fieldControlClassName} pl-9`} />
          </div>
        ) : null}
        {students.length === 0 ? (
          <p className="mt-2 text-dashboard-muted">No students yet.</p>
        ) : (
          <ul className="mt-2 max-h-56 overflow-y-auto">
            {shown.map((student) => (
              <li key={student.id}>
                <label className={rowClass}>
                  <input type="checkbox" className="size-5 shrink-0 accent-[var(--dashboard-primary)]" checked={values.studentIds.includes(student.id)} onChange={() => toggle(student.id)} />
                  <span className="min-w-0 flex-1">
                    <span className="block truncate font-medium text-dashboard-foreground">{lessonPersonName(student)}</span>
                    <span className="block truncate text-dashboard-secondary text-dashboard-muted">{student.email || 'No email'}</span>
                  </span>
                </label>
              </li>
            ))}
            {shown.length === 0 ? <li className="px-2 py-3 text-dashboard-muted">No students match.</li> : null}
          </ul>
        )}
        {errors.students ? <p id="lesson-students-error" role="alert" className="mt-1 text-dashboard-small text-dashboard-danger">{errors.students}</p> : null}
        {values.studentIds.length === 0 ? <p className="mt-2 rounded-dashboard-control bg-dashboard-surface-subtle px-3 py-2 text-dashboard-small text-dashboard-foreground">{values.payment.paid ? 'You can skip this. Whoever pays becomes the student.' : "You can skip this. You'll get one link to share instead."}</p> : null}
      </fieldset>

      <NewStudentForm onCreate={async (input) => {
        const id = await onCreateStudent(input)
        onChange({ studentIds: [...values.studentIds, id] })
      }} />

      {askTutor ? (
        <Field label="Tutor" error={errors.tutor}>
          <select className={fieldControlClassName} value={values.tutorId} onChange={(event) => onChange({ tutorId: event.target.value })}>
            <option value="">Choose a tutor</option>
            {tutors.map((tutor) => <option key={tutor.id} value={tutor.id}>{lessonPersonName(tutor)}</option>)}
          </select>
        </Field>
      ) : null}
    </div>
  )
}

export const PICK_MINUTES = [30, 45, 60, 90] as const

/**
 * Paid one lesson: who sets the time. Never blocked: a tutor with no weekly hours
 * gets the default ones when the link is made, with a way to change them.
 */
export function PickTimeChoice({ pickTime, minutes, source = 'kanvise', tutorId, onChange }: {
  pickTime: boolean
  minutes: number
  source?: 'kanvise' | 'calendly'
  tutorId?: string
  onChange: (patch: { pickTime?: boolean; pickMinutes?: number; pickSource?: 'kanvise' | 'calendly' }) => void
}) {
  const accountId = useActiveAccountId()
  const hours = useQuery({ queryKey: availabilityKeys.mine(accountId, tutorId || undefined), queryFn: () => fetchAvailability(tutorId || undefined), staleTime: 60_000 })
  const calendly = useQuery({ queryKey: calendlyKeys.status(accountId), queryFn: fetchCalendlyStatus, staleTime: 60_000, retry: false, enabled: !tutorId })
  const calendlyReady = !tutorId && Boolean(calendly.data?.connected && calendly.data.event_type)
  const hasHours = hours.data ? hours.data.windows.length > 0 : null
  const useCalendly = calendlyReady && source === 'calendly'
  useEffect(() => { if (calendlyReady && hasHours === false && source !== 'calendly') onChange({ pickSource: 'calendly' }) }, [calendlyReady, hasHours, source, onChange])
  return (
    <fieldset className="space-y-3">
      <legend className="text-sm font-medium text-dashboard-foreground">When is the lesson?</legend>
      <div className="grid gap-2 sm:grid-cols-2">
        <label className={`flex min-h-11 cursor-pointer items-start gap-3 rounded-dashboard-control border p-3 ${!pickTime ? 'border-dashboard-primary' : 'border-dashboard-outline'}`}>
          <input type="radio" name="pick-time" className="mt-1" checked={!pickTime} onChange={() => onChange({ pickTime: false })} />
          <span><span className="block text-sm font-medium text-dashboard-foreground">I&apos;ll set the time</span><span className="block text-dashboard-small text-dashboard-muted">The time you chose on the last step.</span></span>
        </label>
        <label className={`flex min-h-11 cursor-pointer items-start gap-3 rounded-dashboard-control border p-3 ${pickTime ? 'border-dashboard-primary' : 'border-dashboard-outline'}`}>
          <input type="radio" name="pick-time" className="mt-1" checked={pickTime} onChange={() => onChange({ pickTime: true })} />
          <span>
            <span className="block text-sm font-medium text-dashboard-foreground">Let them pick after paying</span>
            <span className="block text-dashboard-small text-dashboard-muted">
              {calendlyReady && hasHours !== true ? 'Booked through your Calendly.' : hasHours === false ? <>They choose from Monday to Saturday, 9am to 6pm. <a href="/dashboard/settings?section=availability" target="_blank" rel="noopener noreferrer" className="underline">Change hours</a></> : 'They choose from your free times.'}
            </span>
          </span>
        </label>
      </div>
      {pickTime && calendlyReady ? (
        <div role="radiogroup" aria-label="Where they pick" className="grid gap-2 sm:grid-cols-2">
          {(['kanvise', 'calendly'] as const).map((choice) => (
            <label key={choice} className={`flex min-h-11 cursor-pointer items-start gap-3 rounded-dashboard-control border p-3 ${source === choice ? 'border-dashboard-primary' : 'border-dashboard-outline'}`}>
              <input type="radio" name="pick-source" className="mt-1" checked={source === choice} onChange={() => onChange({ pickSource: choice })} />
              <span className="text-sm font-medium text-dashboard-foreground">{choice === 'kanvise' ? 'My Kanvise hours' : `Calendly · ${calendly.data?.event_type?.name ?? 'event'}`}</span>
            </label>
          ))}
        </div>
      ) : null}
      {pickTime && !useCalendly ? (
        <div className="space-y-1">
          <label htmlFor="pick-minutes" className="text-dashboard-small font-medium text-dashboard-foreground">Lesson length</label>
          <select id="pick-minutes" value={minutes} onChange={(event) => onChange({ pickMinutes: Number(event.target.value) })} className={fieldControlClassName}>
            {PICK_MINUTES.map((value) => <option key={value} value={value}>{value} minutes</option>)}
          </select>
        </div>
      ) : null}
    </fieldset>
  )
}

/** "Ada Obi" is Ada, then Obi. Kanvise keeps the two apart so a message can say "Hi Ada". */
export function splitName(name: string) {
  const [first = '', ...rest] = name.trim().split(/\s+/)
  return { first_name: first, last_name: rest.join(' ') }
}

/** Add someone without leaving what you are doing: a name, and an email only if you have one. */
export function NewStudentForm({ onCreate }: { onCreate: (input: { first_name: string; last_name: string; email: string }) => Promise<void> }) {
  const [adding, setAdding] = useState(false)
  const [name, setName] = useState('')
  const [email, setEmail] = useState('')
  const [error, setError] = useState<string | null>(null)
  const [saving, setSaving] = useState(false)

  async function add() {
    if (!name.trim()) { setError('Add their name.'); return }
    setSaving(true)
    setError(null)
    try {
      await onCreate({ ...splitName(name), email: email.trim() })
      setName('')
      setEmail('')
      setAdding(false)
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "We couldn't add this student. Try again.")
    } finally {
      setSaving(false)
    }
  }

  if (!adding) {
    return (
      <button type="button" onClick={() => setAdding(true)} className="inline-flex min-h-11 items-center gap-1.5 text-dashboard-small font-medium text-dashboard-primary hover:underline">
        <Plus aria-hidden="true" className="size-4" />New student
      </button>
    )
  }
  return (
    <div className="animate-dashboard-expand-in space-y-3 rounded-dashboard-control border border-dashboard-outline bg-dashboard-surface p-3">
      <p className="font-medium text-dashboard-foreground">New student</p>
      <Field label="Name"><input className={fieldControlClassName} autoComplete="off" value={name} onChange={(event) => setName(event.target.value)} data-autofocus="" /></Field>
      <Field label="Email (optional)" hint="We'll email their join link. No account needed."><input type="email" inputMode="email" className={fieldControlClassName} autoComplete="off" value={email} onChange={(event) => setEmail(event.target.value)} /></Field>
      {error ? <p role="alert" className="text-dashboard-small text-dashboard-danger">{error}</p> : null}
      <div className="flex gap-2">
        <Button onClick={() => void add()} disabled={saving}>{saving ? 'Adding…' : 'Add student'}</Button>
        <Button variant="outline" onClick={() => { setAdding(false); setError(null) }} disabled={saving}>Cancel</Button>
      </div>
    </div>
  )
}
