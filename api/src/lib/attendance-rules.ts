/*
 * Attendance rules (17 "Attendance rules"). Statuses are worked out when attendance is read, from the sessions
 * PlugNMeet reported (attendance_records for students, lesson_presence for the tutor and admins) and the lesson's
 * students, so a deleted student, a student added after the lesson, or a restart never leaves a stale status.
 *
 * One lesson has one row per person, even when the room ran twice (07 CR-06). A link opened on a second device and the
 * tutor's added device are one person in the sessions, never extra people (17).
 */

export const LATE_AFTER_MINUTES = 10
export const LEFT_EARLY_BEFORE_END_MINUTES = 10

export type AttendanceStatus = 'attended' | 'late' | 'left_early' | 'missed' | 'tutor_didnt_join' | 'in_progress'
export type AttendanceRole = 'tutor' | 'admin_lead' | 'admin_watch' | 'student'

export type Session = { joined_at: string; left_at: string | null }

export type AttendanceLesson = {
  /** When the tutor or a leading admin pressed Start lesson. Falls back to the provider's first join. */
  started_at: string | null
  /** The last end, after any restart. Null while the lesson runs. */
  ended_at: string | null
  now: Date
}

export type AttendanceStudent = {
  id: string
  name: string
  added_at: string | null
  removed_at: string | null
}

export type AttendanceInput = {
  lesson: AttendanceLesson
  tutor: { id: string; name: string } | null
  tutorSessions: Session[]
  /** Admins who were in the room, with the role they chose. */
  admins: Array<{ id: string; name: string; role: 'admin_lead' | 'admin_watch'; sessions: Session[] }>
  students: AttendanceStudent[]
  /** Student sessions by student id. Rows of an erased student (student_anonymised_at set) come in `erased`. */
  studentSessions: Map<string, Session[]>
  erased?: Session[][]
}

export type AttendanceRow = {
  person_id: string | null
  name: string | null
  role: AttendanceRole
  deleted: boolean
  status: AttendanceStatus
  late: boolean
  left_early: boolean
  first_joined_at: string | null
  last_left_at: string | null
  seconds_connected: number
  rejoin_count: number
}

const minutes = (value: number) => value * 60_000

function totals(sessions: Session[], lesson: AttendanceLesson) {
  const ordered = [...sessions].sort((a, b) => Date.parse(a.joined_at) - Date.parse(b.joined_at))
  if (!ordered.length) return null
  const closeAt = lesson.ended_at ? Date.parse(lesson.ended_at) : lesson.now.getTime()
  let seconds = 0
  for (const session of ordered) {
    const end = session.left_at ? Date.parse(session.left_at) : closeAt
    seconds += Math.max(0, Math.round((end - Date.parse(session.joined_at)) / 1000))
  }
  const open = ordered.some((session) => !session.left_at)
  const lastLeft = open ? null : ordered.reduce((latest, session) => Math.max(latest, Date.parse(session.left_at as string)), 0)
  return {
    first: ordered[0].joined_at,
    last: lastLeft === null ? null : new Date(lastLeft).toISOString(),
    seconds,
    rejoins: ordered.length - 1,
    open,
  }
}

/** Late and Left early for a person who joined. Both can apply; the chip shows the first (17). */
function timing(sessions: Session[], lesson: AttendanceLesson) {
  const summary = totals(sessions, lesson)
  if (!summary) return null
  const start = lesson.started_at ? Date.parse(lesson.started_at) : null
  const late = start !== null && Date.parse(summary.first) - start > minutes(LATE_AFTER_MINUTES)
  const leftEarly = Boolean(lesson.ended_at) && !summary.open && summary.last !== null
    && Date.parse(lesson.ended_at as string) - Date.parse(summary.last) > minutes(LEFT_EARLY_BEFORE_END_MINUTES)
  return { ...summary, late, leftEarly }
}

function joinedRow(
  base: Pick<AttendanceRow, 'person_id' | 'name' | 'role' | 'deleted'>,
  timed: NonNullable<ReturnType<typeof timing>>,
): AttendanceRow {
  return {
    ...base,
    status: timed.late ? 'late' : timed.leftEarly ? 'left_early' : 'attended',
    late: timed.late,
    left_early: timed.leftEarly,
    first_joined_at: timed.first,
    last_left_at: timed.last,
    seconds_connected: timed.seconds,
    rejoin_count: timed.rejoins,
  }
}

const emptyRow = (base: Pick<AttendanceRow, 'person_id' | 'name' | 'role' | 'deleted'>, status: AttendanceStatus): AttendanceRow => ({
  ...base, status, late: false, left_early: false, first_joined_at: null, last_left_at: null, seconds_connected: 0, rejoin_count: 0,
})

/**
 * Order: tutor first, then admins, then students A to Z (17 REC-02). Erased students come last as "Deleted student".
 * A student added after the lesson ended has no attendance; a student removed from the lesson is left out unless they
 * were in it.
 */
export function buildAttendance(input: AttendanceInput): AttendanceRow[] {
  const { lesson } = input
  const ended = Boolean(lesson.ended_at)
  const started = Boolean(lesson.started_at) || ended
  const rows: AttendanceRow[] = []

  if (input.tutor) {
    const base = { person_id: input.tutor.id, name: input.tutor.name, role: 'tutor' as const, deleted: false }
    const timed = timing(input.tutorSessions, lesson)
    if (timed) rows.push(joinedRow(base, timed))
    else if (started) rows.push(emptyRow(base, 'tutor_didnt_join'))
  }

  for (const admin of [...input.admins].sort((a, b) => a.name.localeCompare(b.name))) {
    const timed = timing(admin.sessions, lesson)
    if (!timed) continue
    // An admin never counts as the tutor attending, and is never late or early: only Attended.
    rows.push({ ...joinedRow({ person_id: admin.id, name: admin.name, role: admin.role, deleted: false }, timed), status: 'attended', late: false, left_early: false })
  }

  const students = [...input.students].sort((a, b) => a.name.localeCompare(b.name))
  for (const student of students) {
    const sessions = input.studentSessions.get(student.id) || []
    const timed = timing(sessions, lesson)
    const base = { person_id: student.id, name: student.name, role: 'student' as const, deleted: false }
    if (timed) { rows.push(joinedRow(base, timed)); continue }
    // Nobody to count: removed from the lesson, or added once it was over.
    if (student.removed_at) continue
    if (ended && student.added_at && Date.parse(student.added_at) > Date.parse(lesson.ended_at as string)) continue
    rows.push(emptyRow(base, ended ? 'missed' : 'in_progress'))
  }

  // A student who was in the lesson and has since been removed keeps their row (they have sessions); anyone with
  // sessions who is not in `students` at all is an erased student.
  for (const sessions of input.erased || []) {
    const timed = timing(sessions, lesson)
    if (timed) rows.push(joinedRow({ person_id: null, name: null, role: 'student', deleted: true }, timed))
  }
  return rows
}

export type PeopleLine =
  | { kind: 'all_joined'; count: number }
  | { kind: 'students_missed'; count: number }
  | { kind: 'tutor_didnt_join' }

/** The one line under the tutor on the Recordings list (17 REC-01). */
export function peopleLine(rows: AttendanceRow[]): PeopleLine {
  if (rows.some((row) => row.role === 'tutor' && row.status === 'tutor_didnt_join')) return { kind: 'tutor_didnt_join' }
  const students = rows.filter((row) => row.role === 'student')
  const missed = students.filter((row) => row.status === 'missed').length
  if (missed > 0) return { kind: 'students_missed', count: missed }
  return { kind: 'all_joined', count: students.length }
}

/** "Not recorded: Casey hasn't consented." (17 REC-02, 07 CR-01). */
export function missingConsentLine(names: string[]): string | null {
  if (!names.length) return null
  if (names.length === 1) return `${names[0]} hasn't consented.`
  const head = names.slice(0, -1).join(', ')
  return `${head} and ${names[names.length - 1]} haven't consented.`
}
