import 'dotenv/config'
import { renderEmail } from '../emails/render-email'
import { sendNotificationEmail } from '../emails/send-notification'
import type { EmailEventName, EmailTemplateInputs } from '../emails/types'

const baseUrl = (process.env.FRONTEND_URL || 'https://staging.kanvise.com').replace(/\/$/, '')

export const smokeInputs: { [K in EmailEventName]: EmailTemplateInputs[K] } = {
  tutor_invitation: {
    inviteUrl: `${baseUrl}/invite?token=smoke-test`, invitedByName: 'Amara Okafor',
    schoolName: 'Kanvise Demo School', expiresAt: '2026-07-27T12:00:00Z',
  },
  student_invitation: {
    inviteUrl: `${baseUrl}/invite?token=smoke-test`, invitedByName: 'Amara Okafor',
    schoolName: 'Kanvise Demo School', programmeName: 'WAEC Physics', expiresAt: '2026-07-27T12:00:00Z',
  },
  welcome: { firstName: 'Ada', dashboardUrl: `${baseUrl}/dashboard` },
  payment_confirmed: {
    firstName: 'Ada', schoolName: 'Kanvise Demo School', programmeName: 'WAEC Physics',
    amount: '₦25,000.00', paymentReference: 'SMOKE-PAY-001', paidAt: '2026-07-20T12:00:00Z',
    dashboardUrl: `${baseUrl}/dashboard`,
  },
  payment_link: {
    clientName: 'Ada', tutorName: 'Emmanuel Usang', schoolName: 'Kanvise Demo School', title: 'Algebra trial lesson',
    price: '£20.00', startsAt: null, payUrl: `${baseUrl}/pay/SMOKE`,
  },
  payment_receipt: {
    payerName: 'Ada', tutorName: 'Emmanuel Usang', schoolName: 'Kanvise Demo School', title: 'Algebra trial lesson',
    price: '£20.00', paymentReference: 'KPL-SMOKE-001', paidAt: '2026-12-06T12:00:00Z',
    actionUrl: `${baseUrl}/book/SMOKE`, actionLabel: 'Pick your time', startsAt: null,
  },
  payment_booking: {
    kind: 'confirmed', audience: 'payer', firstName: 'Ada', title: 'Algebra trial lesson', tutorName: 'Emmanuel Usang', otherName: 'Ada Obi',
    startsAt: '2026-12-09T15:00:00Z', actionUrl: `${baseUrl}/join/SMOKE`, actionLabel: 'Join your lesson',
  },
  live_class_reminder: {
    firstName: 'Ada', classTitle: 'Physics Revision', courseName: 'Physics',
    startsAt: '2026-07-20T15:00:00Z', joinUrl: `${baseUrl}/class/smoke-class`,
  },
  lesson_not_started: {
    firstName: 'Ada', classTitle: 'Physics Revision', courseName: 'Physics',
    startsAt: '2026-07-20T15:00:00Z', time: '3:00 PM', classroomUrl: `${baseUrl}/class/smoke-class`,
  },
  lesson_lifecycle: {
    firstName: 'Ada', classTitle: 'Physics Revision', courseName: 'Physics',
    startsAt: '2026-07-20T15:00:00Z', actionUrl: `${baseUrl}/dashboard/schedule/smoke-lesson`,
    actionLabel: 'View lesson', kind: 'rescheduled', previousStartsAt: '2026-07-19T15:00:00Z',
  },
  class_cancellation: {
    firstName: 'Ada', classTitle: 'Physics Revision', scheduledAt: '2026-07-20T15:00:00Z',
    schoolName: 'Kanvise Demo School', dashboardUrl: `${baseUrl}/dashboard/schedule`, reason: 'Tutor unavailable',
  },
  assignment_deadline: {
    firstName: 'Ada', assignmentTitle: 'Mechanics Essay', courseName: 'Physics',
    deadlineAt: '2026-07-21T15:00:00Z', assignmentUrl: `${baseUrl}/dashboard/assignments/smoke-assignment`,
  },
  homework_set: {
    firstName: 'Ada', tutorName: 'Michael', homeworkTitle: 'Mechanics practice', courseName: 'Physics',
    deadlineAt: '2026-07-21T15:00:00Z', homeworkUrl: `${baseUrl}/dashboard/homework/smoke-homework`,
  },
  submission_graded: {
    firstName: 'Ada', assignmentTitle: 'Mechanics Essay', score: '85', feedback: 'Clear and well structured.',
    submissionUrl: `${baseUrl}/dashboard/submissions/smoke-submission`,
  },
  mock_published: {
    firstName: 'Ada', mockTitle: 'WAEC Physics Mock', courseName: 'Physics', closesAt: '2026-07-27T15:00:00Z',
    mockUrl: `${baseUrl}/dashboard/mocks/smoke-mock`,
  },
  mock_fully_graded: {
    firstName: 'Ada', mockTitle: 'WAEC Physics Mock', score: '42',
    resultsUrl: `${baseUrl}/dashboard/mocks/smoke-mock/results/smoke-attempt`,
  },
  starting_check_sent: { firstName: 'Ada', tutorName: 'Michael', courseName: 'Physics', checkUrl: `${baseUrl}/auth/login?redirect=%2Fdashboard%2Fstudent%2Fstarting-check%2Fsmoke-check&flow=student` },
  starting_check_reminder: { firstName: 'Ada', tutorName: 'Michael', checkUrl: `${baseUrl}/auth/login?redirect=%2Fdashboard%2Fstudent%2Fstarting-check%2Fsmoke-check&flow=student` },
  starting_check_finished: { studentName: 'Ada', courseName: 'Physics', resultsUrl: `${baseUrl}/dashboard/courses/smoke-course` },
  summary_to_write: {
    firstName: 'Ada', lessonTitle: 'Physics Revision', courseName: 'Physics', endedAt: '2026-07-20T16:00:00Z',
    summaryUrl: `${baseUrl}/dashboard/lessons/smoke-lesson/summary`,
  },
  student_invitation_reminder: {
    inviteUrl: `${baseUrl}/invite?token=smoke-test`, invitedByName: 'Amara Okafor',
    schoolName: 'Kanvise Demo School', programmeName: 'WAEC Physics', expiresAt: '2026-07-27T12:00:00Z',
  },
  account_access_removed: { firstName: 'Ada', schoolName: 'Kanvise Demo School' },
  course_assigned: {
    firstName: 'Ada', courseName: 'Physics', courseUrl: `${baseUrl}/dashboard/courses/smoke-course`, lessonCount: 3,
  },
  course_tutor_changed: {
    firstName: 'Ada', tutorName: 'Michael', courseName: 'Physics', courseUrl: `${baseUrl}/dashboard/courses/smoke-course`,
  },
  founder_letter: { firstName: 'Ada', actionUrl: `${baseUrl}/dashboard` },
  meet_kavi: { firstName: 'Ada', actionUrl: `${baseUrl}/dashboard` },
  use_this_thing: { firstName: 'Ada', actionUrl: `${baseUrl}/dashboard` },
  first_week: { firstName: 'Ada', actionUrl: `${baseUrl}/dashboard` },
  kavi_challenge: { firstName: 'Ada', actionUrl: `${baseUrl}/dashboard` },
  pilot_ending: { firstName: 'Ada', actionUrl: `${baseUrl}/dashboard` },
  early_access_nudge: { firstName: 'Ada', step: 'first_lesson', angle: 0, lessonCount: 0, actionUrl: `${baseUrl}/dashboard/lessons?new=1` },
  lesson_news: {
    kind: 'summary_ready', firstName: 'Ada', lessonTitle: 'Physics Revision', tutorName: 'Emmanuel', startsAt: '2026-07-20T15:00:00Z',
    wentWell: 'Forces and free-body diagrams.', workOn: 'Units in the final answer.', actionUrl: `${baseUrl}/dashboard/student/lessons/smoke`,
  },
  payment_received: {
    firstName: 'Emmanuel', payerName: 'Ada Obi', title: 'Algebra trial lesson', price: '£20.00', paidAt: '2026-12-06T12:00:00Z',
    reference: 'KPL-SMOKE-001', paymentsUrl: `${baseUrl}/dashboard/payments`,
  },
}

// Smoke emails show the real footer. The token is not stored, so the link
// opens the "This link has expired." page.
const smokeUnsubscribe = {
  pageUrl: `${baseUrl}/unsubscribe?token=${'s'.repeat(43)}`,
  oneClickUrl: null,
}

export async function runEmailSmoke() {
  const send = process.env.EMAIL_SMOKE_SEND === 'true'
  const recipient = process.env.EMAIL_SMOKE_TO?.trim()
  if (send && process.env.NODE_ENV === 'production') throw new Error('Email smoke sending is disabled in production')
  if (send && !recipient) throw new Error('EMAIL_SMOKE_TO is required when EMAIL_SMOKE_SEND=true')

  const logoUrl = process.env.EMAIL_LOGO_URL || `${baseUrl}/kanvise_logo_small_blue.png`
  const timestamp = new Date().toISOString()
  const results: Array<{ event: EmailEventName; subject: string; htmlBytes: number; textBytes: number; sentId?: string | null }> = []

  for (const event of Object.keys(smokeInputs) as EmailEventName[]) {
    const input = smokeInputs[event] as unknown as Record<string, unknown>
    const rendered = await renderEmail(event, input as never, logoUrl, { unsubscribe: smokeUnsubscribe })
    let sentId: string | null | undefined
    if (send && recipient) {
      const delivery = await sendNotificationEmail(event, {
        ...input,
        to: recipient,
        idempotencyKey: `smoke:${event}:${timestamp}`,
        unsubscribe: smokeUnsubscribe,
      } as never)
      sentId = delivery.id
    }
    results.push({
      event, subject: rendered.subject,
      htmlBytes: Buffer.byteLength(rendered.html), textBytes: Buffer.byteLength(rendered.text),
      ...(send ? { sentId } : {}),
    })
  }
  return { mode: send ? 'send' : 'render', recipient: send ? recipient : undefined, results }
}

if (require.main === module) {
  runEmailSmoke()
    .then((result) => console.log(JSON.stringify(result, null, 2)))
    .catch((error) => {
      console.error(error instanceof Error ? error.message : error)
      process.exitCode = 1
    })
}
