import { missingConsentLine } from './attendance-rules'

/*
 * What a person sees before the room (07 CR-01 pre-entry, CR-02 waiting, CR-08 ended), worked out from the lesson row.
 * PlugNMeet runs all the time, so there is no waking state. The route adds `unavailable` when the server is not reachable.
 */

export const NOT_STARTED_ALERT_MINUTES = 10
export const RESTART_WINDOW_MINUTES = 60

export type ClassroomLessonRow = {
  status: string
  scheduled_at: string
  duration_minutes: number
  lesson_started_at: string | null
  ended_at: string | null
  ended_automatically_at: string | null
  restart_until: string | null
  recording_decision: string | null
  recording_missing_student_ids: string[] | null
}

export type RecordingLine = {
  decision: 'recorded' | 'consent_missing' | 'recording_off'
  missing_names: string[]
  /** CR-01 wording. Null when recording is off for the account (no line). */
  message: string | null
}

export function recordingLine(decision: string | null, missingNames: string[]): RecordingLine {
  if (decision === 'recording_off') return { decision, missing_names: [], message: null }
  if (decision === 'consent_missing') {
    const named = missingConsentLine(missingNames)
    return { decision, missing_names: missingNames, message: named ? `This lesson won't be recorded: ${named}` : "This lesson won't be recorded." }
  }
  return { decision: 'recorded', missing_names: [], message: 'This lesson will be recorded.' }
}

const ENDED = new Set(['completed', 'interrupted'])
const RUNNING = new Set(['starting', 'ready', 'live', 'ending'])

export type StaffClassroomState =
  | { state: 'cancelled' }
  | { state: 'ended' }
  | { state: 'ended_automatically'; ended_at: string | null; restart_until: string }
  | { state: 'running' }
  | { state: 'ready'; students_can_join_from: string | null }

/**
 * Tutor and admin pre-entry. They can always go in. A lesson whose room is open and that has started goes straight in
 * (rejoin). An automatic end is restartable for 60 minutes (CR-06); a lesson the tutor ended is not.
 */
export function staffClassroomState(lesson: ClassroomLessonRow, opensMinutes: number, now: Date): StaffClassroomState {
  if (lesson.status === 'cancelled') return { state: 'cancelled' }
  if (ENDED.has(lesson.status)) {
    if (lesson.ended_automatically_at && lesson.restart_until && now.getTime() <= Date.parse(lesson.restart_until)) {
      return { state: 'ended_automatically', ended_at: lesson.ended_at, restart_until: lesson.restart_until }
    }
    return { state: 'ended' }
  }
  if (lesson.status === 'ending') return { state: 'ended' }
  if (RUNNING.has(lesson.status) && lesson.lesson_started_at) return { state: 'running' }
  const opens = Date.parse(lesson.scheduled_at) - opensMinutes * 60_000
  return { state: 'ready', students_can_join_from: now.getTime() < opens ? new Date(opens).toISOString() : null }
}

export type StudentClassroomState =
  | { state: 'cancelled' }
  | { state: 'ended' }
  | { state: 'go_in' }
  | { state: 'opens_later'; starts_at: string; opens_at: string }
  | { state: 'waiting'; running_late: boolean }

/**
 * Student side. Once the tutor has started, the student goes straight in. Before the classroom opens they see when it
 * does. After that they wait (CR-02); 10 minutes after the start time the card says the tutor is running late.
 */
export function studentClassroomState(lesson: ClassroomLessonRow, opensMinutes: number, now: Date): StudentClassroomState {
  if (lesson.status === 'cancelled') return { state: 'cancelled' }
  if (ENDED.has(lesson.status) || lesson.status === 'ending') return { state: 'ended' }
  if (lesson.lesson_started_at && RUNNING.has(lesson.status)) return { state: 'go_in' }
  // Restarted: started stays set while the room is being opened again, so students are let back in as soon as it is.
  if (lesson.lesson_started_at && lesson.status === 'scheduled') return { state: 'waiting', running_late: false }
  const start = Date.parse(lesson.scheduled_at)
  const opens = start - opensMinutes * 60_000
  if (now.getTime() < opens) return { state: 'opens_later', starts_at: lesson.scheduled_at, opens_at: new Date(opens).toISOString() }
  return { state: 'waiting', running_late: now.getTime() >= start + NOT_STARTED_ALERT_MINUTES * 60_000 }
}

/** Students who have been seen on the waiting screen this recently count as waiting now. */
export const WAITING_FRESH_MS = 30_000

export function isWaitingNow(lastSeenAt: string | null, now: Date) {
  return Boolean(lastSeenAt) && now.getTime() - Date.parse(lastSeenAt as string) <= WAITING_FRESH_MS
}
