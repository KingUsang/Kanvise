import type { ClashInput, LessonOptionCourse, NewLessonInput, RepeatInput } from '@/lib/lessons-api'
import { lessonPersonName } from '@/lib/lessons-api'
import { minutesOf, nextWholeHour, timeFromMinutes, wallLocal, weekdayOf } from '@/lib/lessons-format'

/*
 * The New lesson wizard's data and rules (05 LW-1 to LW-3), kept apart from
 * the screens so the wording and the checks can be tested on their own.
 */

export const WIZARD_STEPS = ['Course and students', 'Topic and time', 'Review and schedule'] as const

export const TITLE_MAX = 160
export const MAX_SERIES = 52

export type RepeatKind = 'none' | 'weekly' | 'biweekly' | 'custom'
export type RepeatEnd = 'after' | 'on'

export type WizardValues = {
  courseId: string
  studentIds: string[]
  tutorId: string
  topic: string
  /** The plan topic the lesson is linked to, set by a chip. Typing a different topic unlinks it. */
  planTopicId: string | null
  planTopicTitle: string | null
  date: string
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
  date: 'Choose a date.',
  weekdays: 'Choose at least one day.',
  after: 'Choose between 1 and 52 lessons.',
  until: 'Choose an end date after the first lesson.',
} as const

export const DEFAULT_REPEAT_COUNT = 10

/** Opening values: the next whole hour after now in the lesson's zone, and the account's usual lesson length. */
export function emptyWizardValues(input: { zone: string; minutes: number; now?: Date; courseId?: string; tutorId?: string; date?: string; start?: string }): WizardValues {
  const next = nextWholeHour(input.now ?? new Date(), input.zone)
  const date = input.date ?? next.date
  const start = input.start ?? next.time
  return {
    courseId: input.courseId ?? '',
    studentIds: [],
    tutorId: input.tutorId ?? '',
    topic: '',
    planTopicId: null,
    planTopicTitle: null,
    date,
    start,
    end: timeFromMinutes(minutesOf(start) + input.minutes),
    timezone: input.zone,
    repeat: 'none',
    weekdays: [weekdayOf(date)],
    everyWeeks: 1,
    endsMode: 'after',
    after: DEFAULT_REPEAT_COUNT,
    until: '',
  }
}

export function durationOf(values: Pick<WizardValues, 'start' | 'end'>) {
  return minutesOf(values.end) - minutesOf(values.start)
}

/** Changing Starts moves Ends with it, so the length stays (LW-2). */
export function moveStart(values: WizardValues, start: string): Pick<WizardValues, 'start' | 'end'> {
  const length = Math.max(durationOf(values), 15)
  return { start, end: timeFromMinutes(minutesOf(start) + length) }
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

export function validateCourseStep(values: Pick<WizardValues, 'courseId' | 'studentIds' | 'tutorId'>, askTutor: boolean): WizardErrors {
  const errors: WizardErrors = {}
  if (!values.courseId) errors.course = WIZARD_MESSAGES.course
  else if (values.studentIds.length === 0) errors.students = WIZARD_MESSAGES.students
  if (askTutor && values.courseId && !values.tutorId) errors.tutor = WIZARD_MESSAGES.tutor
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

/** "Now" in the lesson's zone as a wall string, so the future check follows the lesson's zone. */
export function validateTimeStep(values: WizardValues, now: Date = new Date()): WizardErrors {
  const errors: WizardErrors = {}
  if (!values.topic.trim()) errors.topic = WIZARD_MESSAGES.topic
  if (!values.date) errors.time = WIZARD_MESSAGES.date
  else if (!values.start || !values.end || durationOf(values) <= 0) errors.time = WIZARD_MESSAGES.endBeforeStart
  else if (durationOf(values) < 15 || durationOf(values) > 240) errors.time = WIZARD_MESSAGES.length
  else if (`${values.date}T${values.start}` <= wallLocal(now, values.timezone)) errors.time = WIZARD_MESSAGES.past
  if (values.repeat !== 'none') {
    if (values.weekdays.length === 0) errors.repeat = WIZARD_MESSAGES.weekdays
    else if (values.endsMode === 'after' && !(Number.isInteger(values.after) && values.after >= 1 && values.after <= MAX_SERIES)) errors.repeat = WIZARD_MESSAGES.after
    else if (values.endsMode === 'on' && (!values.until || values.until < values.date)) errors.repeat = WIZARD_MESSAGES.until
  }
  return errors
}

export function startsAtLocal(values: Pick<WizardValues, 'date' | 'start'>) {
  return `${values.date}T${values.start}`
}

export function toClashInput(values: WizardValues, tutorId: string): ClashInput {
  return {
    course_id: values.courseId,
    ...(tutorId ? { tutor_id: tutorId } : {}),
    student_ids: values.studentIds,
    timezone: values.timezone,
    starts_at_local: startsAtLocal(values),
    duration_minutes: durationOf(values),
    repeat: repeatOf(values),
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
    duration_minutes: durationOf(values),
    repeat: repeatOf(values),
  }
}

/** Something was typed or chosen, so closing the wizard asks "Discard this lesson?". */
export function wizardIsDirty(values: WizardValues, start: WizardValues, step: number) {
  return step > 0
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
