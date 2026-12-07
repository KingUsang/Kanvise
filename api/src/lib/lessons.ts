import { supabase } from './supabase'
import { isValidTimezone, DEFAULT_REPORTING_TIMEZONE } from './reporting-period'
import { lessonEndsAt, lessonStatusOf, type LessonStatus } from './lesson-status'
import { chunks, loadCoursePeople, loadStudentCards, loadTutorCards, rethrow, type PersonCard } from './product-courses'
import { loadClassroomOpensMinutes } from './account-settings'

/*
 * Reading lessons for the staff Lessons and Calendar pages and for the
 * student's own pages (05, 09 SA-04, SA-05). A lesson is a live_classes row;
 * what surrounds it (students, topic, series, notes, activity) is added here
 * and shaped once, so every route answers with the same lesson.
 */

const db = supabase as any

export const LESSON_COLUMNS =
  'id, school_id, course_id, tutor_id, title, scheduled_at, duration_minutes, status, timezone, plan_topic_id, series_id, occurrence_date, cancelled_at, started_at, ended_at, created_at, access_mode, students_managed, lesson_started_at'

export type LessonRow = {
  lesson_started_at?: string | null
  id: string
  school_id: string
  course_id: string | null
  tutor_id: string
  title: string
  scheduled_at: string
  duration_minutes: number
  status: string
  timezone: string | null
  plan_topic_id: string | null
  series_id: string | null
  occurrence_date: string | null
  cancelled_at: string | null
  started_at: string | null
  ended_at: string | null
  created_at: string
  access_mode: string
  students_managed: boolean
}

export type PersonOut = { id: string; first_name: string; last_name: string }
const personOut = (card: PersonCard): PersonOut => ({ id: card.id, first_name: card.first_name, last_name: card.last_name })

export type CourseLite = { id: string; name: string; subject: string | null; colour: string | null; status: string; is_sample: boolean; kind: string }

export type LessonContext = {
  now: Date
  opens: number
  zone: string
  courses: Map<string, CourseLite>
  tutors: Map<string, PersonCard>
  students: Map<string, PersonCard[]>
  topics: Map<string, { id: string; title: string }>
  recapped: Set<string>
  /** Lessons the tutor marked missed because nobody came (08 SM-06). */
  missed: Set<string>
}

/** The account's zone: its saved zone when valid, else Lagos. */
export async function accountZone(accountId: string) {
  const school = rethrow(await db.from('schools').select('timezone').eq('id', accountId).maybeSingle()) as { timezone?: string | null } | null
  return isValidTimezone(school?.timezone) ? (school?.timezone as string) : DEFAULT_REPORTING_TIMEZONE
}

async function loadCourses(accountId: string, ids: string[]) {
  const out = new Map<string, CourseLite>()
  for (const part of chunks([...new Set(ids)])) {
    for (const row of (rethrow(await db.from('courses').select('id, name, subject, colour, status, is_sample, kind')
      .eq('school_id', accountId).in('id', part)) as CourseLite[] | null) || []) out.set(row.id, row)
  }
  return out
}

/**
 * The students of each lesson. A lesson made by the lesson commands
 * (students_managed) has its own rows, even when none are left. An older lesson
 * has none, so it falls back to the enrolled students of its course (design
 * D6). A person who was taken off a lesson is not returned.
 */
async function loadLessonStudents(accountId: string, rows: LessonRow[]) {
  const out = new Map<string, PersonCard[]>()
  const ids = rows.map((row) => row.id)
  const rowsByLesson = new Map<string, string[]>()
  for (const part of chunks(ids)) {
    for (const row of (rethrow(await db.from('lesson_students').select('lesson_id, student_id')
      .eq('school_id', accountId).is('removed_at', null).in('lesson_id', part)) as Array<{ lesson_id: string; student_id: string }> | null) || []) {
      rowsByLesson.set(row.lesson_id, [...(rowsByLesson.get(row.lesson_id) || []), row.student_id])
    }
  }
  const legacy = rows.filter((row) => row.course_id && !row.students_managed && !rowsByLesson.has(row.id))
  const people = legacy.length ? await loadCoursePeople(accountId, [...new Set(legacy.map((row) => row.course_id as string))]) : null
  const cards = await loadStudentCards(accountId, [...new Set([...rowsByLesson.values()].flat())])
  for (const row of rows) {
    const list = rowsByLesson.get(row.id)
    if (list) out.set(row.id, list.flatMap((id) => (cards.has(id) ? [cards.get(id) as PersonCard] : [])))
    else if (!row.students_managed && people && row.course_id) out.set(row.id, (people.students.get(row.course_id) || []).filter((student) => student.state === 'enrolled'))
    else out.set(row.id, [])
  }
  for (const list of out.values()) list.sort((a, b) => `${a.first_name} ${a.last_name}`.localeCompare(`${b.first_name} ${b.last_name}`) || a.id.localeCompare(b.id))
  return out
}

export async function loadLessonContext(accountId: string, rows: LessonRow[], options: { students?: boolean } = {}): Promise<LessonContext> {
  const [opens, zone, courses, tutors, topics, recapped, students] = await Promise.all([
    loadClassroomOpensMinutes(accountId),
    accountZone(accountId),
    loadCourses(accountId, rows.flatMap((row) => (row.course_id ? [row.course_id] : []))),
    loadTutorCards(accountId, rows.map((row) => row.tutor_id)),
    (async () => {
      const out = new Map<string, { id: string; title: string }>()
      const ids = [...new Set(rows.flatMap((row) => (row.plan_topic_id ? [row.plan_topic_id] : [])))]
      for (const part of chunks(ids)) {
        for (const row of (rethrow(await db.from('plan_topics').select('id, title').eq('school_id', accountId).in('id', part)) as Array<{ id: string; title: string }> | null) || []) out.set(row.id, row)
      }
      return out
    })(),
    (async () => {
      const out = { recapped: new Set<string>(), missed: new Set<string>() }
      const ended = rows.filter((row) => row.status === 'completed' || row.status === 'interrupted').map((row) => row.id)
      for (const part of chunks(ended)) {
        for (const row of (rethrow(await db.from('live_class_recaps').select('live_class_id, published_at, missed_at')
          .eq('school_id', accountId).in('live_class_id', part)) as Array<{ live_class_id: string; published_at: string | null; missed_at: string | null }> | null) || []) {
          if (row.published_at) out.recapped.add(row.live_class_id)
          if (row.missed_at) out.missed.add(row.live_class_id)
        }
      }
      return out
    })(),
    options.students === false ? Promise.resolve(new Map<string, PersonCard[]>()) : loadLessonStudents(accountId, rows),
  ])
  return { now: new Date(), opens, zone, courses, tutors, students, topics, recapped: recapped.recapped, missed: recapped.missed }
}

export type LessonOut = {
  id: string
  title: string
  scheduled_at: string
  ends_at: string
  duration_minutes: number
  timezone: string
  status: LessonStatus
  starting_soon: boolean
  cancelled_at: string | null
  /** kind is 'lesson_only' for a one-off lesson's hidden course: the web shows "One lesson" and no course link. */
  course: { id: string; name: string; subject: string | null; colour: string | null; kind: string } | null
  tutor: PersonOut | null
  students: { count: number; items: PersonOut[] }
  topic: { id: string; title: string } | null
  series_id: string | null
  occurrence_date: string | null
}

/** One lesson as the staff pages read it. At most `studentItems` student names, the rest only counted. */
export function shapeLesson(row: LessonRow, context: LessonContext, studentItems = 3): LessonOut {
  const derived = lessonStatusOf(row, context.now, context.opens, context.recapped.has(row.id), context.missed.has(row.id))
  const course = row.course_id ? context.courses.get(row.course_id) : undefined
  const tutor = context.tutors.get(row.tutor_id)
  const students = context.students.get(row.id) || []
  return {
    id: row.id,
    title: row.title,
    scheduled_at: row.scheduled_at,
    ends_at: lessonEndsAt(row).toISOString(),
    duration_minutes: row.duration_minutes,
    timezone: row.timezone || context.zone,
    status: derived.status,
    starting_soon: derived.starting_soon,
    cancelled_at: row.cancelled_at,
    course: course ? { id: course.id, name: course.name, subject: course.subject, colour: course.colour, kind: course.kind } : null,
    tutor: tutor ? personOut(tutor) : null,
    students: { count: students.length, items: students.slice(0, studentItems).map(personOut) },
    topic: row.plan_topic_id && context.topics.has(row.plan_topic_id) ? { id: row.plan_topic_id, title: (context.topics.get(row.plan_topic_id) as { title: string }).title } : null,
    series_id: row.series_id,
    occurrence_date: row.occurrence_date,
  }
}

export { personOut }

/** How a command failure from the database reads to a person. Codes are raised by the lesson functions. */
const LESSON_FAILURES: Record<string, { status: number; error: string; field?: string }> = {
  NOT_ALLOWED: { status: 403, error: 'You cannot do that with this lesson.' },
  LESSON_NOT_FOUND: { status: 404, error: 'Lesson not found' },
  LESSON_NOT_EDITABLE: { status: 409, error: 'This lesson can no longer be changed.' },
  COURSE_NOT_AVAILABLE: { status: 409, error: 'This course cannot take lessons now.' },
  TUTOR_NOT_ON_COURSE: { status: 400, error: 'Choose a tutor of this course.', field: 'tutor_id' },
  STUDENT_REQUIRED: { status: 400, error: 'Choose at least one student.', field: 'student_ids' },
  STUDENT_NOT_ON_COURSE: { status: 400, error: 'One of those students is not on this course.', field: 'student_ids' },
  TOPIC_NOT_ON_COURSE: { status: 400, error: 'That topic is not in this course plan.', field: 'plan_topic_id' },
  TITLE_REQUIRED: { status: 400, error: 'Add a lesson topic.', field: 'title' },
  INVALID_DURATION: { status: 400, error: 'A lesson is 15 minutes to 4 hours long.', field: 'duration_minutes' },
  INVALID_TIMEZONE: { status: 400, error: 'Choose a valid time zone.', field: 'timezone' },
  INVALID_REPEAT: { status: 400, error: 'Check how the lesson repeats.', field: 'repeat' },
  TOO_MANY_LESSONS: { status: 400, error: 'A series can have at most 52 lessons.', field: 'repeat' },
  NOT_IN_FUTURE: { status: 400, error: 'Choose a time in the future.', field: 'starts_at_local' },
  UNDO_EXPIRED: { status: 409, error: 'It is too late to undo this.' },
  SLOT_TAKEN: { status: 409, error: 'That time is already taken by another lesson of this tutor. Choose a different time.', field: 'starts_at_local' },
  SUMMARY_NOT_AVAILABLE: { status: 409, error: 'This lesson cannot have a summary written now.' },
  SUMMARY_INCOMPLETE: { status: 400, error: 'Add what you covered and at least one comment before completing.' },
  SUMMARY_TOO_LONG: { status: 400, error: 'Keep each section under 5,000 characters.' },
  TOPIC_NOT_FOUND: { status: 400, error: 'That topic is not in this course plan.', field: 'topic_ids' },
  STUDENT_NOT_ON_LESSON: { status: 400, error: 'That student is not on this lesson.', field: 'students' },
  NOT_COMPLETE: { status: 409, error: 'This summary is not complete.' },
  NOBODY_CAME_REQUIRED: { status: 409, error: 'Somebody joined this lesson, so it cannot be marked missed.' },
  NOTES_TOO_LONG: { status: 400, error: 'Keep the note under 20,000 characters.', field: 'body' },
  PLAN_TOO_LONG: { status: 400, error: 'This lesson plan is too long. Shorten it and try again.', field: 'plan' },
  INVALID_PLAN_SOURCE: { status: 400, error: 'Choose where this plan came from.', field: 'source' },
}

/** The response for a raised lesson code, or null when the failure is not one of them (the caller answers 503). */
export function lessonFailure(c: any, error: unknown) {
  const code = String((error as any)?.message || '')
  const known = LESSON_FAILURES[code]
  if (!known) return null
  return c.json({ error: known.error, code, ...(known.field ? { details: { field: known.field } } : {}) }, known.status)
}

export async function loadLessonById(accountId: string, id: string): Promise<LessonRow | null> {
  return rethrow(await db.from('live_classes').select(LESSON_COLUMNS).eq('school_id', accountId).eq('id', id).maybeSingle()) as LessonRow | null
}

/** The next scheduled lesson of each course that has one (Next lesson on the course page and list). */
export async function loadNextLessons(accountId: string, courseIds: string[]) {
  const out = new Map<string, { id: string; title: string; scheduled_at: string; timezone: string | null }>()
  for (const part of chunks([...new Set(courseIds)])) {
    const rows = (rethrow(await db.from('live_classes').select('id, course_id, title, scheduled_at, timezone')
      .eq('school_id', accountId).eq('status', 'scheduled').gte('scheduled_at', new Date().toISOString()).in('course_id', part)
      .order('scheduled_at', { ascending: true }).limit(1000)) as Array<{ id: string; course_id: string; title: string; scheduled_at: string; timezone: string | null }> | null) || []
    for (const row of rows) if (!out.has(row.course_id)) out.set(row.course_id, { id: row.id, title: row.title, scheduled_at: row.scheduled_at, timezone: row.timezone })
  }
  return out
}
