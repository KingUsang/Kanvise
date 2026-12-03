import { describe, expect, it } from 'vitest'
import {
  applyMapping, guessColumn, guessMapping, importFileProblem, importTableProblem, IMPORT_TEMPLATE_CSV,
  mappingIsObvious, parseImportText, serializeSkippedRows,
} from './student-import'

describe('student import helpers', () => {
  it('reads the template it gives out', () => {
    const table = parseImportText(IMPORT_TEMPLATE_CSV)
    expect(table.headers).toEqual(['first name', 'last name', 'email', 'phone', 'timezone', 'recording consent'])
    const mapping = guessMapping(table.headers)
    expect(mapping).toEqual(['first_name', 'last_name', 'email', 'phone', 'timezone', 'recording_consent'])
    expect(mappingIsObvious(table.headers, mapping)).toBe(true)
    expect(applyMapping(table, mapping)[0]).toMatchObject({ first_name: 'Ada', email: 'ada@example.com', recording_consent: 'no' })
  })

  it('reads text pasted from a spreadsheet (tab separated)', () => {
    const table = parseImportText('Name\tSurname\tE-mail\nAda\tOkafor\tada@example.com')
    expect(table.headers).toEqual(['Name', 'Surname', 'E-mail'])
    expect(table.rows).toEqual([['Ada', 'Okafor', 'ada@example.com']])
  })

  it('guesses common headers and asks about the rest', () => {
    expect(guessColumn('Mobile')).toBe('phone')
    expect(guessColumn('Email address')).toBe('email')
    expect(guessColumn('Favourite colour')).toBe('skip')
    const headers = ['Student', 'Surname', 'Email']
    const mapping = guessMapping(headers)
    expect(mapping).toEqual(['skip', 'last_name', 'email'])
    expect(mappingIsObvious(headers, mapping)).toBe(false)
  })

  it('maps each field once', () => {
    expect(guessMapping(['Email', 'E-mail address'])).toEqual(['email', 'skip'])
  })

  it('checks the file and the table limits', () => {
    expect(importFileProblem({ name: 'list.xlsx', size: 10 })).toMatch(/not a CSV/)
    expect(importFileProblem({ name: 'list.csv', size: 3 * 1024 * 1024 })).toMatch(/over 2 MB/)
    expect(importFileProblem({ name: 'LIST.CSV', size: 100 })).toBeNull()
    expect(importTableProblem({ headers: ['a'], rows: [] })).toMatch(/no students/)
    expect(importTableProblem({ headers: ['a'], rows: Array.from({ length: 501 }, () => ['x']) })).toMatch(/up to 500/)
    expect(importTableProblem({ headers: ['a'], rows: [['x']] })).toBeNull()
  })

  it('writes skipped rows back with the reason and no spreadsheet formulas', () => {
    const rows = applyMapping({ headers: ['a', 'b'], rows: [['Ada', '=bad'], ['Bo', 'bo@example.com']] }, ['first_name', 'email'])
    const csv = serializeSkippedRows(rows, [{ row: 1, reason: "That email doesn't look right." }])
    expect(csv).toBe([
      '"Row","Reason","First name","Last name","Email","Phone","Timezone","Recording consent"',
      '"2","That email doesn\'t look right.","Ada","","\'=bad","","",""',
      '',
    ].join('\r\n'))
  })
})
