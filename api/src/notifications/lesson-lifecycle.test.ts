import { beforeEach, describe, expect, it, vi } from 'vitest'
import {
  buildLessonLifecycleRequest,
  deliverLessonLifecycleJob,
  registerLessonLifecycleHeldBuilders,
} from './lesson-lifecycle'

const state = vi.hoisted(() => ({
  lessons: [] as any[],
  students: [] as any[],
}))

vi.mock('../lib/supabase', () => ({
  supabase: {
    from(table: string) {
      const filters: Record<string, unknown> = {}
      const builder: any = {
        select() { return builder },
        eq(column: string, value: unknown) { filters[column] = value; return builder },
        is(column: string, value: unknown) { filters[column] = value; return builder },
        maybeSingle: async () => {
          const rows = table === 'live_classes' ? state.lessons : state.students
          const row = rows.find((candidate) => Object.entries(filters).every(([key, value]) => value === null ? candidate[key] == null : candidate[key] === value))
          return { data: row || null, error: null }
        },
        then(resolve: (value: unknown) => unknown) {
          const rows = table === 'live_classes' ? state.lessons : state.students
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
    registerLessonLifecycleHeldBuilders()
  })

  it('uses the active lesson roster and distinct event ledger key for scheduling', async () => {
    const deliver = vi.fn(async (request: any) => ({ event: request.event, failures: [] }))
    await deliverLessonLifecycleJob({ event: 'lesson_scheduled', lessonId: 'lesson-1', schoolId: 'school-1', seriesId: 'series-1' }, deliver as any)
    expect(deliver).toHaveBeenCalledWith(expect.objectContaining({
      event: 'lesson_scheduled', recipients: { recipientIds: ['student-1'] }, relatedEntityId: 'series-1',
    }))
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
})
