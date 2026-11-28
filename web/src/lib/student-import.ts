import Papa from 'papaparse'

/** Limits from 06 STU-04 step 1. */
export const IMPORT_MAX_BYTES = 2 * 1024 * 1024
export const IMPORT_MAX_ROWS = 500

export type ImportField = 'first_name' | 'last_name' | 'email' | 'phone' | 'timezone' | 'recording_consent'
export type ImportColumn = ImportField | 'skip'

/** Dropdown options of the Match columns step, in the spec's order. */
export const IMPORT_COLUMN_OPTIONS: Array<{ value: ImportColumn; label: string }> = [
  { value: 'first_name', label: 'First name' },
  { value: 'last_name', label: 'Last name' },
  { value: 'email', label: 'Email' },
  { value: 'phone', label: 'Phone' },
  { value: 'timezone', label: 'Timezone' },
  { value: 'recording_consent', label: 'Recording consent' },
  { value: 'skip', label: "Don't import" },
]

export const IMPORT_TEMPLATE_CSV = [
  'first name,last name,email,phone,timezone,recording consent',
  'Ada,Okafor,ada@example.com,+2348012345678,Africa/Lagos,no',
  '',
].join('\r\n')

const GUESSES: Record<string, ImportField> = {
  firstname: 'first_name', first: 'first_name', givenname: 'first_name', forename: 'first_name',
  lastname: 'last_name', last: 'last_name', surname: 'last_name', familyname: 'last_name',
  email: 'email', emailaddress: 'email', mail: 'email',
  phone: 'phone', phonenumber: 'phone', mobile: 'phone', telephone: 'phone', whatsapp: 'phone', tel: 'phone',
  timezone: 'timezone', tz: 'timezone',
  recordingconsent: 'recording_consent', consent: 'recording_consent', recording: 'recording_consent',
}

/** Kanvise guesses the column from its header (step 2). */
export function guessColumn(header: string): ImportColumn {
  return GUESSES[header.toLowerCase().replace(/[^a-z]/g, '')] ?? 'skip'
}

export type ImportTable = { headers: string[]; rows: string[][] }

/** Parses a CSV file's text or text pasted from Google Sheets or Excel (tab separated). */
export function parseImportText(text: string): ImportTable {
  const parsed = Papa.parse<string[]>(text.replace(/^\uFEFF/, ''), { skipEmptyLines: 'greedy' })
  const [headers = [], ...rows] = parsed.data
  return { headers: headers.map((header) => String(header ?? '').trim()), rows: rows.map((row) => row.map((cell) => String(cell ?? '').trim())) }
}

/** A problem with the file itself, in plain words, or null when it can be read. */
export function importFileProblem(file: { name: string; size: number }) {
  if (!/\.csv$/i.test(file.name)) return 'That is not a CSV file. Save your sheet as CSV and try again.'
  if (file.size > IMPORT_MAX_BYTES) return 'That file is over 2 MB. Split it into smaller files.'
  return null
}

export function importTableProblem(table: ImportTable) {
  if (table.headers.length === 0 || table.rows.length === 0) return 'We found no students in that. The first row should be the column names.'
  if (table.rows.length > IMPORT_MAX_ROWS) return `That has ${table.rows.length} rows. You can import up to ${IMPORT_MAX_ROWS} at a time.`
  return null
}

export function guessMapping(headers: string[]): ImportColumn[] {
  const taken = new Set<ImportColumn>()
  return headers.map((header) => {
    const guess = guessColumn(header)
    if (guess === 'skip' || taken.has(guess)) return 'skip'
    taken.add(guess)
    return guess
  })
}

/** The columns need no matching when every header was understood once and an email or a name is there (step 2 is skipped). */
export function mappingIsObvious(headers: string[], mapping: ImportColumn[]) {
  const hasStudentData = mapping.some((column) => column === 'email' || column === 'first_name' || column === 'last_name')
  return hasStudentData && headers.every((_, index) => mapping[index] !== 'skip')
}

export type ImportRow = Record<ImportField, string>

export function applyMapping(table: ImportTable, mapping: ImportColumn[]): ImportRow[] {
  return table.rows.map((cells) => {
    const row: ImportRow = { first_name: '', last_name: '', email: '', phone: '', timezone: '', recording_consent: '' }
    mapping.forEach((column, index) => {
      if (column !== 'skip') row[column] = cells[index] ?? ''
    })
    return row
  })
}

/** Rows that the server has to skip are written back for the person to fix and import again. */
export function serializeSkippedRows(rows: ImportRow[], skipped: Array<{ row: number; reason: string }>) {
  const headers = ['Row', 'Reason', 'First name', 'Last name', 'Email', 'Phone', 'Timezone', 'Recording consent']
  const lines = skipped.flatMap(({ row, reason }) => {
    const found = rows[row - 1]
    return found ? [[String(row + 1), reason, found.first_name, found.last_name, found.email, found.phone, found.timezone, found.recording_consent]] : []
  })
  const cell = (value: string) => `"${(/^[=+\-@]/.test(value) ? `'${value}` : value).replace(/"/g, '""')}"`
  return [headers, ...lines].map((line) => line.map(cell).join(',')).join('\r\n') + '\r\n'
}
