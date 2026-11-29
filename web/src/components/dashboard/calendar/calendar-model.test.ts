import { describe, expect, it } from 'vitest'
import {
  activeFilterCount, addDays, agendaDayLabel, allowedViews, canMoveLesson, defaultView, initialScroll, layoutLanes, pickView, rangeFor, rangeTitle, readCalendarFilters,
  filterParams, rememberView, readRememberedView, segmentsOf, shiftAnchor, snapMinutes, stepMove, targetWall, weekDays, weekStart, DEFAULT_STATUSES, minutesAtOffset,
  addMonths, dayNumber, dayTitle, gridRange, isDateKey, isMonthKey, monthGrid, monthOf, monthTitle, todayKey,
} from './calendar-model'

describe('month grid', () => {
  it('starts on a Monday and ends on a Sunday, with whole weeks', () => {
    // November 2026 starts on a Sunday and ends on a Monday: six weeks.
    const weeks = monthGrid('2026-11')
    expect(weeks).toHaveLength(6)
    expect(weeks[0][0]).toBe('2026-10-26')
    expect(weeks[0][6]).toBe('2026-11-01')
    expect(weeks[5][0]).toBe('2026-11-30')
    expect(weeks[5][6]).toBe('2026-12-06')
    for (const week of weeks) expect(week).toHaveLength(7)
  })

  it('uses only four weeks when February fits', () => {
    const weeks = monthGrid('2027-02')
    expect(weeks).toHaveLength(4)
    expect(weeks[0][0]).toBe('2027-02-01')
    expect(weeks[3][6]).toBe('2027-02-28')
  })

  it('gives the range to ask the API for, within its two month limit', () => {
    expect(gridRange('2026-11')).toEqual({ from: '2026-10-26', to: '2026-12-06' })
  })
})

describe('dates', () => {
  it('moves between months across a year', () => {
    expect(addMonths('2026-12', 1)).toBe('2027-01')
    expect(addMonths('2026-01', -1)).toBe('2025-12')
    expect(addMonths('2026-03', 0)).toBe('2026-03')
  })

  it('reads and writes the words', () => {
    expect(monthTitle('2026-11')).toBe('November 2026')
    expect(dayTitle('2026-11-27')).toBe('Friday 27 November')
    expect(dayNumber('2026-11-07')).toBe('7')
    expect(monthOf('2026-11-27')).toBe('2026-11')
  })

  it('checks keys from the URL', () => {
    expect(isMonthKey('2026-11')).toBe(true)
    expect(isMonthKey('2026-13')).toBe(false)
    expect(isMonthKey(null)).toBe(false)
    expect(isDateKey('2026-11-27')).toBe(true)
    expect(isDateKey('2026-02-31x')).toBe(false)
    expect(isDateKey('nope')).toBe(false)
  })

  it('names today in the viewer zone, not UTC', () => {
    const at = new Date('2026-11-27T23:30:00Z')
    expect(todayKey('UTC', at)).toBe('2026-11-27')
    expect(todayKey('Africa/Lagos', at)).toBe('2026-11-28')
    expect(todayKey('America/Los_Angeles', at)).toBe('2026-11-27')
  })
})

describe('views and ranges', () => {
  it('opens on Month on desktop, Week on tablets and Agenda on phones', () => {
    expect([defaultView('desktop'), defaultView('tablet'), defaultView('phone')]).toEqual(['month', 'week', 'agenda'])
    expect(allowedViews('phone')).toEqual(['agenda', 'day'])
    expect(allowedViews('desktop')).toEqual(['day', 'week', 'month'])
  })

  it('picks the link, then the one used last, then the default, and never a view the screen lacks', () => {
    expect(pickView('desktop', 'day', 'week')).toBe('day')
    expect(pickView('desktop', null, 'week')).toBe('week')
    expect(pickView('desktop', 'nonsense', null)).toBe('month')
    expect(pickView('phone', 'month', 'week')).toBe('agenda')
    expect(pickView('phone', null, 'day')).toBe('day')
  })

  it('finds Monday and the seven days of a week', () => {
    expect(weekStart('2037-03-04')).toBe('2037-03-02')
    expect(weekStart('2037-03-08')).toBe('2037-03-02')
    expect(weekDays('2037-03-04')).toEqual(['2037-03-02', '2037-03-03', '2037-03-04', '2037-03-05', '2037-03-06', '2037-03-07', '2037-03-08'])
    expect(addDays('2037-03-01', -1)).toBe('2037-02-28')
  })

  it('asks Week and Day for one day earlier, so a lesson running in past midnight is found', () => {
    expect(rangeFor('week', { month: '2037-03', selected: '2037-03-04' })).toEqual({ from: '2037-03-01', to: '2037-03-08' })
    expect(rangeFor('day', { month: '2037-03', selected: '2037-03-04' })).toEqual({ from: '2037-03-03', to: '2037-03-04' })
    expect(rangeFor('agenda', { month: '2037-03', selected: '2037-03-04', agendaDays: 14 })).toEqual({ from: '2037-03-04', to: '2037-03-17' })
    expect(rangeFor('month', { month: '2037-03', selected: '2037-03-04' })).toEqual(gridRange('2037-03'))
  })

  it('never asks for more than the API takes in one go', () => {
    const { from, to } = rangeFor('agenda', { month: '2037-03', selected: '2037-03-04', agendaDays: 56 })
    expect((Date.parse(to) - Date.parse(from)) / 86_400_000).toBeLessThan(62)
  })

  it('steps a month, a week, a day or two weeks, and titles the range', () => {
    expect(shiftAnchor('month', '2037-03-04', 1)).toBe('2037-04-01')
    expect(shiftAnchor('week', '2037-03-04', -1)).toBe('2037-02-25')
    expect(shiftAnchor('day', '2037-03-04', 1)).toBe('2037-03-05')
    expect(shiftAnchor('agenda', '2037-03-04', 1)).toBe('2037-03-18')
    expect(rangeTitle('week', '2037-03-04')).toBe('2 Mar to 8 Mar 2037')
    expect(rangeTitle('day', '2037-03-04')).toBe('4 March 2037')
    expect(rangeTitle('month', '2037-03-04')).toBe('March 2037')
    expect(agendaDayLabel('2037-03-04', '2037-03-04')).toBe('Today')
    expect(agendaDayLabel('2037-03-05', '2037-03-04')).toBe('Tomorrow')
    expect(agendaDayLabel('2037-03-09', '2037-03-04')).toBe('Mon 9 Mar')
  })
})

describe('the 24 hour grid', () => {
  const zone = 'Africa/Lagos'

  it('places a lesson at any hour, with no time of day limit', () => {
    expect(segmentsOf({ scheduled_at: '2037-03-04T22:00:00.000Z', ends_at: '2037-03-04T22:30:00.000Z' }, zone)).toEqual([{ date: '2037-03-04', top: 23 * 60, length: 30, continued: false, endsNextDay: false }])
    expect(segmentsOf({ scheduled_at: '2037-03-03T23:00:00.000Z', ends_at: '2037-03-04T00:15:00.000Z' }, zone)[0]).toMatchObject({ date: '2037-03-04', top: 0, length: 75 })
  })

  it('splits a lesson that crosses midnight: the start day first, then the part after midnight', () => {
    // 23:00 to 01:00 Lagos.
    expect(segmentsOf({ scheduled_at: '2037-03-04T22:00:00.000Z', ends_at: '2037-03-05T00:00:00.000Z' }, zone)).toEqual([
      { date: '2037-03-04', top: 1380, length: 60, continued: false, endsNextDay: true },
      { date: '2037-03-05', top: 0, length: 60, continued: true, endsNextDay: false },
    ])
  })

  it('reads the calendar zone, not the lesson zone', () => {
    expect(segmentsOf({ scheduled_at: '2037-03-04T23:30:00.000Z', ends_at: '2037-03-05T00:30:00.000Z' }, 'UTC')[0]).toMatchObject({ date: '2037-03-04', top: 1410, length: 30, endsNextDay: true })
    expect(segmentsOf({ scheduled_at: '2037-03-04T23:30:00.000Z', ends_at: '2037-03-05T00:30:00.000Z' }, zone)[0]).toMatchObject({ date: '2037-03-05', top: 30, length: 60 })
  })

  it('draws the real length on the night London clocks change', () => {
    // 00:00 to 02:00 real time on 29 Mar 2037 shows as 00:00 to 03:00 on the wall.
    expect(segmentsOf({ scheduled_at: '2037-03-29T00:00:00.000Z', ends_at: '2037-03-29T02:00:00.000Z' }, 'Europe/London')).toEqual([{ date: '2037-03-29', top: 0, length: 120, continued: false, endsNextDay: false }])
    // 22:30 to 03:30 real on 25 Oct 2037 spans the extra hour: five real hours.
    const segments = segmentsOf({ scheduled_at: '2037-10-24T21:30:00.000Z', ends_at: '2037-10-25T02:30:00.000Z' }, 'Europe/London')
    expect(segments.reduce((sum, segment) => sum + segment.length, 0)).toBe(300)
  })

  it('puts overlapping lessons in lanes and leaves separate ones full width', () => {
    const seg = (top: number, length: number) => ({ date: 'd', top, length, continued: false, endsNextDay: false })
    const placed = layoutLanes([{ item: 'a', segment: seg(600, 60) }, { item: 'b', segment: seg(630, 60) }, { item: 'c', segment: seg(800, 30) }])
    expect(placed.map((entry) => [entry.item, entry.lane, entry.lanes])).toEqual([['a', 0, 2], ['b', 1, 2], ['c', 0, 1]])
  })

  it('opens on 7 AM, or the earliest lesson if that is earlier', () => {
    expect(initialScroll(null)).toBe(7 * 48 - 8)
    expect(initialScroll(9 * 60)).toBe(7 * 48 - 8)
    expect(initialScroll(2 * 60)).toBe(2 * 48 - 8)
    expect(initialScroll(0)).toBe(0)
  })

  it('snaps to 15 minutes inside the day', () => {
    expect(snapMinutes(607)).toBe(600)
    expect(snapMinutes(608)).toBe(615)
    expect(snapMinutes(-30)).toBe(0)
    expect(snapMinutes(5000)).toBe(1425)
    expect(minutesAtOffset(480, 12.5)).toBe(585)
  })
})

describe('moving a lesson', () => {
  const at = { date: '2037-03-04', minutes: 600 }

  it('steps 15 minutes up and down, and a day left and right, in Week and Day', () => {
    expect(stepMove('week', at, 'ArrowDown')).toEqual({ date: '2037-03-04', minutes: 615 })
    expect(stepMove('day', at, 'ArrowUp')).toEqual({ date: '2037-03-04', minutes: 585 })
    expect(stepMove('week', at, 'ArrowRight')).toEqual({ date: '2037-03-05', minutes: 600 })
    expect(stepMove('week', at, 'ArrowLeft')).toEqual({ date: '2037-03-03', minutes: 600 })
    expect(stepMove('week', at, 'a')).toBeNull()
  })

  it('steps a day and a week in Month, keeping the time', () => {
    expect(stepMove('month', at, 'ArrowDown')).toEqual({ date: '2037-03-11', minutes: 600 })
    expect(stepMove('month', at, 'ArrowLeft')).toEqual({ date: '2037-03-03', minutes: 600 })
  })

  it('does not step past the ends of the day', () => {
    expect(stepMove('week', { date: 'x', minutes: 0 }, 'ArrowUp')?.minutes).toBe(0)
    expect(stepMove('week', { date: 'x', minutes: 1425 }, 'ArrowDown')?.minutes).toBe(1425)
  })

  it('writes the target as a wall time', () => {
    expect(targetWall({ date: '2037-03-04', minutes: 9 * 60 + 5 })).toBe('2037-03-04T09:05')
    expect(targetWall({ date: '2037-03-04', minutes: 0 })).toBe('2037-03-04T00:00')
  })

  it('lets an admin move any lesson that is not over, and a tutor only their own', () => {
    const own = { status: 'planned', tutor: { id: 't-1' } }
    const other = { status: 'planned', tutor: { id: 't-2' } }
    expect(canMoveLesson(own, { id: 't-1', isAdmin: false })).toBe(true)
    expect(canMoveLesson(other, { id: 't-1', isAdmin: false })).toBe(false)
    expect(canMoveLesson(other, { id: 't-1', isAdmin: true })).toBe(true)
    expect(canMoveLesson({ status: 'not_held', tutor: { id: 't-1' } }, { id: 't-1', isAdmin: false })).toBe(true)
    for (const status of ['live', 'complete', 'missed', 'cancelled', 'awaiting_summary']) expect(canMoveLesson({ status, tutor: { id: 't-1' } }, { id: 't-1', isAdmin: true })).toBe(false)
  })
})

describe('filters in the URL', () => {
  it('reads and writes course, student, tutor and status', () => {
    const filters = readCalendarFilters(new URLSearchParams('course=c-1&student=s-1&tutor=t-1&status=planned,cancelled,bogus'))
    expect(filters).toEqual({ course_id: 'c-1', student_id: 's-1', tutor_id: 't-1', statuses: ['planned', 'cancelled'] })
    expect(filterParams(filters)).toEqual({ course: 'c-1', student: 's-1', tutor: 't-1', status: 'planned,cancelled' })
    expect(filterParams(readCalendarFilters(new URLSearchParams('')))).toEqual({ course: null, student: null, tutor: null, status: null })
  })

  it('counts a status filter only when it differs from the default', () => {
    expect(activeFilterCount({ course_id: '', student_id: '', tutor_id: '', statuses: null })).toBe(0)
    expect(activeFilterCount({ course_id: '', student_id: '', tutor_id: '', statuses: [...DEFAULT_STATUSES] })).toBe(0)
    expect(activeFilterCount({ course_id: 'c', student_id: '', tutor_id: '', statuses: ['cancelled'] })).toBe(2)
  })
})

describe('the remembered view', () => {
  it('is kept per person', () => {
    window.localStorage.clear()
    rememberView('u-1', 'week')
    rememberView('u-2', 'agenda')
    expect(readRememberedView('u-1')).toBe('week')
    expect(readRememberedView('u-2')).toBe('agenda')
    expect(readRememberedView('u-3')).toBeNull()
  })
})
