import { supabase } from '../lib/supabase'
import { listCourseLearnerIds } from '../lib/student-course-access'
import { heldMessageBuilders, type HeldMessageBuilder, type HeldMessageRow } from './held-messages'
import { deliverNotification } from './service'
import { notificationPath } from './routes'
import type { NotificationRecipient, NotificationRequest, NotificationResult } from './types'
import { isModelLesson, oneOffLearnerIds } from '../lib/one-off-lessons'

type Deliver = typeof deliverNotification
const db = supabase as any

function frontendUrl(): string {
  const value = process.env.FRONTEND_URL?.replace(/\/$/, '')
  if (!value) throw new Error('FRONTEND_URL is required for notification links')
  return value
}

function lessonDay(value: string, timezone?: string | null): string {
  return new Intl.DateTimeFormat('en-US', { weekday: 'long', timeZone: timezone || 'UTC' }).format(new Date(value))
}

function personName(row: { first_name?: string | null; last_name?: string | null } | null | undefined, fallback: string) {
  return [row?.first_name, row?.last_name].filter(Boolean).join(' ') || fallback
}

function lessonSummaryCompletedRequest(input: {
  id: string; schoolId: string; studentIds: string[]; tutorName: string; lessonDay: string
}): NotificationRequest<'lesson_summary_completed'> {
  const body = `${input.tutorName} added a summary of ${input.lessonDay}'s lesson.`
  return {
    schoolId: input.schoolId, event: 'lesson_summary_completed',
    recipients: { recipientIds: input.studentIds }, title: `${input.tutorName} added a summary of ${input.lessonDay}'s lesson.`, body,
    relatedEntityType: 'lesson_summary', relatedEntityId: input.id,
    push: { title: 'Lesson summary ready', body, url: notificationPath('learnerLesson', input.id) },
  }
}

export function notifyLessonSummaryCompleted(input: {
  id: string; schoolId: string; studentIds: string[]; tutorName: string; lessonDay: string
}, deliver: Deliver = deliverNotification): Promise<NotificationResult> {
  return deliver(lessonSummaryCompletedRequest(input))
}

export function notifyLessonSummaryEdited(input: {
  id: string; schoolId: string; studentIds: string[]; tutorName: string; lessonDay: string
}, deliver: Deliver = deliverNotification): Promise<NotificationResult> {
  const body = `${input.tutorName} updated the summary of ${input.lessonDay}'s lesson.`
  return deliver({
    schoolId: input.schoolId, event: 'lesson_summary_edited',
    recipients: { recipientIds: input.studentIds }, title: `${input.tutorName} updated the summary of ${input.lessonDay}'s lesson.`, body,
    relatedEntityType: 'lesson_summary', relatedEntityId: input.id,
    channels: { push: false }, push: { body, url: notificationPath('learnerLesson', input.id) },
  })
}

export function notifyLessonMissed(input: {
  id: string; schoolId: string; studentIds: string[]; tutorName: string
}, deliver: Deliver = deliverNotification): Promise<NotificationResult> {
  const body = `You missed today's lesson. ${input.tutorName} will be in touch about the next one.`
  return deliver({
    schoolId: input.schoolId, event: 'lesson_missed', recipients: { recipientIds: input.studentIds },
    title: 'You missed this lesson', body, relatedEntityType: 'live_class', relatedEntityId: input.id,
    channels: { push: false }, push: { body, url: notificationPath('learnerLessons') },
  })
}

export function notifySummaryToWrite(input: {
  id: string; schoolId: string; tutorId: string; title: string; courseName: string; endedAt: string
}, deliver: Deliver = deliverNotification): Promise<NotificationResult> {
  const body = `${input.title} summary from yesterday is still waiting.`
  return deliver({
    schoolId: input.schoolId, event: 'summary_to_write', recipients: { staffIds: [input.tutorId] },
    title: 'Summary still to write', body, relatedEntityType: 'live_class', relatedEntityId: input.id,
    emailInput: (recipient: NotificationRecipient) => ({
      firstName: recipient.firstName, lessonTitle: input.title, courseName: input.courseName,
      endedAt: input.endedAt, summaryUrl: `${frontendUrl()}${notificationPath('lessonSummary', input.id)}`,
    }),
    push: { body, url: notificationPath('lessonSummary', input.id) },
  })
}

export function notifyRecordingReadyTutor(input: {
  id: string; schoolId: string; tutorId: string; title: string
}, deliver: Deliver = deliverNotification): Promise<NotificationResult> {
  return deliver({
    schoolId: input.schoolId, event: 'recording_ready', recipients: { staffIds: [input.tutorId] },
    title: 'Recording ready', body: `The recording of ${input.title} is ready to view.`,
    relatedEntityType: 'live_class_recording', relatedEntityId: input.id,
    channels: { push: false, email: false },
    push: { body: `The recording of ${input.title} is ready to view.`, url: notificationPath('recordings') },
  })
}

export function notifyRecordingReadyStudentBatch(input: {
  id: string; lessonId: string; schoolId: string; studentIds: string[]; lessonDay: string
}, deliver: Deliver = deliverNotification): Promise<NotificationResult> {
  const body = `The recording of ${input.lessonDay}'s lesson is ready to watch.`
  return deliver({
    schoolId: input.schoolId, event: 'recording_ready', recipients: { recipientIds: input.studentIds },
    title: 'Recording ready to watch', body, relatedEntityType: 'live_class_recording', relatedEntityId: input.id,
    channels: { push: false, email: false }, push: { body, url: notificationPath('learnerRecap', input.lessonId) },
  })
}

export function notifyRecordingFailed(input: {
  id: string; schoolId: string; tutorId: string; title: string
}, deliver: Deliver = deliverNotification): Promise<NotificationResult> {
  const body = `The recording of your ${input.title} lesson didn't save.`
  return deliver({
    schoolId: input.schoolId, event: 'recording_failed', recipients: { staffIds: [input.tutorId] },
    title: "Recording didn't save", body, relatedEntityType: 'live_class_recording', relatedEntityId: input.id,
    channelRules: { push: 'recording_failed', email: 'always' }, channels: { email: false },
    push: { body, url: notificationPath('recordings') },
  })
}

type LessonPayload = { schoolId: string; lessonId: string; kind: 'completed' | 'edited' | 'missed' }
type SummaryToWritePayload = { schoolId: string; lessonId: string }
type RecordingPayload = { schoolId: string; recordingId: string; status: 'ready' | 'failed' }

async function lessonContext(schoolId: string, lessonId: string) {
  const { data, error } = await db.from('live_classes')
    .select('id, school_id, course_id, students_managed, title, tutor_id, scheduled_at, ended_at, status, timezone, course:courses!live_classes_course_id_fkey(name), tutor:user_profiles!live_classes_tutor_id_fkey(first_name, last_name)')
    .eq('school_id', schoolId).eq('id', lessonId).maybeSingle()
  if (error) throw error
  return data as any
}

async function audience(schoolId: string, lessonId: string): Promise<string[]> {
  const { data, error } = await db.rpc('lesson_summary_audience', { p_school_id: schoolId, p_lesson_id: lessonId })
  if (error) throw error
  return (data || []).filter((row: any) => row.included).map((row: any) => row.student_id).filter(Boolean)
}

export async function loadLessonSummaryNotification(payload: LessonPayload) {
  const lesson = await lessonContext(payload.schoolId, payload.lessonId)
  if (!lesson || !['completed', 'interrupted'].includes(lesson.status)) return null
  const { data: summary, error: summaryError } = await db.from('lesson_summaries')
    .select('status, edited_at').eq('school_id', payload.schoolId).eq('lesson_id', payload.lessonId).maybeSingle()
  if (summaryError) throw summaryError
  if (payload.kind !== 'missed' && summary?.status !== 'complete') return null
  if (payload.kind === 'missed') {
    const { data: recap, error } = await db.from('live_class_recaps').select('missed_at, missed_let_know')
      .eq('school_id', payload.schoolId).eq('live_class_id', payload.lessonId).maybeSingle()
    if (error) throw error
    if (!recap?.missed_at || !recap.missed_let_know) return null
  }
  const studentIds = await audience(payload.schoolId, payload.lessonId)
  if (!studentIds.length) return null
  const tutor = personName(lesson.tutor, 'Your tutor')
  if (payload.kind === 'missed') return { id: payload.lessonId, schoolId: payload.schoolId, studentIds, tutorName: tutor, kind: payload.kind }
  return { id: payload.lessonId, schoolId: payload.schoolId, studentIds, tutorName: tutor, lessonDay: lessonDay(lesson.scheduled_at, lesson.timezone), kind: payload.kind }
}

/**
 * NTF-301 is released through the shared held-message worker so reopening a
 * summary (Undo) cancels delivery and a later summary state wins for the lesson.
 * The builder re-reads the current summary and audience at release time.
 */
export async function buildLessonSummaryCompletedRequest(
  row: HeldMessageRow,
  load: typeof loadLessonSummaryNotification = loadLessonSummaryNotification,
): Promise<NotificationRequest<'lesson_summary_completed'> | null> {
  if (row.event !== 'lesson_summary_completed') return null
  const lessonId = typeof row.params.lessonId === 'string' ? row.params.lessonId : null
  if (!lessonId) return null
  const input = await load({ schoolId: row.school_id, lessonId, kind: 'completed' })
  if (!input || input.kind !== 'completed') return null
  return lessonSummaryCompletedRequest(input)
}

export function registerSummaryHeldBuilders() {
  heldMessageBuilders.lesson_summary_completed = buildLessonSummaryCompletedRequest as HeldMessageBuilder
}

export async function loadSummaryToWrite(payload: SummaryToWritePayload) {
  const lesson = await lessonContext(payload.schoolId, payload.lessonId)
  if (!lesson || !['completed', 'interrupted'].includes(lesson.status) || !lesson.ended_at
    || Date.parse(lesson.ended_at) > Date.now() - 24 * 60 * 60_000) return null
  const [{ data: summary, error: summaryError }, { data: recap, error: recapError }] = await Promise.all([
    db.from('lesson_summaries').select('status').eq('school_id', payload.schoolId).eq('lesson_id', payload.lessonId).maybeSingle(),
    db.from('live_class_recaps').select('missed_at, closed_without_summary').eq('school_id', payload.schoolId).eq('live_class_id', payload.lessonId).maybeSingle(),
  ])
  if (summaryError) throw summaryError
  if (recapError) throw recapError
  if (summary?.status === 'complete' || recap?.missed_at || recap?.closed_without_summary || !lesson.tutor_id) return null
  return {
    id: payload.lessonId, schoolId: payload.schoolId, tutorId: lesson.tutor_id,
    title: lesson.title, courseName: lesson.course?.name || (!lesson.course_id && lesson.title) || 'Your course', endedAt: lesson.ended_at,
  }
}

export async function loadRecordingNotification(payload: RecordingPayload) {
  const { data: recording, error: recordingError } = await db.from('live_class_recordings')
    .select('id, live_class_id, status').eq('id', payload.recordingId).maybeSingle()
  if (recordingError) throw recordingError
  if (!recording || recording.status !== payload.status) return null
  const lesson = await lessonContext(payload.schoolId, recording.live_class_id)
  if (!lesson || !isModelLesson(lesson) || !lesson.tutor_id) return null
  const result = {
    id: recording.id, lessonId: lesson.id, schoolId: lesson.school_id, tutorId: lesson.tutor_id,
    title: lesson.title, courseId: lesson.course_id, lessonDay: lessonDay(lesson.scheduled_at, lesson.timezone), status: payload.status as RecordingPayload['status'],
  }
  if (payload.status === 'failed') return result
  const [{ data: school, error: schoolError }, learnerIds] = await Promise.all([
    db.from('schools').select('students_can_watch_recordings').eq('id', payload.schoolId).maybeSingle(),
    // A one-off lesson has no course: its students are the people in it.
    lesson.course_id ? listCourseLearnerIds(payload.schoolId, lesson.course_id) : oneOffLearnerIds(payload.schoolId, lesson.id),
  ])
  if (schoolError) throw schoolError
  if (school?.students_can_watch_recordings === false) return { ...result, studentIds: [] }
  const { data: details, error: detailsError } = await db.from('student_details').select('student_id, can_watch_recordings')
    .eq('school_id', payload.schoolId).in('student_id', learnerIds)
  if (detailsError) throw detailsError
  const blocked = new Set((details || []).filter((row: any) => row.can_watch_recordings === false).map((row: any) => row.student_id))
  return { ...result, studentIds: learnerIds.filter((id) => !blocked.has(id)) }
}

export type { LessonPayload, SummaryToWritePayload, RecordingPayload }
