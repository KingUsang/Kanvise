export type StudentExportRow = {
  first_name: string
  last_name: string
  email: string
  phone: string
  timezone: string
  recording_consent: string
  courses: string
  status: string
}

/** The import template columns (STU-04), then courses and status (STU-10). */
const EXPORT_HEADERS = ['First name', 'Last name', 'Email', 'Phone', 'Timezone', 'Recording consent', 'Courses', 'Status']

export function clampRosterPage(currentPage: number, totalPages: number) {
  return Math.min(Math.max(currentPage, 1), Math.max(totalPages, 1))
}

export function neutralizeSpreadsheetFormula(value: string) {
  return /^[=+\-@]/.test(value) ? `'${value}` : value
}

function csvCell(value: string | number) {
  const safeValue = neutralizeSpreadsheetFormula(String(value))
  return `"${safeValue.replace(/"/g, '""')}"`
}

const STATUS_LABELS: Record<string, string> = { joined: 'Joined', invited: 'Invited', no_email: 'No email' }

export function serializeStudentRosterCsv(students: StudentExportRow[]) {
  const rows = students.map((student) => [
    student.first_name, student.last_name, student.email, student.phone, student.timezone,
    student.recording_consent, student.courses, STATUS_LABELS[student.status] || student.status,
  ])
  return [EXPORT_HEADERS, ...rows].map((row) => row.map(csvCell).join(',')).join('\r\n') + '\r\n'
}

/** Saves the CSV through a Blob URL. Returns false when there is nothing to save. */
export function downloadCsv(content: string, filename: string) {
  const url = URL.createObjectURL(new Blob([content], { type: 'text/csv;charset=utf-8' }))
  const link = document.createElement('a')
  link.href = url
  link.download = filename
  document.body.appendChild(link)
  link.click()
  document.body.removeChild(link)
  URL.revokeObjectURL(url)
}

export function downloadStudentRosterCsv(students: StudentExportRow[]) {
  if (!students.length) return false
  downloadCsv(serializeStudentRosterCsv(students), 'students.csv')
  return true
}
