import { describe, expect, it } from 'vitest'
import { isUpcoming, lessonEndsAt, lessonStatusOf } from './lesson-status'

const start = '2026-12-01T10:00:00Z'
const lesson = (status: string, over: Record<string, unknown> = {}) => ({ status, scheduled_at: start, duration_minutes: 60, ...over })
const at = (time: string) => new Date(`2026-12-01T${time}Z`)

describe('lessonStatusOf (05 Lesson statuses)', () => {
  it('is Planned until the classroom opens, then Planned with starting_soon, then Not held after the end', () => {
    expect(lessonStatusOf(lesson('scheduled'), at('09:00:00'))).toEqual({ status: 'planned', starting_soon: false })
    expect(lessonStatusOf(lesson('scheduled'), at('09:44:59'))).toEqual({ status: 'planned', starting_soon: false })
    expect(lessonStatusOf(lesson('scheduled'), at('09:45:00'))).toEqual({ status: 'planned', starting_soon: true })
    expect(lessonStatusOf(lesson('scheduled'), at('10:59:59'))).toEqual({ status: 'planned', starting_soon: true })
    expect(lessonStatusOf(lesson('scheduled'), at('11:00:00'))).toEqual({ status: 'not_held', starting_soon: false })
  })

  it('is still Live, never Not held, when a started lesson was reset after its room closed', () => {
    const started = { status: 'scheduled', scheduled_at: '2026-01-01T10:00:00Z', duration_minutes: 60, lesson_started_at: '2026-01-01T10:01:00Z' }
    expect(lessonStatusOf(started, new Date('2026-01-01T12:00:00Z'))).toEqual({ status: 'live', starting_soon: false })
  })

  it('uses the account\'s Classroom opens setting', () => {
    expect(lessonStatusOf(lesson('scheduled'), at('09:30:00'), 30).starting_soon).toBe(true)
    expect(lessonStatusOf(lesson('scheduled'), at('09:30:00'), 5).starting_soon).toBe(false)
  })

  it('is Live while the classroom is being made, ready, live or ending', () => {
    for (const status of ['starting', 'ready', 'live', 'ending']) expect(lessonStatusOf(lesson(status), at('10:30:00')).status).toBe('live')
  })

  it('is Awaiting summary after it ended, and Complete once a summary is published', () => {
    for (const status of ['completed', 'interrupted']) {
      expect(lessonStatusOf(lesson(status), at('12:00:00')).status).toBe('awaiting_summary')
      expect(lessonStatusOf(lesson(status), at('12:00:00'), 15, true).status).toBe('complete')
    }
  })

  it('is Missed only for an ended lesson the tutor marked missed', () => {
    for (const status of ['completed', 'interrupted']) expect(lessonStatusOf(lesson(status), at('12:00:00'), 15, false, true).status).toBe('missed')
    for (const status of ['scheduled', 'live', 'cancelled']) expect(lessonStatusOf(lesson(status), at('12:00:00'), 15, false, true).status).not.toBe('missed')
    for (const status of ['scheduled', 'live', 'completed', 'cancelled']) expect(lessonStatusOf(lesson(status), at('12:00:00')).status).not.toBe('missed')
  })

  it('is Cancelled whatever the clock says', () => {
    expect(lessonStatusOf(lesson('cancelled'), at('10:30:00'), 15, true).status).toBe('cancelled')
  })

  it('counts Planned and Live as Upcoming (05 LL-01)', () => {
    expect(['planned', 'live'].every((status) => isUpcoming(status as any))).toBe(true)
    expect(['not_held', 'awaiting_summary', 'missed', 'complete', 'cancelled'].some((status) => isUpcoming(status as any))).toBe(false)
  })

  it('works out the end', () => {
    expect(lessonEndsAt(lesson('scheduled', { duration_minutes: 90 })).toISOString()).toBe('2026-12-01T11:30:00.000Z')
  })
})
