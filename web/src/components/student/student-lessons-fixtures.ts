import type { StudentLesson, StudentLessonDetail, StudentLessonList } from '@/lib/student-lessons'

const MICHAEL = { id: 't1', first_name: 'Michael', last_name: 'Chen' }
const ALGEBRA = { id: 'c1', name: 'Algebra 1 Small Group', subject: 'Maths', colour: 'indigo' }
const GEOMETRY = { id: 'c2', name: 'GCSE Geometry', subject: 'Maths', colour: 'teal' }
const ACCOUNT = { id: 's1', name: 'Chen Maths' }

function lesson(id: string, scheduled_at: string, extra: Partial<StudentLesson> = {}): StudentLesson {
  const end = new Date(new Date(scheduled_at).getTime() + 3_600_000).toISOString()
  return {
    id, title: 'Algebra 1 Small Group', scheduled_at, ends_at: end, duration_minutes: 60, timezone: 'Africa/Lagos',
    status: 'planned', starting_soon: false, topic: null, course: ALGEBRA, tutor: MICHAEL, account: ACCOUNT, ...extra,
  }
}

/** The preview clock: Wed 2 Dec 2026, 13:00 UTC (14:00 in Lagos). */
export const STUDENT_LESSONS_NOW = new Date('2026-12-02T13:00:00Z')

export const UPCOMING: StudentLesson[] = [
  lesson('l1', '2026-12-02T15:00:00Z', { topic: { id: 'p3', title: 'Factorising' }, starting_soon: false }),
  lesson('l2', '2026-12-03T15:00:00Z', { topic: { id: 'p4', title: 'Substitution' }, course: GEOMETRY, title: 'GCSE Geometry' }),
  lesson('l3', '2026-12-07T09:00:00Z', { title: 'Algebra 1 Small Group' }),
]

export const PAST: StudentLesson[] = [
  lesson('l4', '2026-11-30T15:00:00Z', { status: 'complete', topic: { id: 'p2', title: 'Expanding brackets' } }),
  lesson('l5', '2026-11-27T15:00:00Z', { status: 'awaiting_summary', topic: { id: 'p1', title: 'Simplifying expressions' } }),
  lesson('l6', '2026-11-25T15:00:00Z', { status: 'not_held', course: GEOMETRY, title: 'GCSE Geometry' }),
  lesson('l7', '2026-11-23T15:00:00Z', { status: 'cancelled', topic: { id: 'p5', title: 'Solving linear equations' } }),
  lesson('l8', '2026-11-20T15:00:00Z', { status: 'missed' }),
]

export const listOf = (rows: StudentLesson[], counts = { upcoming: UPCOMING.length, past: PAST.length }): StudentLessonList =>
  ({ rows, page: 1, pageCount: 1, total: rows.length, counts })

export const detailOf = (row: StudentLesson, extra: Partial<StudentLessonDetail> = {}): StudentLessonDetail =>
  ({ ...row, cancelled_at: null, cancel_reason: null, ...extra })
