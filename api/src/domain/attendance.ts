export interface AttendanceEvent {
  id?: string
  student_id: string
  live_class_id: string
  joined_at?: string
  duration_seconds?: number | null
  // Set when the student's data was deleted from this account (06 STU-11).
  student_anonymised_at?: string | null
}

export const DELETED_STUDENT_NAME = 'Deleted student'

export function isAnonymisedAttendance(event: Pick<AttendanceEvent, 'student_anonymised_at'>) {
  return Boolean(event.student_anonymised_at)
}

export function attendancePairKey(event: Pick<AttendanceEvent, 'student_id' | 'live_class_id'>) {
  return `${event.live_class_id}:${event.student_id}`
}

export function uniqueAttendancePairCount(events: AttendanceEvent[]) {
  return new Set(events.map(attendancePairKey)).size
}

export function summariseStudentEvents(events: AttendanceEvent[]) {
  const eventsWithArrival = events.filter(
    (event): event is AttendanceEvent & { joined_at: string } => Boolean(event.joined_at),
  )
  if (eventsWithArrival.length === 0) return null

  const earliest = eventsWithArrival.reduce((currentEarliest, event) => {
    return new Date(event.joined_at).getTime() < new Date(currentEarliest.joined_at).getTime()
      ? event
      : currentEarliest
  })

  return {
    earliest,
    totalDurationSeconds: eventsWithArrival.reduce(
      (total, event) => total + (event.duration_seconds || 0),
      0,
    ),
  }
}

/** The columns of a student's stay in lesson_presence, the one attendance record. Read with `.eq('role', 'student')`. */
export const STUDENT_STAY_COLUMNS = 'id, person_id, lesson_id, joined_at, left_at, duration_seconds, source, anonymised_at'

type StudentStayRow = {
  id: string; person_id: string; lesson_id: string; joined_at: string; left_at: string | null
  duration_seconds: number | null; source?: string; anonymised_at: string | null
}

/** A student's stays in lesson_presence, in the shape attendance reports use (student_id, live_class_id). */
export function studentStays(rows: StudentStayRow[] | null | undefined) {
  return (rows || []).map((row) => ({
    id: row.id,
    student_id: row.person_id,
    live_class_id: row.lesson_id,
    joined_at: row.joined_at,
    left_at: row.left_at,
    duration_seconds: row.duration_seconds,
    source: row.source ?? 'livekit',
    student_anonymised_at: row.anonymised_at,
  }))
}
