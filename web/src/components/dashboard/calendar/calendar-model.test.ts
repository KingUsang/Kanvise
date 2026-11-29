import { describe, expect, it } from 'vitest'
import { addMonths, dayNumber, dayTitle, gridRange, isDateKey, isMonthKey, monthGrid, monthOf, monthTitle, todayKey } from './calendar-model'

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
