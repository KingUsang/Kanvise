import { supabase } from '../lib/supabase'
import { durableJobStore, type DurableJobStore } from '../jobs/durable-jobs'
import { notificationPath } from './routes'
import { deliverNotification } from './service'
import {
  holdMessage,
  heldMessageBuilders,
  type HeldMessageBuilder,
  type HeldMessageRow,
} from './held-messages'
import type { NotificationEvent, NotificationRecipient, NotificationRequest, NotificationResult } from './types'

/** NTF-201..206 are account-scoped lesson lifecycle events. */
export type LessonLifecycleEvent =
  | 'lesson_scheduled'
  | 'lesson_rescheduled'
  | 'lesson_series_changed'
  | 'student_added_to_lesson'
  | 'student_removed_from_lesson'

export type LessonLifecycleJob = {
  event: LessonLifecycleEvent
  lessonId: string
  schoolId: string
  studentId?: string
  seriesId?: string | null
}

type LessonSnapshot = {
  id: string
  school_id: string
  course_id: string | null
  title: string
  scheduled_at: string
  duration_minutes: number
  status: string
  students_managed: boolean
  series_id: string | null
  course?: { name?: string | null } | null
}

const db = supabase as any

function lifecycleRequest(input: {
  event: LessonLifecycleEvent
  lesson: LessonSnapshot
  studentIds?: string[]
  studentId?: string
  relatedEntityId?: string
}): NotificationRequest<LessonLifecycleEvent> {
  const { event, lesson } = input
  const frontendBase = process.env.FRONTEND_URL?.replace(/\/$/, '')
  if (!frontendBase) throw new Error('FRONTEND_URL is required for notification links')
  const recipients = input.studentId
    ? { recipientIds: [input.studentId] as string[] }
    : input.studentIds
      ? { recipientIds: input.studentIds }
      : { enrolment: { type: 'course' as const, id: lesson.course_id as string } }
  const body = event === 'lesson_scheduled'
    ? `${lesson.title} is booked for ${lesson.scheduled_at}.`
    : event === 'lesson_series_changed'
      ? `Your lessons for ${lesson.title} have changed.`
      : event === 'student_added_to_lesson'
        ? `You have been added to ${lesson.title} on ${lesson.scheduled_at}.`
        : event === 'student_removed_from_lesson'
          ? `You are no longer on ${lesson.title} on ${lesson.scheduled_at}.`
          : `Your lesson ${lesson.title} is now scheduled for ${lesson.scheduled_at}.`
  const title = event === 'lesson_scheduled'
    ? 'New lesson booked'
    : event === 'lesson_series_changed'
      ? 'Lessons changed'
      : event === 'student_added_to_lesson'
        ? 'Added to a lesson'
        : event === 'student_removed_from_lesson'
          ? 'Lesson change'
          : 'Lesson moved'
  return {
    schoolId: lesson.school_id,
    event,
    recipients,
    title,
    body,
    relatedEntityType: lesson.series_id && event === 'lesson_series_changed' ? 'lesson_series' : 'live_class',
    relatedEntityId: input.relatedEntityId || lesson.id,
    emailInput: (recipient: NotificationRecipient) => ({
      firstName: recipient.firstName,
      classTitle: lesson.title,
      courseName: lesson.course?.name || 'Your course',
      startsAt: lesson.scheduled_at,
      actionUrl: `${frontendBase}${notificationPath('classroom', lesson.id)}`,
      subject: title,
      message: body,
    }),
    push: { body, url: notificationPath('classroom', lesson.id) },
  } as NotificationRequest<LessonLifecycleEvent>
}

async function readLesson(lessonId: string, schoolId: string): Promise<LessonSnapshot | null> {
  const { data, error } = await db.from('live_classes')
    .select('id, school_id, course_id, title, scheduled_at, duration_minutes, status, students_managed, series_id, course:courses(name)')
    .eq('id', lessonId).eq('school_id', schoolId).maybeSingle()
  if (error) throw error
  return data as LessonSnapshot | null
}

async function currentStudentIds(lessonId: string, schoolId: string): Promise<string[]> {
  const { data, error } = await db.from('lesson_students').select('student_id')
    .eq('lesson_id', lessonId).eq('school_id', schoolId).is('removed_at', null)
  if (error) throw error
  return ((data || []) as Array<{ student_id: string }>).map((row) => row.student_id)
}

export async function buildLessonLifecycleRequest(row: HeldMessageRow): Promise<NotificationRequest<NotificationEvent> | null> {
  const event = row.event as LessonLifecycleEvent
  const lessonId = typeof row.params.lessonId === 'string' ? row.params.lessonId : null
  if (!lessonId || !['lesson_rescheduled', 'lesson_series_changed', 'student_removed_from_lesson'].includes(event)) return null
  const lesson = await readLesson(lessonId, row.school_id)
  if (!lesson || !lesson.course_id) return null
  if ((event === 'lesson_rescheduled' || event === 'lesson_series_changed') && lesson.status !== 'scheduled') return null
  const studentId = typeof row.params.studentId === 'string' ? row.params.studentId : undefined
  if (event === 'student_removed_from_lesson') {
    if (lesson.status !== 'scheduled' || new Date(lesson.scheduled_at).getTime() + lesson.duration_minutes * 60_000 <= Date.now()) return null
    const students = await currentStudentIds(lesson.id, row.school_id)
    // Re-adding the student before release cancels the stale removal notice.
    if (!studentId || students.includes(studentId)) return null
    return lifecycleRequest({ event, lesson, studentId }) as NotificationRequest<NotificationEvent>
  }
  const studentIds = lesson.students_managed ? await currentStudentIds(lesson.id, row.school_id) : undefined
  if (lesson.students_managed && !studentIds?.length) return null
  return lifecycleRequest({
    event,
    lesson,
    studentIds,
    relatedEntityId: event === 'lesson_series_changed' ? (lesson.series_id || lesson.id) : lesson.id,
  }) as NotificationRequest<NotificationEvent>
}

export function registerLessonLifecycleHeldBuilders() {
  const builder = buildLessonLifecycleRequest as HeldMessageBuilder
  heldMessageBuilders.lesson_rescheduled = builder
  heldMessageBuilders.lesson_series_changed = builder
  heldMessageBuilders.student_removed_from_lesson = builder
}

export async function enqueueLessonLifecycle(
  input: LessonLifecycleJob,
  enqueue: DurableJobStore['enqueue'] = durableJobStore.enqueue,
) {
  return enqueue({
    jobType: 'notify_lesson_lifecycle',
    dedupeKey: `notify_lesson_lifecycle:${input.event}:${input.lessonId}:${input.studentId || input.seriesId || 'lesson'}`,
    payload: input as unknown as Record<string, unknown>,
  })
}

export async function holdLessonLifecycle(
  input: { event: Extract<LessonLifecycleEvent, 'lesson_rescheduled' | 'lesson_series_changed' | 'student_removed_from_lesson'>; schoolId: string; actorId: string; lessonId: string; seriesId?: string | null; studentId?: string },
) {
  registerLessonLifecycleHeldBuilders()
  return holdMessage({
    schoolId: input.schoolId,
    actorId: input.actorId,
    subjectKey: input.studentId
      ? `lesson:${input.lessonId}:student:${input.studentId}`
      : input.seriesId
        ? `lesson-series:${input.seriesId}`
        : `lesson:${input.lessonId}`,
    event: input.event,
    params: { lessonId: input.lessonId, ...(input.studentId ? { studentId: input.studentId } : {}) },
  })
}

export async function deliverLessonLifecycleJob(input: LessonLifecycleJob, deliver = deliverNotification): Promise<NotificationResult | null> {
  const lesson = await readLesson(input.lessonId, input.schoolId)
  if (!lesson || !lesson.course_id) return null
  if (lesson.status !== 'scheduled') return null
  const studentIds = lesson.students_managed ? await currentStudentIds(lesson.id, input.schoolId) : undefined
  if (lesson.students_managed && !studentIds?.length) return null
  return deliver(lifecycleRequest({
    event: input.event,
    lesson,
    studentIds,
    studentId: input.studentId,
    relatedEntityId: input.seriesId && (input.event === 'lesson_scheduled' || input.event === 'lesson_series_changed') ? input.seriesId : lesson.id,
  }))
}
