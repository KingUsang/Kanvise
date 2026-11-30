import type { LessonDetail, LessonList, LessonOptionCourse, LessonRow } from '@/lib/lessons-api'

/** Made-up lessons for the tests and the design preview. Times are fixed, so the screens read the same every time. */

export const FIXTURE_ZONE = 'Africa/Lagos'
/** Mon 2 Mar 2037, 4:00 PM in Lagos (15:00 UTC). Far enough ahead that it is always in the future. */
export const FIXTURE_START = '2037-03-02T15:00:00.000Z'
export const FIXTURE_END = '2037-03-02T16:00:00.000Z'

const person = (id: string, first: string, last: string) => ({ id, first_name: first, last_name: last })

export function fixtureLesson(over: Partial<LessonRow> = {}): LessonRow {
  return {
    id: 'l-1',
    title: 'Quadratic equations',
    scheduled_at: FIXTURE_START,
    ends_at: FIXTURE_END,
    duration_minutes: 60,
    timezone: FIXTURE_ZONE,
    status: 'planned',
    starting_soon: false,
    cancelled_at: null,
    course: { id: 'c-1', name: 'Algebra 1', subject: 'Mathematics', colour: 'rose' },
    tutor: person('t-1', 'Priya', 'Shah'),
    students: { count: 1, items: [person('s-1', 'Alex', 'Thompson')] },
    topic: null,
    series_id: null,
    occurrence_date: null,
    ...over,
  }
}

export function fixtureList(rows: LessonRow[], over: Partial<LessonList> = {}): LessonList {
  return {
    rows,
    total: rows.length,
    page: 1,
    pageCount: 1,
    counts: { all: rows.length, upcoming: rows.length, awaiting_summary: 0, not_held: 0, missed: 0, complete: 0, cancelled: 0 },
    hasLessons: true,
    hasCourses: true,
    truncated: false,
    ...over,
  }
}

export function fixtureDetail(over: Partial<LessonDetail> = {}): LessonDetail {
  const base = fixtureLesson()
  return {
    ...base,
    students: { count: 2, items: [{ ...person('s-1', 'Alex', 'Thompson'), has_email: true, timezone: null }, { ...person('s-2', 'Casey', 'Davis'), has_email: false, timezone: 'Europe/London' }] },
    objectives: [],
    notes: { body: '', updated_at: null, updated_by: null },
    activity: [{ id: 'a-1', event: 'created', at: '2037-02-20T09:00:00.000Z', actor: person('t-1', 'Priya', 'Shah'), details: {} }],
    series: null,
    permissions: { can_reschedule: true, can_cancel: true, can_edit_students: true, can_change_tutor: true, can_undo: false },
    before_homework: [],
    ...over,
  }
}

export function fixtureCourse(over: Partial<LessonOptionCourse> = {}): LessonOptionCourse {
  return {
    id: 'c-1',
    name: 'Algebra 1',
    subject: 'Mathematics',
    colour: 'rose',
    is_trial: false,
    tutors: [person('t-1', 'Priya', 'Shah'), person('t-2', 'Sam', 'Lee')],
    students: [
      { ...person('s-1', 'Alex', 'Thompson'), state: 'enrolled' },
      { ...person('s-2', 'Casey', 'Davis'), state: 'enrolled' },
      { ...person('s-3', 'Dana', 'Lee'), state: 'invite_not_accepted' },
    ],
    ...over,
  }
}
