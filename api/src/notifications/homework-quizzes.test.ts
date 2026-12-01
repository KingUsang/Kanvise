import { beforeEach, describe, expect, it, vi } from 'vitest'

const { from, listCourseLearnerIds } = vi.hoisted(() => ({ from: vi.fn(), listCourseLearnerIds: vi.fn() }))
vi.mock('../lib/supabase', () => ({ supabase: { from } }))
vi.mock('../lib/student-course-access', () => ({ listCourseLearnerIds }))

import { deliverHomeworkQuizNotification } from './homework-quizzes'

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
      push: { title: 'New homework from Michael Chen', url: '/dashboard/student/assignments' },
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
    const deliver = vi.fn(async () => delivered)
    const result = await deliverHomeworkQuizNotification({ schoolId: 'school-1', kind: 'homework_due_changed', assignmentId: 'hw-1' }, deliver as any)
    expect(result).toBeNull()
    expect(deliver).not.toHaveBeenCalled()
  })
})
