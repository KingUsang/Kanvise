import { describe, expect, it, vi } from 'vitest'
import { createMemoryDb } from '../test/memory-db'

const mocks = vi.hoisted(() => ({ db: null as any }))
vi.mock('./supabase', () => ({ supabase: { from: (table: string) => mocks.db.from(table), rpc: () => ({ data: null }) } }))

import { findNeedsWorkTwice, loadLessonSuggestions, loadSummariesOverdue, loadSummariesToWrite } from './dashboard-lessons'

const A = 'account-1'
const MICHAEL = '00000000-0000-4000-8000-000000000002'
const PRIYA = '00000000-0000-4000-8000-000000000003'
const CASEY = '00000000-0000-4000-8000-000000000022'
const AMA = '00000000-0000-4000-8000-000000000023'
const COURSE = '10000000-0000-4000-8000-000000000001'
const T_FACTOR = '30000000-0000-4000-8000-000000000001'
const T_GRAPHS = '30000000-0000-4000-8000-000000000002'
const NOW = new Date('2026-12-10T10:00:00Z')
const ago = (hours: number) => new Date(NOW.getTime() - hours * 3_600_000).toISOString()
const ended = (id: string, tutor: string, hoursAgo: number, over: Record<string, unknown> = {}) => ({
  id, school_id: A, course_id: COURSE, tutor_id: tutor, status: 'completed', students_managed: true,
  scheduled_at: ago(hoursAgo + 1), ended_at: ago(hoursAgo), duration_minutes: 60, ...over,
})

function seed(extra: Record<string, any[]> = {}) {
  mocks.db = createMemoryDb({
    user_profiles: [
      { id: MICHAEL, first_name: 'Michael', last_name: 'Chen', is_active: true, role: 'tutor' }, { id: PRIYA, first_name: 'Priya', last_name: 'Shah', is_active: true, role: 'tutor' },
      { id: CASEY, first_name: 'Casey', last_name: 'Davis', is_active: true, role: 'student', school_id: A }, { id: AMA, first_name: 'Ama', last_name: 'Mensah', is_active: true, role: 'student', school_id: A },
    ],
    account_memberships: [CASEY, AMA].map((id) => ({ person_id: id, school_id: A, role: 'learner', status: 'active' })),
    live_classes: [],
    live_class_recaps: [],
    ...extra,
  })
}

describe('Lesson summaries to write and Summaries overdue', () => {
  it('counts a tutor\'s ended lessons that have neither a summary, No summary needed nor Missed', async () => {
    seed({ live_classes: [
      ended('done', MICHAEL, 30), ended('closed', MICHAEL, 30), ended('missed', MICHAEL, 30), ended('open1', MICHAEL, 5), ended('open2', MICHAEL, 80),
      ended('theirs', PRIYA, 80), ended('planned', MICHAEL, 0, { status: 'scheduled' }), ended('nocourse', MICHAEL, 80, { course_id: null, students_managed: false }), ended('oneoff', MICHAEL, 60, { course_id: null }),
    ], live_class_recaps: [
      { live_class_id: 'done', school_id: A, published_at: ago(20), missed_at: null },
      { live_class_id: 'closed', school_id: A, published_at: ago(20), missed_at: null, closed_without_summary: true },
      { live_class_id: 'missed', school_id: A, published_at: null, missed_at: ago(20) },
    ] })
    // An old live class has no summary to write; a one-off lesson (no course) does.
    expect(await loadSummariesToWrite(A, MICHAEL)).toEqual({ count: 3, lesson_id: 'open2' })
    expect(await loadSummariesToWrite(A, '00000000-0000-4000-8000-0000000000ff')).toEqual({ count: 0, lesson_id: null })
  })

  it('counts a summary overdue after 48 hours, grouped by tutor', async () => {
    seed({ live_classes: [ended('a', MICHAEL, 49), ended('b', MICHAEL, 100), ended('c', PRIYA, 72), ended('fresh', PRIYA, 47)] })
    expect(await loadSummariesOverdue(A, NOW)).toEqual({ count: 3, tutors: [{ id: MICHAEL, name: 'Michael Chen', count: 2 }, { id: PRIYA, name: 'Priya Shah', count: 1 }] })
    seed({ live_classes: [ended('fresh', PRIYA, 47)] })
    expect(await loadSummariesOverdue(A, NOW)).toEqual({ count: 0, tutors: [] })
  })
})

describe('Needs work twice (DB-06)', () => {
  const summary = (lesson: string) => ({ lesson_id: lesson, school_id: A, status: 'complete' })
  const lessons = () => [ended('l1', MICHAEL, 100), ended('l2', MICHAEL, 52)]
  const base = (extra: Record<string, any[]> = {}) => seed({
    live_classes: lessons(),
    lesson_students: ['l1', 'l2'].flatMap((id) => [CASEY, AMA].map((student) => ({ school_id: A, lesson_id: id, student_id: student, removed_at: null }))),
    lesson_presence: ['l1', 'l2'].flatMap((id) => [CASEY, AMA].map((student) => ({ lesson_id: id, person_id: student, role: 'student' }))),
    lesson_summaries: [summary('l1'), summary('l2')],
    lesson_summary_students: [],
    plan_topics: [{ id: T_FACTOR, school_id: A, title: 'Factorising' }, { id: T_GRAPHS, school_id: A, title: 'Graphs' }],
    lesson_summary_marks: [
      { lesson_id: 'l1', topic_id: T_FACTOR, student_id: CASEY, mark: 'needs_more_work' },
      { lesson_id: 'l2', topic_id: T_FACTOR, student_id: CASEY, mark: 'needs_more_work' },
    ],
    ...extra,
  })

  it('finds a topic that was Needs more work for the same student in the last two summaries', async () => {
    base()
    expect(await findNeedsWorkTwice(A, COURSE)).toEqual({
      topic: { id: T_FACTOR, title: 'Factorising' }, student: { id: CASEY, first_name: 'Casey' },
      evidence: [{ lesson_id: 'l2', scheduled_at: expect.any(String) }, { lesson_id: 'l1', scheduled_at: expect.any(String) }],
    })
  })
  it('needs two in a row: a Got it or a different topic in between breaks it', async () => {
    base({ lesson_summary_marks: [
      { lesson_id: 'l1', topic_id: T_FACTOR, student_id: CASEY, mark: 'needs_more_work' },
      { lesson_id: 'l2', topic_id: T_FACTOR, student_id: CASEY, mark: 'got_it' },
    ] })
    expect(await findNeedsWorkTwice(A, COURSE)).toBeNull()
    base({ lesson_summary_marks: [
      { lesson_id: 'l1', topic_id: T_FACTOR, student_id: CASEY, mark: 'needs_more_work' },
      { lesson_id: 'l2', topic_id: T_GRAPHS, student_id: CASEY, mark: 'needs_more_work' },
    ] })
    expect(await findNeedsWorkTwice(A, COURSE)).toBeNull()
  })
  it('does not count two different students, a draft summary or a summary that left the student out', async () => {
    base({ lesson_summary_marks: [
      { lesson_id: 'l1', topic_id: T_FACTOR, student_id: CASEY, mark: 'needs_more_work' },
      { lesson_id: 'l2', topic_id: T_FACTOR, student_id: AMA, mark: 'needs_more_work' },
    ] })
    expect(await findNeedsWorkTwice(A, COURSE)).toBeNull()
    base({ lesson_summaries: [summary('l1'), { lesson_id: 'l2', school_id: A, status: 'draft' }] })
    expect(await findNeedsWorkTwice(A, COURSE)).toBeNull()
    base({ lesson_presence: [{ lesson_id: 'l1', person_id: CASEY, role: 'student' }, { lesson_id: 'l1', person_id: AMA, role: 'student' }, { lesson_id: 'l2', person_id: AMA, role: 'student' }] })
    expect(await findNeedsWorkTwice(A, COURSE)).toBeNull()
  })

  it('offers it as a suggestion for the next lesson, unless that lesson already has the topic', async () => {
    const next = { id: 'n1', school_id: A, course_id: COURSE, tutor_id: MICHAEL, title: 'Monday', status: 'scheduled', scheduled_at: new Date(NOW.getTime() + 2 * 86_400_000).toISOString(), plan_topic_id: null, students_managed: true, duration_minutes: 60 }
    base({
      live_classes: [...lessons(), next],
      tutor_course_assignments: [{ school_id: A, course_id: COURSE, tutor_id: MICHAEL }],
      courses: [{ id: COURSE, school_id: A, name: 'Algebra', kind: 'course', status: 'active', is_sample: false }],
    })
    const week = { start: new Date(NOW.getTime() + 3 * 86_400_000), end: new Date(NOW.getTime() + 10 * 86_400_000) }
    const found = await loadLessonSuggestions(A, MICHAEL, week, NOW)
    expect(found[0]).toMatchObject({ kind: 'needs_work_twice', lesson_id: 'n1', course_name: 'Algebra', topic: { id: T_FACTOR, title: 'Factorising' }, student: { id: CASEY, first_name: 'Casey' } })
    mocks.db.tables.live_classes.find((row: any) => row.id === 'n1').plan_topic_id = T_FACTOR
    expect((await loadLessonSuggestions(A, MICHAEL, week, NOW)).some((item) => item.kind === 'needs_work_twice')).toBe(false)
  })
})

describe('Lesson rows after the lesson (03 DB-03)', () => {
  it('reads Awaiting summary, Missed or Complete from the recap row', async () => {
    const { lessonDisplayStatus } = await import('./dashboard-overview')
    const { loadRecapStates } = await import('./dashboard-lessons')
    seed({ live_class_recaps: [
      { live_class_id: 'done', school_id: A, published_at: ago(1), missed_at: null },
      { live_class_id: 'gone', school_id: A, published_at: null, missed_at: ago(1) },
    ] })
    const lessons = [ended('done', MICHAEL, 5), ended('gone', MICHAEL, 5), ended('open', MICHAEL, 5), ended('later', MICHAEL, 0, { status: 'scheduled' })]
    const states = await loadRecapStates(A, lessons)
    expect([...states.entries()]).toEqual([['done', 'complete'], ['gone', 'missed'], ['open', 'none']])
    expect(lessonDisplayStatus(lessons[0], NOW, 15, states.get('done'))).toBe('complete')
    expect(lessonDisplayStatus(lessons[1], NOW, 15, states.get('gone'))).toBe('missed')
    expect(lessonDisplayStatus(lessons[2], NOW, 15, states.get('open'))).toBe('awaiting-summary')
    // A lesson whose recap could not be read keeps reading Complete.
    expect(lessonDisplayStatus(lessons[2], NOW, 15)).toBe('complete')
  })
})
