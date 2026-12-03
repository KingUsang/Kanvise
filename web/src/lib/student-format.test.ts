import { describe, expect, it } from 'vitest'
import { courseSummary, daysAgo, dialCodeFor, formatNextLesson, localTimeIn, studentName, studentStatusLabel } from './student-format'

describe('student formatting', () => {
  it('names students and statuses', () => {
    expect(studentName({ first_name: 'Casey', last_name: '' })).toBe('Casey')
    expect(studentName({ first_name: '', last_name: '' })).toBe('Student')
    expect(['joined', 'invited', 'no_email'].map((status) => studentStatusLabel(status as 'joined'))).toEqual(['Joined', 'Invited', 'No email'])
  })

  it('says how long ago an invitation went out', () => {
    const now = new Date('2026-11-28T12:00:00Z')
    expect(daysAgo('2026-11-25T11:00:00Z', now)).toBe('3 days ago')
    expect(daysAgo('2026-11-27T11:00:00Z', now)).toBe('yesterday')
    expect(daysAgo('2026-11-28T08:00:00Z', now)).toBe('today')
    expect(daysAgo(null, now)).toBeNull()
  })

  it('formats the next lesson as a weekday and time, or None scheduled', () => {
    expect(formatNextLesson('2026-11-30T09:00:00Z', 'UTC')).toBe('Mon 9:00 AM')
    expect(formatNextLesson(null)).toBe('None scheduled')
  })

  it('shows the local time of the student', () => {
    expect(localTimeIn('Africa/Lagos', new Date('2026-11-28T14:12:00Z'))).toBe('Lagos · 3:12 PM')
    expect(localTimeIn(null)).toBeNull()
    expect(localTimeIn('Not/AZone')).toBeNull()
  })

  it('shows up to two courses and counts the rest', () => {
    const courses = [{ id: 'a', name: 'A' }, { id: 'b', name: 'B' }, { id: 'c', name: 'C' }]
    expect(courseSummary(courses)).toEqual({ shown: courses.slice(0, 2), more: 1 })
  })

  it('pre-fills a country code from the timezone, or a bare plus', () => {
    expect(dialCodeFor('Africa/Lagos')).toBe('+234')
    expect(dialCodeFor('Europe/London')).toBe('+44')
    expect(dialCodeFor('Pacific/Nowhere')).toBe('+')
    expect(dialCodeFor(null)).toBe('+')
  })
})
