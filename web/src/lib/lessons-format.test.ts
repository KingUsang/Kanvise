import { describe, expect, it } from 'vitest'
import {
  activityText, chipStatus, durationLabel, emptyTabText, formatClock, formatDay, lessonClockText, lessonRangeText, lessonTimeFact, nextWholeHour, repeatText,
  statusWord, timeFromMinutes, wallLocal, wallParts, weekdayOf, zoneCity, zoneLabel, isValidZone,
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

  it('shows both zones only when the viewer is elsewhere (05 Timezones)', () => {
    expect(lessonClockText(START, 'Africa/Lagos', 'Africa/Lagos')).toBe('4:00 PM')
    expect(lessonClockText(START, 'Africa/Lagos', 'Europe/London')).toBe('4:00 PM Lagos · 3:00 PM your time')
    // Two zone names with the same clock at that moment read as one time.
    expect(lessonClockText(START, 'Africa/Lagos', 'Africa/Algiers')).toBe('4:00 PM')
    expect(lessonTimeFact({ scheduled_at: START, ends_at: END, timezone: 'Africa/Lagos' }, 'Europe/London')).toBe('4:00 to 5:00 PM Lagos · 3:00 to 4:00 PM your time')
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
    expect(timeFromMinutes(16 * 60 + 5)).toBe('16:05')
    expect(timeFromMinutes(99999)).toBe('23:59')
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
