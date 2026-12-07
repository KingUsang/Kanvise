import type { ClashInput, LessonOptionCourse, NewLessonInput, OneOffLessonInput, RepeatInput } from '@/lib/lessons-api'
import { lessonPersonName } from '@/lib/lessons-api'
import { emptyPaymentValues, type PaymentValues } from '../payments/payment-model'
import {
  addWallMinutes, formatClock, instantFromWall, nextWholeHour, minutesBetweenWall, wallAfter, wallLocal, weekdayOf, zoneCity, zoneOffsetMinutes,
} from '@/lib/lessons-format'

/*
 * The New lesson wizard's data and rules (05 LW-1 to LW-3), kept apart from
 * the screens so the wording and the checks can be tested on their own.
 */

// The lesson itself first, then its price, then who is on it (which a one-off lesson may skip).
export const WIZARD_STEPS = ['Lesson', 'Students', 'Review'] as const
/** Admins who can set prices are asked Free or paid before the students. */
export const WIZARD_STEPS_WITH_PAYMENT = ['Lesson', 'Free or paid', 'Students', 'Review'] as const
export const NOW_LENGTHS = [30, 45, 60, 90, 120] as const

export const TITLE_MAX = 160
export const MAX_SERIES = 52

export type RepeatKind = 'none' | 'weekly' | 'biweekly' | 'custom'
export type RepeatEnd = 'after' | 'on'

/** 'one_off' is a lesson with no visible course; 'course' belongs to a course (22 payments and booking). */
export type LessonMode = 'course' | 'one_off'

export type WizardValues = {
  mode: LessonMode
  /** One lesson only: it starts as soon as it is made. */
  startNow: boolean
  /** Record a lesson joined by its shared link. */
  record: boolean
  payment: PaymentValues
  /** Paid one lesson only: the payer picks the time after paying, from the tutor's hours. */
  pickTime: boolean
  pickMinutes: number
  pickSource: 'kanvise' | 'calendly'
  courseId: string
  studentIds: string[]
  tutorId: string
  topic: string
  /** The plan topic the lesson is linked to, set by a chip. Typing a different topic unlinks it. */
  planTopicId: string | null
  planTopicTitle: string | null
  /** Starts and Ends as wall time in the lesson's zone, `2037-03-02T23:00`. Ends can be on a later day. */
  start: string
  end: string
  timezone: string
  repeat: RepeatKind
  weekdays: number[]
  everyWeeks: number
  endsMode: RepeatEnd
  after: number
  until: string
}

export type WizardErrors = {
  course?: string
  students?: string
  tutor?: string
  topic?: string
  time?: string
  repeat?: string
}

export const WIZARD_MESSAGES = {
  course: 'Choose a course.',
  students: 'Choose at least one student.',
  tutor: 'Choose a tutor.',
  topic: 'Add a lesson topic.',
  endBeforeStart: 'The lesson must end after it starts.',
  past: 'Choose a time in the future.',
  length: 'A lesson is 15 minutes to 4 hours long.',
  date: 'Choose when the lesson starts.',
  endMissing: 'Choose when the lesson ends.',
  weekdays: 'Choose at least one day.',
  after: 'Choose between 1 and 52 lessons.',
  until: 'Choose an end date after the first lesson.',
} as const

export const DEFAULT_REPEAT_COUNT = 10

/** The calendar day of a wall string. */
export const dayOf = (local: string) => local.slice(0, 10)

/** Opening values: the next whole hour after now in the lesson's zone, and the account's usual lesson length. `date` and `start` (a time) come from a calendar slot. */
export function emptyWizardValues(input: { zone: string; minutes: number; now?: Date; courseId?: string; tutorId?: string; date?: string; start?: string; mode?: LessonMode; studentIds?: string[] }): WizardValues {
  const next = nextWholeHour(input.now ?? new Date(), input.zone)
  const date = input.date ?? next.date
  const start = `${date}T${input.start ?? next.time}`
  return {
    mode: input.mode ?? 'course',
    startNow: false,
    record: false,
    payment: emptyPaymentValues(),
    pickTime: false,
    pickMinutes: 60,
    pickSource: 'kanvise',
    courseId: input.courseId ?? '',
    studentIds: input.studentIds ?? [],
    tutorId: input.tutorId ?? '',
    topic: '',
    planTopicId: null,
    planTopicTitle: null,
    start,
    end: wallAfter(start, input.minutes, input.zone),
    timezone: input.zone,
    repeat: 'none',
    weekdays: [weekdayOf(date)],
    everyWeeks: 1,
    endsMode: 'after',
    after: DEFAULT_REPEAT_COUNT,
    until: '',
  }
}

/** Minutes from Starts to Ends in the lesson's zone, which may run past midnight or across a clock change. 0 when either is empty. */
export function durationOf(values: Pick<WizardValues, 'start' | 'end'>, zone: string) {
  return values.start && values.end ? minutesBetweenWall(values.start, values.end, zone) : 0
}

/** Changing Starts moves Ends with it, so the length stays (LW-2). */
export function moveStart(values: Pick<WizardValues, 'start' | 'end'>, start: string, zone: string): Pick<WizardValues, 'start' | 'end'> {
  if (!start) return { start, end: values.end }
  const length = Math.max(durationOf(values, zone), 15)
  const nextEnd = wallAfter(start, length, zone)
  return { start, end: nextEnd || values.end }
}

export type WizardPrefill = {
  courseId: string
  studentIds: string[]
  tutorId: string
  topic: string
  planTopicId: string | null
  timezone: string
  start: string
  minutes: number
}

/** Duplicate (LP-01): the same course, students, tutor, topic and length, one week later at the same wall time. A series is never copied. */
export function prefillValues(prefill: WizardPrefill): Pick<WizardValues, 'courseId' | 'studentIds' | 'tutorId' | 'topic' | 'planTopicId' | 'planTopicTitle' | 'timezone' | 'start' | 'end' | 'weekdays'> {
  return {
    courseId: prefill.courseId,
    studentIds: prefill.studentIds,
    tutorId: prefill.tutorId,
    topic: prefill.topic,
    planTopicId: prefill.planTopicId,
    planTopicTitle: prefill.planTopicId ? prefill.topic : null,
    timezone: prefill.timezone,
    start: prefill.start,
    end: wallAfter(prefill.start, prefill.minutes, prefill.timezone),
    weekdays: [weekdayOf(dayOf(prefill.start))],
  }
}

/** One week after a lesson, at the same wall time in its zone. If that is already past (an old lesson), the next week that is not. */
export function duplicateStart(scheduledAt: string, zone: string, now: Date = new Date()) {
  let start = addWallMinutes(wallLocal(scheduledAt, zone), 7 * 24 * 60)
  const today = wallLocal(now, zone)
  for (let guard = 0; start <= today && guard < 520; guard += 1) start = addWallMinutes(start, 7 * 24 * 60)
  return start
}

/** A course's students who can be put on a lesson: those who have joined. Invited people are shown greyed and cannot be ticked. */
export function tickableStudents(course: LessonOptionCourse | undefined) {
  return (course?.students ?? []).filter((student) => student.state === 'enrolled')
}

/** Picking a course ticks every student on it (LW-1) and the first tutor (admins choose; a tutor is the tutor). */
export function courseDefaults(course: LessonOptionCourse | undefined, tutorId: string, preferred: string): Pick<WizardValues, 'studentIds' | 'tutorId'> {
  if (!course) return { studentIds: [], tutorId: '' }
  const tutors = course.tutors.map((tutor) => tutor.id)
  return {
    studentIds: tickableStudents(course).map((student) => student.id),
    tutorId: tutors.includes(tutorId) ? tutorId : tutors.includes(preferred) ? preferred : (tutors[0] ?? ''),
  }
}

/** Who is on the lesson. A one-off lesson may have nobody; an agency still needs its tutor. */
export function validateStudentStep(values: Pick<WizardValues, 'studentIds' | 'tutorId'> & { mode?: LessonMode }, askTutor: boolean): WizardErrors {
  const errors: WizardErrors = {}
  if (values.mode !== 'one_off' && values.studentIds.length === 0) errors.students = WIZARD_MESSAGES.students
  if (askTutor && !values.tutorId) errors.tutor = WIZARD_MESSAGES.tutor
  return errors
}

export function repeatOf(values: WizardValues): RepeatInput | null {
  if (values.repeat === 'none') return null
  const every = values.repeat === 'weekly' ? 1 : values.repeat === 'biweekly' ? 2 : values.everyWeeks
  return {
    weekdays: [...values.weekdays].sort((a, b) => a - b),
    every_weeks: every,
    ...(values.endsMode === 'after' ? { after: values.after } : { until: values.until }),
  }
}

export const startsNow = (values: Pick<WizardValues, 'mode' | 'startNow'>) => values.mode === 'one_off' && values.startNow

/** A lesson starting now is given a start two minutes ahead, so it is still ahead when it reaches the server. */
export function timedNow(values: WizardValues, now: Date = new Date()): WizardValues {
  if (!startsNow(values)) return values
  const length = durationOf(values, values.timezone) || 60
  const start = wallLocal(new Date(now.getTime() + 2 * 60_000), values.timezone)
  return { ...values, start, end: wallAfter(start, length, values.timezone) }
}

/** "Now" in the lesson's zone as a wall string, so the future check follows the lesson's zone. */
export function validateTimeStep(values: WizardValues, now: Date = new Date()): WizardErrors {
  const errors: WizardErrors = {}
  if (values.mode !== 'one_off' && !values.courseId) errors.course = WIZARD_MESSAGES.course
  if (!values.topic.trim()) errors.topic = WIZARD_MESSAGES.topic
  if (startsNow(values)) return errors
  const length = durationOf(values, values.timezone)
  if (!values.start) errors.time = WIZARD_MESSAGES.date
  else if (!values.end) errors.time = WIZARD_MESSAGES.endMissing
  else if (length <= 0) errors.time = WIZARD_MESSAGES.endBeforeStart
  else if (length < 15 || length > 240) errors.time = WIZARD_MESSAGES.length
  else if (values.start <= wallLocal(now, values.timezone)) errors.time = WIZARD_MESSAGES.past
  if (values.repeat !== 'none') {
    if (values.weekdays.length === 0) errors.repeat = WIZARD_MESSAGES.weekdays
    else if (values.endsMode === 'after' && !(Number.isInteger(values.after) && values.after >= 1 && values.after <= MAX_SERIES)) errors.repeat = WIZARD_MESSAGES.after
    else if (values.endsMode === 'on' && (!values.until || values.until < dayOf(values.start))) errors.repeat = WIZARD_MESSAGES.until
  }
  return errors
}

export function startsAtLocal(values: Pick<WizardValues, 'start'>) {
  return values.start
}

export function toClashInput(values: WizardValues, tutorId: string): ClashInput {
  return {
    course_id: values.courseId,
    ...(tutorId ? { tutor_id: tutorId } : {}),
    student_ids: values.studentIds,
    timezone: values.timezone,
    starts_at_local: startsAtLocal(values),
    duration_minutes: durationOf(values, values.timezone),
    repeat: repeatOf(values),
  }
}

/** The one-off request: one lesson, never a repeat. */
export function toOneOffInput(chosen: WizardValues, askTutor: boolean): OneOffLessonInput {
  const values = timedNow(chosen)
  const allowEmpty = values.studentIds.length === 0
  return {
    ...(askTutor && values.tutorId ? { tutor_id: values.tutorId } : {}),
    title: values.topic.trim(),
    student_ids: values.studentIds,
    ...(allowEmpty ? { allow_empty: true } : {}),
    ...(allowEmpty && !values.payment.paid && values.record ? { record: true } : {}),
    timezone: values.timezone,
    starts_at_local: startsAtLocal(values),
    duration_minutes: durationOf(values, values.timezone),
  }
}

export function toNewLessonInput(values: WizardValues, askTutor: boolean): NewLessonInput {
  return {
    course_id: values.courseId,
    ...(askTutor && values.tutorId ? { tutor_id: values.tutorId } : {}),
    title: values.topic.trim(),
    plan_topic_id: values.planTopicId,
    student_ids: values.studentIds,
    timezone: values.timezone,
    starts_at_local: startsAtLocal(values),
    duration_minutes: durationOf(values, values.timezone),
    repeat: repeatOf(values),
  }
}

/** Something was typed or chosen, so closing the wizard asks "Discard this lesson?". */
export function wizardIsDirty(values: WizardValues, start: WizardValues, step: number) {
  return step > 0
    || values.mode !== start.mode
    || values.payment.paid
    || values.courseId !== start.courseId
    || values.topic.trim() !== ''
    || values.studentIds.join() !== start.studentIds.join()
}

/** "Casey's next topic is Factorising; Alex's is Indices." for students whose Next topics differ (LW-2). */
export function nextTopicsLine(next: Array<{ title: string; student_ids: string[] }>, students: Array<{ id: string; first_name: string; last_name: string }>, ticked: string[]) {
  const names = new Map(students.map((student) => [student.id, student.first_name || lessonPersonName(student)]))
  const chosen = new Set(ticked)
  const per = new Map<string, string>()
  for (const item of next) for (const id of item.student_ids) if (chosen.has(id) && !per.has(id)) per.set(id, item.title)
  const distinct = new Set(per.values())
  if (per.size < 2 || distinct.size < 2) return ''
  const parts = [...per.entries()].map(([id, title], index) => `${names.get(id) ?? 'A student'}${index === 0 ? "'s next topic is" : "'s is"} ${title}`)
  return `${parts.join('; ')}.`
}

/** "3 of 12 selected" */
export function selectedLabel(selected: number, total: number) {
  return `${selected} of ${total} selected`
}

type ZoneStudent = { id: string; first_name: string; last_name: string; timezone?: string | null }

/** Students whose own zone shows a different time from the lesson's at its first start. */
function differingStudents(values: WizardValues, students: ZoneStudent[]) {
  const at = instantFromWall(values.start, values.timezone)
  return students.filter((student) => values.studentIds.includes(student.id) && student.timezone && student.timezone !== values.timezone
    && wallLocal(at, student.timezone) !== wallLocal(at, values.timezone))
}

/** "Casey: 3:00 PM London time." for each ticked student whose zone shows another time (LW-3). */
export function studentTimeRows(values: WizardValues, students: ZoneStudent[]) {
  if (!values.start) return []
  const at = instantFromWall(values.start, values.timezone)
  return differingStudents(values, students).map((student) => `${student.first_name || lessonPersonName(student)}: ${formatClock(at.toISOString(), student.timezone as string)} ${zoneCity(student.timezone as string)} time.`)
}

/** Wall start of every lesson a repeat makes, up to the cap. Weeks run Monday to Sunday; the first week is the one the lesson starts in. */
export function seriesStarts(values: WizardValues): string[] {
  const repeat = repeatOf(values)
  if (!repeat || !values.start) return values.start ? [values.start] : []
  const first = dayOf(values.start)
  const time = values.start.slice(10)
  const firstDay = Date.parse(`${first}T12:00:00Z`)
  const weekStart = firstDay - (weekdayOf(first) - 1) * 86_400_000
  const out: string[] = []
  for (let offset = 0; offset < 366 * 2 && out.length < MAX_SERIES; offset += 1) {
    const day = firstDay + offset * 86_400_000
    const date = new Date(day).toISOString().slice(0, 10)
    if (repeat.until && date > repeat.until) break
    const week = Math.floor((day - weekStart) / (7 * 86_400_000))
    if (week % repeat.every_weeks !== 0 || !repeat.weekdays.includes(weekdayOf(date))) continue
    out.push(`${date}${time}`)
    if (repeat.after && out.length >= repeat.after) break
  }
  return out
}

/**
 * The amber notice when a student's clock or the lesson's clock changes inside
 * a series (LW-3): "London clocks change on 29 Mar. From then on this lesson is
 * at 4:00 PM for Casey (it stays 4:00 PM in Lagos)." One line per student.
 */
export function clockChangeNotices(values: WizardValues, students: ZoneStudent[]) {
  if (values.repeat === 'none' || !values.start) return []
  const starts = seriesStarts(values)
  if (starts.length < 2) return []
  const notices: string[] = []
  for (const student of students) {
    const zone = student.timezone
    if (!zone || zone === values.timezone || !values.studentIds.includes(student.id)) continue
    const instants = starts.map((local) => instantFromWall(local, values.timezone))
    const shown = (at: Date) => wallLocal(at, zone).slice(11)
    const index = instants.findIndex((at) => shown(at) !== shown(instants[0]))
    if (index < 1) continue
    // The change itself falls between the last lesson on the old clock and the first on the new one.
    const before = instants[index - 1]
    const after = instants[index]
    let change = after
    for (let at = before.getTime(); at <= after.getTime(); at += 3_600_000) {
      if (zoneOffsetMinutes(new Date(at), zone) !== zoneOffsetMinutes(before, zone) || zoneOffsetMinutes(new Date(at), values.timezone) !== zoneOffsetMinutes(before, values.timezone)) { change = new Date(at); break }
    }
    const lessonChanged = zoneOffsetMinutes(after, values.timezone) !== zoneOffsetMinutes(before, values.timezone)
    const city = lessonChanged ? zoneCity(values.timezone) : zoneCity(zone)
    const day = new Intl.DateTimeFormat('en-GB', { timeZone: lessonChanged ? values.timezone : zone, day: 'numeric', month: 'short' }).format(change)
    notices.push(`${city} clocks change on ${day}. From then on this lesson is at ${formatClock(after.toISOString(), zone)} for ${student.first_name || lessonPersonName(student)} (it stays ${formatClock(after.toISOString(), values.timezone)} in ${zoneCity(values.timezone)}).`)
  }
  return notices
}

export const PICK_MINUTES = [30, 45, 60, 90] as const
