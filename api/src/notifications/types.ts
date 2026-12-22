import type { EmailTemplateInputs } from '../emails/types'
import type { NotificationRowKey } from './rows'

export const notificationEmailEvents = {
  live_class_reminder: 'live_class_reminder',
  assignment_deadline: 'assignment_deadline',
  mock_published: 'mock_published',
  submission_graded: 'submission_graded',
  mock_fully_graded: 'mock_fully_graded',
  class_cancelled: 'class_cancellation',
  // Recap publication is in-app and push only: it has no email template.
  class_recap_ready: null,
  // NTF-305 Kavi's draft is ready (08 and 04): in-app and push only (email default off, no email template).
  kavi_draft_ready: null,
  // 18 NTF-207 to NTF-212. NTF-208 reuses the live class reminder email; NTF-212
  // has its own late-warning copy and classroom destination.
  lesson_reminder: 'live_class_reminder',
  lesson_reminder_day: 'live_class_reminder',
  lesson_start_reminder: null,
  lesson_started: 'lesson_news',
  // NTF-201..206 lifecycle events keep distinct ledger keys while reusing the
  // established lesson email renderer.
  lesson_scheduled: 'lesson_lifecycle',
  lesson_rescheduled: 'lesson_lifecycle',
  lesson_series_changed: 'lesson_lifecycle',
  student_added_to_lesson: 'lesson_lifecycle',
  student_removed_from_lesson: 'lesson_lifecycle',
  // NTF-210: the tutor pressed Remind beside a student who is not here yet. Bell and push; the email is not built yet.
  lesson_remind: null,
  student_waiting: null,
  lesson_not_started: 'lesson_not_started',
  lesson_not_held: null,
  tutor_lesson_message: 'lesson_lifecycle',
  student_lesson_message: 'lesson_lifecycle',
  lesson_link_opened_elsewhere: null,
  starting_check_sent: 'starting_check_sent',
  starting_check_reminder: 'starting_check_reminder',
  starting_check_finished: 'starting_check_finished',
  student_invitation_reminder: 'student_invitation_reminder',
  // Acceptance is an in-app staff alert; it intentionally has no email template.
  student_invitation_accepted: null,
  staff_invitation_accepted: null,
  // A payer paid a payment link: bell and push to the tutor and admins; no email template.
  payment_received: 'payment_received',
  account_access_removed: 'account_access_removed',
  course_assigned: 'course_assigned',
  course_tutor_changed: 'course_tutor_changed',
  // Step 9 summary and recording notifications. These are separate ledger
  // events so an edited summary or recording failure cannot suppress another
  // channel or lifecycle transition for the same lesson.
  lesson_summary_completed: 'lesson_news',
  lesson_summary_edited: null,
  lesson_missed: 'lesson_news',
  summary_to_write: 'summary_to_write',
  recording_ready: 'lesson_news',
  recording_failed: null,
  // Step 9 Homework and Quiz events (NTF-401..408). Only Homework set has
  // an email contract; the remaining events are Bell/Push or staff Page/Push.
  homework_set: 'homework_set',
  homework_due_changed: null,
  homework_reminded: null,
  homework_handed_in: null,
  homework_marked: null,
  homework_redo: null,
  quiz_set: null,
  quiz_finished: null,
} as const

export type NotificationEvent = keyof typeof notificationEmailEvents
export type NotificationEmailEvent<K extends NotificationEvent> = NonNullable<typeof notificationEmailEvents[K]>
type EmailInputFor<K extends NotificationEvent> = K extends NotificationEvent
  ? typeof notificationEmailEvents[K] extends null
    ? { emailInput?: undefined }
    : { emailInput: (recipient: NotificationRecipient) => EmailTemplateInputs[NotificationEmailEvent<K>] }
  : never

export type NotificationRecipient = {
  id: string
  schoolId: string
  email: string | null
  firstName: string
  /** The person's own zone, saved from their browser. Emails are written in it, else in the account's (resolved before emailInput). */
  timeZone?: string | null
  /** False for a student who has never signed in (a link or booking student): dashboard links don't open for them. */
  hasAccount?: boolean
}

export type RecipientSelector =
  | { recipientIds: string[] }
  /** A pending Student invitation is the only pre-membership exception in NTF-09. */
  | { pendingStudentInvitation: { invitationId: string; studentId: string } }
  /** Tutors and admins (active Tutor or Admin membership), for the alerts a tutor gets (18 NTF-208, NTF-211, NTF-212). */
  | { staffIds: string[] }
  /** Former staff can receive the one removal email after membership revocation. */
  | { formerStaffIds: string[] }
  | { school: true }
  | { enrolment: { type: 'programme' | 'sub_programme' | 'course'; id: string } }

export type NotificationRequest<K extends NotificationEvent> = EmailInputFor<K> & {
  schoolId: string
  event: K
  recipients: RecipientSelector
  title: string
  body: string
  relatedEntityType: string
  relatedEntityId: string
  push: { title?: string; body: string; url: string }
  batchSize?: number
  /** Who the email is from: "Michael Chen via Kanvise". Defaults to the account's name (18 NTF-04). */
  senderName?: string
  /** Select an explicit preference row when an event type is shared by audiences. */
  channelRules?: Partial<{ push: NotificationRowKey | 'always'; email: NotificationRowKey | 'always' }>
  /** Explicitly omit a channel when the product contract calls for a Bell/email-only message. */
  channels?: Partial<{ inApp: boolean; push: boolean; email: boolean }>
  /** For person-sent lesson chips, email is the fallback only when push was not delivered. */
  emailOnlyWithoutPush?: boolean
  /** Only these recipients get the email (the others still get the bell): an email whose page they can't open is left out. */
  emailOnlyFor?: string[]
  /**
   * Tells apart two occurrences of the same event about the same thing, such as a
   * lesson moved twice. Without it, delivery is once per event, thing and person
   * for good, so the second move was never sent. The Bell keeps one row per thing
   * and refreshes it with the newer message.
   */
  occurrenceKey?: string
}

export type NotificationFailure = {
  recipientId: string
  channel: 'in_app' | 'email' | 'push' | 'recipient'
  error: string
}

export type NotificationResult = {
  event: NotificationEvent
  recipients: number
  inAppCreated: number
  /** Legacy field: provider submissions accepted, not inbox delivery. */
  emailsSent: number
  /** Provider acknowledgements only; this is not proof of inbox delivery. */
  emailsAccepted?: number
  emailsAlreadySent: number
  skippedNoEmail: number
  pushSent: number
  pushAlreadySent: number
  pushSkipped: number
  /** Channels not sent because the person switched that row off. */
  switchedOff: number
  failures: NotificationFailure[]
}
