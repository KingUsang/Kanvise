import type { AttendanceRow } from '@/lib/classroom-api'
import type { PeopleLine, RecordingItem, RecordingState } from '@/lib/recordings-api'
import { formatClock, formatDay, formatShortDay } from '@/lib/lessons-format'

/** "58 min", "1 h 5 min", "<1 min" (17 REC-01 Length). */
export function lengthText(seconds: number | null | undefined) {
  if (seconds === null || seconds === undefined) return '-'
  if (seconds < 60) return '<1 min'
  const minutes = Math.round(seconds / 60)
  if (minutes < 60) return `${minutes} min`
  const hours = Math.floor(minutes / 60)
  const rest = minutes % 60
  return rest ? `${hours} h ${rest} min` : `${hours} h`
}

/** "27 Nov 2026, 4:00 to 4:58 PM" in the viewer's zone. A lesson still running has no end. */
export function lessonWhenText(item: Pick<RecordingItem, 'scheduled_at' | 'started_at' | 'ended_at'>, zone: string) {
  const start = item.started_at ?? item.scheduled_at
  if (!item.ended_at) return `${formatDay(start, zone)}, ${formatClock(start, zone)}`
  const from = formatClock(start, zone)
  const to = formatClock(item.ended_at, zone)
  const sameHalf = from.slice(-2) === to.slice(-2)
  return `${formatDay(start, zone)}, ${sameHalf ? from.slice(0, -3) : from} to ${to}`
}

export function peopleLineText(line: PeopleLine) {
  if (line.kind === 'tutor_didnt_join') return "Tutor didn't join"
  if (line.kind === 'students_missed') return line.count === 1 ? '1 student missed' : `${line.count} students missed`
  return line.count === 0 ? 'No students' : line.count === 1 ? '1 joined' : `All ${line.count} joined`
}

export const peopleLineIsProblem = (line: PeopleLine) => line.kind !== 'all_joined'

export function namesText(names: string[]) {
  if (names.length <= 1) return names[0] ?? ''
  return `${names.slice(0, -1).join(', ')} and ${names[names.length - 1]}`
}

/** "Casey hasn't consented." / "Casey and Ada haven't consented." */
export function consentText(names: string[]) {
  return `${namesText(names)} ${names.length === 1 ? "hasn't" : "haven't"} consented.`
}

export function roleLine(row: Pick<AttendanceRow, 'role' | 'deleted'>) {
  if (row.deleted) return 'Deleted student'
  if (row.role === 'tutor') return 'Tutor'
  if (row.role === 'admin_lead') return 'Admin, leads the room'
  if (row.role === 'admin_watch') return 'Admin watching'
  return 'Student'
}

export type StatusTone = 'neutral' | 'amber' | 'red'

export function attendanceChip(row: Pick<AttendanceRow, 'status' | 'late' | 'left_early'>): { label: string; tone: StatusTone } {
  switch (row.status) {
    case 'missed': return { label: "Didn't join", tone: 'red' }
    case 'tutor_didnt_join': return { label: "Tutor didn't join", tone: 'red' }
    case 'in_progress': return { label: 'Not here yet', tone: 'neutral' }
    case 'late': return { label: 'Late', tone: 'amber' }
    case 'left_early': return { label: 'Left early', tone: 'amber' }
    default: return { label: row.late ? 'Late' : row.left_early ? 'Left early' : 'Attended', tone: row.late || row.left_early ? 'amber' : 'neutral' }
  }
}

/** "4:02 PM", or "-" when the person never joined. */
export const clockOrDash = (instant: string | null, zone: string) => (instant ? formatClock(instant, zone) : '-')

export function timeInSessionText(row: Pick<AttendanceRow, 'seconds_connected' | 'first_joined_at'>) {
  return row.first_joined_at ? lengthText(row.seconds_connected) : '-'
}

/** "Kept until 25 Feb (90 days)." */
export function keptUntilText(deleteAfter: string | null, keepDays: number, zone: string) {
  if (!deleteAfter) return `Kept for ${keepDays} days.`
  return `Kept until ${formatShortDay(deleteAfter, zone).split(' ').slice(1).join(' ')} (${keepDays} days).`
}

export function deletedText(state: Extract<RecordingState, { kind: 'deleted' }>, zone: string) {
  const when = state.deleted_at ? formatShortDay(state.deleted_at, zone).split(' ').slice(1).join(' ') : null
  if (state.reason === 'retention') return when ? `Deleted on ${when} after the keep period.` : 'Deleted after the keep period.'
  if (state.reason === 'student_erased') return when ? `Deleted on ${when} with the student's data.` : "Deleted with the student's data."
  if (state.deleted_by_name) return when ? `Deleted by ${state.deleted_by_name} on ${when}.` : `Deleted by ${state.deleted_by_name}.`
  return when ? `Deleted on ${when}.` : 'Deleted.'
}

/** The line under the attendance table when the recording is not a plain Ready (17 REC-02). */
export function recordingNote(state: RecordingState, canChange: boolean): string | null {
  switch (state.kind) {
    case 'not_recorded_consent': return `Not recorded: ${consentText(state.missing_names)}`
    case 'not_recorded_off': return canChange ? 'Not recorded: recording is off for your account.' : 'Not recorded.'
    case 'failed': return "The recording didn't save."
    default: return null
  }
}

/** "3 Nov" from a YYYY-MM-DD filter value. */
export function dayLabel(ymd: string) {
  const [year, month, day] = ymd.split('-').map(Number)
  if (!year || !month || !day) return ymd
  return new Intl.DateTimeFormat('en-GB', { day: 'numeric', month: 'short', timeZone: 'UTC' }).format(new Date(Date.UTC(year, month - 1, day)))
}

/** "Algebra 1 · 27 Nov, 4:00 PM" under the player title (17 REC-04). */
export function playerSubtitle(item: Pick<RecordingItem, 'course_name' | 'scheduled_at' | 'started_at'>, zone: string) {
  const start = item.started_at ?? item.scheduled_at
  const day = formatShortDay(start, zone).split(' ').slice(1).join(' ')
  return `${item.course_name ? `${item.course_name} · ` : ''}${day}, ${formatClock(start, zone)}`
}
