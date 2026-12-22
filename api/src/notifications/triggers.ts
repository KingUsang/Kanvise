import { DEFAULT_ACCOUNT_TIME_ZONE, formatEmailTime } from '../emails/format-email-time'
import { deliverNotification } from './service'
import type { NotificationRecipient, NotificationResult } from './types'
import { notificationPath } from './routes'

type Deliver = typeof deliverNotification

function frontendUrl(): string {
  const value = process.env.FRONTEND_URL?.replace(/\/$/, '')
  if (!value) throw new Error('FRONTEND_URL is required for notification links')
  return value
}

function authenticatedStartingCheckUrl(checkId: string): string {
  const destination = notificationPath('learnerStartingCheck', checkId)
  return `${frontendUrl()}/auth/login?redirect=${encodeURIComponent(destination)}&flow=student`
}

export function notifyMockPublished(input: {
  id: string; schoolId: string; courseId?: string | null; programmeId?: string | null;
  audienceScope?: 'course' | 'programme' | 'school'; title: string; courseName: string; closesAt?: string | null
}, deliver: Deliver = deliverNotification): Promise<NotificationResult> {
  const audience = input.audienceScope || 'course'
  const recipients = audience === 'school'
    ? { school: true } as const
    : audience === 'programme'
      ? { enrolment: { type: 'programme' as const, id: input.programmeId || '' } }
      : { enrolment: { type: 'course' as const, id: input.courseId || '' } }
  return deliver({
    schoolId: input.schoolId,
    event: 'mock_published',
    recipients,
    title: 'New mock available',
    body: `${input.title} is now available.`,
    relatedEntityType: 'mock_exam',
    relatedEntityId: input.id,
    emailInput: (recipient: NotificationRecipient) => ({
      firstName: recipient.firstName,
      mockTitle: input.title,
      courseName: input.courseName,
      closesAt: input.closesAt || undefined,
      mockUrl: `${frontendUrl()}${notificationPath('learnerMock', input.id)}`,
    }),
    push: { body: `${input.title} is now available.`, url: notificationPath('learnerMock', input.id) },
  })
}

export function notifySubmissionGraded(input: {
  id: string; schoolId: string; studentId: string; assignmentId: string; assignmentTitle: string
  score: string; feedback?: string | null
}, deliver: Deliver = deliverNotification): Promise<NotificationResult> {
  return deliver({
    schoolId: input.schoolId,
    event: 'submission_graded',
    recipients: { recipientIds: [input.studentId] },
    title: 'Submission graded',
    body: `Your submission for ${input.assignmentTitle} has been graded. Score: ${input.score}.`,
    relatedEntityType: 'submission',
    relatedEntityId: input.id,
    emailInput: (recipient: NotificationRecipient) => ({
      firstName: recipient.firstName,
      assignmentTitle: input.assignmentTitle,
      score: input.score,
      feedback: input.feedback || undefined,
      submissionUrl: `${frontendUrl()}${notificationPath('learnerAssignments')}`,
    }),
    push: { body: 'Your assignment has been graded. Open Kanvise to view your result.', url: notificationPath('learnerAssignments') },
  })
}

export function notifyMockFullyGraded(input: {
  attemptId: string; schoolId: string; studentId: string; mockId: string; mockTitle: string; score: string
}, deliver: Deliver = deliverNotification): Promise<NotificationResult> {
  return deliver({
    schoolId: input.schoolId,
    event: 'mock_fully_graded',
    recipients: { recipientIds: [input.studentId] },
    title: 'Mock results ready',
    body: `Your mock results for ${input.mockTitle} have been fully graded.`,
    relatedEntityType: 'mock_attempt',
    relatedEntityId: input.attemptId,
    emailInput: (recipient: NotificationRecipient) => ({
      firstName: recipient.firstName,
      mockTitle: input.mockTitle,
      score: input.score,
      resultsUrl: `${frontendUrl()}${notificationPath('learnerMockResult', input.attemptId)}`,
    }),
    push: { body: 'Your mock result is ready. Open Kanvise to view it.', url: notificationPath('learnerMockResult', input.attemptId) },
  })
}

export function notifyClassCancelled(input: {
  id: string; schoolId: string; schoolName: string; courseId: string; title: string; scheduledAt: string; reason?: string
  /** The lesson's own students (step 4b lessons). Without it, every student of the course is told, as before. */
  studentIds?: string[] | null
}, deliver: Deliver = deliverNotification): Promise<NotificationResult> {
  return deliver({
    schoolId: input.schoolId,
    event: 'class_cancelled',
    recipients: input.studentIds ? { recipientIds: input.studentIds } : { enrolment: { type: 'course', id: input.courseId } },
    title: 'Lesson cancelled',
    body: `${input.title} has been cancelled.`,
    relatedEntityType: 'live_class',
    relatedEntityId: input.id,
    emailInput: (recipient: NotificationRecipient) => ({
      firstName: recipient.firstName,
      classTitle: input.title,
      scheduledAt: input.scheduledAt,
      schoolName: input.schoolName,
      dashboardUrl: recipient.hasAccount === false ? undefined : `${frontendUrl()}${notificationPath('learnerClasses')}`,
      reason: input.reason,
    }),
    push: { body: `${input.title} has been cancelled.`, url: notificationPath('learnerClasses') },
  })
}

export async function notifyLiveClassReminder(input: {
  id: string; schoolId: string; courseId: string; title: string; courseName: string; startsAt: string
}, deliver: Deliver = deliverNotification): Promise<NotificationResult> {
  const result = await deliver({
    schoolId: input.schoolId,
    event: 'live_class_reminder',
    recipients: { enrolment: { type: 'course', id: input.courseId } },
    title: 'Class starts soon',
    body: `${input.title} starts soon.`,
    relatedEntityType: 'live_class',
    relatedEntityId: input.id,
    emailInput: (recipient: NotificationRecipient) => ({
      firstName: recipient.firstName,
      classTitle: input.title,
      courseName: input.courseName,
      startsAt: input.startsAt,
      joinUrl: `${frontendUrl()}${notificationPath('classroom', input.id)}`,
    }),
    push: { body: `${input.title} starts soon.`, url: notificationPath('classroom', input.id) },
  })
  return result
}

export function notifyAssignmentDeadline(input: {
  id: string; schoolId: string; courseName: string; title: string; deadlineAt: string; recipientIds: string[]
}, deliver: Deliver = deliverNotification): Promise<NotificationResult> {
  return deliver({
    schoolId: input.schoolId,
    event: 'assignment_deadline',
    recipients: { recipientIds: input.recipientIds },
    title: 'Assignment due soon',
    body: `${input.title} is due in less than 24 hours.`,
    relatedEntityType: 'assignment',
    relatedEntityId: input.id,
    emailInput: (recipient: NotificationRecipient) => ({
      firstName: recipient.firstName,
      assignmentTitle: input.title,
      courseName: input.courseName,
      deadlineAt: input.deadlineAt,
      assignmentUrl: `${frontendUrl()}${notificationPath('learnerAssignments')}`,
    }),
    push: { body: `${input.title} is due in less than 24 hours.`, url: notificationPath('learnerAssignments') },
  })
}

/** Recaps are in-app and push only: the event has no email template, so the
 * shared orchestrator skips that channel. Recipient lookup is by course
 * enrolment, so a guest or unenrolled link holder can never be notified even if
 * they know the class UUID. */
export function notifyClassRecapPublished(input: {
  id: string; schoolId: string; courseId: string; title: string
}, deliver: Deliver = deliverNotification): Promise<NotificationResult> {
  return deliver({
    schoolId: input.schoolId,
    event: 'class_recap_ready',
    recipients: { enrolment: { type: 'course', id: input.courseId } },
    title: 'Class recap ready',
    body: `${input.title} summary and recording are ready to view.`,
    relatedEntityType: 'live_class_recap',
    relatedEntityId: input.id,
    push: { body: `${input.title} summary and recording are ready to view.`, url: notificationPath('learnerRecap', input.id) },
  })
}

/* ── Lesson alerts (07 CR-11, 18 NTF-207 to NTF-212) ─────────────────────── */

/** NTF-207: the reminder before the lesson. `day` is the optional 24 hours before one. */
export function notifyLessonReminder(input: {
  id: string; schoolId: string; studentIds: string[]; tutorFirstName: string; title: string; courseName: string
  startsAt: string; time: string; day: boolean; joinUrlFor: (studentId: string) => string
}, deliver: Deliver = deliverNotification): Promise<NotificationResult> {
  const body = input.day ? `Your lesson with ${input.tutorFirstName} is tomorrow at ${input.time}.` : 'Your lesson starts in 30 minutes.'
  return deliver({
    schoolId: input.schoolId,
    event: input.day ? 'lesson_reminder_day' : 'lesson_reminder',
    recipients: { recipientIds: input.studentIds },
    title: `Lesson at ${input.time}`,
    body,
    relatedEntityType: 'live_class',
    relatedEntityId: input.id,
    emailInput: (recipient: NotificationRecipient) => ({
      firstName: recipient.firstName,
      classTitle: input.title,
      courseName: input.courseName,
      startsAt: input.startsAt,
      joinUrl: input.joinUrlFor(recipient.id),
    }),
    push: { body: `Your lesson with ${input.tutorFirstName} starts at ${input.time}.`, url: notificationPath('classroom', input.id) },
  })
}

/** NTF-208: every lesson's assigned tutor gets the 30-minute reminder. The
 * event type is shared with the student reminder for durable ledger
 * compatibility, but the preference row is explicitly CFG-N, never SA-10. */
export function notifyTutorLessonReminder(input: {
  id: string; schoolId: string; tutorId: string; title: string; courseName: string; startsAt: string; time: string
}, deliver: Deliver = deliverNotification): Promise<NotificationResult> {
  const body = `Your lesson with ${input.courseName} starts at ${input.time}.`
  return deliver({
    schoolId: input.schoolId,
    event: 'lesson_reminder',
    recipients: { staffIds: [input.tutorId] },
    title: `Lesson at ${input.time}`,
    body,
    relatedEntityType: 'live_class',
    relatedEntityId: input.id,
    channelRules: { push: 'my_lesson_reminders', email: 'my_lesson_reminders' },
    emailInput: (recipient: NotificationRecipient) => ({
      firstName: recipient.firstName,
      classTitle: input.title,
      courseName: input.courseName,
      startsAt: input.startsAt,
      joinUrl: `${frontendUrl()}${notificationPath('classroom', input.id)}`,
    }),
    push: { body, url: notificationPath('classroom', input.id) },
  })
}

/** NTF-208 owner amendment: a Tutor gets one push at the scheduled start when
 * the lesson has not started and they are not already in the classroom. */
export function notifyTutorLessonStartReminder(input: {
  id: string; schoolId: string; tutorId: string; title: string; courseName: string; startsAt: string; time: string
}, deliver: Deliver = deliverNotification): Promise<NotificationResult> {
  const body = `Your lesson with ${input.courseName} is starting now.`
  return deliver({
    schoolId: input.schoolId,
    event: 'lesson_start_reminder',
    recipients: { staffIds: [input.tutorId] },
    title: 'Your lesson is starting',
    body,
    relatedEntityType: 'live_class',
    relatedEntityId: input.id,
    channels: { inApp: false, email: false },
    channelRules: { push: 'my_lesson_reminders', email: 'my_lesson_reminders' },
    push: { body, url: notificationPath('classroom', input.id) },
  })
}

/**
 * NTF-209: the tutor pressed Start lesson. Emailed too (doc item 6): a student who has never signed in sees no bell, so
 * the email with their personal link is how they hear. Someone with an account opens the classroom.
 */
export function notifyLessonStarted(input: {
  id: string; schoolId: string; studentIds: string[]; tutorFirstName: string
  lessonTitle?: string; startsAt?: string
  /** Each student's personal join link, which needs no account. */
  joinLinks?: Record<string, string>
}, deliver: Deliver = deliverNotification): Promise<NotificationResult> {
  const body = `${input.tutorFirstName} has started your lesson. Join now.`
  return deliver({
    schoolId: input.schoolId,
    event: 'lesson_started',
    recipients: { recipientIds: input.studentIds },
    title: 'Your lesson has started',
    body,
    relatedEntityType: 'live_class',
    relatedEntityId: input.id,
    emailInput: (recipient: NotificationRecipient) => {
      const link = input.joinLinks?.[recipient.id] || (recipient.hasAccount === false ? undefined : `${frontendUrl()}${notificationPath('classroom', input.id)}`)
      return {
        kind: 'lesson_started', firstName: recipient.firstName, lessonTitle: input.lessonTitle || 'Your lesson', tutorName: input.tutorFirstName,
        startsAt: input.startsAt || new Date().toISOString(), ...(link ? { actionUrl: link, actionLabel: 'Join the lesson' } : {}),
      }
    },
    push: { body, url: notificationPath('classroom', input.id) },
  })
}

/** NTF-210: the tutor pressed Remind. The ledger sends it once per student per lesson. */
export function notifyLessonRemind(input: {
  id: string; schoolId: string; studentId: string; tutorFirstName: string
}, deliver: Deliver = deliverNotification): Promise<NotificationResult> {
  const body = `Your lesson with ${input.tutorFirstName} has started. Join now.`
  return deliver({
    schoolId: input.schoolId,
    event: 'lesson_remind',
    recipients: { recipientIds: [input.studentId] },
    title: `${input.tutorFirstName} is waiting for you`,
    body,
    relatedEntityType: 'live_class',
    relatedEntityId: input.id,
    push: { body, url: notificationPath('classroom', input.id) },
  })
}

/** NTF-211: a student is on the waiting screen and the lesson has not started. Once per lesson. */
export function notifyStudentWaiting(input: {
  id: string; schoolId: string; tutorId: string; studentFirstName: string; time: string
}, deliver: Deliver = deliverNotification): Promise<NotificationResult> {
  const body = `${input.studentFirstName} is waiting for your ${input.time} lesson.`
  return deliver({
    schoolId: input.schoolId,
    event: 'student_waiting',
    recipients: { staffIds: [input.tutorId] },
    title: `${input.studentFirstName} is waiting`,
    body,
    relatedEntityType: 'live_class',
    relatedEntityId: input.id,
    push: { body, url: notificationPath('classroom', input.id) },
  })
}

/** NTF-212: 10 minutes after the start time, not started. */
export function notifyLessonNotStarted(input: {
  id: string; schoolId: string; tutorId: string; title: string; courseName: string; startsAt: string
  time: string; waitingFirstNames: string[]
}, deliver: Deliver = deliverNotification): Promise<NotificationResult> {
  const names = input.waitingFirstNames
  const pushBody = names.length === 0 ? 'Students can join once you start.'
    : names.length === 1 ? `${names[0]} is waiting.`
      : `${names.slice(0, -1).join(', ')} and ${names[names.length - 1]} are waiting.`
  return deliver({
    schoolId: input.schoolId,
    event: 'lesson_not_started',
    recipients: { staffIds: [input.tutorId] },
    title: `Your ${input.time} lesson hasn't started`,
    body: names.length === 0 ? `Your ${input.time} lesson hasn't started.` : `Your ${input.time} lesson hasn't started. ${pushBody}`,
    relatedEntityType: 'live_class',
    relatedEntityId: input.id,
    channelRules: { push: 'lesson_not_started', email: 'lesson_not_started' },
    emailInput: (recipient: NotificationRecipient) => ({
      firstName: recipient.firstName,
      classTitle: input.title,
      courseName: input.courseName,
      startsAt: input.startsAt,
      // In the tutor's own zone, as the rest of the email.
      time: formatEmailTime(input.startsAt, recipient.timeZone || DEFAULT_ACCOUNT_TIME_ZONE),
      classroomUrl: `${frontendUrl()}${notificationPath('classroom', input.id)}`,
    }),
    push: { body: pushBody, url: notificationPath('classroom', input.id) },
  })
}

/** NTF-409: the Student gets a Bell and an essential email when the tutor sends a check. */
export function notifyStartingCheckSent(input: {
  id: string; schoolId: string; studentId: string; tutorName: string; courseName: string
}, deliver: Deliver = deliverNotification): Promise<NotificationResult> {
  const body = `${input.tutorName} sent you a short check before your first lesson.`
  return deliver({
    schoolId: input.schoolId,
    event: 'starting_check_sent',
    recipients: { recipientIds: [input.studentId] },
    title: 'Your starting check is ready',
    body,
    relatedEntityType: 'starting_check',
    relatedEntityId: input.id,
    channels: { inApp: true, push: false, email: true },
    emailInput: (recipient: NotificationRecipient) => ({
      firstName: recipient.firstName,
      tutorName: input.tutorName,
      courseName: input.courseName,
      checkUrl: authenticatedStartingCheckUrl(input.id),
    }),
    push: { body, url: authenticatedStartingCheckUrl(input.id) },
  })
}

/** NTF-410: reminders are email-only; the tutor UI keeps the copy/WhatsApp path for no-email Students. */
export function notifyStartingCheckReminder(input: {
  id: string; schoolId: string; studentId: string; tutorName: string
}, deliver: Deliver = deliverNotification): Promise<NotificationResult> {
  const body = `${input.tutorName}'s short check is waiting for you.`
  return deliver({
    schoolId: input.schoolId,
    event: 'starting_check_reminder',
    recipients: { recipientIds: [input.studentId] },
    title: 'Your starting check is waiting',
    body,
    relatedEntityType: 'starting_check',
    relatedEntityId: input.id,
    channels: { inApp: false, push: false, email: true },
    emailInput: (recipient: NotificationRecipient) => ({
      firstName: recipient.firstName,
      tutorName: input.tutorName,
      checkUrl: authenticatedStartingCheckUrl(input.id),
    }),
    push: { body, url: authenticatedStartingCheckUrl(input.id) },
  })
}

/** NTF-411: a finished check is sent to the assigned course staff and is preference-controlled. */
export function notifyStartingCheckFinished(input: {
  id: string; schoolId: string; courseId: string; tutorIds: string[]; studentName: string; courseName: string
}, deliver: Deliver = deliverNotification): Promise<NotificationResult> {
  const body = `${input.studentName} finished the starting check for ${input.courseName}.`
  return deliver({
    schoolId: input.schoolId,
    event: 'starting_check_finished',
    recipients: { staffIds: input.tutorIds },
    title: 'Starting check finished',
    body,
    relatedEntityType: 'starting_check',
    relatedEntityId: input.id,
    emailInput: () => ({
      studentName: input.studentName,
      courseName: input.courseName,
      resultsUrl: `${frontendUrl()}${notificationPath('course', input.courseId)}`,
    }),
    push: { body, url: notificationPath('course', input.courseId) },
  })
}
