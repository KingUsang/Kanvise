export type TutorInvitationEmailInput = {
  inviteUrl: string
  invitedByName: string
  schoolName: string
  expiresAt: string
  /** 'admin' invites a team member (19 TM-08); omitted means a tutor. */
  role?: 'tutor' | 'admin'
}

export type StudentInvitationEmailInput = TutorInvitationEmailInput & {
  programmeName: string
}

export type WelcomeEmailInput = {
  firstName: string
  dashboardUrl: string
  role?: string
}

export type PaymentConfirmedEmailInput = {
  firstName: string
  schoolName: string
  programmeName: string
  amount: string
  paymentReference: string
  paidAt: string
  dashboardUrl: string
}

export type LiveClassReminderEmailInput = {
  firstName: string
  classTitle: string
  courseName: string
  startsAt: string
  joinUrl: string
}

export type LessonNotStartedEmailInput = {
  firstName: string
  classTitle: string
  courseName: string
  startsAt: string
  time: string
  classroomUrl: string
}

export type LessonLifecycleEmailInput = {
  firstName: string
  classTitle: string
  courseName: string
  startsAt: string
  actionUrl: string
  actionLabel?: string
  subject: string
  message: string
}

export type ClassCancellationEmailInput = {
  firstName: string
  classTitle: string
  scheduledAt: string
  schoolName: string
  dashboardUrl: string
  reason?: string
}

export type AssignmentDeadlineEmailInput = {
  firstName: string
  assignmentTitle: string
  courseName: string
  deadlineAt: string
  assignmentUrl: string
}

export type HomeworkSetEmailInput = {
  firstName: string
  tutorName: string
  homeworkTitle: string
  courseName: string
  deadlineAt: string
  homeworkUrl: string
}

export type SubmissionGradedEmailInput = {
  firstName: string
  assignmentTitle: string
  score: string
  feedback?: string
  submissionUrl: string
}

export type SummaryToWriteEmailInput = {
  firstName: string
  lessonTitle: string
  courseName: string
  endedAt: string
  summaryUrl: string
}

export type MockPublishedEmailInput = {
  firstName: string
  mockTitle: string
  courseName: string
  closesAt?: string
  mockUrl: string
}

export type MockFullyGradedEmailInput = {
  firstName: string
  mockTitle: string
  score: string
  resultsUrl: string
}

export type StartingCheckSentEmailInput = {
  firstName: string
  tutorName: string
  courseName: string
  checkUrl: string
}

export type StartingCheckReminderEmailInput = {
  firstName: string
  tutorName: string
  checkUrl: string
}

export type StartingCheckFinishedEmailInput = {
  studentName: string
  courseName: string
  resultsUrl: string
}

export type StudentInvitationReminderEmailInput = StudentInvitationEmailInput

export type AccountAccessRemovedEmailInput = {
  firstName: string
  schoolName: string
}

export type CourseAssignedEmailInput = {
  firstName: string
  courseName: string
  courseUrl: string
  lessonCount: number
  courseCount?: number
}

export type CourseTutorChangedEmailInput = {
  firstName: string
  tutorName: string
  courseName: string
  courseUrl: string
}

export type LifecycleDripEmailInput = {
  firstName: string
  actionUrl: string
}

export type EmailTemplateInputs = {
  tutor_invitation: TutorInvitationEmailInput
  student_invitation: StudentInvitationEmailInput
  welcome: WelcomeEmailInput
  payment_confirmed: PaymentConfirmedEmailInput
  live_class_reminder: LiveClassReminderEmailInput
  lesson_not_started: LessonNotStartedEmailInput
  lesson_lifecycle: LessonLifecycleEmailInput
  class_cancellation: ClassCancellationEmailInput
  assignment_deadline: AssignmentDeadlineEmailInput
  homework_set: HomeworkSetEmailInput
  submission_graded: SubmissionGradedEmailInput
  summary_to_write: SummaryToWriteEmailInput
  mock_published: MockPublishedEmailInput
  mock_fully_graded: MockFullyGradedEmailInput
  starting_check_sent: StartingCheckSentEmailInput
  starting_check_reminder: StartingCheckReminderEmailInput
  starting_check_finished: StartingCheckFinishedEmailInput
  student_invitation_reminder: StudentInvitationReminderEmailInput
  account_access_removed: AccountAccessRemovedEmailInput
  course_assigned: CourseAssignedEmailInput
  course_tutor_changed: CourseTutorChangedEmailInput
  founder_letter: LifecycleDripEmailInput
  meet_kavi: LifecycleDripEmailInput
  use_this_thing: LifecycleDripEmailInput
  first_week: LifecycleDripEmailInput
  kavi_challenge: LifecycleDripEmailInput
  pilot_ending: LifecycleDripEmailInput
}

export type EmailEventName = keyof EmailTemplateInputs
