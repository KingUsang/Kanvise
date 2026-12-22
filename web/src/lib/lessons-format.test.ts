import { describe, expect, it } from 'vitest'
import {
  activityText, chipStatus, durationLabel, emptyTabText, formatClock, formatDay, lessonClockText, lessonRangeText, lessonTimeFact, nextWholeHour, repeatText,
  statusWord, addWallMinutes, crossesMidnight, endsDayNote, instantFromWall, lessonTimeAndLength, minutesBetweenWall, skippedTimeResolved, wallAfter, wallMinutesBetween, zoneOffsetMinutes, wallLocal, wallParts, weekdayOf, zoneCity, zoneLabel, isValidZone,
} from './lessons-format'

const START = '2037-03-02T15:00:00.000Z'
const END = '2037-03-02T16:00:00.000Z'

describe('lesson times', () => {
  it('reads wall time in the lesson zone, not the viewer zone', () => {
    expect(wallParts(START, 'Africa/Lagos')).toEqual({ date: '2037-03-02', time: '16:00' })
    expect(wallLocal(START, 'Europe/London')).toBe('2037-03-02T15:00')
    expect(wallLocal('2037-03-02T23:30:00Z', 'Africa/Lagos')).toBe('2037-03-03T00:30')
    expect(formatClock(START, 'Africa/Lagos')).toBe('4:00 PM')
    expect(formatDay(START, 'Africa/Lagos')).toBe('2 Mar 2037')
  })

  it("shows a lesson in the viewer's browser time only, with no zone label (Phase 3)", () => {
    expect(lessonClockText(START, 'Africa/Lagos', 'Africa/Lagos')).toBe('4:00 PM')
    expect(lessonClockText(START, 'Africa/Lagos', 'Europe/London')).toBe('3:00 PM')
    expect(lessonTimeFact({ scheduled_at: START, ends_at: END, timezone: 'Africa/Lagos' }, 'Europe/London')).toBe('3:00 to 4:00 PM')
    expect(lessonTimeFact({ scheduled_at: START, ends_at: END, timezone: 'Africa/Lagos' }, 'Africa/Lagos')).toBe('4:00 to 5:00 PM')
  })

  it('writes a range with one period when both ends share it, and two when they do not', () => {
    expect(lessonRangeText('2037-03-02T10:30:00Z', '2037-03-02T11:30:00Z', 'UTC')).toBe('10:30 to 11:30 AM')
    expect(lessonRangeText('2037-03-02T11:00:00Z', '2037-03-02T12:00:00Z', 'UTC')).toBe('11:00 AM to 12:00 PM')
    expect(lessonRangeText('2037-03-02T13:00:00Z', '2037-03-02T14:00:00Z', 'UTC')).toBe('1:00 to 2:00 PM')
  })

  it('names lengths and zones in plain words', () => {
    expect(durationLabel(60)).toBe('1 hour')
    expect(durationLabel(45)).toBe('45 minutes')
    expect(durationLabel(90)).toBe('1 hour 30 minutes')
    expect(durationLabel(120)).toBe('2 hours')
    expect(zoneCity('America/Port_of_Spain')).toBe('Port of Spain')
    expect(zoneLabel('Africa/Lagos')).toBe('Lagos time')
    expect(isValidZone('Africa/Lagos')).toBe(true)
    expect(isValidZone('Mars/Olympus')).toBe(false)
  })

  it('finds the next whole hour in the lesson zone', () => {
    expect(nextWholeHour(new Date('2037-03-02T10:20:00Z'), 'Africa/Lagos')).toEqual({ date: '2037-03-02', time: '12:00' })
    expect(nextWholeHour(new Date('2037-03-02T23:20:00Z'), 'Africa/Lagos')).toEqual({ date: '2037-03-03', time: '01:00' })
  })

  it('does wall clock sums across midnight, month ends and daylight saving', () => {
    expect(addWallMinutes('2037-03-02T23:00', 120)).toBe('2037-03-03T01:00')
    expect(addWallMinutes('2037-02-28T23:30', 60)).toBe('2037-03-01T00:30')
    expect(addWallMinutes('2037-03-02T10:00', 7 * 24 * 60)).toBe('2037-03-09T10:00')
    expect(wallMinutesBetween('2037-03-02T23:00', '2037-03-03T01:00')).toBe(120)
    expect(wallMinutesBetween('2037-03-02T10:00', '2037-03-02T09:00')).toBe(-60)
    expect(instantFromWall('2037-03-02T16:00', 'Africa/Lagos').toISOString()).toBe('2037-03-02T15:00:00.000Z')
    // London is on GMT on 24 Mar 2037 and on summer time from 29 Mar.
    expect(instantFromWall('2037-03-24T16:00', 'Europe/London').toISOString()).toBe('2037-03-24T16:00:00.000Z')
    expect(instantFromWall('2037-03-30T16:00', 'Europe/London').toISOString()).toBe('2037-03-30T15:00:00.000Z')
    expect(zoneOffsetMinutes(new Date('2037-03-30T12:00:00Z'), 'Europe/London')).toBe(60)
    // Real time, not wall time, across a London clock change (29 Mar and 25 Oct 2037).
    expect(wallMinutesBetween('2037-03-29T00:00', '2037-03-29T03:00')).toBe(180)
    expect(minutesBetweenWall('2037-03-29T00:00', '2037-03-29T03:00', 'Europe/London')).toBe(120)
    expect(minutesBetweenWall('2037-10-25T00:00', '2037-10-25T03:00', 'Europe/London')).toBe(240)
    expect(minutesBetweenWall('2037-03-02T23:00', '2037-03-03T01:00', 'Europe/London')).toBe(120)
    expect(skippedTimeResolved('2037-03-29T01:30', 'Europe/London')).toBe('2:30 AM')
    expect(skippedTimeResolved('2037-03-29T02:30', 'Europe/London')).toBeNull()
    expect(skippedTimeResolved('2037-03-29T01:30', 'Africa/Lagos')).toBeNull()
    expect(wallAfter('2037-03-29T00:00', 120, 'Europe/London')).toBe('2037-03-29T03:00')
    expect(wallAfter('2037-10-25T00:00', 240, 'Europe/London')).toBe('2037-10-25T03:00')
    expect(zoneOffsetMinutes(new Date('2037-03-24T12:00:00Z'), 'Africa/Lagos')).toBe(60)
  })

  it('names both days when a lesson runs past midnight', () => {
    const late = '2037-03-02T23:00:00Z'
    const after = '2037-03-03T01:00:00Z'
    expect(crossesMidnight(late, after, 'UTC')).toBe(true)
    expect(crossesMidnight(START, END, 'UTC')).toBe(false)
    // The same instants can fall on one day in another zone.
    expect(crossesMidnight(late, after, 'Africa/Lagos')).toBe(false)
    expect(lessonRangeText(late, after, 'UTC')).toBe('Mon 11:00 PM to Tue 1:00 AM')
    expect(lessonTimeAndLength({ scheduled_at: late, ends_at: after, duration_minutes: 120 }, 'UTC')).toBe('Mon 11:00 PM to Tue 1:00 AM · 2 hours')
    expect(lessonTimeAndLength({ scheduled_at: START, ends_at: END, duration_minutes: 60 }, 'Africa/Lagos')).toBe('4:00 PM · 1 hour')
    expect(lessonTimeFact({ scheduled_at: late, ends_at: after, timezone: 'UTC' }, 'UTC')).toBe('Mon 11:00 PM to Tue 1:00 AM')
  })

  it('says which day a lesson ends on only when it is not the start day', () => {
    expect(endsDayNote('2037-03-02T10:00', '2037-03-02T11:00')).toBe('')
    expect(endsDayNote('2037-03-02T23:00', '2037-03-03T01:00')).toBe('Ends the next day')
    expect(endsDayNote('2037-03-02T23:00', '2037-03-04T01:00')).toBe('Ends on Wed 4 Mar')
    expect(endsDayNote('', '')).toBe('')
  })
})

describe('lesson words', () => {
  it('maps every status to a chip and a word', () => {
    const rows = [
      [{ status: 'planned', starting_soon: false }, 'planned', 'Planned'],
      [{ status: 'planned', starting_soon: true }, 'starting-soon', 'Starting soon'],
      [{ status: 'live', starting_soon: false }, 'live', 'Live'],
      [{ status: 'not_held', starting_soon: false }, 'not-held', 'Not held'],
      [{ status: 'awaiting_summary', starting_soon: false }, 'awaiting-summary', 'Awaiting summary'],
      [{ status: 'missed', starting_soon: false }, 'missed', 'Missed'],
      [{ status: 'complete', starting_soon: false }, 'complete', 'Complete'],
      [{ status: 'cancelled', starting_soon: false }, 'cancelled', 'Cancelled'],
    ] as const
    for (const [lesson, chip, word] of rows) {
      expect(chipStatus(lesson)).toBe(chip)
      expect(statusWord(lesson)).toBe(word)
    }
  })

  it('has the empty-tab lines from the spec', () => {
    expect(emptyTabText('awaiting_summary')).toBe('No summaries to write.')
    expect(emptyTabText('not_held')).toBe('Every lesson went ahead.')
    expect(emptyTabText('complete')).toBe('No lessons here.')
  })

  it('reads a repeat rule', () => {
    expect(repeatText(null)).toBe('')
    expect(repeatText({ weekdays: [1], every_weeks: 1, after: 10 })).toBe('Every Monday, 10 lessons')
    expect(repeatText({ weekdays: [4, 1], every_weeks: 2, until: '2037-06-01' })).toBe('Every 2 weeks on Monday and Thursday, until 1 Jun 2037')
    expect(repeatText({ weekdays: [1, 3, 5], every_weeks: 1, after: 1 })).toBe('Every Monday, Wednesday and Friday, 1 lesson')
    expect(weekdayOf('2037-03-02')).toBe(1)
    expect(weekdayOf('2037-03-08')).toBe(7)
  })

  it('reads activity in plain words and never says class or session', () => {
    expect(activityText('created', {}, 'Africa/Lagos')).toBe('Lesson created')
    expect(activityText('rescheduled', { from: START }, 'Africa/Lagos')).toBe('Rescheduled from Mon 2 Mar, 4:00 PM')
    expect(activityText('students_changed', { added: 1, removed: 2 }, 'UTC')).toBe('Students changed: 1 added, 2 removed')
    for (const event of ['created', 'rescheduled', 'cancelled', 'restored', 'students_changed', 'tutor_changed', 'joined']) {
      expect(activityText(event, {}, 'UTC')).not.toMatch(/class|session/i)
    }
  })
})

describe('activity wording (redesign Phase 3)', () => {
  it('names a lesson ending and a summary being sent, never "Lesson updated"', () => {
    expect(activityText('ended', {}, 'UTC')).toBe('Lesson ended')
    expect(activityText('summary_completed', {}, 'UTC')).toBe('Summary sent')
    expect(activityText('started', {}, 'UTC')).toBe('Lesson started')
    expect(activityText('restarted', {}, 'UTC')).toBe('Lesson started again')
  })
})
