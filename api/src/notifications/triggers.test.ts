import { beforeEach, describe, expect, it, vi } from 'vitest'
import {
  notifyClassCancelled,
  notifyAssignmentDeadline,
  notifyClassRecapPublished,
  notifyLiveClassReminder,
  notifyLessonNotStarted,
  notifyLessonReminder,
  notifyTutorLessonReminder,
  notifyTutorLessonStartReminder,
  notifyLessonStarted,
  notifyStudentWaiting,
  notifyMockFullyGraded,
  notifyMockPublished,
  notifySubmissionGraded,
  notifyStartingCheckSent,
  notifyStartingCheckReminder,
  notifyStartingCheckFinished,
} from './triggers'

beforeEach(() => { process.env.FRONTEND_URL = 'https://kanvise.test/' })

const result = {
  event: 'mock_published' as const, recipients: 1, inAppCreated: 1, emailsSent: 1,
  emailsAlreadySent: 0, skippedNoEmail: 0, failures: [],
}

describe('route notification triggers', () => {
  it('targets course enrolments when a mock is published', async () => {
    const deliver = vi.fn(async () => result)
    await notifyMockPublished({ id: 'mock-1', schoolId: 'school-1', courseId: 'course-1', title: 'Mock 1', courseName: 'Physics' }, deliver as any)
    expect(deliver).toHaveBeenCalledWith(expect.objectContaining({
      event: 'mock_published', recipients: { enrolment: { type: 'course', id: 'course-1' } }, relatedEntityId: 'mock-1',
    }))
  })

  it('targets programme enrolments and all active centre students for wider mocks', async () => {
    const deliver = vi.fn(async () => result)
    await notifyMockPublished({ id: 'mock-programme', schoolId: 'school-1', programmeId: 'programme-1', audienceScope: 'programme', title: 'UTME Mock', courseName: 'Science' }, deliver as any)
    await notifyMockPublished({ id: 'mock-school', schoolId: 'school-1', audienceScope: 'school', title: 'Orientation', courseName: 'Centre' }, deliver as any)
    expect(deliver).toHaveBeenNthCalledWith(1, expect.objectContaining({ recipients: { enrolment: { type: 'programme', id: 'programme-1' } } }))
    expect(deliver).toHaveBeenNthCalledWith(2, expect.objectContaining({ recipients: { school: true } }))
  })

  it('targets only the submission owner after grading', async () => {
    const deliver = vi.fn(async () => ({ ...result, event: 'submission_graded' as const }))
    await notifySubmissionGraded({ id: 'submission-1', assignmentId: 'assignment-1', schoolId: 'school-1', studentId: 'student-1', assignmentTitle: 'Essay', score: '85', feedback: null }, deliver as any)
    expect(deliver).toHaveBeenCalledWith(expect.objectContaining({
      event: 'submission_graded', recipients: { recipientIds: ['student-1'] }, relatedEntityId: 'submission-1',
      push: { body: 'Your assignment has been graded. Open Kanvise to view your result.', url: '/dashboard/student/assignments' },
    }))
    expect(JSON.stringify(deliver.mock.calls[0][0].push)).not.toContain('85')
  })

  it('adds privacy-safe push destinations for reminders and deadlines', async () => {
    const deliver = vi.fn(async () => result)
    await notifyLiveClassReminder({ id: 'class-1', schoolId: 'school-1', courseId: 'course-1', title: 'Physics', courseName: 'Physics', startsAt: '2026-08-16T12:00:00Z' }, deliver as any)
    await notifyAssignmentDeadline({ id: 'assignment-1', schoolId: 'school-1', courseName: 'Physics', title: 'Essay', deadlineAt: '2026-08-17T12:00:00Z', recipientIds: ['student-1'] }, deliver as any)
    expect(deliver).toHaveBeenNthCalledWith(1, expect.objectContaining({
      event: 'live_class_reminder', push: { body: 'Physics starts soon.', url: '/class/class-1' },
    }))
    expect(deliver).toHaveBeenNthCalledWith(2, expect.objectContaining({
      event: 'assignment_deadline', push: { body: 'Essay is due in less than 24 hours.', url: '/dashboard/student/assignments' },
    }))
  })

  it('deduplicates fully graded delivery by attempt', async () => {
    const deliver = vi.fn(async () => ({ ...result, event: 'mock_fully_graded' as const }))
    await notifyMockFullyGraded({ attemptId: 'attempt-1', mockId: 'mock-1', schoolId: 'school-1', studentId: 'student-1', mockTitle: 'Mock 1', score: '22' }, deliver as any)
    expect(deliver).toHaveBeenCalledWith(expect.objectContaining({ event: 'mock_fully_graded', relatedEntityId: 'attempt-1' }))
  })

  it('targets enrolled students for cancellation', async () => {
    const deliver = vi.fn(async () => ({ ...result, event: 'class_cancelled' as const }))
    await notifyClassCancelled({ id: 'class-1', schoolId: 'school-1', schoolName: 'K School', courseId: 'course-1', title: 'Revision', scheduledAt: '2026-07-21T10:00:00Z' }, deliver as any)
    expect(deliver).toHaveBeenCalledWith(expect.objectContaining({
      event: 'class_cancelled', recipients: { enrolment: { type: 'course', id: 'course-1' } }, relatedEntityId: 'class-1',
    }))
  })

  it('words the cancellation notice as a lesson, not a class (I7)', async () => {
    const deliver = vi.fn(async () => ({ ...result, event: 'class_cancelled' as const }))
    await notifyClassCancelled({ id: 'class-1', schoolId: 'school-1', schoolName: 'K School', courseId: 'course-1', title: 'Revision', scheduledAt: '2026-07-21T10:00:00Z' }, deliver as any)
    const request = (deliver.mock.calls as any)[0][0]
    expect(request.title).toBe('Lesson cancelled')
    expect(request.body).toBe('Revision has been cancelled.')
    expect(JSON.stringify([request.title, request.body, request.push.body])).not.toMatch(/class/i)
  })

  it('tells only the lesson\'s own students when it has them (step 4b lessons)', async () => {
    const deliver = vi.fn(async () => ({ ...result, event: 'class_cancelled' as const }))
    await notifyClassCancelled({ id: 'class-1', schoolId: 'school-1', schoolName: 'K School', courseId: 'course-1', title: 'Revision', scheduledAt: '2026-07-21T10:00:00Z', studentIds: ['s-1', 's-2'] }, deliver as any)
    expect(deliver).toHaveBeenCalledWith(expect.objectContaining({ event: 'class_cancelled', recipients: { recipientIds: ['s-1', 's-2'] } }))
  })

  it('routes the recap through the shared orchestrator with its own push link and no email (DEV-NTF-003)', async () => {
    const deliver = vi.fn(async () => result)
    await notifyClassRecapPublished({ id: 'class-1', schoolId: 'school-1', courseId: 'course-1', title: 'Physics' }, deliver as any)
    const request = (deliver.mock.calls as any)[0][0]
    expect(request).toMatchObject({ event: 'class_recap_ready', push: { url: '/dashboard/student/classes/class-1/recording' } })
    expect(request.emailInput).toBeUndefined()
  })

  it('links emails only to routes in the registry (DEV-NTF-002)', async () => {
    const deliver = vi.fn(async () => result)
    await notifySubmissionGraded({ id: 's1', schoolId: 'school-1', studentId: 'u1', assignmentId: 'a1', assignmentTitle: 'HW', score: '9/10' }, deliver as any)
    await notifyMockFullyGraded({ attemptId: 'att1', schoolId: 'school-1', studentId: 'u1', mockId: 'm1', mockTitle: 'M', score: '80' }, deliver as any)
    await notifyAssignmentDeadline({ id: 'a1', schoolId: 'school-1', courseName: 'P', title: 'HW', deadlineAt: 'x', recipientIds: ['u1'] }, deliver as any)
    const recipient = { id: 'u1', schoolId: 'school-1', email: 'a@b.c', firstName: 'A' }
    const [graded, mock, deadline] = (deliver.mock.calls as any).map((call: any[]) => call[0].emailInput(recipient))
    expect(graded.submissionUrl).toBe('https://kanvise.test/dashboard/student/assignments')
    expect(mock.resultsUrl).toBe('https://kanvise.test/dashboard/student/mocks/result/att1')
    expect(deadline.assignmentUrl).toBe('https://kanvise.test/dashboard/student/assignments')
  })
})

describe('lesson alerts (07 CR-11, 18 NTF-207 to NTF-212)', () => {
  const deliver = vi.fn(async () => result as any)
  beforeEach(() => deliver.mockClear())

  it('student reminder: the 30 minute wording, to the students on the lesson', async () => {
    await notifyLessonReminder({ id: 'l1', schoolId: 's1', studentIds: ['a', 'b'], tutorFirstName: 'Michael', title: 'Quadratics', courseName: 'Algebra', startsAt: '2026-12-01T15:00:00Z', time: '4:00 PM', day: false, joinUrlFor: (id) => `https://x/${id}` }, deliver as any)
    const request = (deliver.mock.calls[0] as any[])[0]
    expect(request).toMatchObject({ event: 'lesson_reminder', recipients: { recipientIds: ['a', 'b'] }, title: 'Lesson at 4:00 PM', body: 'Your lesson starts in 30 minutes.' })
    expect(request.push.body).toBe('Your lesson with Michael starts at 4:00 PM.')
    expect(request.emailInput({ id: 'b', firstName: 'Bo' }).joinUrl).toBe('https://x/b')
  })

  it('student reminder: the 24 hour one is its own event', async () => {
    await notifyLessonReminder({ id: 'l1', schoolId: 's1', studentIds: ['a'], tutorFirstName: 'Michael', title: 'Q', courseName: 'A', startsAt: 'x', time: '4:00 PM', day: true, joinUrlFor: () => '' }, deliver as any)
    expect(deliver).toHaveBeenCalledWith(expect.objectContaining({ event: 'lesson_reminder_day', body: 'Your lesson with Michael is tomorrow at 4:00 PM.' }))
  })

  it('tutor reminder uses the tutor CFG-N row, classroom destination, and existing email template', async () => {
    await notifyTutorLessonReminder({ id: 'l1', schoolId: 's1', tutorId: 't1', title: 'Quadratics', courseName: 'Algebra', startsAt: '2026-12-01T15:00:00Z', time: '4:00 PM' }, deliver as any)
    const request = (deliver.mock.calls[0] as any[])[0]
    expect(request).toMatchObject({
      event: 'lesson_reminder', recipients: { staffIds: ['t1'] },
      channelRules: { push: 'my_lesson_reminders', email: 'my_lesson_reminders' },
      push: { body: 'Your lesson with Algebra starts at 4:00 PM.', url: '/class/l1' },
    })
    expect(request.emailInput({ id: 't1', firstName: 'Tutor' }).joinUrl).toBe('https://kanvise.test/class/l1')
  })

  it('scheduled-start Tutor reminder is push-only and uses a distinct once-per-lesson event', async () => {
    await notifyTutorLessonStartReminder({ id: 'l1', schoolId: 's1', tutorId: 't1', title: 'Quadratics', courseName: 'Algebra', startsAt: '2026-12-01T15:00:00Z', time: '4:00 PM' }, deliver as any)
    const request = (deliver.mock.calls[0] as any[])[0]
    expect(request).toMatchObject({
      event: 'lesson_start_reminder', recipients: { staffIds: ['t1'] },
      channels: { inApp: false, email: false },
      channelRules: { push: 'my_lesson_reminders', email: 'my_lesson_reminders' },
      push: { body: 'Your lesson with Algebra is starting now.', url: '/class/l1' },
    })
  })

  it('lesson started: "Michael has started your lesson. Join now."', async () => {
    await notifyLessonStarted({ id: 'l1', schoolId: 's1', studentIds: ['a'], tutorFirstName: 'Michael' }, deliver as any)
    const request = (deliver.mock.calls[0] as any[])[0]
    expect(request).toMatchObject({ event: 'lesson_started', title: 'Your lesson has started', body: 'Michael has started your lesson. Join now.' })
    expect(request.emailInput({ id: 'a', firstName: 'Kemi', hasAccount: true })).toMatchObject({
      kind: 'lesson_started', firstName: 'Kemi', tutorName: 'Michael', actionLabel: 'Join the lesson',
    })
    expect(request.emailInput({ id: 'a', firstName: 'Kemi', hasAccount: true }).actionUrl).toMatch(/\/class\/l1$/)
  })

  it('lesson started: a student with no account gets their own join link, or no button', async () => {
    await notifyLessonStarted({
      id: 'l1', schoolId: 's1', studentIds: ['a', 'b'], tutorFirstName: 'Michael', lessonTitle: 'Algebra',
      startsAt: '2026-12-01T15:00:00Z', joinLinks: { a: 'https://kanvise.com/join/lesson/tok-a' },
    }, deliver as any)
    const request = (deliver.mock.calls[0] as any[])[0]
    expect(request.emailInput({ id: 'a', firstName: 'Sade', hasAccount: false }).actionUrl).toBe('https://kanvise.com/join/lesson/tok-a')
    const noLink = request.emailInput({ id: 'b', firstName: 'Tayo', hasAccount: false })
    expect(noLink.actionUrl).toBeUndefined()
    expect(noLink.actionLabel).toBeUndefined()
  })

  it('a student is waiting: goes to the tutor only', async () => {
    await notifyStudentWaiting({ id: 'l1', schoolId: 's1', tutorId: 't1', studentFirstName: 'Casey', time: '4:00 PM' }, deliver as any)
    expect(deliver).toHaveBeenCalledWith(expect.objectContaining({
      event: 'student_waiting', recipients: { staffIds: ['t1'] }, title: 'Casey is waiting', body: 'Casey is waiting for your 4:00 PM lesson.',
    }))
  })

  it('not started on time: names who is waiting, or says students can join once the tutor starts', async () => {
    const input = { id: 'l1', schoolId: 's1', tutorId: 't1', title: 'Quadratics', courseName: 'Algebra', startsAt: '2026-12-01T15:00:00Z', time: '4:00 PM', emailTime: '4:00 PM WAT' }
    await notifyLessonNotStarted({ ...input, waitingFirstNames: ['Casey'] }, deliver as any)
    await notifyLessonNotStarted({ ...input, waitingFirstNames: [] }, deliver as any)
    const [first, second] = deliver.mock.calls.map((call: any[]) => call[0])
    expect(first).toMatchObject({ event: 'lesson_not_started', title: "Your 4:00 PM lesson hasn't started", recipients: { staffIds: ['t1'] } })
    expect(first).toMatchObject({ channelRules: { push: 'lesson_not_started', email: 'lesson_not_started' } })
    expect(first.emailInput({ id: 't1', firstName: 'Tutor' })).toMatchObject({
      classTitle: 'Quadratics', courseName: 'Algebra', time: '4:00 PM WAT', classroomUrl: 'https://kanvise.test/class/l1',
    })
    expect(first.push.body).toBe('Casey is waiting.')
    expect(second.push.body).toBe('Students can join once you start.')
  })
})

describe('Starting Check alerts (18 NTF-409 to NTF-411)', () => {
  const deliver = vi.fn(async () => result as any)
  beforeEach(() => deliver.mockClear())

  it('sends the initial Student alert by Bell and essential email, without push', async () => {
    await notifyStartingCheckSent({ id: 'check-1', schoolId: 's1', studentId: 'student-1', tutorName: 'Michael Chen', courseName: 'Physics' }, deliver as any)
    const request = (deliver.mock.calls[0] as any[])[0]
    expect(request).toMatchObject({
      event: 'starting_check_sent', recipients: { recipientIds: ['student-1'] },
      channels: { inApp: true, push: false, email: true },
      relatedEntityType: 'starting_check', relatedEntityId: 'check-1',
    })
    expect(request.emailInput({ id: 'student-1', firstName: 'Ada' })).toMatchObject({
      tutorName: 'Michael Chen',
      checkUrl: 'https://kanvise.test/auth/login?redirect=%2Fdashboard%2Fstudent%2Fstarting-check%2Fcheck-1&flow=student',
    })
  })

  it('keeps reminders email-only and targets one Student', async () => {
    await notifyStartingCheckReminder({ id: 'check-1', schoolId: 's1', studentId: 'student-1', tutorName: 'Michael Chen' }, deliver as any)
    expect(deliver.mock.calls[0][0]).toMatchObject({
      event: 'starting_check_reminder', recipients: { recipientIds: ['student-1'] },
      channels: { inApp: false, push: false, email: true },
    })
    expect((deliver.mock.calls[0] as any[])[0].emailInput({ id: 'student-1', firstName: 'Ada' }).checkUrl)
      .toBe('https://kanvise.test/auth/login?redirect=%2Fdashboard%2Fstudent%2Fstarting-check%2Fcheck-1&flow=student')
  })

  it('notifies assigned staff with the course results destination when finished', async () => {
    await notifyStartingCheckFinished({ id: 'check-1', schoolId: 's1', courseId: 'course-1', tutorIds: ['tutor-1'], studentName: 'Ada Okafor', courseName: 'Physics' }, deliver as any)
    expect(deliver.mock.calls[0][0]).toMatchObject({
      event: 'starting_check_finished', recipients: { staffIds: ['tutor-1'] },
      push: { url: '/dashboard/courses/course-1' },
    })
    expect(deliver.mock.calls[0][0].emailInput({ id: 'tutor-1', firstName: 'Michael' }).resultsUrl).toBe('https://kanvise.test/dashboard/courses/course-1')
  })
})
