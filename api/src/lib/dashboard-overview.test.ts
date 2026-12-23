import { describe, expect, it } from 'vitest'
import { coursesNothingNextWeek, lessonDisplayStatus, lessonsWithoutTutor, pickNextTopic, summariseNotHeld, summariseUnjoinedStudents } from './dashboard-overview'
import { weekPeriods } from './reporting-period'

const lesson = (status: string, at = '2026-11-27T10:00:00Z') => ({ status, scheduled_at: at, duration_minutes: 60 })

describe('lessonDisplayStatus (DB-03 chips)', () => {
  it('agrees with the lesson page while a started lesson waits for its room to reopen', () => {
    const started = { ...lesson('scheduled'), lesson_started_at: '2026-11-27T10:02:00Z' }
    expect(lessonDisplayStatus(started, at('10:10:00'))).toBe('live')
  })

  const at = (time: string) => new Date(`2026-11-27T${time}Z`)

  it('is Planned until the classroom opens, then Starting soon', () => {
    expect(lessonDisplayStatus(lesson('scheduled'), at('09:00:00'))).toBe('planned')
    expect(lessonDisplayStatus(lesson('scheduled'), at('09:44:59'))).toBe('planned')
    expect(lessonDisplayStatus(lesson('scheduled'), at('09:45:00'))).toBe('starting-soon')
  })

  it('uses the account setting instead of a fixed number of minutes', () => {
    expect(lessonDisplayStatus(lesson('scheduled'), at('09:45:00'), 5)).toBe('planned')
    expect(lessonDisplayStatus(lesson('scheduled'), at('09:30:00'), 30)).toBe('starting-soon')
  })

  it('is Not held when the scheduled end passed without a start', () => {
    expect(lessonDisplayStatus(lesson('scheduled'), at('11:00:00'))).toBe('not-held')
  })

  it('maps stored lifecycle states', () => {
    expect(lessonDisplayStatus(lesson('live'), at('10:10:00'))).toBe('live')
    expect(lessonDisplayStatus(lesson('ending'), at('10:10:00'))).toBe('live')
    expect(lessonDisplayStatus(lesson('ready'), at('09:50:00'))).toBe('live')
    expect(lessonDisplayStatus(lesson('starting'), at('09:50:00'))).toBe('live')
    expect(lessonDisplayStatus(lesson('completed'), at('12:00:00'))).toBe('complete')
    expect(lessonDisplayStatus(lesson('cancelled'), at('09:00:00'))).toBe('cancelled')
  })
})

describe('weekPeriods (DB-04)', () => {
  it('runs Monday to Sunday in the account zone', () => {
    // Friday 27 Nov 2026, Lagos (UTC+1).
    const week = weekPeriods(new Date('2026-11-27T12:00:00Z'), 'Africa/Lagos')
    expect(week.days.map((day) => day.date)).toEqual([
      '2026-11-23', '2026-11-24', '2026-11-25', '2026-11-26', '2026-11-27', '2026-11-28', '2026-11-29',
    ])
    expect(week.todayIndex).toBe(4)
    expect(week.weekStart.toISOString()).toBe('2026-11-22T23:00:00.000Z')
    expect(week.weekEnd.toISOString()).toBe('2026-11-29T22:59:59.999Z')
  })

  it('treats Sunday as the last day and moves by whole weeks', () => {
    const sunday = weekPeriods(new Date('2026-11-29T12:00:00Z'), 'Africa/Lagos')
    expect(sunday.todayIndex).toBe(6)
    const next = weekPeriods(new Date('2026-11-29T12:00:00Z'), 'Africa/Lagos', 1)
    expect(next.days[0].date).toBe('2026-11-30')
    expect(next.todayIndex).toBe(-1)
    expect(weekPeriods(new Date('2026-11-29T12:00:00Z'), 'Africa/Lagos', -1).days[0].date).toBe('2026-11-16')
  })

  it('uses the local day, not the UTC day, near midnight', () => {
    // 23:30 UTC Sunday is already Monday 00:30 in Lagos.
    const week = weekPeriods(new Date('2026-11-29T23:30:00Z'), 'Africa/Lagos')
    expect(week.days[0].date).toBe('2026-11-30')
    expect(week.todayIndex).toBe(0)
  })
})

describe('summariseUnjoinedStudents (DB-05)', () => {
  const added = (id: string) => ({ id, email: `${id}@example.com`, onboarding_status: 'invited' })

  it('counts people who must accept with the students added here, once each', () => {
    const result = summariseUnjoinedStudents(
      [added('a'), added('b')],
      [{ student_profile_id: 'a', created_at: '2026-11-20T10:00:00Z' }],
      [
        { student_profile_id: 'b', invited_at: '2026-11-10T10:00:00Z' },
        { student_profile_id: 'c', invited_at: '2026-11-15T10:00:00Z' },
        { student_profile_id: 'd', invited_at: null },
      ],
    )
    // b is one of the students added here, so only c and d are extra, and b's own date is not used.
    expect(result).toEqual({ count: 4, oldest_invited_at: '2026-11-15T10:00:00Z' })
  })

  it('has no date when nobody was sent an invitation', () => {
    expect(summariseUnjoinedStudents([added('a')], [], [{ student_profile_id: 'c', invited_at: null }])).toEqual({ count: 2, oldest_invited_at: null })
  })
})

describe('lesson rows for the dashboard (DB-05, DB-06)', () => {
  const now = new Date('2026-12-02T12:00:00Z')

  it('counts lessons whose end has passed and names the most recent', () => {
    const summary = summariseNotHeld([
      { id: 'a', title: 'Old', course_name: 'Algebra', scheduled_at: '2026-11-20T10:00:00Z', duration_minutes: 60 },
      { id: 'b', title: 'Recent', course_name: 'Biology', scheduled_at: '2026-12-01T10:00:00Z', duration_minutes: 60 },
      { id: 'c', title: 'Still on', course_name: 'Biology', scheduled_at: '2026-12-02T11:30:00Z', duration_minutes: 60 },
    ], now)
    expect(summary.count).toBe(2)
    expect(summary.latest).toEqual({ id: 'b', title: 'Recent', course_name: 'Biology', scheduled_at: '2026-12-01T10:00:00Z' })
    expect(summariseNotHeld([], now)).toEqual({ count: 0, latest: null })
  })

  it('finds lessons whose tutor no longer teaches the course, and groups them by course', () => {
    const teaching = new Set(['c1:t1'])
    const result = lessonsWithoutTutor([
      { course_id: 'c1', tutor_id: 't1' },
      { course_id: 'c1', tutor_id: 't2' },
      { course_id: 'c2', tutor_id: 't1' },
      { course_id: 'c2', tutor_id: 't2' },
      { course_id: null, tutor_id: 't2' },
    ], teaching, new Map([['c1', 'Algebra'], ['c2', 'Biology']]))
    expect(result).toEqual({ count: 3, courses: [{ id: 'c1', name: 'Algebra', lessons: 1 }, { id: 'c2', name: 'Biology', lessons: 2 }] })
    expect(lessonsWithoutTutor([], teaching, new Map()).count).toBe(0)
  })

  it('offers the Next topic that comes first in the plan order, then the one most students have', () => {
    const titles = new Map([['t1', 'Quadratics'], ['t2', 'Indices'], ['t3', 'Graphs']])
    const statuses = [
      { topic_id: 't1', student_id: 's1', status: 'next', next_position: 2 },
      { topic_id: 't2', student_id: 's2', status: 'next', next_position: 1 },
      { topic_id: 't3', student_id: 's9', status: 'next', next_position: 1 },
      { topic_id: 't1', student_id: 's2', status: 'taught', next_position: null },
    ]
    expect(pickNextTopic(statuses, new Set(['s1', 's2']), titles)).toEqual({ id: 't2', title: 'Indices' })
    expect(pickNextTopic(statuses, new Set(['s1']), titles)).toEqual({ id: 't1', title: 'Quadratics' })
    expect(pickNextTopic(statuses, new Set(['nobody']), titles)).toBeNull()
  })

  it('suggests a course that had a lesson in the last two weeks and has none next week', () => {
    const nextWeek = { start: new Date('2026-12-07T00:00:00Z'), end: new Date('2026-12-13T23:59:59Z') }
    const lessons = [
      { course_id: 'c1', status: 'completed', scheduled_at: '2026-11-30T10:00:00Z' },
      { course_id: 'c2', status: 'completed', scheduled_at: '2026-11-30T10:00:00Z' },
      { course_id: 'c2', status: 'scheduled', scheduled_at: '2026-12-08T10:00:00Z' },
      { course_id: 'c3', status: 'completed', scheduled_at: '2026-10-01T10:00:00Z' },
      { course_id: 'c4', status: 'cancelled', scheduled_at: '2026-11-30T10:00:00Z' },
      { course_id: 'c5', status: 'completed', scheduled_at: '2026-11-30T10:00:00Z' },
      { course_id: 'c5', status: 'cancelled', scheduled_at: '2026-12-08T10:00:00Z' },
    ]
    expect(coursesNothingNextWeek(lessons, ['c1', 'c2', 'c3', 'c4', 'c5'], now, nextWeek)).toEqual(['c1', 'c5'])
  })
})
