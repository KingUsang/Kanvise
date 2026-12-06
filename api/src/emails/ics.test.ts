import { describe, expect, it } from 'vitest'
import { buildIcs, icsText } from './ics'

const base = { uid: 'lesson-1', startsAt: new Date('2026-12-09T16:00:00Z'), durationMinutes: 60, title: 'Algebra, trial; lesson', description: 'Join here', url: 'https://kanvise.com/join/x', organizerName: 'Ada Tutor', organizerEmail: 'info@kanvise.com', attendeeEmail: 'payer@example.com' }

describe('calendar invite', () => {
  it('writes the lesson with times in UTC, escaped text and CRLF lines', () => {
    const ics = buildIcs(base)
    expect(ics.content).toContain('DTSTART:20261209T160000Z')
    expect(ics.content).toContain('DTEND:20261209T170000Z')
    expect(ics.content).toContain('SUMMARY:Algebra\\, trial\; lesson')
    expect(ics.content).toContain('METHOD:REQUEST')
    expect(ics.content.split('\r\n').every((line) => Buffer.byteLength(line) <= 75)).toBe(true)
    expect(ics.contentType).toContain('method=REQUEST')
  })
  it('cancels the same entry by UID with a higher sequence', () => {
    const ics = buildIcs({ ...base, cancel: true, sequence: 1 })
    expect(ics.content).toContain('UID:lesson-1@kanvise.com')
    expect(ics.content).toContain('METHOD:CANCEL')
    expect(ics.content).toContain('STATUS:CANCELLED')
    expect(ics.content).toContain('SEQUENCE:1')
  })
  it('escapes backslashes and new lines', () => {
    expect(icsText('a\\b\nc')).toBe('a\\\\b\\nc')
  })
})
