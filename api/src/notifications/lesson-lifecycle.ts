import { supabase } from '../lib/supabase'
import { ensureLessonLink } from '../lib/lesson-links'
import { notificationPath } from './routes'
import { deliverNotification } from './service'
import { isModelLesson } from '../lib/one-off-lessons'
import {
  heldMessageBuilders,
  type HeldMessageBuilder,
  type HeldMessageRow,
} from './held-messages'
import type { NotificationEvent, NotificationRecipient, NotificationRequest, NotificationResult } from './types'
import type { LessonLifecycleKind } from '../emails/types'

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
  tutor_id: string
  title: string
  scheduled_at: string
  duration_minutes: number
  status: string
  students_managed: boolean
  series_id: string | null
  timezone: string | null
  course?: { name?: string | null } | null
}

const db = supabase as any

function displayTime(value: string, timezone: string | null) {
  return new Intl.DateTimeFormat('en-US', {
    weekday: 'long', month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit',
    timeZone: timezone || 'UTC',
  }).format(new Date(value))
}

function displayDate(value: string, timezone: string | null) {
  return new Intl.DateTimeFormat('en-US', {
    month: 'short', day: 'numeric', timeZone: timezone || 'UTC',
  }).format(new Date(value))
}

async function seriesSize(schoolId: string, seriesId: string | null) {
  if (!seriesId) return null
  const { data, error } = await db.from('live_classes').select('id')
    .eq('school_id', schoolId).eq('series_id', seriesId).eq('status', 'scheduled')
  if (error) throw error
  return ((data || []) as Array<{ id: string }>).length
}

function lifecycleCopy(input: {
  event: LessonLifecycleEvent
  lesson: LessonSnapshot
  seriesCount?: number | null
  previousScheduledAt?: string
}) {
  const { event, lesson } = input
  const current = displayTime(lesson.scheduled_at, lesson.timezone)
  const previous = input.previousScheduledAt ? displayTime(input.previousScheduledAt, lesson.timezone) : null
  const series = input.seriesCount && input.seriesCount > 1
  if (event === 'lesson_scheduled' && series) {
    const body = `Your ${input.seriesCount} lessons for ${lesson.title} are booked for ${current}.`
    return { title: 'New lessons booked', body, subject: `${input.seriesCount} lessons booked: ${current}`, action: 'lessons' as const, actionLabel: 'See your lessons' }
  }
  if (event === 'lesson_scheduled') {
    const body = `Your lesson on ${current} has been booked.`
    return { title: 'New lesson booked', body, subject: `Lesson booked: ${current}`, action: 'classroom' as const, actionLabel: 'Join lesson' }
  }
  if (event === 'lesson_series_changed') {
    const from = input.previousScheduledAt ? displayDate(input.previousScheduledAt, lesson.timezone) : displayDate(lesson.scheduled_at, lesson.timezone)
    const body = `Your lessons move to ${current} from ${from}.`
    return { title: 'Lessons moved', body, subject: `Your lessons move to ${current} from ${from}`, action: 'lessons' as const, actionLabel: 'See your lessons' }
  }
  if (event === 'lesson_rescheduled') {
    const body = previous ? `Your lesson on ${previous} was moved to ${current}.` : `Your lesson was moved to ${current}.`
    return { title: 'Lesson moved', body, subject: `Lesson moved to ${current}`, action: 'classroom' as const, actionLabel: 'Join lesson' }
  }
  if (event === 'student_added_to_lesson') {
    const body = `You have been added to ${lesson.title} on ${current}.`
    return { title: 'Added to a lesson', body, subject: `You have been added to ${lesson.title}`, action: 'classroom' as const, actionLabel: 'Join lesson' }
  }
  const body = `You're no longer on the lesson on ${current}.`
  return { title: 'Lesson change', body, subject: 'You are no longer on this lesson', action: 'lessons' as const, actionLabel: 'See your lessons' }
}

const LIFECYCLE_KIND: Record<LessonLifecycleEvent, (series: boolean) => LessonLifecycleKind> = {
  lesson_scheduled: (series) => (series ? 'series_scheduled' : 'scheduled'),
  lesson_rescheduled: () => 'rescheduled',
  lesson_series_changed: () => 'series_changed',
  student_added_to_lesson: () => 'added',
  student_removed_from_lesson: () => 'removed',
}

function lifecycleRequest(input: {
  event: LessonLifecycleEvent
  lesson: LessonSnapshot
  studentIds?: string[]
  studentId?: string
  relatedEntityId?: string
  seriesCount?: number | null
  previousScheduledAt?: string
  /** Each student's personal join link, which needs no account. */
  joinLinks?: Map<string, string>
}): NotificationRequest<LessonLifecycleEvent> {
  const { event, lesson } = input
  const frontendBase = process.env.FRONTEND_URL?.replace(/\/$/, '')
  if (!frontendBase) throw new Error('FRONTEND_URL is required for notification links')
  const recipients = input.studentId
    ? { recipientIds: [input.studentId] as string[] }
    : input.studentIds
      ? { recipientIds: input.studentIds }
      : { enrolment: { type: 'course' as const, id: lesson.course_id as string } }
  const copy = lifecycleCopy(input)
  const actionPath = copy.action === 'lessons' ? notificationPath('learnerLessons') : notificationPath('classroom', lesson.id)
  return {
    schoolId: lesson.school_id,
    event,
    recipients,
    title: copy.title,
    body: copy.body,
    relatedEntityType: lesson.series_id && event === 'lesson_series_changed' ? 'lesson_series' : 'live_class',
    relatedEntityId: input.relatedEntityId || lesson.id,
    emailInput: (recipient: NotificationRecipient) => {
      const joinLink = input.joinLinks?.get(recipient.id)
      // A student who has never signed in can't open the lessons page: their personal link is the way in, or no button.
      const actionUrl = copy.action === 'classroom'
        ? joinLink || `${frontendBase}${actionPath}`
        : recipient.hasAccount === false ? joinLink : `${frontendBase}${actionPath}`
      return {
        firstName: recipient.firstName,
        classTitle: lesson.title,
        // A one-off lesson has no course: the email leaves the course out.
        courseName: lesson.course?.name || '',
        startsAt: lesson.scheduled_at,
        kind: LIFECYCLE_KIND[event](Boolean(input.seriesCount && input.seriesCount > 1)),
        ...(input.previousScheduledAt ? { previousStartsAt: input.previousScheduledAt } : {}),
        seriesCount: input.seriesCount ?? null,
        ...(actionUrl ? { actionUrl } : {}),
        actionLabel: actionUrl === joinLink && copy.action !== 'classroom' ? 'Open your lesson' : copy.actionLabel,
      }
    },
    push: { body: copy.body, url: actionPath },
  } as NotificationRequest<LessonLifecycleEvent>
}

export type JoinLinkFor = (lesson: { id: string; school_id: string; tutor_id: string }, studentId: string) => Promise<string>

const personalLink: JoinLinkFor = async (lesson, studentId) =>
  (await ensureLessonLink({ schoolId: lesson.school_id, actorId: lesson.tutor_id, lessonId: lesson.id, personId: studentId, role: 'student' })).url

/** A link that cannot be made leaves that student with the signed-in classroom address rather than no email. */
async function joinLinksFor(lesson: LessonSnapshot, studentIds: string[], linkFor: JoinLinkFor) {
  const links = new Map<string, string>()
  for (const studentId of studentIds) {
    try {
      links.set(studentId, await linkFor(lesson, studentId))
    } catch (error) {
      console.error('[lesson-lifecycle] join link failed', { lessonId: lesson.id, message: error instanceof Error ? error.message : 'unknown' })
    }
  }
  return links
}

async function readLesson(lessonId: string, schoolId: string): Promise<LessonSnapshot | null> {
  const { data, error } = await db.from('live_classes')
    .select('id, school_id, course_id, tutor_id, title, scheduled_at, duration_minutes, status, students_managed, series_id, timezone, course:courses!live_classes_course_id_fkey(name)')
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

async function isCurrentStudent(lesson: LessonSnapshot, studentId: string) {
  const roster = await currentStudentIds(lesson.id, lesson.school_id)
  if (!roster.includes(studentId) || !isModelLesson(lesson)) return false
  const [{ data: memberships, error: membershipError }, { data: enrolments, error: enrolmentError }] = await Promise.all([
    db.from('account_memberships').select('person_id').eq('school_id', lesson.school_id).eq('person_id', studentId).eq('role', 'learner').eq('status', 'active').limit(1),
    // A one-off lesson has no course: being in it is enough.
    lesson.course_id
      ? db.from('enrolments').select('id').eq('school_id', lesson.school_id).eq('student_id', studentId).eq('course_id', lesson.course_id).limit(1)
      : Promise.resolve({ data: [{ id: 'one-off' }], error: null }),
  ])
  if (membershipError) throw membershipError
  if (enrolmentError) throw enrolmentError
  return Boolean(memberships?.length && enrolments?.length)
}

export async function buildLessonLifecycleRequest(row: HeldMessageRow): Promise<NotificationRequest<NotificationEvent> | null> {
  const event = row.event as LessonLifecycleEvent
  const lessonId = typeof row.params.lessonId === 'string' ? row.params.lessonId : null
  if (!lessonId || !['lesson_rescheduled', 'lesson_series_changed', 'student_removed_from_lesson'].includes(event)) return null
  const lesson = await readLesson(lessonId, row.school_id)
  if (!lesson || !isModelLesson(lesson)) return null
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
  const request = lifecycleRequest({
    event,
    lesson,
    studentIds,
    joinLinks: await joinLinksFor(lesson, studentIds ?? [], personalLink),
    relatedEntityId: event === 'lesson_series_changed' ? (lesson.series_id || lesson.id) : lesson.id,
    seriesCount: await seriesSize(row.school_id, lesson.series_id),
    previousScheduledAt: typeof row.params.previousScheduledAt === 'string' ? row.params.previousScheduledAt : undefined,
  }) as NotificationRequest<NotificationEvent>
  // Each move is its own held message. Keying delivery by it lets a lesson's
  // second move go out; a retry of the same move still sends once.
  return event === 'lesson_rescheduled' ? { ...request, occurrenceKey: row.id } : request
}

export function registerLessonLifecycleHeldBuilders() {
  const builder = buildLessonLifecycleRequest as HeldMessageBuilder
  heldMessageBuilders.lesson_rescheduled = builder
  heldMessageBuilders.lesson_series_changed = builder
  heldMessageBuilders.student_removed_from_lesson = builder
}

/**
 * Someone who booked this lesson themselves already has the booking email, with
 * the join link and calendar invite, so "Lesson booked" is not emailed again.
 * A parent who paid for a child gets the receipt; the child still gets this one.
 */
async function toldByBooking(lessonId: string, studentId: string) {
  const booked = await db.from('lesson_bookings').select('id').eq('lesson_id', lessonId).eq('student_id', studentId).limit(1)
  if (booked.error) throw booked.error
  if (booked.data?.length) return true
  const paid = await db.from('payment_orders').select('payer_email').eq('lesson_id', lessonId).eq('student_id', studentId).eq('status', 'successful').limit(1)
  if (paid.error) throw paid.error
  const payer = paid.data?.[0]?.payer_email
  if (!payer) return false
  const profile = await db.from('user_profiles').select('email').eq('id', studentId).maybeSingle()
  if (profile.error) throw profile.error
  return String(profile.data?.email ?? '').toLowerCase() === String(payer).toLowerCase()
}

export async function deliverLessonLifecycleJob(input: LessonLifecycleJob, deliver = deliverNotification, linkFor: JoinLinkFor = personalLink): Promise<NotificationResult | null> {
  const lesson = await readLesson(input.lessonId, input.schoolId)
  if (!lesson || !isModelLesson(lesson)) return null
  if (lesson.status !== 'scheduled') return null
  const studentIds = lesson.students_managed ? await currentStudentIds(lesson.id, input.schoolId) : undefined
  if (lesson.students_managed && !studentIds?.length) return null
  if (input.event === 'student_added_to_lesson' && (!input.studentId || !await isCurrentStudent(lesson, input.studentId))) return null
  const quiet = input.event === 'lesson_scheduled' && input.studentId ? await toldByBooking(lesson.id, input.studentId) : false
  const request = lifecycleRequest({
    event: input.event,
    lesson,
    studentIds,
    studentId: input.studentId,
    joinLinks: await joinLinksFor(lesson, input.studentId ? [input.studentId] : studentIds ?? [], linkFor),
    relatedEntityId: input.seriesId && (input.event === 'lesson_scheduled' || input.event === 'lesson_series_changed') ? input.seriesId : lesson.id,
    seriesCount: await seriesSize(input.schoolId, input.seriesId || lesson.series_id),
  })
  return deliver(quiet ? { ...request, channels: { email: false } } : request)
}
