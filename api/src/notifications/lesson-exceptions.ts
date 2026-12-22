import { supabase } from '../lib/supabase'
import { firstNames, loadClassroomLesson, loadLessonStudentIds, type ClassroomLesson } from '../lib/lesson-classroom'
import { joinUrl, linkToken } from '../lib/join-links'
import { durableJobStore } from '../jobs/durable-jobs'
import { isModelLesson } from '../lib/one-off-lessons'
import { deliverNotification } from './service'
import { notificationPath } from './routes'
import { heldMessageBuilders, type HeldMessageBuilder, type HeldMessageRow } from './held-messages'
import type { NotificationEvent, NotificationRecipient, NotificationRequest, NotificationResult } from './types'

export const LESSON_EXCEPTION_NOTIFY_JOB = 'notify_lesson_exception'

export type LessonMessageKind = 'running_late' | 'starting_now' | 'cant_make_it' | 'need_another_time'
export type LessonExceptionKind = 'lesson_not_held' | 'tutor_message' | 'student_message' | 'link_opened_elsewhere'

export type LessonExceptionJob = {
  kind: LessonExceptionKind
  schoolId: string
  lessonId: string
  studentId?: string
  messageKind?: LessonMessageKind
}

const db = supabase as any

function frontendUrl() {
  const value = process.env.FRONTEND_URL?.replace(/\/$/, '')
  if (!value) throw new Error('FRONTEND_URL is required for lesson exception notification links')
  return value
}

function displayTime(lesson: Pick<ClassroomLesson, 'scheduled_at' | 'timezone'>) {
  return new Intl.DateTimeFormat('en-US', { hour: 'numeric', minute: '2-digit', timeZone: lesson.timezone || 'UTC' }).format(new Date(lesson.scheduled_at))
}

function lessonAction(lessonId: string) {
  return notificationPath('classroom', lessonId)
}

function studentLessonsAction() {
  return notificationPath('learnerLessons')
}

export function tutorMessageCopy(kind: Exclude<LessonMessageKind, 'need_another_time'>, tutorName: string) {
  if (kind === 'running_late') return `${tutorName} is running about 10 minutes late. Stay on your lesson page.`
  if (kind === 'starting_now') return `${tutorName} is starting your lesson now.`
  return `${tutorName} can't make today's lesson and will be in touch about a new time.`
}

export function studentMessageCopy(kind: Exclude<LessonMessageKind, 'starting_now'>, studentName: string, time: string) {
  if (kind === 'running_late') return `${studentName} is running late for your ${time} lesson.`
  if (kind === 'cant_make_it') return `${studentName} can't make your ${time} lesson.`
  return `${studentName} needs another time for your ${time} lesson.`
}

export function notifyLessonNotHeld(input: {
  id: string; schoolId: string; tutorId: string; courseName: string; time: string
}, deliver = deliverNotification): Promise<NotificationResult> {
  const body = `Your ${input.time} lesson with ${input.courseName} didn't take place.`
  return deliver({
    schoolId: input.schoolId, event: 'lesson_not_held', recipients: { staffIds: [input.tutorId] },
    title: "My lesson didn't take place", body, relatedEntityType: 'live_class', relatedEntityId: input.id,
    push: { body, url: lessonAction(input.id) },
  })
}

export function notifyTutorLessonMessage(input: {
  id: string; schoolId: string; studentId: string; tutorName: string; lessonTitle: string; courseName: string;
  startsAt: string; kind: Exclude<LessonMessageKind, 'need_another_time'>; joinUrl: string
}, deliver = deliverNotification): Promise<NotificationResult> {
  const body = tutorMessageCopy(input.kind, input.tutorName)
  const cantMake = input.kind === 'cant_make_it'
  const actionUrl = cantMake ? studentLessonsAction() : lessonAction(input.id)
  const actionLabel = cantMake ? 'See your lessons' : 'Join lesson'
  return deliver({
    schoolId: input.schoolId, event: 'tutor_lesson_message', recipients: { recipientIds: [input.studentId] },
    title: `Message from ${input.tutorName}`, body, relatedEntityType: 'live_class', relatedEntityId: `${input.id}:${input.kind}`,
    emailOnlyWithoutPush: true,
    emailInput: (recipient: NotificationRecipient) => ({
      firstName: recipient.firstName, classTitle: input.lessonTitle, courseName: input.courseName,
      startsAt: input.startsAt, actionUrl: cantMake ? `${frontendUrl()}${actionUrl}` : input.joinUrl,
      actionLabel, subject: body.replace(/\.$/, ''), message: body,
    }),
    push: { title: `Message from ${input.tutorName}`, body, url: lessonAction(input.id) },
  })
}

export function notifyStudentLessonMessage(input: {
  id: string; schoolId: string; tutorId: string; studentId: string; studentName: string; lessonTitle: string; courseName: string;
  startsAt: string; kind: Exclude<LessonMessageKind, 'starting_now'>; time: string
}, deliver = deliverNotification): Promise<NotificationResult> {
  const body = studentMessageCopy(input.kind, input.studentName, input.time)
  return deliver({
    schoolId: input.schoolId, event: 'student_lesson_message', recipients: { staffIds: [input.tutorId] },
    title: `${input.studentName}: ${input.kind === 'running_late' ? 'running late' : input.kind === 'cant_make_it' ? "can't make it" : 'needs another time'}`,
    body, relatedEntityType: 'live_class', relatedEntityId: `${input.id}:${input.studentId || input.kind}`,
    emailOnlyWithoutPush: true,
    emailInput: (recipient: NotificationRecipient) => ({
      firstName: recipient.firstName, classTitle: input.lessonTitle, courseName: input.courseName,
      startsAt: input.startsAt, actionUrl: `${frontendUrl()}${lessonAction(input.id)}`,
      actionLabel: 'Open the lesson', subject: body, message: body,
    }),
    push: { title: `${input.studentName}: ${input.kind === 'running_late' ? 'running late' : input.kind === 'cant_make_it' ? "can't make your lesson" : 'needs another time'}`, body, url: lessonAction(input.id) },
  })
}

export function notifyLessonLinkOpenedElsewhere(input: { id: string; schoolId: string; tutorId: string; studentName: string }, deliver = deliverNotification) {
  const body = `${input.studentName}'s link was just opened on another device.`
  return deliver({
    schoolId: input.schoolId, event: 'lesson_link_opened_elsewhere', recipients: { staffIds: [input.tutorId] },
    title: 'A student opened their link elsewhere', body, relatedEntityType: 'live_class', relatedEntityId: `${input.id}:${input.studentName}`,
    channels: { inApp: true, push: false, email: false }, push: { body, url: lessonAction(input.id) },
  })
}

async function courseName(lesson: ClassroomLesson) {
  // A one-off lesson has no course; it is named by its title, as its hidden course used to be.
  if (!lesson.course_id) return lesson.students_managed ? lesson.title : 'your lesson'
  const { data, error } = await db.from('courses').select('name').eq('school_id', lesson.school_id).eq('id', lesson.course_id).maybeSingle()
  if (error) throw error
  return data?.name || lesson.title
}

async function activeTutorInRoom(lessonId: string, tutorId: string) {
  const { data, error } = await db.from('lesson_presence').select('id').eq('lesson_id', lessonId).eq('person_id', tutorId).eq('role', 'tutor').is('left_at', null).limit(1)
  if (error) throw error
  return Boolean(data?.length)
}

async function buildExceptionRequest(input: LessonExceptionJob): Promise<NotificationRequest<NotificationEvent> | null> {
  const lesson = await loadClassroomLesson(input.schoolId, input.lessonId)
  if (!lesson || lesson.status === 'cancelled') return null
  const name = input.studentId ? (await firstNames([input.studentId])).get(input.studentId) || 'A student' : 'A student'
  const time = displayTime(lesson)
  if (input.kind === 'lesson_not_held') {
    if (lesson.lesson_started_at || lesson.status !== 'scheduled' || Date.parse(lesson.scheduled_at) + lesson.duration_minutes * 60_000 > Date.now()) return null
    return notifyLessonNotHeldRequest(lesson, time)
  }
  if (!input.studentId || (input.kind !== 'link_opened_elsewhere' && !input.messageKind)) return null
  if (lesson.ended_at || ['completed', 'ending', 'interrupted'].includes(lesson.status)) return null
  if (!(await loadLessonStudentIds(lesson)).includes(input.studentId)) return null
  if (input.kind === 'link_opened_elsewhere') {
    if (!(await activeTutorInRoom(lesson.id, lesson.tutor_id))) return null
    return notifyLessonLinkOpenedRequest(lesson, name, input.studentId)
  }
  const names = await firstNames([lesson.tutor_id, input.studentId])
  const course = await courseName(lesson)
  if (input.kind === 'tutor_message') {
    const link = await db.from('lesson_join_links').select('id').eq('school_id', lesson.school_id).eq('lesson_id', lesson.id).eq('person_id', input.studentId).eq('role', 'student').is('revoked_at', null).maybeSingle()
    if (link.error) throw link.error
    if (!link.data) return null
    return {
      schoolId: lesson.school_id, event: 'tutor_lesson_message', recipients: { recipientIds: [input.studentId] },
      title: `Message from ${names.get(lesson.tutor_id) || 'Your tutor'}`, body: tutorMessageCopy(input.messageKind as Exclude<LessonMessageKind, 'need_another_time'>, names.get(lesson.tutor_id) || 'Your tutor'),
      relatedEntityType: 'live_class', relatedEntityId: `${lesson.id}:${input.messageKind}`,
      emailOnlyWithoutPush: true,
      emailInput: (recipient) => {
        const body = tutorMessageCopy(input.messageKind as Exclude<LessonMessageKind, 'need_another_time'>, names.get(lesson.tutor_id) || 'Your tutor')
        const cantMake = input.messageKind === 'cant_make_it'
        return { firstName: recipient.firstName, classTitle: lesson.title, courseName: course, startsAt: lesson.scheduled_at, actionUrl: cantMake ? `${frontendUrl()}${studentLessonsAction()}` : joinUrl(linkToken(link.data.id)), actionLabel: cantMake ? 'See your lessons' : 'Join lesson', subject: body.replace(/\.$/, ''), message: body }
      },
      push: { title: `Message from ${names.get(lesson.tutor_id) || 'Your tutor'}`, body: tutorMessageCopy(input.messageKind as Exclude<LessonMessageKind, 'need_another_time'>, names.get(lesson.tutor_id) || 'Your tutor'), url: lessonAction(lesson.id) },
    } as NotificationRequest<NotificationEvent>
  }
  const studentName = names.get(input.studentId) || 'A student'
  return {
    schoolId: lesson.school_id, event: 'student_lesson_message', recipients: { staffIds: [lesson.tutor_id] },
    title: `${studentName} sent a lesson message`, body: studentMessageCopy(input.messageKind as Exclude<LessonMessageKind, 'starting_now'>, studentName, time),
    relatedEntityType: 'live_class', relatedEntityId: `${lesson.id}:${input.studentId}:${input.messageKind}`,
    emailOnlyWithoutPush: true,
    emailInput: (recipient) => { const body = studentMessageCopy(input.messageKind as Exclude<LessonMessageKind, 'starting_now'>, studentName, time); return { firstName: recipient.firstName, classTitle: lesson.title, courseName: course, startsAt: lesson.scheduled_at, actionUrl: `${frontendUrl()}${lessonAction(lesson.id)}`, actionLabel: 'Open the lesson', subject: body, message: body } },
    push: { title: `${studentName} sent a lesson message`, body: studentMessageCopy(input.messageKind as Exclude<LessonMessageKind, 'starting_now'>, studentName, time), url: lessonAction(lesson.id) },
  } as NotificationRequest<NotificationEvent>
}

function notifyLessonNotHeldRequest(lesson: ClassroomLesson, time: string): NotificationRequest<'lesson_not_held'> {
  return { schoolId: lesson.school_id, event: 'lesson_not_held', recipients: { staffIds: [lesson.tutor_id] }, title: "My lesson didn't take place", body: `Your ${time} lesson with ${lesson.title} didn't take place.`, relatedEntityType: 'live_class', relatedEntityId: lesson.id, push: { body: `Your ${time} lesson with ${lesson.title} didn't take place.`, url: lessonAction(lesson.id) } }
}

function notifyLessonLinkOpenedRequest(lesson: ClassroomLesson, studentName: string, studentId: string): NotificationRequest<'lesson_link_opened_elsewhere'> {
  const body = `${studentName}'s link was just opened on another device.`
  return { schoolId: lesson.school_id, event: 'lesson_link_opened_elsewhere', recipients: { staffIds: [lesson.tutor_id] }, title: 'A student opened their link elsewhere', body, relatedEntityType: 'live_class', relatedEntityId: `${lesson.id}:${studentId}`, channels: { inApp: true, push: false, email: false }, push: { body, url: lessonAction(lesson.id) } }
}

/** The one dedupe key per lesson exception. The lesson alerts tick reads it to skip lessons already queued. */
export function lessonExceptionDedupeKey(input: Pick<LessonExceptionJob, 'kind' | 'schoolId' | 'lessonId' | 'studentId' | 'messageKind'>) {
  const target = input.studentId || 'lesson'
  const suffix = input.messageKind || input.kind
  return `${LESSON_EXCEPTION_NOTIFY_JOB}:${input.kind}:${input.schoolId}:${input.lessonId}:${target}:${suffix}`
}

export async function enqueueLessonException(input: LessonExceptionJob) {
  return durableJobStore.enqueue({ jobType: LESSON_EXCEPTION_NOTIFY_JOB, dedupeKey: lessonExceptionDedupeKey(input), payload: input })
}

export async function deliverLessonExceptionJob(input: LessonExceptionJob, deliver = deliverNotification): Promise<NotificationResult | null> {
  const request = await buildExceptionRequest(input)
  return request ? deliver(request) : null
}

export async function buildLessonCancelledNotHeldRequest(row: HeldMessageRow): Promise<NotificationRequest<NotificationEvent> | null> {
  if (row.event !== 'lesson_cancelled_not_held') return null
  const lesson = await loadClassroomLesson(row.school_id, String(row.params.lessonId || ''))
  if (!lesson || lesson.status !== 'cancelled') return null
  const { data: activity, error } = await db.from('lesson_activity').select('details').eq('school_id', row.school_id).eq('lesson_id', lesson.id).eq('event', 'cancelled').order('created_at', { ascending: false }).limit(1).maybeSingle()
  if (error) throw error
  if (!activity?.details?.not_held) return null
  const studentIds = await loadLessonStudentIds(lesson)
  if (!studentIds.length || !isModelLesson(lesson)) return null
  const { data: school, error: schoolError } = await db.from('schools').select('name').eq('id', lesson.school_id).maybeSingle()
  if (schoolError) throw schoolError
  const body = `${lesson.title} didn't go ahead and has been cancelled.`
  return {
    schoolId: lesson.school_id, event: 'class_cancelled', recipients: { recipientIds: studentIds }, title: 'Lesson cancelled', body,
    relatedEntityType: 'live_class', relatedEntityId: lesson.id,
    emailInput: (recipient) => ({ firstName: recipient.firstName, classTitle: lesson.title, scheduledAt: lesson.scheduled_at, schoolName: school?.name || 'Your school', dashboardUrl: recipient.hasAccount === false ? undefined : `${frontendUrl()}${notificationPath('learnerClasses')}`, reason: 'The lesson did not go ahead.' }),
    push: { body, url: lessonAction(lesson.id) },
  }
}

export async function buildLessonCancelledRequest(row: HeldMessageRow): Promise<NotificationRequest<'class_cancelled'> | null> {
  if (row.event !== 'lesson_cancelled') return null
  const lesson = await loadClassroomLesson(row.school_id, String(row.params.lessonId || ''))
  if (!lesson || lesson.status !== 'cancelled' || !isModelLesson(lesson)) return null
  const { data: activity, error } = await db.from('lesson_activity').select('details').eq('school_id', row.school_id).eq('lesson_id', lesson.id).eq('event', 'cancelled').order('created_at', { ascending: false }).limit(1).maybeSingle()
  if (error) throw error
  const { data: school, error: schoolError } = await db.from('schools').select('name').eq('id', lesson.school_id).maybeSingle()
  if (schoolError) throw schoolError
  const studentIds = lesson.students_managed ? await loadLessonStudentIds(lesson) : []
  if (lesson.students_managed && !studentIds.length) return null
  const body = `${lesson.title} has been cancelled.`
  return {
    schoolId: lesson.school_id, event: 'class_cancelled',
    recipients: lesson.students_managed ? { recipientIds: studentIds } : { enrolment: { type: 'course', id: lesson.course_id as string } },
    title: 'Lesson cancelled', body, relatedEntityType: 'live_class', relatedEntityId: lesson.id,
    emailInput: (recipient) => ({ firstName: recipient.firstName, classTitle: lesson.title, scheduledAt: lesson.scheduled_at, schoolName: school?.name || 'Your school', dashboardUrl: recipient.hasAccount === false ? undefined : `${frontendUrl()}${notificationPath('learnerClasses')}`, reason: activity?.details?.reason || undefined }),
    push: { body, url: lessonAction(lesson.id) },
  }
}

export function registerLessonExceptionHeldBuilders() {
  heldMessageBuilders.lesson_cancelled = buildLessonCancelledRequest as HeldMessageBuilder
  heldMessageBuilders.lesson_cancelled_not_held = buildLessonCancelledNotHeldRequest as HeldMessageBuilder
}
