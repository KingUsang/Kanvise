import { beforeEach, describe, expect, it, vi } from 'vitest'
import {
  buildLessonLifecycleRequest,
  deliverLessonLifecycleJob,
  registerLessonLifecycleHeldBuilders,
} from './lesson-lifecycle'

const state = vi.hoisted(() => ({
  lessons: [] as any[],
  students: [] as any[],
  memberships: [] as any[],
  enrolments: [] as any[],
}))

vi.mock('../lib/supabase', () => ({
  supabase: {
    from(table: string) {
      const filters: Record<string, unknown> = {}
      const builder: any = {
        select() { return builder },
        eq(column: string, value: unknown) { filters[column] = value; return builder },
        is(column: string, value: unknown) { filters[column] = value; return builder },
        limit() { return builder },
        maybeSingle: async () => {
          const rows = table === 'live_classes' ? state.lessons : table === 'lesson_students' ? state.students : table === 'account_memberships' ? state.memberships : state.enrolments
          const row = rows.find((candidate) => Object.entries(filters).every(([key, value]) => value === null ? candidate[key] == null : candidate[key] === value))
          return { data: row || null, error: null }
        },
        then(resolve: (value: unknown) => unknown) {
          const rows = table === 'live_classes' ? state.lessons : table === 'lesson_students' ? state.students : table === 'account_memberships' ? state.memberships : state.enrolments
          return Promise.resolve({ data: rows.filter((candidate) => Object.entries(filters).every(([key, value]) => value === null ? candidate[key] == null : candidate[key] === value)), error: null }).then(resolve)
        },
      }
      return builder
    },
  },
}))

describe('lesson lifecycle notifications (NTF-201..206)', () => {
  beforeEach(() => {
    process.env.FRONTEND_URL = 'https://kanvise.test'
    state.lessons = [{ id: 'lesson-1', school_id: 'school-1', course_id: 'course-1', title: 'Quadratics', scheduled_at: '2031-03-04T10:00:00Z', duration_minutes: 60, status: 'scheduled', students_managed: true, series_id: 'series-1', course: { name: 'Algebra' } }]
    state.students = [{ school_id: 'school-1', lesson_id: 'lesson-1', student_id: 'student-1', removed_at: null }]
    state.memberships = [{ school_id: 'school-1', person_id: 'student-1', role: 'learner', status: 'active' }]
    state.enrolments = [{ school_id: 'school-1', student_id: 'student-1', course_id: 'course-1' }]
    registerLessonLifecycleHeldBuilders()
  })

  it('uses the active lesson roster and distinct event ledger key for scheduling', async () => {
    const deliver = vi.fn(async (request: any) => ({ event: request.event, failures: [] }))
    await deliverLessonLifecycleJob({ event: 'lesson_scheduled', lessonId: 'lesson-1', schoolId: 'school-1', seriesId: 'series-1' }, deliver as any)
    expect(deliver).toHaveBeenCalledWith(expect.objectContaining({
      event: 'lesson_scheduled', recipients: { recipientIds: ['student-1'] }, relatedEntityId: 'series-1',
    }))
  })

  it('does not email "Lesson booked" to someone who booked it themselves', async () => {
    const deliver = vi.fn(async (request: any) => ({ event: request.event, failures: [] }))
    const job = { event: 'lesson_scheduled' as const, lessonId: 'lesson-1', schoolId: 'school-1', studentId: 'student-1' }
    await deliverLessonLifecycleJob(job, deliver as any, async () => 'https://kanvise.test/join')
    expect(deliver.mock.calls[0][0].channels).toBeUndefined()
    state.enrolments.push({ id: 'booking-1', lesson_id: 'lesson-1', student_id: 'student-1' })
    await deliverLessonLifecycleJob(job, deliver as any, async () => 'https://kanvise.test/join')
    expect(deliver.mock.calls[1][0].channels).toEqual({ email: false })
  })

  it('opens series changes in Student Lessons with event-specific copy', async () => {
    const request = await buildLessonLifecycleRequest({
      id: 'held-series', school_id: 'school-1', actor_id: 'actor-1', subject_key: 'lesson-series:series-1',
      event: 'lesson_series_changed', params: { lessonId: 'lesson-1', previousScheduledAt: '2031-03-03T10:00:00Z' }, status: 'held', release_at: '2031-01-01', attempts: 0,
    })
    expect(request).toMatchObject({
      event: 'lesson_series_changed',
      title: 'Lessons moved',
      body: expect.stringContaining('move to'),
      push: { url: '/dashboard/student/lessons' },
    })
    expect((request as any)?.emailInput?.({ id: 'student-1', schoolId: 'school-1', email: 'student@example.com', firstName: 'Sam' } as any)).toMatchObject({
      actionUrl: 'https://kanvise.test/dashboard/student/lessons', actionLabel: 'See your lessons',
    })
  })

  it('keys each held move separately, so a lesson moved twice is told twice', async () => {
    const first = await buildLessonLifecycleRequest({
      id: 'held-move-1', school_id: 'school-1', actor_id: 'actor-1', subject_key: 'lesson:lesson-1',
      event: 'lesson_rescheduled', params: { lessonId: 'lesson-1', previousScheduledAt: '2031-03-03T10:00:00Z' }, status: 'held', release_at: '2031-01-01', attempts: 0,
    })
    const second = await buildLessonLifecycleRequest({
      id: 'held-move-2', school_id: 'school-1', actor_id: 'actor-1', subject_key: 'lesson:lesson-1',
      event: 'lesson_rescheduled', params: { lessonId: 'lesson-1', previousScheduledAt: '2031-03-04T10:00:00Z' }, status: 'held', release_at: '2031-01-01', attempts: 0,
    })
    expect(first).toMatchObject({ relatedEntityId: 'lesson-1', occurrenceKey: 'held-move-1' })
    expect(second).toMatchObject({ relatedEntityId: 'lesson-1', occurrenceKey: 'held-move-2' })
  })

  it('drops a held reschedule when the lesson belongs to another account', async () => {
    const request = await buildLessonLifecycleRequest({
      id: 'held-1', school_id: 'school-2', actor_id: 'actor-2', subject_key: 'lesson:lesson-1',
      event: 'lesson_rescheduled', params: { lessonId: 'lesson-1' }, status: 'held', release_at: '2031-01-01', attempts: 0,
    })
    expect(request).toBeNull()
  })

  it('suppresses a held removal after the student is added back', async () => {
    const request = await buildLessonLifecycleRequest({
      id: 'held-2', school_id: 'school-1', actor_id: 'actor-1', subject_key: 'lesson:lesson-1:student:student-1',
      event: 'student_removed_from_lesson', params: { lessonId: 'lesson-1', studentId: 'student-1' }, status: 'held', release_at: '2031-01-01', attempts: 0,
    })
    expect(request).toBeNull()
  })

  it('drops a student-added job when the student leaves before the worker runs', async () => {
    state.students[0].removed_at = '2031-03-04T09:00:00Z'
    const deliver = vi.fn(async (request: any) => ({ event: request.event, failures: [] }))
    await deliverLessonLifecycleJob({ event: 'student_added_to_lesson', lessonId: 'lesson-1', schoolId: 'school-1', studentId: 'student-1' }, deliver as any)
    expect(deliver).not.toHaveBeenCalled()
  })

  it('puts each student\'s own join link in the email, so no account is needed', async () => {
    const deliver = vi.fn(async (request: any) => ({ event: request.event, failures: [] }))
    const linkFor = vi.fn(async (_lesson: any, studentId: string) => `https://kanvise.test/join/lesson/${studentId}`)
    await deliverLessonLifecycleJob({ event: 'student_added_to_lesson', lessonId: 'lesson-1', schoolId: 'school-1', studentId: 'student-1' }, deliver as any, linkFor)
    const email = deliver.mock.calls[0][0].emailInput({ id: 'student-1', firstName: 'Casey' })
    expect(email.actionUrl).toBe('https://kanvise.test/join/lesson/student-1')
  })
})
