import { supabase } from '../lib/supabase'
import { lessonWords } from '../lib/join-links'
import { ensureLessonLink } from '../lib/lesson-links'
import { formatEmailTime } from '../emails/format-email-time'
import { NOT_STARTED_ALERT_MINUTES, WAITING_FRESH_MS } from '../lib/classroom-state'
import { notifyLessonNotStarted, notifyLessonReminder, notifyStudentWaiting, notifyTutorLessonReminder } from '../notifications/triggers'
import { enqueueLessonException, lessonExceptionDedupeKey } from '../notifications/lesson-exceptions'
import { MODEL_LESSON_FILTER } from '../lib/one-off-lessons'

/*
 * The scheduled lesson alerts (07 CR-11, 18 NTF-207, NTF-208, NTF-212). Runs every minute. "Student is waiting" (NTF-211) and
 * "Tutor started" (NTF-209) are sent by the routes, the moment they happen.
 *
 * Nothing here keeps its own "sent" flag. The notification ledgers (in-app row, push and email delivery keys) are the
 * once-per-person-per-lesson guard, so a second tick or a second process sends nothing twice.
 */

const db = supabase as any

export const REMIND_MINUTES = 30
export const REMIND_DAY_MINUTES = 24 * 60

export type AlertLesson = {
  id: string
  school_id: string
  course_id: string | null
  tutor_id: string
  title: string
  scheduled_at: string
  duration_minutes: number
  timezone: string | null
  students_managed: boolean
  status: string
  lesson_started_at: string | null
}

export type AlertsRepository = {
  /** Lessons that could still get a reminder: scheduled, not started, starting within `withinMinutes`. One page of UPCOMING_PAGE at a time, soonest first. */
  upcoming(now: Date, withinMinutes: number, page?: number): Promise<AlertLesson[]>
  /** Scheduled or open lessons whose start time passed between `from` and `to` and that never started. */
  notStarted(from: Date, to: Date): Promise<AlertLesson[]>
  studentIds(lesson: AlertLesson): Promise<string[]>
  /** When the lesson was made or last moved. A reminder is not sent when that was less than the reminder time before the start. */
  lastChangedAt(lessonId: string, fallback: string): Promise<string>
  accountSettings(schoolId: string): Promise<{ remind24h: boolean; timeZone: string | null }>
  tutorFirstName(lessonId: string, tutorId: string): Promise<string>
  courseName(courseId: string | null): Promise<string>
  tutorInRoom(lessonId: string, tutorId: string): Promise<boolean>
  waitingFirstNames(lessonId: string, since: Date): Promise<string[]>
  /** Scheduled lessons whose end has passed without a start, scheduled within NOT_HELD_LOOKBACK_MS; the worker rechecks current state. */
  notHeld?(now: Date): Promise<AlertLesson[]>
  /** Which of these lessons already have a "didn't take place" job, in any state. */
  notHeldAlreadyQueued?(lessons: AlertLesson[]): Promise<Set<string>>
}

/**
 * How far back the "didn't take place" check looks. Without a limit every past lesson that never started came back
 * every minute, and enqueue_durable_job sets a finished job back to pending, so those jobs filled the queue for good.
 */
export const NOT_HELD_LOOKBACK_MS = 24 * 60 * 60_000

export const UPCOMING_PAGE = 200
const MAX_UPCOMING_PAGES = 25

const LESSON_COLUMNS = 'id, school_id, course_id, tutor_id, title, scheduled_at, duration_minutes, timezone, students_managed, status, lesson_started_at'

function rethrow<T>(result: { data: T; error: unknown }): T {
  if (result.error) throw result.error
  return result.data
}

export const alertsRepository: AlertsRepository = {
  async upcoming(now, withinMinutes, page = 0) {
    const end = new Date(now.getTime() + withinMinutes * 60_000)
    return (rethrow(await db.from('live_classes').select(LESSON_COLUMNS)
      .eq('status', 'scheduled').is('lesson_started_at', null).or(MODEL_LESSON_FILTER)
      .gt('scheduled_at', now.toISOString()).lte('scheduled_at', end.toISOString())
      .order('scheduled_at', { ascending: true }).order('id', { ascending: true }).range(page * UPCOMING_PAGE, (page + 1) * UPCOMING_PAGE - 1)) as AlertLesson[] | null) || []
  },
  async notStarted(from, to) {
    return (rethrow(await db.from('live_classes').select(LESSON_COLUMNS)
      .in('status', ['scheduled', 'starting', 'ready', 'live']).is('lesson_started_at', null).or(MODEL_LESSON_FILTER)
      .gte('scheduled_at', from.toISOString()).lte('scheduled_at', to.toISOString())
      .order('scheduled_at', { ascending: true }).limit(200)) as AlertLesson[] | null) || []
  },
  async notHeld(now) {
    return (rethrow(await db.from('live_classes').select(LESSON_COLUMNS)
      .eq('status', 'scheduled').is('lesson_started_at', null).or(MODEL_LESSON_FILTER)
      .gte('scheduled_at', new Date(now.getTime() - NOT_HELD_LOOKBACK_MS).toISOString())
      .lte('scheduled_at', now.toISOString()).order('scheduled_at', { ascending: true }).limit(200)) as AlertLesson[] | null) || []
  },
  async notHeldAlreadyQueued(lessons) {
    if (lessons.length === 0) return new Set<string>()
    const keyToLesson = new Map(lessons.map((lesson) => [notHeldKey(lesson), lesson.id]))
    const rows = rethrow(await db.from('durable_jobs').select('dedupe_key').in('dedupe_key', [...keyToLesson.keys()])) as Array<{ dedupe_key: string }> | null
    return new Set((rows || []).flatMap((row) => { const id = keyToLesson.get(row.dedupe_key); return id ? [id] : [] }))
  },
  async studentIds(lesson) {
    if (lesson.students_managed) {
      const rows = rethrow(await db.from('lesson_students').select('student_id').eq('lesson_id', lesson.id).is('removed_at', null)) as Array<{ student_id: string }> | null
      return (rows || []).map((row) => row.student_id)
    }
    if (!lesson.course_id) return []
    const rows = rethrow(await db.from('enrolments').select('student_id').eq('school_id', lesson.school_id).eq('course_id', lesson.course_id)) as Array<{ student_id: string }> | null
    return [...new Set((rows || []).map((row) => row.student_id))]
  },
  async lastChangedAt(lessonId, fallback) {
    const rows = rethrow(await db.from('lesson_activity').select('created_at').eq('lesson_id', lessonId).in('event', ['created', 'rescheduled'])
      .order('created_at', { ascending: false }).limit(1)) as Array<{ created_at: string }> | null
    return rows?.[0]?.created_at ?? fallback
  },
  async accountSettings(schoolId) {
    const row = rethrow(await db.from('schools').select('remind_students_24h, timezone').eq('id', schoolId).maybeSingle()) as { remind_students_24h: boolean | null; timezone: string | null } | null
    return { remind24h: Boolean(row?.remind_students_24h), timeZone: row?.timezone ?? null }
  },
  async tutorFirstName(_lessonId, tutorId) {
    const row = rethrow(await db.from('user_profiles').select('first_name').eq('id', tutorId).maybeSingle()) as { first_name: string | null } | null
    return row?.first_name || 'Your tutor'
  },
  async courseName(courseId) {
    if (!courseId) return 'Your course'
    const row = rethrow(await db.from('courses').select('name').eq('id', courseId).maybeSingle()) as { name: string | null } | null
    return row?.name || 'Your course'
  },
  async tutorInRoom(lessonId, tutorId) {
    const row = rethrow(await db.from('lesson_presence').select('id').eq('lesson_id', lessonId).eq('person_id', tutorId).is('left_at', null).limit(1).maybeSingle())
    return Boolean(row)
  },
  async waitingFirstNames(lessonId, since) {
    const rows = rethrow(await db.from('lesson_waiting').select('student_id').eq('lesson_id', lessonId).gte('last_seen_at', since.toISOString())) as Array<{ student_id: string }> | null
    const ids = (rows || []).map((row) => row.student_id)
    if (ids.length === 0) return []
    const people = rethrow(await db.from('user_profiles').select('first_name').in('id', ids)) as Array<{ first_name: string | null }> | null
    return (people || []).flatMap((person) => (person.first_name ? [person.first_name] : []))
  },
}

export type AlertsDependencies = {
  repository: AlertsRepository
  remind: typeof notifyLessonReminder
  tutorReminder: typeof notifyTutorLessonReminder
  notStarted: typeof notifyLessonNotStarted
  waiting: typeof notifyStudentWaiting
  /** The student's personal link (made when they have none). */
  linkFor: (lesson: AlertLesson, studentId: string) => Promise<string>
  logger: Pick<Console, 'info' | 'error'>
  enqueueException?: typeof enqueueLessonException
}

const defaults: AlertsDependencies = {
  repository: alertsRepository,
  remind: notifyLessonReminder,
  tutorReminder: notifyTutorLessonReminder,
  notStarted: notifyLessonNotStarted,
  waiting: notifyStudentWaiting,
  linkFor: async (lesson, studentId) => (await ensureLessonLink({ schoolId: lesson.school_id, actorId: lesson.tutor_id, lessonId: lesson.id, personId: studentId, role: 'student' })).url,
  logger: console,
  enqueueException: enqueueLessonException,
}

/**
 * Student reminders at the CFG-L Remind students time: 30 minutes before, and 24 hours before when that is on.
 * A lesson made or moved less than that long before its start gets no reminder (the booking message has the time).
 */
export async function runLessonReminders(now = new Date(), dependencies: AlertsDependencies = defaults) {
  const { repository } = dependencies
  let sent = 0
  let failures = 0
  // Every page, so the 24 hour reminder of a lesson beyond the first 200 is not skipped.
  const lessons: AlertLesson[] = []
  for (let page = 0; page < MAX_UPCOMING_PAGES; page += 1) {
    const batch = await repository.upcoming(now, REMIND_DAY_MINUTES, page)
    lessons.push(...batch)
    if (batch.length < UPCOMING_PAGE) break
  }
  for (const lesson of lessons) {
    try {
      const start = Date.parse(lesson.scheduled_at)
      const minutesAway = (start - now.getTime()) / 60_000
      const settings = await repository.accountSettings(lesson.school_id)
      const changedAt = Date.parse(await repository.lastChangedAt(lesson.id, lesson.scheduled_at))
      const due: Array<{ day: boolean }> = []
      // The 30 minute reminder is due from 30 minutes before the start; the 24 hour one before that.
      if (minutesAway <= REMIND_MINUTES && start - changedAt >= REMIND_MINUTES * 60_000) due.push({ day: false })
      if (settings.remind24h && minutesAway > REMIND_MINUTES && start - changedAt >= REMIND_DAY_MINUTES * 60_000) due.push({ day: true })
      if (due.length === 0) continue
      const zone = lesson.timezone || settings.timeZone || 'UTC'
      const { time } = lessonWords(lesson.scheduled_at, zone)
      // A one-off lesson has no course; it is named by its title, as its hidden course used to be.
      const courseName = lesson.course_id ? await repository.courseName(lesson.course_id) : lesson.title
      // NTF-208 is independent of student enrolment: the assigned tutor is a
      // current account member and must receive their reminder unless already
      // present in the classroom.
      if (due.some(({ day }) => !day) && !(await repository.tutorInRoom(lesson.id, lesson.tutor_id))) {
        const result = await dependencies.tutorReminder({
          id: lesson.id, schoolId: lesson.school_id, tutorId: lesson.tutor_id, title: lesson.title,
          courseName, startsAt: lesson.scheduled_at, time,
        })
        sent += result.inAppCreated
        failures += result.failures.length
      }
      const studentIds = await repository.studentIds(lesson)
      if (studentIds.length === 0) continue
      const tutorFirstName = await repository.tutorFirstName(lesson.id, lesson.tutor_id)
      const links = new Map<string, string>()
      for (const studentId of studentIds) links.set(studentId, await dependencies.linkFor(lesson, studentId))
      for (const { day } of due) {
        const result = await dependencies.remind({
          id: lesson.id, schoolId: lesson.school_id, studentIds, tutorFirstName, title: lesson.title, courseName,
          startsAt: lesson.scheduled_at, time, day, joinUrlFor: (id) => links.get(id) || '',
        })
        sent += result.inAppCreated
        failures += result.failures.length
      }
    } catch (error) {
      failures += 1
      dependencies.logger.error('job.lesson_reminder.item_failed', { lessonId: lesson.id, error })
    }
  }
  return { sent, failures }
}

/** NTF-212: 10 minutes after the start time the lesson still has not started and the tutor is not in the room. */
export async function runLessonNotStarted(now = new Date(), dependencies: AlertsDependencies = defaults) {
  const { repository } = dependencies
  const from = new Date(now.getTime() - 120 * 60_000)
  const to = new Date(now.getTime() - NOT_STARTED_ALERT_MINUTES * 60_000)
  let sent = 0
  let failures = 0
  for (const lesson of await repository.notStarted(from, to)) {
    try {
      if (await repository.tutorInRoom(lesson.id, lesson.tutor_id)) continue
      const settings = await repository.accountSettings(lesson.school_id)
      const { time } = lessonWords(lesson.scheduled_at, lesson.timezone || settings.timeZone || 'UTC')
      const waitingFirstNames = await repository.waitingFirstNames(lesson.id, new Date(now.getTime() - WAITING_FRESH_MS))
      const result = await dependencies.notStarted({
        id: lesson.id,
        schoolId: lesson.school_id,
        tutorId: lesson.tutor_id,
        title: lesson.title,
        courseName: lesson.course_id ? await repository.courseName(lesson.course_id) : lesson.title,
        startsAt: lesson.scheduled_at,
        time,
        emailTime: formatEmailTime(lesson.scheduled_at, lesson.timezone || settings.timeZone || 'UTC'),
        waitingFirstNames,
      })
      sent += result.pushSent + result.inAppCreated
      failures += result.failures.length
    } catch (error) {
      failures += 1
      dependencies.logger.error('job.lesson_not_started.item_failed', { lessonId: lesson.id, error })
    }
  }
  return { sent, failures }
}

/**
 * NTF-211 at the start time: a student is on the waiting screen and the lesson has not started. (When the student arrives
 * after the start time the route sends it at once.) The ledger makes it once per lesson.
 */
export async function runStudentWaiting(now = new Date(), dependencies: AlertsDependencies = defaults) {
  const { repository } = dependencies
  let sent = 0
  let failures = 0
  for (const lesson of await repository.notStarted(new Date(now.getTime() - 120 * 60_000), now)) {
    try {
      const names = await repository.waitingFirstNames(lesson.id, new Date(now.getTime() - WAITING_FRESH_MS))
      if (names.length === 0 || await repository.tutorInRoom(lesson.id, lesson.tutor_id)) continue
      const settings = await repository.accountSettings(lesson.school_id)
      const { time } = lessonWords(lesson.scheduled_at, lesson.timezone || settings.timeZone || 'UTC')
      const result = await dependencies.waiting({ id: lesson.id, schoolId: lesson.school_id, tutorId: lesson.tutor_id, studentFirstName: names[0], time })
      sent += result.inAppCreated
      failures += result.failures.length
    } catch (error) {
      failures += 1
      dependencies.logger.error('job.student_waiting.item_failed', { lessonId: lesson.id, error })
    }
  }
  return { sent, failures }
}

/** NTF-214: once a scheduled lesson ends without a start, queue the Tutor Page/push notice. */
function notHeldKey(lesson: AlertLesson) {
  return lessonExceptionDedupeKey({ kind: 'lesson_not_held', schoolId: lesson.school_id, lessonId: lesson.id })
}

export async function runLessonNotHeld(now = new Date(), dependencies: AlertsDependencies = defaults) {
  const ended = (dependencies.repository.notHeld ? await dependencies.repository.notHeld(now) : [])
    .filter((lesson) => Date.parse(lesson.scheduled_at) + 60_000 * lesson.duration_minutes <= now.getTime())
  // A lesson is queued once. Queuing it again would set its finished job back to pending (enqueue_durable_job).
  const alreadyQueued = dependencies.repository.notHeldAlreadyQueued ? await dependencies.repository.notHeldAlreadyQueued(ended) : new Set<string>()
  let queued = 0
  for (const lesson of ended) {
    if (alreadyQueued.has(lesson.id)) continue
    try {
      await (dependencies.enqueueException || enqueueLessonException)({ kind: 'lesson_not_held', schoolId: lesson.school_id, lessonId: lesson.id })
      queued += 1
    } catch (error) {
      dependencies.logger.error('job.lesson_not_held.enqueue_failed', { lessonId: lesson.id, error })
    }
  }
  return { queued }
}

export async function runLessonAlertsJob(now = new Date(), dependencies: AlertsDependencies = defaults) {
  const waiting = await runStudentWaiting(now, dependencies)
  const notHeld = await runLessonNotHeld(now, dependencies)
  const reminders = await runLessonReminders(now, dependencies)
  const notStarted = await runLessonNotStarted(now, dependencies)
  dependencies.logger.info('job.lesson_alerts.complete', { reminders, notStarted, waiting, notHeld })
  return { reminders, notStarted, waiting, notHeld }
}
