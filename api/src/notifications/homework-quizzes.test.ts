import { readFileSync } from 'node:fs'
import { beforeEach, describe, expect, it, vi } from 'vitest'

const { from, listCourseLearnerIds } = vi.hoisted(() => ({ from: vi.fn(), listCourseLearnerIds: vi.fn() }))
vi.mock('../lib/supabase', () => ({ supabase: { from } }))
vi.mock('../lib/student-course-access', () => ({ listCourseLearnerIds }))

import { deliverHomeworkQuizNotification } from './homework-quizzes'

const step9Migration = readFileSync(new URL('../../../supabase/migrations/20261225090000_step9_homework_quiz_notifications.sql', import.meta.url), 'utf8')

function chain(data: unknown, error: unknown = null) {
  const value: any = {
    select: () => value,
    eq: () => value,
    in: () => value,
    maybeSingle: () => value,
    then: (resolve: (result: unknown) => unknown) => Promise.resolve(resolve({ data, error })),
  }
  return value
}

beforeEach(() => {
  process.env.FRONTEND_URL = 'https://kanvise.test'
  listCourseLearnerIds.mockResolvedValue(['student-1'])
  from.mockImplementation((table: string) => {
    const rows: Record<string, unknown> = {
      assignments: { id: 'hw-1', school_id: 'school-1', course_id: 'course-1', tutor_id: 'tutor-1', title: 'Simultaneous equations worksheet', deadline_at: '2026-12-05T18:00:00Z', is_published: true, for_student_ids: null },
      courses: { name: 'Physics' },
      user_profiles: { first_name: 'Michael', last_name: 'Chen' },
      enrolments: [{ student_id: 'student-1' }],
      account_memberships: [{ person_id: 'student-1' }],
      submissions: [],
    }
    return chain(rows[table] ?? [])
  })
})

const delivered = { event: 'homework_set' as const, recipients: 1, inAppCreated: 1, emailsSent: 1, emailsAlreadySent: 0, skippedNoEmail: 0, pushSent: 1, pushAlreadySent: 0, pushSkipped: 0, switchedOff: 0, failures: [] }

describe('Homework and Quiz notification contract', () => {
  it('rechecks published homework membership and uses the NTF-401 email and push contract', async () => {
    const deliver = vi.fn(async () => delivered)
    await deliverHomeworkQuizNotification({ schoolId: 'school-1', kind: 'homework_set', assignmentId: 'hw-1' }, deliver as any)
    const request = deliver.mock.calls[0][0] as any
    expect(request).toMatchObject({
      event: 'homework_set', recipients: { recipientIds: ['student-1'] },
      title: expect.stringMatching(/^New homework: Simultaneous equations worksheet, due /),
      push: { title: 'New homework from Michael Chen', url: 'https://kanvise.test/dashboard/student/assignments' },
    })
    expect(request.emailInput({ id: 'student-1', firstName: 'Ada', schoolId: 'school-1', email: 'ada@example.com' })).toMatchObject({
      homeworkTitle: 'Simultaneous equations worksheet', homeworkUrl: 'https://kanvise.test/dashboard/student/assignments',
    })
  })

  it('drops a due-date change for a learner whose homework is already marked', async () => {
    from.mockImplementation((table: string) => {
      if (table === 'submissions') return chain([{ student_id: 'student-1', reviewed_at: '2026-12-02T10:00:00Z', submitted_at: '2026-12-01T10:00:00Z' }])
      const rows: Record<string, unknown> = {
        assignments: { id: 'hw-1', school_id: 'school-1', course_id: 'course-1', tutor_id: 'tutor-1', title: 'HW', deadline_at: '2026-12-05T18:00:00Z', is_published: true, for_student_ids: null },
        courses: { name: 'Physics' }, user_profiles: { first_name: 'Michael', last_name: 'Chen' },
        enrolments: [{ student_id: 'student-1' }], account_memberships: [{ person_id: 'student-1' }],
      }
      return chain(rows[table] ?? [])
    })
    listCourseLearnerIds.mockResolvedValue(['student-1'])
    const deliver = vi.fn(async () => delivered)
    const result = await deliverHomeworkQuizNotification({ schoolId: 'school-1', kind: 'homework_due_changed', assignmentId: 'hw-1' }, deliver as any)
    expect(result).toBeNull()
    expect(deliver).not.toHaveBeenCalled()
  })

  it('flushes later homework hand-ins as one durable window aggregate', async () => {
    from.mockImplementation((table: string) => {
      const rows: Record<string, unknown> = {
        assignments: { id: 'hw-1', school_id: 'school-1', course_id: 'course-1', tutor_id: 'tutor-1', title: 'HW', deadline_at: null, max_mark: 10, is_published: true, for_student_ids: null },
        courses: { name: 'Physics' },
        user_profiles: { first_name: 'Michael', last_name: 'Chen' },
        tutor_course_assignments: [{ tutor_id: 'tutor-1' }],
        account_memberships: [{ person_id: 'tutor-1' }],
        homework_quiz_notification_groups: [
          { student_id: 'student-1', item_key: 'submission-1:1', occurred_at: '2026-12-01T15:00:00Z' },
          { student_id: 'student-2', item_key: 'submission-2:1', occurred_at: '2026-12-01T15:05:00Z' },
          { student_id: 'student-2', item_key: 'submission-2:2', occurred_at: '2026-12-01T15:10:00Z' },
        ],
      }
      return chain(rows[table] ?? [])
    })
    listCourseLearnerIds.mockResolvedValue(['student-1', 'student-2'])
    const deliver = vi.fn(async () => delivered)

    await deliverHomeworkQuizNotification({ schoolId: 'school-1', kind: 'homework_handed_in', assignmentId: 'hw-1', grouped: true, windowKey: '202612011500' }, deliver as any)

    expect(deliver).toHaveBeenCalledWith(expect.objectContaining({
      event: 'homework_handed_in',
      body: '1 student handed in HW.',
      recipients: { staffIds: ['tutor-1'] },
      relatedEntityId: 'hw-1:window:202612011500',
    }))
    expect((deliver.mock.calls[0][0] as any).channels?.inApp).not.toBe(false)
  })

  it('does not flush an immediate-only homework event again', async () => {
    from.mockImplementation((table: string) => {
      const rows: Record<string, unknown> = {
        assignments: { id: 'hw-1', school_id: 'school-1', course_id: 'course-1', tutor_id: 'tutor-1', title: 'HW', deadline_at: null, max_mark: 10, is_published: true, for_student_ids: null },
        courses: { name: 'Physics' },
        user_profiles: { first_name: 'Michael', last_name: 'Chen' },
        homework_quiz_notification_groups: [{ student_id: 'student-1', item_key: 'submission-1:1', occurred_at: '2026-12-01T15:00:00Z' }],
      }
      return chain(rows[table] ?? [])
    })
    const deliver = vi.fn(async () => delivered)

    const result = await deliverHomeworkQuizNotification({ schoolId: 'school-1', kind: 'homework_handed_in', assignmentId: 'hw-1', grouped: true, windowKey: '202612011500' }, deliver as any)

    expect(result).toBeNull()
    expect(deliver).not.toHaveBeenCalled()
  })

  it('keeps immediate hand-in identity separate from the grouped window identity', async () => {
    from.mockImplementation((table: string) => {
      const rows: Record<string, unknown> = {
        assignments: { id: 'hw-1', school_id: 'school-1', course_id: 'course-1', tutor_id: 'tutor-1', title: 'HW', deadline_at: null, max_mark: 10, is_published: true, for_student_ids: null },
        courses: { name: 'Physics' },
        user_profiles: { first_name: 'Michael', last_name: 'Chen' },
        submissions: { id: 'submission-1', student_id: 'student-1', submitted_at: '2026-12-01T15:00:00Z', version: 1 },
        tutor_course_assignments: [{ tutor_id: 'tutor-1' }],
        account_memberships: [{ person_id: 'tutor-1' }],
        homework_quiz_notification_groups: [
          { student_id: 'student-1', item_key: 'submission-1:1', occurred_at: '2026-12-01T15:00:00Z' },
          { student_id: 'student-2', item_key: 'submission-2:1', occurred_at: '2026-12-01T15:05:00Z' },
        ],
      }
      return chain(rows[table] ?? [])
    })
    listCourseLearnerIds.mockResolvedValue(['student-1', 'student-2'])
    const deliver = vi.fn(async () => delivered)

    await deliverHomeworkQuizNotification({ schoolId: 'school-1', kind: 'homework_handed_in', assignmentId: 'hw-1', submissionId: 'submission-1', windowKey: '202612011500' }, deliver as any)
    await deliverHomeworkQuizNotification({ schoolId: 'school-1', kind: 'homework_handed_in', assignmentId: 'hw-1', grouped: true, windowKey: '202612011500' }, deliver as any)

    expect((deliver.mock.calls[0][0] as any).relatedEntityId).toBe('hw-1:event:submission-1:1')
    expect((deliver.mock.calls[1][0] as any).relatedEntityId).toBe('hw-1:window:202612011500')
  })

  it('flushes later quiz completions as one durable window aggregate', async () => {
    from.mockImplementation((table: string) => {
      const rows: Record<string, unknown> = {
        quizzes: { id: 'quiz-1', school_id: 'school-1', course_id: 'course-1', created_by: 'tutor-1', title: 'Forces quiz', status: 'sent', due_at: null },
        courses: { name: 'Physics' },
        user_profiles: { first_name: 'Michael', last_name: 'Chen' },
        tutor_course_assignments: [{ tutor_id: 'tutor-1' }],
        account_memberships: [{ person_id: 'tutor-1' }],
        homework_quiz_notification_groups: [
          { student_id: 'student-1', item_key: 'attempt-1', occurred_at: '2026-12-01T15:00:00Z' },
          { student_id: 'student-2', item_key: 'attempt-2', occurred_at: '2026-12-01T15:06:00Z' },
          { student_id: 'student-3', item_key: 'attempt-3', occurred_at: '2026-12-01T15:07:00Z' },
          { student_id: 'student-2', item_key: 'attempt-2:redo', occurred_at: '2026-12-01T15:08:00Z' },
        ],
      }
      return chain(rows[table] ?? [])
    })
    listCourseLearnerIds.mockResolvedValue(['student-1', 'student-2', 'student-3'])
    const deliver = vi.fn(async () => delivered)

    await deliverHomeworkQuizNotification({ schoolId: 'school-1', kind: 'quiz_finished', quizId: 'quiz-1', grouped: true, windowKey: '202612011500' }, deliver as any)

    expect(deliver).toHaveBeenCalledWith(expect.objectContaining({
      event: 'quiz_finished',
      body: '2 students finished Forces quiz.',
      recipients: { staffIds: ['tutor-1'] },
      relatedEntityId: 'quiz-1:window:202612011500',
    }))
    expect((deliver.mock.calls[0][0] as any).channels?.inApp).not.toBe(false)
  })

  it('names the Tutor in feedback-only homework marks', async () => {
    from.mockImplementation((table: string) => {
      const rows: Record<string, unknown> = {
        assignments: { id: 'hw-1', school_id: 'school-1', course_id: 'course-1', tutor_id: 'tutor-1', title: 'HW', deadline_at: null, max_mark: 10, is_published: true, for_student_ids: null },
        courses: { name: 'Physics' },
        user_profiles: { first_name: 'Michael', last_name: 'Chen' },
        submissions: { id: 'submission-1', student_id: 'student-1', assignment_id: 'hw-1', reviewed_at: '2026-12-01T15:00:00Z', redo_asked_at: null, score: null },
      }
      return chain(rows[table] ?? [])
    })
    const deliver = vi.fn(async () => delivered)

    await deliverHomeworkQuizNotification({ schoolId: 'school-1', kind: 'homework_marked', assignmentId: 'hw-1', submissionId: 'submission-1' }, deliver as any)

    expect(deliver).toHaveBeenCalledWith(expect.objectContaining({ body: 'Michael Chen marked your HW.' }))
  })

  it('uses a redo transition and one durable window flush instead of ordinary-update suppression', () => {
    expect(step9Migration).toContain('OLD.redo_asked_at IS NOT NULL AND NEW.redo_asked_at IS NULL AND NEW.version > OLD.version')
    expect(step9Migration).toContain("v_group_item_key := NEW.id::text || ':' || NEW.version::text")
    expect(step9Migration).toContain("v_window_end := v_window_start + interval '30 minutes'")
    expect(step9Migration).toContain("v_group_key := v_kind || ':group:' || NEW.school_id::text")
  })
})
