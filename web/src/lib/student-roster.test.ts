import { describe, expect, it, vi } from 'vitest'
import { clampRosterPage, downloadStudentRosterCsv, neutralizeSpreadsheetFormula, serializeStudentRosterCsv } from './student-roster'

const row = { first_name: 'Ada', last_name: 'Okafor', email: 'ada@example.com', phone: '', timezone: 'Africa/Lagos', recording_consent: 'no', courses: 'Algebra 1; Physics', status: 'invited' }

describe('student export', () => {
  it('clamps a removed final page to the new valid range', () => {
    expect(clampRosterPage(10, 9)).toBe(9)
    expect(clampRosterPage(1, 0)).toBe(1)
  })

  it('writes the template columns, then courses and status', () => {
    expect(serializeStudentRosterCsv([row])).toBe([
      '"First name","Last name","Email","Phone","Timezone","Recording consent","Courses","Status"',
      '"Ada","Okafor","ada@example.com","","Africa/Lagos","no","Algebra 1; Physics","Invited"',
      '',
    ].join('\r\n'))
  })

  it('quotes cells and neutralizes spreadsheet formulas', () => {
    expect(neutralizeSpreadsheetFormula('=HYPERLINK("https://evil.test")')).toBe("'=HYPERLINK(\"https://evil.test\")")
    expect(serializeStudentRosterCsv([{ ...row, first_name: 'Ada,', last_name: '"Okafor"', email: '=evil@example.test' }]))
      .toContain('"Ada,","""Okafor""","\'=evil@example.test"')
  })

  it('downloads through a Blob URL and revokes the URL', () => {
    const url = 'blob:test'
    vi.stubGlobal('URL', { createObjectURL: vi.fn(() => url), revokeObjectURL: vi.fn() })
    const click = vi.fn()
    const link = { href: '', download: '', click } as unknown as HTMLAnchorElement
    vi.spyOn(document, 'createElement').mockReturnValue(link)
    vi.spyOn(document.body, 'appendChild').mockImplementation((node) => node)
    vi.spyOn(document.body, 'removeChild').mockImplementation((node) => node)

    expect(downloadStudentRosterCsv([row])).toBe(true)
    expect(click).toHaveBeenCalledOnce()
    expect(link.download).toBe('students.csv')
    expect(URL.revokeObjectURL).toHaveBeenCalledWith(url)
    expect(downloadStudentRosterCsv([])).toBe(false)
  })
})
