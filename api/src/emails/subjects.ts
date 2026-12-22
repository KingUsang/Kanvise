import type { EmailTemplateInputs } from './types'
import { nudgeCopy } from './templates/nudge'
import { lessonLifecycleSubject } from './templates/lesson-lifecycle'
import { lessonNewsSubject } from './templates/lesson-news'

function subjectValue(value: string): string {
  return value.replace(/[\u0000-\u001f\u007f]+/g, ' ').replace(/\s+/g, ' ').trim()
}

export const emailSubjects = {
  tutor_invitation: (input: EmailTemplateInputs['tutor_invitation']) =>
    input.role === 'admin'
      ? `You’re invited to help run ${subjectValue(input.schoolName)}`
      : `You’re invited to teach at ${subjectValue(input.schoolName)}`,
  student_invitation: (input: EmailTemplateInputs['student_invitation']) =>
    `${subjectValue(input.invitedByName)} has invited you to Kanvise`,
  welcome: (input: EmailTemplateInputs['welcome']) =>
    (input.role === 'admin' || input.role === 'tutor') && !input.invited
      ? 'Welcome to Kanvise 👋'
      : `Welcome to Kanvise, ${subjectValue(input.firstName)}`,
  payment_confirmed: (input: EmailTemplateInputs['payment_confirmed']) =>
    `Payment confirmed — ${subjectValue(input.programmeName)}`,
  payment_link: (input: EmailTemplateInputs['payment_link']) =>
    `${subjectValue(input.tutorName)} sent you a payment link: ${subjectValue(input.title)}`,
  payment_receipt: (input: EmailTemplateInputs['payment_receipt']) =>
    `Payment received: ${subjectValue(input.title)}`,
  payment_booking: (input: EmailTemplateInputs['payment_booking']) => {
    const title = subjectValue(input.title)
    if (input.kind === 'cancelled') return `Lesson cancelled: ${title}`
    if (input.kind === 'pick_reminder') return `Pick a time for ${title}`
    return `Lesson booked: ${title}`
  },
  live_class_reminder: (input: EmailTemplateInputs['live_class_reminder']) =>
    `Class reminder: ${subjectValue(input.classTitle)}`,
  lesson_not_started: (input: EmailTemplateInputs['lesson_not_started']) =>
    `Your ${subjectValue(input.time)} lesson hasn't started`,
  lesson_lifecycle: (input: EmailTemplateInputs['lesson_lifecycle']) => lessonLifecycleSubject(input),
  class_cancellation: (input: EmailTemplateInputs['class_cancellation']) =>
    `Lesson cancelled: ${subjectValue(input.classTitle)}`,
  assignment_deadline: (input: EmailTemplateInputs['assignment_deadline']) =>
    `Assignment due soon: ${subjectValue(input.assignmentTitle)}`,
  homework_set: (input: EmailTemplateInputs['homework_set']) =>
    `New homework: ${subjectValue(input.homeworkTitle)}, due ${new Intl.DateTimeFormat('en-NG', { weekday: 'short', day: 'numeric', month: 'short' }).format(new Date(input.deadlineAt))}`,
  submission_graded: (input: EmailTemplateInputs['submission_graded']) =>
    `Your submission has been graded: ${subjectValue(input.assignmentTitle)}`,
  summary_to_write: () => 'Summary still to write',
  mock_published: (input: EmailTemplateInputs['mock_published']) =>
    `New mock available: ${subjectValue(input.mockTitle)}`,
  mock_fully_graded: (input: EmailTemplateInputs['mock_fully_graded']) =>
    `Your mock result is ready: ${subjectValue(input.mockTitle)}`,
  starting_check_sent: (input: EmailTemplateInputs['starting_check_sent']) =>
    `${subjectValue(input.tutorName)} has sent you a short check`,
  starting_check_reminder: (input: EmailTemplateInputs['starting_check_reminder']) =>
    `Reminder: ${subjectValue(input.tutorName)}'s short check is waiting`,
  starting_check_finished: (input: EmailTemplateInputs['starting_check_finished']) =>
    `${subjectValue(input.studentName)} finished the starting check for ${subjectValue(input.courseName)}`,
  student_invitation_reminder: (input: EmailTemplateInputs['student_invitation_reminder']) =>
    `Reminder: ${subjectValue(input.invitedByName)} has invited you to Kanvise`,
  account_access_removed: (input: EmailTemplateInputs['account_access_removed']) =>
    `You no longer have access to ${subjectValue(input.schoolName)}`,
  course_assigned: (input: EmailTemplateInputs['course_assigned']) =>
    input.lessonWhen ? `New lesson: ${subjectValue(input.courseName)}` : input.courseCount && input.courseCount > 1
      ? `You're now teaching ${input.courseCount} courses: ${subjectValue(input.courseName)}`
      : `You're now teaching ${subjectValue(input.courseName)}`,
  course_tutor_changed: (input: EmailTemplateInputs['course_tutor_changed']) =>
    `${subjectValue(input.tutorName)} is now your tutor for ${subjectValue(input.courseName)}`,
  founder_letter: () => `There’s a reason we asked you to be here 💛`,
  meet_kavi: () => `Okay, I have something to tell you 👀`,
  use_this_thing: () => `You’re in. Now let’s actually use Kanvise 👀`,
  first_week: () => `So… what happened when you actually used it? 👀`,
  kavi_challenge: () => `You’ve seen the basics. Now try this 👀`,
  pilot_ending: () => `You were here before everyone else 💛`,
  early_access_nudge: (input: EmailTemplateInputs['early_access_nudge']) => nudgeCopy(input.step, input.angle).subject,
  lesson_news: (input: EmailTemplateInputs['lesson_news']) => lessonNewsSubject(input),
  payment_received: (input: EmailTemplateInputs['payment_received']) => `Payment received from ${subjectValue(input.payerName)} 💰`,
} satisfies { [K in keyof EmailTemplateInputs]: (input: EmailTemplateInputs[K]) => string }
