import { beforeEach, describe, expect, it, vi } from 'vitest'
import { createMemoryDb } from '../test/memory-db'

const A = 'account-1'
const OTHER = 'account-2'
const TUTOR = 'tutor-1'
const GONE = 'tutor-gone'
const ADMIN_TEACHER = 'admin-teacher'
const STUDENT = 'student-1'
const C1 = 'course-1'
const C2 = 'course-2'
const C3 = 'course-3'
const TOPIC = 'topic-1'

const mocks = vi.hoisted(() => ({ db: null as any }))
vi.mock('./supabase', () => ({ supabase: { from: (table: string) => mocks.db.from(table), rpc: () => ({ data: null, error: null }) } }))

import { loadLessonAttention, loadLessonSuggestions } from './dashboard-lessons'

const now = new Date('2026-12-02T12:00:00Z')
const hours = (offset: number) => new Date(now.getTime() + offset * 3_600_000).toISOString()
const lesson = (id: string, over: Record<string, unknown> = {}) => ({
  id, school_id: A, course_id: C1, tutor_id: TUTOR, title: 'Quadratics', status: 'scheduled', scheduled_at: hours(24), duration_minutes: 60, plan_topic_id: null, ...over,
})

function seed(over: Record<string, any[]> = {}) {
  mocks.db = createMemoryDb({
    courses: [
      { id: C1, school_id: A, name: 'Algebra', kind: 'course', status: 'active', is_sample: false },
      { id: C2, school_id: A, name: 'Biology', kind: 'course', status: 'active', is_sample: false },
      { id: C3, school_id: OTHER, name: 'Other', kind: 'course', status: 'active', is_sample: false },
    ],
    tutor_course_assignments: [
      { school_id: A, tutor_id: TUTOR, course_id: C1 },
      { school_id: A, tutor_id: TUTOR, course_id: C2 },
      { school_id: A, tutor_id: GONE, course_id: C1 },
      { school_id: A, tutor_id: ADMIN_TEACHER, course_id: C2 },
    ],
    account_memberships: [
      { school_id: A, person_id: TUTOR, role: 'tutor', status: 'active', can_teach: false },
      { school_id: A, person_id: GONE, role: 'tutor', status: 'revoked', can_teach: false },
      { school_id: A, person_id: ADMIN_TEACHER, role: 'admin', status: 'active', can_teach: true },
    ],
    user_profiles: [
      { id: TUTOR, is_active: true }, { id: GONE, is_active: true }, { id: ADMIN_TEACHER, is_active: true },
    ],
    live_classes: [],
    lesson_students: [],
    ...over,
  })
}

beforeEach(() => seed())

describe('loadLessonAttention (DB-05)', () => {
  it('counts lessons that did not start in the last 30 days and names the latest, for this account only', async () => {
    seed({ live_classes: [
      lesson('held-1', { scheduled_at: hours(-30) }),
      lesson('held-2', { scheduled_at: hours(-80), course_id: C2, title: 'Cells' }),
      lesson('too-old', { scheduled_at: hours(-24 * 40) }),
      lesson('still-on', { scheduled_at: hours(-0.5) }),
      lesson('done', { scheduled_at: hours(-30), status: 'completed' }),
      lesson('cancelled', { scheduled_at: hours(-30), status: 'cancelled' }),
      lesson('other', { scheduled_at: hours(-30), school_id: OTHER, course_id: C3 }),
    ] })
    const result = await loadLessonAttention(A, now)
    expect(result.lessons_not_started.count).toBe(2)
    expect(result.lessons_not_started.latest).toMatchObject({ id: 'held-1', course_name: 'Algebra' })
  })

  it('finds lessons to come whose tutor lost access or left the course', async () => {
    seed({ live_classes: [
      lesson('fine', { tutor_id: TUTOR }),
      lesson('revoked', { tutor_id: GONE }),
      lesson('left-course', { tutor_id: TUTOR, course_id: 'course-9' }),
      lesson('admin-teaches', { tutor_id: ADMIN_TEACHER, course_id: C2 }),
      lesson('admin-not-on-course', { tutor_id: ADMIN_TEACHER, course_id: C1 }),
      lesson('cancelled', { tutor_id: GONE, status: 'cancelled' }),
      lesson('past', { tutor_id: GONE, scheduled_at: hours(-5) }),
    ] })
    const result = await loadLessonAttention(A, now)
    expect(result.lessons_without_tutor.count).toBe(3)
    expect(result.lessons_without_tutor.courses.map((course) => course.id).sort()).toEqual([C1, 'course-9'].sort())
  })

  it('is quiet when every lesson has its tutor', async () => {
    seed({ live_classes: [lesson('fine')] })
    const result = await loadLessonAttention(A, now)
    expect(result.lessons_without_tutor).toEqual({ count: 0, courses: [] })
    expect(result.lessons_not_started.count).toBe(0)
  })
})

describe('loadLessonSuggestions (DB-06)', () => {
  const nextWeek = { start: new Date('2026-12-07T00:00:00Z'), end: new Date('2026-12-13T23:59:59Z') }
  const plan = () => ({
    course_plans: [{ id: 'plan-1', school_id: A, course_id: C1, status: 'active', copied_from_plan_id: null, created_at: '2026-11-01T00:00:00Z' }],
    plan_modules: [{ id: 'mod-1', school_id: A, plan_id: 'plan-1', title: 'Equations', description: null, position: 1 }],
    plan_topics: [{ id: TOPIC, school_id: A, module_id: 'mod-1', course_id: C1, title: 'Quadratic graphs', position: 1, seed_key: null }],
    plan_objectives: [],
    topic_statuses: [{ school_id: A, course_id: C1, topic_id: TOPIC, student_id: STUDENT, status: 'next', source: 'by_hand', next_position: 1, changed_at: '2026-11-01T00:00:00Z', why: null }],
  })

  it('suggests the plan\'s Next topic for a lesson in the next 3 days that has no topic linked', async () => {
    seed({ ...plan(), live_classes: [lesson('soon', { scheduled_at: hours(20) })], lesson_students: [{ school_id: A, lesson_id: 'soon', student_id: STUDENT, removed_at: null }] })
    const result = await loadLessonSuggestions(A, TUTOR, nextWeek, now)
    expect(result[0]).toEqual({
      kind: 'next_lesson_no_topic', lesson_id: 'soon', lesson_title: 'Quadratics', scheduled_at: hours(20), course_id: C1, course_name: 'Algebra',
      topic: { id: TOPIC, title: 'Quadratic graphs' },
    })
  })

  it('does not suggest a topic for a lesson that is linked, is too far off, or has no Next topic to offer', async () => {
    seed({ ...plan(), live_classes: [
      lesson('linked', { scheduled_at: hours(20), plan_topic_id: TOPIC }),
      lesson('far', { scheduled_at: hours(24 * 5) }),
    ] })
    const result = await loadLessonSuggestions(A, TUTOR, nextWeek, now)
    expect(result.some((item) => item.kind === 'next_lesson_no_topic')).toBe(false)
    seed({ live_classes: [lesson('no-plan', { scheduled_at: hours(20) })] })
    expect((await loadLessonSuggestions(A, TUTOR, nextWeek, now)).some((item) => item.kind === 'next_lesson_no_topic')).toBe(false)
  })

  it('suggests booking next week for a course that had a lesson lately and has none ahead', async () => {
    seed({ live_classes: [
      lesson('recent-1', { scheduled_at: hours(-24 * 3), status: 'completed' }),
      lesson('recent-2', { scheduled_at: hours(-24 * 3), course_id: C2, status: 'completed' }),
      lesson('booked-2', { scheduled_at: '2026-12-08T10:00:00Z', course_id: C2 }),
    ] })
    const result = await loadLessonSuggestions(A, TUTOR, nextWeek, now)
    expect(result).toEqual([{ kind: 'nothing_booked_next_week', course_id: C1, course_name: 'Algebra' }])
  })

  it('looks only at the person\'s own courses and lessons, and gives at most three', async () => {
    expect(await loadLessonSuggestions(A, 'someone-else', nextWeek, now)).toEqual([])
    seed({
      courses: ['a', 'b', 'c', 'd', 'e'].map((id) => ({ id: `course-${id}`, school_id: A, name: `Course ${id}`, kind: 'course', status: 'active', is_sample: false })),
      tutor_course_assignments: ['a', 'b', 'c', 'd', 'e'].map((id) => ({ school_id: A, tutor_id: TUTOR, course_id: `course-${id}` })),
      live_classes: ['a', 'b', 'c', 'd', 'e'].map((id) => lesson(`l-${id}`, { course_id: `course-${id}`, scheduled_at: hours(-24 * 3), status: 'completed' })),
    })
    expect(await loadLessonSuggestions(A, TUTOR, nextWeek, now)).toHaveLength(3)
  })
})
