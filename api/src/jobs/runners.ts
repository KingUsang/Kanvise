import { supabase } from '../lib/supabase'
import { lessonWords } from '../lib/join-links'
import { notifyAssignmentDeadline, notifyClassCancelled, notifyLiveClassReminder, notifyMockPublished, notifyStartingCheckFinished, notifyTutorLessonStartReminder } from '../notifications/triggers'
import { deliverHomeworkQuizNotification, type HomeworkQuizNotificationPayload } from '../notifications/homework-quizzes'
import { deliverAccountLifecycleJob, type AccountLifecycleJob } from '../notifications/account-lifecycle'
import { deliverLessonLifecycleJob, type LessonLifecycleJob } from '../notifications/lesson-lifecycle'
import { deliverLessonExceptionJob, LESSON_EXCEPTION_NOTIFY_JOB, type LessonExceptionJob } from '../notifications/lesson-exceptions'
import {
  loadLessonSummaryNotification,
  loadRecordingNotification,
  loadSummaryToWrite,
  notifyLessonMissed,
  notifyLessonSummaryCompleted,
  notifyLessonSummaryEdited,
  notifyRecordingFailed,
  notifyRecordingReadyStudentBatch,
  notifyRecordingReadyTutor,
  notifySummaryToWrite,
  type LessonPayload,
  type RecordingPayload,
  type SummaryToWritePayload,
} from '../notifications/summary-recording'
import { jobsRepository, type JobsRepository } from './repository'
import { durableJobStore, type DurableJob, type DurableJobHandlers, type DurableJobStore } from './durable-jobs'
import { DATA_EXPORT_READY_JOB, prepareDataExport } from '../notifications/data-export'

type Logger = Pick<Console, 'info' | 'error' | 'warn'>
type Delivery = { failures: unknown[] }

export type JobsDependencies = {
  repository: JobsRepository
  notifyMock: typeof notifyMockPublished
  notifyClass: typeof notifyLiveClassReminder
  notifyAssignment: typeof notifyAssignmentDeadline
  notifyCancelled: typeof notifyClassCancelled
  notifyStartingCheckFinished: typeof notifyStartingCheckFinished
  loadStartingCheckFinished: typeof loadStartingCheckFinished
  notifyTutorLessonStart: typeof notifyTutorLessonStartReminder
  loadTutorLessonStart: typeof loadTutorLessonStart
  enqueue: DurableJobStore['enqueue']
  logger: Logger
}

const defaults: JobsDependencies = {
  repository: jobsRepository,
  notifyMock: notifyMockPublished,
  notifyClass: notifyLiveClassReminder,
  notifyAssignment: notifyAssignmentDeadline,
  notifyCancelled: notifyClassCancelled,
  notifyStartingCheckFinished,
  loadStartingCheckFinished,
  notifyTutorLessonStart: notifyTutorLessonStartReminder,
  loadTutorLessonStart,
  enqueue: (input) => durableJobStore.enqueue(input),
  logger: console,
}

function summary(name: string, processed: number, failures: number) {
  return { name, processed, failures }
}

export const MOCK_NOTIFY_JOB = 'notify_mock_published'
export const LIVE_CLASS_REMINDER_JOB = 'notify_live_class_reminder'
// Queued by the cancel_live_class_with_outbox RPC in the same transaction as the cancellation.
export const CLASS_CANCELLED_NOTIFY_JOB = 'notify_class_cancelled'
export const LESSON_LIFECYCLE_NOTIFY_JOB = 'notify_lesson_lifecycle'
export const STARTING_CHECK_FINISHED_NOTIFY_JOB = 'notify_starting_check_finished'
export const TUTOR_LESSON_START_REMINDER_JOB = 'notify_tutor_lesson_start'
export const LESSON_SUMMARY_NOTIFY_JOB = 'notify_lesson_summary'
export const SUMMARY_TO_WRITE_NOTIFY_JOB = 'notify_summary_to_write'
export const RECORDING_LIFECYCLE_NOTIFY_JOB = 'notify_recording_lifecycle'
export const HOMEWORK_QUIZ_NOTIFY_JOB = 'notify_homework_quiz'
export const ACCOUNT_LIFECYCLE_NOTIFY_JOB = 'notify_account_lifecycle'

export type StartingCheckFinishedPayload = { schoolId: string; checkId: string; studentId: string }
export type StartingCheckFinishedNotification = Parameters<typeof notifyStartingCheckFinished>[0]
export type TutorLessonStartPayload = { id: string; schoolId: string; tutorId: string; startsAt: string }
export type TutorLessonStartNotification = Parameters<typeof notifyTutorLessonStartReminder>[0]

export async function loadStartingCheckFinished(payload: StartingCheckFinishedPayload): Promise<StartingCheckFinishedNotification | null> {
  const db = supabase as any
  const { data: check, error: checkError } = await db.from('starting_checks')
    .select('id, course_id').eq('school_id', payload.schoolId).eq('id', payload.checkId).maybeSingle()
  if (checkError) throw checkError
  if (!check) return null
  const [course, assignments, profile] = await Promise.all([
    db.from('courses').select('name').eq('school_id', payload.schoolId).eq('id', check.course_id).maybeSingle(),
    db.from('tutor_course_assignments').select('tutor_id').eq('school_id', payload.schoolId).eq('course_id', check.course_id),
    db.from('user_profiles').select('first_name, last_name').eq('school_id', payload.schoolId).eq('id', payload.studentId).maybeSingle(),
  ])
  if (course.error) throw course.error
  if (assignments.error) throw assignments.error
  if (profile.error) throw profile.error
  return {
    id: check.id,
    schoolId: payload.schoolId,
    courseId: check.course_id,
    tutorIds: [...new Set<string>((assignments.data || [])
      .map((row: any) => row.tutor_id)
      .filter((id: unknown): id is string => typeof id === 'string'))],
    studentName: [profile.data?.first_name, profile.data?.last_name].filter(Boolean).join(' ') || 'Student',
    courseName: course.data?.name || 'your course',
  }
}

const LESSON_START_ELIGIBLE_STATUSES = ['scheduled', 'starting', 'ready', 'live']

export async function loadTutorLessonStart(payload: TutorLessonStartPayload): Promise<TutorLessonStartNotification | null> {
  const db = supabase as any
  const { data: lesson, error: lessonError } = await db.from('live_classes')
    .select('id, school_id, tutor_id, title, scheduled_at, timezone, course_id, status, lesson_started_at')
    .eq('school_id', payload.schoolId).eq('id', payload.id).maybeSingle()
  if (lessonError) throw lessonError
  if (!lesson || !LESSON_START_ELIGIBLE_STATUSES.includes(lesson.status) || lesson.lesson_started_at
    || lesson.tutor_id !== payload.tutorId || Date.parse(lesson.scheduled_at) !== Date.parse(payload.startsAt)
    || Date.parse(lesson.scheduled_at) > Date.now()) return null

  const { data: presence, error: presenceError } = await db.from('lesson_presence').select('id')
    .eq('lesson_id', lesson.id).eq('person_id', lesson.tutor_id).is('left_at', null).limit(1).maybeSingle()
  if (presenceError) throw presenceError
  if (presence) return null

  const [course, school] = await Promise.all([
    // A one-off lesson has no course; it is named by its own title, as its hidden course used to be.
    lesson.course_id
      ? db.from('courses').select('name').eq('school_id', payload.schoolId).eq('id', lesson.course_id).maybeSingle()
      : Promise.resolve({ data: { name: lesson.title }, error: null }),
    db.from('schools').select('timezone').eq('id', payload.schoolId).maybeSingle(),
  ])
  if (course.error) throw course.error
  if (school.error) throw school.error
  const zone = lesson.timezone || school.data?.timezone || 'UTC'
  return {
    id: lesson.id,
    schoolId: lesson.school_id,
    tutorId: lesson.tutor_id,
    title: lesson.title,
    courseName: course.data?.name || 'Your course',
    startsAt: lesson.scheduled_at,
    time: lessonWords(lesson.scheduled_at, zone).time,
  }
}

export async function runMockPublicationJob(now = new Date(), dependencies = defaults) {
  const mocks = await dependencies.repository.claimDueMocks(now, 50)
  let failures = 0
  for (const mock of mocks) {
    try {
      // Direct links have no centre recipients. Combination recipients are
      // resolved at dashboard access time, so never blast this to a whole
      // programme while a precise notification query is absent.
      if (mock.audienceScope === 'direct_link' || mock.audienceScope === 'combination') {
        await dependencies.repository.markMockPublicationNotified(mock.id)
        continue
      }
      // Delivery runs as a durable job with its own retries and backoff, so a
      // mock whose delivery keeps failing cannot hold a slot in this page forever.
      await dependencies.enqueue({ jobType: MOCK_NOTIFY_JOB, dedupeKey: `${MOCK_NOTIFY_JOB}:${mock.id}`, payload: { ...mock } })
    } catch (error) {
      failures += 1
      dependencies.logger.error('job.mock_publication.item_failed', { mockId: mock.id, error })
    }
  }
  const result = summary('mock_publication', mocks.length, failures)
  dependencies.logger.info('job.mock_publication.complete', result)
  return result
}

export async function runTimetableMaterializationJob(dependencies = defaults) {
  try {
    const created = await dependencies.repository.materializeTimetableClasses(84)
    const result = summary('timetable_materialization', created, 0)
    dependencies.logger.info('job.timetable_materialization.complete', result)
    return result
  } catch (error) {
    dependencies.logger.error('job.timetable_materialization.failed', { error })
    return summary('timetable_materialization', 0, 1)
  }
}

export async function runLiveClassReminderJob(now = new Date(), dependencies = defaults) {
  // The scheduler runs every five minutes, but a process restart or a delayed
  // tick can move a class past the old 10-minute lower bound permanently. Keep
  // the upper bound bounded while allowing unsent upcoming classes to catch up.
  const start = now
  const end = new Date(now.getTime() + 15 * 60_000)
  const classes = await dependencies.repository.findDueLiveClasses(start, end, 50)
  let failures = 0
  for (const liveClass of classes) {
    try {
      await dependencies.enqueue({ jobType: LIVE_CLASS_REMINDER_JOB, dedupeKey: `${LIVE_CLASS_REMINDER_JOB}:${liveClass.id}`, payload: { ...liveClass } })
    } catch (error) {
      failures += 1
      dependencies.logger.error('job.live_class_reminder.item_failed', { liveClassId: liveClass.id, error })
    }
  }
  const result = summary('live_class_reminder', classes.length, failures)
  dependencies.logger.info('job.live_class_reminder.complete', result)
  return result
}

export async function runTutorLessonStartReminderJob(now = new Date(), dependencies = defaults) {
  const start = new Date(now.getTime() - 5 * 60_000)
  const lessons = await dependencies.repository.findDueTutorLessonStarts(start, now, 50)
  let failures = 0
  for (const lesson of lessons) {
    try {
      await dependencies.enqueue({
        jobType: TUTOR_LESSON_START_REMINDER_JOB,
        dedupeKey: `${TUTOR_LESSON_START_REMINDER_JOB}:${lesson.id}`,
        payload: { id: lesson.id, schoolId: lesson.schoolId, tutorId: lesson.tutorId, startsAt: lesson.startsAt },
      })
    } catch (error) {
      failures += 1
      dependencies.logger.error('job.tutor_lesson_start.item_failed', { lessonId: lesson.id, error })
    }
  }
  const result = summary('tutor_lesson_start', lessons.length, failures)
  dependencies.logger.info('job.tutor_lesson_start.complete', result)
  return result
}

export async function runAssignmentDeadlineJob(now = new Date(), dependencies = defaults) {
  const start = new Date(now.getTime() + 24 * 60 * 60_000)
  const end = new Date(now.getTime() + 25 * 60 * 60_000)
  const assignments = await dependencies.repository.findDueAssignments(start, end, 50)
  let failures = 0
  for (const assignment of assignments) {
    if (assignment.recipientIds.length === 0) continue
    try {
      const delivery = await dependencies.notifyAssignment({ ...assignment }) as Delivery
      failures += delivery.failures.length
    } catch (error) {
      failures += 1
      dependencies.logger.error('job.assignment_deadline.item_failed', { assignmentId: assignment.id, error })
    }
  }
  const result = summary('assignment_deadline', assignments.length, failures)
  dependencies.logger.info('job.assignment_deadline.complete', result)
  return result
}

/** NTF-304: select overdue summaries, then let the durable worker re-check the
 * lesson and summary state before notifying the current Tutor. */
export async function runSummaryToWriteJob(now = new Date(), dependencies = defaults) {
  const lessons = await dependencies.repository.findDueSummaryToWrite(now, 50)
  let failures = 0
  for (const lesson of lessons) {
    try {
      await dependencies.enqueue({
        jobType: SUMMARY_TO_WRITE_NOTIFY_JOB,
        dedupeKey: `${SUMMARY_TO_WRITE_NOTIFY_JOB}:${lesson.schoolId}:${lesson.id}`,
        // The handler (loadSummaryToWrite) reads `lessonId`.
        payload: { schoolId: lesson.schoolId, lessonId: lesson.id },
      })
    } catch (error) {
      failures += 1
      dependencies.logger.error('job.summary_to_write.item_failed', { lessonId: lesson.id, error })
    }
  }
  const result = summary('summary_to_write', lessons.length, failures)
  dependencies.logger.info('job.summary_to_write.complete', result)
  return result
}

export function createGuardedJob(name: string, job: () => Promise<unknown>, logger: Logger = console) {
  let active: Promise<unknown> | null = null
  return {
    run() {
      if (active) {
        logger.warn('job.overlap_skipped', { name })
        return active
      }
      active = job().finally(() => { active = null })
      return active
    },
    async waitForIdle() { await active },
  }
}

async function finishNotification(
  job: DurableJob, failureCount: number, markSent: () => Promise<void>, dependencies: JobsDependencies, label: string,
) {
  if (failureCount === 0) return markSent()
  // Sent channels are recorded in their own ledgers, so a retry only re-attempts
  // the ones that failed. After the last attempt, stop retrying (the failures are
  // logged) so the notification is not re-selected forever.
  if (job.attempts >= job.max_attempts) {
    dependencies.logger.error(`job.${label}.gave_up`, { jobId: job.id, failures: failureCount })
    await markSent()
    // Mark the source row sent so it is not re-selected, then fail the job so the
    // abandoned delivery stays visible: durable_jobs.status = 'failed' with last_error.
    throw new Error(`Gave up after ${job.attempts} attempts with ${failureCount} ${label} delivery failure(s)`)
  }
  throw new Error(`${failureCount} ${label} delivery failure(s)`)
}

export function createNotificationJobHandlers(dependencies = defaults): DurableJobHandlers {
  return {
    [MOCK_NOTIFY_JOB]: async (job) => {
      const mock = job.payload as any
      const delivery = await dependencies.notifyMock(mock) as Delivery
      await finishNotification(job, delivery.failures.length, () => dependencies.repository.markMockPublicationNotified(mock.id), dependencies, 'mock_publication')
    },
    [LIVE_CLASS_REMINDER_JOB]: async (job) => {
      const liveClass = job.payload as any
      const delivery = await dependencies.notifyClass(liveClass) as Delivery
      await finishNotification(job, delivery.failures.length, () => dependencies.repository.markLiveClassReminderSent(liveClass.id), dependencies, 'live_class_reminder')
    },
    [CLASS_CANCELLED_NOTIFY_JOB]: async (job) => {
      // Channel state is stored per recipient, so a retry only re-sends failed channels.
      const delivery = await dependencies.notifyCancelled(job.payload as any) as Delivery
      await finishNotification(job, delivery.failures.length, async () => {}, dependencies, 'class_cancelled')
    },
    [LESSON_LIFECYCLE_NOTIFY_JOB]: async (job) => {
      const delivery = await deliverLessonLifecycleJob(job.payload as unknown as LessonLifecycleJob)
      await finishNotification(job, delivery?.failures.length || 0, async () => {}, dependencies, 'lesson_lifecycle')
    },
    [LESSON_EXCEPTION_NOTIFY_JOB]: async (job) => {
      const delivery = await deliverLessonExceptionJob(job.payload as unknown as LessonExceptionJob)
      await finishNotification(job, delivery?.failures.length || 0, async () => {}, dependencies, 'lesson_exception')
    },
    [STARTING_CHECK_FINISHED_NOTIFY_JOB]: async (job) => {
      const input = await dependencies.loadStartingCheckFinished(job.payload as StartingCheckFinishedPayload)
      if (!input) return
      const delivery = await dependencies.notifyStartingCheckFinished(input) as Delivery
      await finishNotification(job, delivery.failures.length, async () => {}, dependencies, 'starting_check_finished')
    },
    [TUTOR_LESSON_START_REMINDER_JOB]: async (job) => {
      const input = await dependencies.loadTutorLessonStart(job.payload as TutorLessonStartPayload)
      if (!input) return
      const delivery = await dependencies.notifyTutorLessonStart(input) as Delivery
      await finishNotification(job, delivery.failures.length, async () => {}, dependencies, 'tutor_lesson_start')
    },
    [LESSON_SUMMARY_NOTIFY_JOB]: async (job) => {
      const input = await loadLessonSummaryNotification(job.payload as LessonPayload) as any
      if (!input) return
      const delivery = input.kind === 'completed'
        ? await notifyLessonSummaryCompleted(input)
        : input.kind === 'edited'
          ? await notifyLessonSummaryEdited(input)
          : await notifyLessonMissed(input)
      await finishNotification(job, delivery.failures.length, async () => {}, dependencies, 'lesson_summary')
    },
    [SUMMARY_TO_WRITE_NOTIFY_JOB]: async (job) => {
      const input = await loadSummaryToWrite(job.payload as SummaryToWritePayload) as any
      if (!input) return
      const delivery = await notifySummaryToWrite(input)
      await finishNotification(job, delivery.failures.length, async () => {}, dependencies, 'summary_to_write')
    },
    [RECORDING_LIFECYCLE_NOTIFY_JOB]: async (job) => {
      const input = await loadRecordingNotification(job.payload as RecordingPayload) as any
      if (!input) return
      const tutorDelivery = input.status === 'ready'
        ? await notifyRecordingReadyTutor(input)
        : await notifyRecordingFailed(input)
      let failures = tutorDelivery.failures.length
      if (input.status === 'ready' && input.studentIds.length) {
        const studentDelivery = await notifyRecordingReadyStudentBatch(input)
        failures += studentDelivery.failures.length
      }
      await finishNotification(job, failures, async () => {}, dependencies, 'recording_lifecycle')
    },
    [HOMEWORK_QUIZ_NOTIFY_JOB]: async (job) => {
      const delivery = await deliverHomeworkQuizNotification(job.payload as unknown as HomeworkQuizNotificationPayload)
      if (!delivery) return
      await finishNotification(job, delivery.failures.length, async () => {}, dependencies, 'homework_quiz')
    },
    [ACCOUNT_LIFECYCLE_NOTIFY_JOB]: async (job) => {
      const delivery = await deliverAccountLifecycleJob(job.payload as unknown as AccountLifecycleJob)
      if (!delivery) return
      await finishNotification(job, delivery.failures.length, async () => {}, dependencies, 'account_lifecycle')
    },
    [DATA_EXPORT_READY_JOB]: async (job) => {
      await prepareDataExport(job.payload as unknown as { exportId: string; schoolId: string })
    },
  }
}
