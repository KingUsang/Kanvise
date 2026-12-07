import { describe, expect, it } from 'vitest'
import { freeSlots, zonedToUtc } from './slots'

const settings = { timezone: 'Africa/Lagos', minNoticeMinutes: 720, bufferMinutes: 0, horizonDays: 30 }
const now = new Date('2026-12-06T08:00:00Z')
// Tuesday 8 Dec 2026 is weekday 2. Lagos is UTC+1 all year.
const windows = [{ weekday: 2, start: '14:00', end: '17:00' }]

describe('zonedToUtc', () => {
  it('turns a Lagos wall time into UTC', () => {
    expect(zonedToUtc('2026-12-08', '16:00', 'Africa/Lagos')?.toISOString()).toBe('2026-12-08T15:00:00.000Z')
  })
  it('handles daylight saving in London', () => {
    expect(zonedToUtc('2026-07-01', '16:00', 'Europe/London')?.toISOString()).toBe('2026-07-01T15:00:00.000Z')
    expect(zonedToUtc('2026-12-01', '16:00', 'Europe/London')?.toISOString()).toBe('2026-12-01T16:00:00.000Z')
  })
  it('returns null for a time that does not exist when clocks go forward', () => {
    expect(zonedToUtc('2026-03-29', '01:30', 'Europe/London')).toBeNull()
  })
})

describe('freeSlots', () => {
  const base = { now, from: new Date('2026-12-07T00:00:00Z'), to: new Date('2026-12-14T00:00:00Z'), durationMinutes: 60, windows, lessons: [], settings }

  it('offers every half hour a whole lesson fits inside the weekly window', () => {
    const slots = freeSlots(base).map((slot) => slot.toISOString())
    expect(slots).toEqual(['2026-12-08T13:00:00.000Z', '2026-12-08T13:30:00.000Z', '2026-12-08T14:00:00.000Z', '2026-12-08T14:30:00.000Z', '2026-12-08T15:00:00.000Z'])
  })
  it('removes times that clash with a lesson, including the gap', () => {
    const lessons = [{ startsAt: new Date('2026-12-08T14:00:00Z'), durationMinutes: 60 }]
    expect(freeSlots({ ...base, lessons }).map((slot) => slot.toISOString())).toEqual(['2026-12-08T13:00:00.000Z', '2026-12-08T15:00:00.000Z'])
    expect(freeSlots({ ...base, lessons, settings: { ...settings, bufferMinutes: 30 } })).toEqual([])
  })
  it('keeps to the minimum notice and the horizon', () => {
    expect(freeSlots({ ...base, now: new Date('2026-12-08T13:00:00Z'), settings: { ...settings, minNoticeMinutes: 360 } }).map((slot) => slot.toISOString())).toEqual(['2026-12-08T19:00:00.000Z'].slice(1))
    expect(freeSlots({ ...base, to: new Date('2027-03-01T00:00:00Z'), settings: { ...settings, horizonDays: 1 } })).toEqual([])
  })
  it('offers nothing without weekly hours', () => {
    expect(freeSlots({ ...base, windows: [] })).toEqual([])
  })
})
