import { render } from '@react-email/render'
import type { ReactElement } from 'react'
import { emailSubjects } from './subjects'
import { AssignmentDeadlineEmail } from './templates/assignment-deadline'
import { HomeworkSetEmail } from './templates/homework-set'
import { ClassCancellationEmail } from './templates/class-cancellation'
import { LiveClassReminderEmail } from './templates/live-class-reminder'
import { LessonNotStartedEmail } from './templates/lesson-not-started'
import { LessonLifecycleEmail } from './templates/lesson-lifecycle'
import { MockFullyGradedEmail } from './templates/mock-fully-graded'
import { MockPublishedEmail } from './templates/mock-published'
import { PaymentConfirmedEmail } from './templates/payment-confirmed'
import { PaymentLinkEmail } from './templates/payment-link'
import { PaymentBookingEmail } from './templates/payment-booking'
import { PaymentReceiptEmail } from './templates/payment-receipt'
import { SubmissionGradedEmail } from './templates/submission-graded'
import { SummaryToWriteEmail } from './templates/summary-to-write'
import { TutorInvitationEmail } from './templates/tutor-invitation'
import { StudentInvitationEmail } from './templates/student-invitation'
import { WelcomeEmail } from './templates/welcome'
import { StartingCheckFinishedEmail, StartingCheckReminderEmail, StartingCheckSentEmail } from './templates/starting-check'
import { AccountAccessRemovedEmail, CourseAssignedEmail, CourseTutorChangedEmail, StudentInvitationReminderEmail } from './templates/account-lifecycle'
import { 
  WelcomePilotEmail, 
  FounderLetterEmail,
  MeetKaviEmail,
  LetUsUseThisEmail,
  FirstWeekEmail,
  KaviChallengeEmail,
  PilotEndingEmail
} from './templates/lifecycle'
import { NudgeEmail } from './templates/nudge'
import { LessonNewsEmail } from './templates/lesson-news'
import { PaymentReceivedEmail } from './templates/payment-received'
import type { EmailEventName, EmailTemplateInputs } from './types'
import { emailClassification } from '../notifications/rows'
import { unsubscribeHeaders, type EmailFooter, type UnsubscribeLinks } from './footer'
import { DEFAULT_ACCOUNT_TIME_ZONE } from './format-email-time'
import type { EmailChrome } from './templates/shared'

export type RenderEmailOptions = {
  /** Required for every email that can be switched off (18 NTF-04). */
  unsubscribe?: UnsubscribeLinks
  /** The account's timezone (resolveAccountTimeZone). */
  timeZone?: string
}

const linkFields: { [K in EmailEventName]: Array<keyof EmailTemplateInputs[K]> } = {
  tutor_invitation: ['inviteUrl'],
  student_invitation: ['inviteUrl'],
  welcome: ['dashboardUrl'],
  payment_confirmed: ['dashboardUrl'],
  payment_link: ['payUrl'],
  payment_receipt: ['actionUrl'],
  payment_booking: ['actionUrl'],
  live_class_reminder: ['joinUrl'],
  lesson_not_started: ['classroomUrl'],
  lesson_lifecycle: ['actionUrl'],
  class_cancellation: ['dashboardUrl'],
  assignment_deadline: ['assignmentUrl'],
  homework_set: ['homeworkUrl'],
  submission_graded: ['submissionUrl'],
  summary_to_write: ['summaryUrl'],
  mock_published: ['mockUrl'],
  mock_fully_graded: ['resultsUrl'],
  starting_check_sent: ['checkUrl'],
  starting_check_reminder: ['checkUrl'],
  starting_check_finished: ['resultsUrl'],
  student_invitation_reminder: ['inviteUrl'],
  account_access_removed: [],
  course_assigned: ['courseUrl'],
  course_tutor_changed: ['courseUrl'],
  founder_letter: ['actionUrl'],
  meet_kavi: ['actionUrl'],
  use_this_thing: ['actionUrl'],
  first_week: ['actionUrl'],
  kavi_challenge: ['actionUrl'],
  pilot_ending: ['actionUrl'],
  early_access_nudge: ['actionUrl'],
  lesson_news: ['actionUrl'],
  payment_received: ['paymentsUrl'],
}

/** Links an email may leave out (its button is then not shown). */
const optionalLinkFields = new Set(['class_cancellation.dashboardUrl', 'lesson_lifecycle.actionUrl', 'payment_receipt.actionUrl', 'lesson_news.actionUrl'])

function assertAbsoluteWebUrl(field: string, value: unknown): void {
  try {
    const url = new URL(String(value))
    if (url.protocol !== 'https:' && url.protocol !== 'http:') throw new Error()
  } catch {
    throw new Error(`${field} must be an absolute HTTP(S) URL`)
  }
}

function buildEmail<K extends EmailEventName>(event: K, input: EmailTemplateInputs[K], chrome: EmailChrome): ReactElement {
  const { logoUrl, footer, timeZone } = chrome
  switch (event) {
    case 'tutor_invitation': return <TutorInvitationEmail {...input as EmailTemplateInputs['tutor_invitation']} logoUrl={logoUrl} footer={footer} timeZone={timeZone} />
    case 'student_invitation': return <StudentInvitationEmail {...input as EmailTemplateInputs['student_invitation']} logoUrl={logoUrl} footer={footer} timeZone={timeZone} />
    case 'welcome': {
      const w = input as EmailTemplateInputs['welcome']
      return (w.role === 'admin' || w.role === 'tutor') && !w.invited
        ? <WelcomePilotEmail firstName={w.firstName} actionUrl={w.dashboardUrl} logoUrl={logoUrl} footer={footer} />
        : <WelcomeEmail {...w} logoUrl={logoUrl} footer={footer} />
    }
    case 'payment_confirmed': return <PaymentConfirmedEmail {...input as EmailTemplateInputs['payment_confirmed']} logoUrl={logoUrl} footer={footer} timeZone={timeZone} />
    case 'payment_link': return <PaymentLinkEmail {...input as EmailTemplateInputs['payment_link']} logoUrl={logoUrl} footer={footer} timeZone={timeZone} />
    case 'payment_booking': return <PaymentBookingEmail {...input as EmailTemplateInputs['payment_booking']} logoUrl={logoUrl} footer={footer} timeZone={timeZone} />
    case 'payment_receipt': return <PaymentReceiptEmail {...input as EmailTemplateInputs['payment_receipt']} logoUrl={logoUrl} footer={footer} timeZone={timeZone} />
    case 'live_class_reminder': return <LiveClassReminderEmail {...input as EmailTemplateInputs['live_class_reminder']} logoUrl={logoUrl} footer={footer} timeZone={timeZone} />
    case 'lesson_not_started': return <LessonNotStartedEmail {...input as EmailTemplateInputs['lesson_not_started']} logoUrl={logoUrl} footer={footer} timeZone={timeZone} />
    case 'lesson_lifecycle': return <LessonLifecycleEmail {...input as EmailTemplateInputs['lesson_lifecycle']} logoUrl={logoUrl} footer={footer} timeZone={timeZone} />
    case 'class_cancellation': return <ClassCancellationEmail {...input as EmailTemplateInputs['class_cancellation']} logoUrl={logoUrl} footer={footer} timeZone={timeZone} />
    case 'assignment_deadline': return <AssignmentDeadlineEmail {...input as EmailTemplateInputs['assignment_deadline']} logoUrl={logoUrl} footer={footer} timeZone={timeZone} />
    case 'homework_set': return <HomeworkSetEmail {...input as EmailTemplateInputs['homework_set']} logoUrl={logoUrl} footer={footer} timeZone={timeZone} />
    case 'submission_graded': return <SubmissionGradedEmail {...input as EmailTemplateInputs['submission_graded']} logoUrl={logoUrl} footer={footer} timeZone={timeZone} />
    case 'summary_to_write': return <SummaryToWriteEmail {...input as EmailTemplateInputs['summary_to_write']} logoUrl={logoUrl} footer={footer} timeZone={timeZone} />
    case 'mock_published': return <MockPublishedEmail {...input as EmailTemplateInputs['mock_published']} logoUrl={logoUrl} footer={footer} timeZone={timeZone} />
    case 'mock_fully_graded': return <MockFullyGradedEmail {...input as EmailTemplateInputs['mock_fully_graded']} logoUrl={logoUrl} footer={footer} timeZone={timeZone} />
    case 'starting_check_sent': return <StartingCheckSentEmail {...input as EmailTemplateInputs['starting_check_sent']} logoUrl={logoUrl} footer={footer} timeZone={timeZone} />
    case 'starting_check_reminder': return <StartingCheckReminderEmail {...input as EmailTemplateInputs['starting_check_reminder']} logoUrl={logoUrl} footer={footer} timeZone={timeZone} />
    case 'starting_check_finished': return <StartingCheckFinishedEmail {...input as EmailTemplateInputs['starting_check_finished']} logoUrl={logoUrl} footer={footer} timeZone={timeZone} />
    case 'student_invitation_reminder': return <StudentInvitationReminderEmail {...input as EmailTemplateInputs['student_invitation_reminder']} logoUrl={logoUrl} footer={footer} timeZone={timeZone} />
    case 'account_access_removed': return <AccountAccessRemovedEmail {...input as EmailTemplateInputs['account_access_removed']} logoUrl={logoUrl} footer={footer} timeZone={timeZone} />
    case 'course_assigned': return <CourseAssignedEmail {...input as EmailTemplateInputs['course_assigned']} logoUrl={logoUrl} footer={footer} timeZone={timeZone} />
    case 'course_tutor_changed': return <CourseTutorChangedEmail {...input as EmailTemplateInputs['course_tutor_changed']} logoUrl={logoUrl} footer={footer} timeZone={timeZone} />
    case 'founder_letter': return <FounderLetterEmail {...input as EmailTemplateInputs['founder_letter']} logoUrl={logoUrl} footer={footer} />
    case 'meet_kavi': return <MeetKaviEmail {...input as EmailTemplateInputs['meet_kavi']} logoUrl={logoUrl} footer={footer} />
    case 'use_this_thing': return <LetUsUseThisEmail {...input as EmailTemplateInputs['use_this_thing']} logoUrl={logoUrl} footer={footer} />
    case 'first_week': return <FirstWeekEmail {...input as EmailTemplateInputs['first_week']} logoUrl={logoUrl} footer={footer} />
    case 'kavi_challenge': return <KaviChallengeEmail {...input as EmailTemplateInputs['kavi_challenge']} logoUrl={logoUrl} footer={footer} />
    case 'early_access_nudge': return <NudgeEmail {...input as EmailTemplateInputs['early_access_nudge']} logoUrl={logoUrl} footer={footer} />
    case 'lesson_news': return <LessonNewsEmail {...input as EmailTemplateInputs['lesson_news']} logoUrl={logoUrl} footer={footer} timeZone={timeZone} />
    case 'payment_received': return <PaymentReceivedEmail {...input as EmailTemplateInputs['payment_received']} logoUrl={logoUrl} footer={footer} timeZone={timeZone} />
    case 'pilot_ending': return <PilotEndingEmail {...input as EmailTemplateInputs['pilot_ending']} logoUrl={logoUrl} footer={footer} />
  }
}

/**
 * The footer comes from the email's classification (notifications/rows.ts):
 * essential emails say why they were sent, switchable ones must be given
 * unsubscribe links, and only they return List-Unsubscribe headers.
 */
function footerFor<K extends EmailEventName>(event: K, input: EmailTemplateInputs[K], options: RenderEmailOptions): {
  footer: EmailFooter
  headers?: Record<string, string>
} {
  const classification = emailClassification[event]
  if (classification.kind === 'always') return { footer: { kind: 'essential', reason: classification.reason(input) } }
  if (!options.unsubscribe) throw new Error(`${event} can be switched off, so it needs an unsubscribe link`)
  assertAbsoluteWebUrl('unsubscribe.pageUrl', options.unsubscribe.pageUrl)
  if (options.unsubscribe.oneClickUrl) assertAbsoluteWebUrl('unsubscribe.oneClickUrl', options.unsubscribe.oneClickUrl)
  return {
    footer: { kind: 'unsubscribe', unsubscribeUrl: options.unsubscribe.pageUrl },
    headers: unsubscribeHeaders(options.unsubscribe),
  }
}

export async function renderEmail<K extends EmailEventName>(
  event: K,
  input: EmailTemplateInputs[K],
  logoUrl: string,
  options: RenderEmailOptions = {},
) {
  assertAbsoluteWebUrl('logoUrl', logoUrl)
  for (const field of linkFields[event]) {
    // A button that would open a page the reader can't use is left out (a student with no account), never sent broken.
    if (optionalLinkFields.has(`${event}.${String(field)}`) && (input[field] === undefined || input[field] === null)) continue
    assertAbsoluteWebUrl(String(field), input[field])
  }
  const manageUrl = (input as { manageUrl?: string }).manageUrl
  if (manageUrl !== undefined) assertAbsoluteWebUrl('manageUrl', manageUrl)

  const { footer, headers } = footerFor(event, input, options)
  const email = buildEmail(event, input, { logoUrl, footer, timeZone: options.timeZone || DEFAULT_ACCOUNT_TIME_ZONE })
  const subjectFactory = emailSubjects[event] as (value: EmailTemplateInputs[K]) => string
  return {
    subject: subjectFactory(input),
    html: await render(email),
    text: await render(email, { plainText: true }),
    ...(headers ? { headers } : {}),
  }
}
