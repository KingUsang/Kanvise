import { supabase } from './supabase'
import { loadClassroomOpensMinutes } from './account-settings'
import { recordingLine, studentClassroomState, staffClassroomState, isWaitingNow, type ClassroomLessonRow } from './classroom-state'
import { buildAttendance, missingConsentLine, peopleLine, type Session } from './attendance-rules'

/*
 * What the classroom routes read and write around a lesson (07, 17). Commands are database functions (start_lesson,
 * end_lesson, restart_lesson, close_lesson_without_summary, decide_lesson_recording); this file only maps their plain
 * error codes and reads the pieces a screen needs.
 */

const db = supabase as any

export const CLASSROOM_FAILURES: Record<string, { status: number; error: string }> = {
  NOT_ALLOWED: { status: 403, error: 'You cannot do that with this lesson.' },
  LESSON_NOT_FOUND: { status: 404, error: 'Lesson not found' },
  LESSON_NOT_STARTABLE: { status: 409, error: 'Open the classroom first, then start the lesson.' },
  LESSON_NOT_RUNNING: { status: 409, error: 'This lesson is not running.' },
  RESTART_EXPIRED: { status: 409, error: 'It is too late to restart this lesson.' },
  RESTART_NOT_AVAILABLE: { status: 409, error: 'This lesson cannot be restarted.' },
  LINK_PERSON_NOT_ON_LESSON: { status: 400, error: 'That person is not on this lesson.' },
  INVALID_REASON: { status: 400, error: 'Choose a reason from the list.' },
  NOT_COMPLETE: { status: 409, error: 'There is nothing to undo.' },
  UNDO_EXPIRED: { status: 409, error: 'It is too late to undo this.' },
  SLOT_TAKEN: { status: 409, error: 'That time is already taken by another lesson of this tutor. Choose a different time.' },
}

/** The admin's choice for this lesson (CR-09): Watch never starts or ends it and never counts as the tutor. */
export async function adminModeFor(lessonId: string, personId: string): Promise<'lead' | 'watch' | null> {
  const { data, error } = await db.from('lesson_join_links').select('role').eq('lesson_id', lessonId).eq('person_id', personId)
    .in('role', ['admin_lead', 'admin_watch']).is('revoked_at', null).order('created_at', { ascending: false }).limit(1).maybeSingle()
  if (error) throw error
  if (!data) return null
  return data.role === 'admin_watch' ? 'watch' : 'lead'
}

export function classroomFailure(c: any, error: unknown) {
  const known = CLASSROOM_FAILURES[String((error as any)?.message || '')]
  if (!known) return null
  return c.json({ error: known.error, code: String((error as any).message) }, known.status)
}

export const CLASSROOM_LESSON_COLUMNS =
  'id, school_id, course_id, tutor_id, title, scheduled_at, duration_minutes, status, timezone, started_at, ended_at, access_mode, lesson_started_at, ended_automatically_at, restart_until, recording_decision, recording_missing_student_ids, students_managed, provider_room_id, provider_generation'

export type ClassroomLesson = ClassroomLessonRow & {
  id: string
  school_id: string
  course_id: string | null
  tutor_id: string
  title: string
  timezone: string | null
  started_at: string | null
  students_managed: boolean
  provider_room_id?: string | null
  provider_generation?: number | null
}

export async function loadClassroomLesson(schoolId: string, lessonId: string): Promise<ClassroomLesson | null> {
  const { data, error } = await db.from('live_classes').select(CLASSROOM_LESSON_COLUMNS).eq('school_id', schoolId).eq('id', lessonId).maybeSingle()
  if (error) throw error
  return (data as ClassroomLesson | null) ?? null
}

export async function loadLessonStudentIds(lesson: Pick<ClassroomLesson, 'id' | 'school_id' | 'course_id' | 'students_managed'>): Promise<string[]> {
  let candidateIds: string[]
  if (lesson.students_managed) {
    const { data, error } = await db.from('lesson_students').select('student_id').eq('lesson_id', lesson.id).is('removed_at', null)
    if (error) throw error
    candidateIds = (data || []).map((row: { student_id: string }) => row.student_id)
  } else {
    if (!lesson.course_id) return []
    const { data, error } = await db.from('enrolments').select('student_id').eq('school_id', lesson.school_id).eq('course_id', lesson.course_id)
    if (error) throw error
    candidateIds = [...new Set((data || []).map((row: { student_id: string }) => row.student_id as string))] as string[]
  }
  if (!candidateIds.length) return []
  const { data: memberships, error: membershipError } = await db.from('account_memberships')
    .select('person_id').eq('school_id', lesson.school_id).eq('role', 'learner').eq('status', 'active').in('person_id', candidateIds)
  if (membershipError) throw membershipError
  const active = new Set((memberships || []).map((row: { person_id: string }) => row.person_id))
  return candidateIds.filter((id) => active.has(id))
}

export async function firstNames(ids: string[]): Promise<Map<string, string>> {
  const out = new Map<string, string>()
  if (ids.length === 0) return out
  const { data, error } = await db.from('user_profiles').select('id, first_name, last_name').in('id', ids)
  if (error) throw error
  for (const row of data || []) out.set(row.id, row.first_name || row.last_name || 'Student')
  return out
}

/** Works out and keeps the recording decision (consent rule), and the line the pre-entry screen shows. */
/** Admins in the room now, so students see who is leading or watching (07 CR-04). There are no hidden people in a lesson. */
export async function adminsInRoom(lessonId: string): Promise<Array<{ name: string; mode: 'lead' | 'watch' }>> {
  const { data, error } = await db.from('lesson_presence').select('person_id, role').eq('lesson_id', lessonId).is('left_at', null).in('role', ['admin_lead', 'admin_watch'])
  if (error) throw error
  const rows = (data || []) as Array<{ person_id: string; role: 'admin_lead' | 'admin_watch' }>
  const names = await firstNames([...new Set(rows.map((row) => row.person_id))])
  const seen = new Set<string>()
  return rows.filter((row) => !seen.has(row.person_id) && seen.add(row.person_id)).map((row) => ({ name: names.get(row.person_id) || 'An admin', mode: row.role === 'admin_watch' ? 'watch' as const : 'lead' as const }))
}

export async function decideRecording(schoolId: string, lessonId: string) {
  const { data, error } = await db.rpc('decide_lesson_recording', { p_school_id: schoolId, p_lesson_id: lessonId })
  if (error) throw error
  const result = data as { decision: string; missing_student_ids: string[] }
  const names = await firstNames(result.missing_student_ids || [])
  const missing = (result.missing_student_ids || []).map((id) => names.get(id) || 'A student')
  return { recordingAllowed: result.decision === 'recorded', ...recordingLine(result.decision, missing) }
}

/**
 * The consent rule as it stands now, without writing it to the lesson. Used once a room exists: the stored decision then
 * describes what the room was opened with, and this says whether consent has changed since.
 */
export async function currentRecordingAllowed(schoolId: string, lessonId: string) {
  const { data, error } = await db.rpc('lesson_recording_decision', { p_school_id: schoolId, p_lesson_id: lessonId })
  if (error) throw error
  return (data as { decision: string }).decision === 'recorded'
}

/** Students on the waiting screen right now (07 CR-02). */
export async function loadWaitingStudents(lessonId: string, now = new Date()) {
  const { data, error } = await db.from('lesson_waiting').select('student_id, first_seen_at, last_seen_at').eq('lesson_id', lessonId)
  if (error) throw error
  const fresh = (data || []).filter((row: { last_seen_at: string }) => isWaitingNow(row.last_seen_at, now)) as Array<{ student_id: string; first_seen_at: string }>
  const names = await firstNames(fresh.map((row) => row.student_id))
  return fresh.map((row) => ({ student_id: row.student_id, name: names.get(row.student_id) || 'A student', since: row.first_seen_at }))
}

export async function staffState(lesson: ClassroomLesson, now = new Date()) {
  const opens = await loadClassroomOpensMinutes(lesson.school_id)
  const waiting = await loadWaitingStudents(lesson.id, now)
  const recording = await currentRecordingLine(lesson)
  return { ...staffClassroomState(lesson, opens, now), recording, waiting }
}

export async function studentState(lesson: ClassroomLesson, now = new Date()) {
  const opens = await loadClassroomOpensMinutes(lesson.school_id)
  return studentClassroomState(lesson, opens, now)
}

export async function currentRecordingLine(lesson: ClassroomLesson) {
  const names = await firstNames(lesson.recording_missing_student_ids || [])
  return recordingLine(lesson.recording_decision, (lesson.recording_missing_student_ids || []).map((id) => names.get(id) || 'A student'))
}

/** Attendance for one lesson (17). Statuses come from the rules, not from a stored column. */
export async function lessonAttendance(lesson: ClassroomLesson, now = new Date()) {
  const [studentIds, presenceRes] = await Promise.all([
    loadLessonStudentIds(lesson),
    db.from('lesson_presence').select('person_id, role, joined_at, left_at').eq('lesson_id', lesson.id),
  ])
  if (presenceRes.error) throw presenceRes.error
  const everyone = (presenceRes.data || []) as Array<{ person_id: string; role: 'student' | 'tutor' | 'admin_lead' | 'admin_watch'; joined_at: string; left_at: string | null }>
  const staffIds = everyone.filter((row) => row.role !== 'student').map((row) => row.person_id)
  const allIds = [...new Set([lesson.tutor_id, ...studentIds, ...staffIds])] as string[]
  const names = await firstNames(allIds)
  const studentSessions = new Map<string, Session[]>()
  for (const row of everyone.filter((item) => item.role === 'student')) {
    studentSessions.set(row.person_id, [...(studentSessions.get(row.person_id) || []), { joined_at: row.joined_at, left_at: row.left_at }])
  }
  const presence = everyone.filter((row) => row.role !== 'student') as Array<{ person_id: string; role: 'tutor' | 'admin_lead' | 'admin_watch'; joined_at: string; left_at: string | null }>
  const tutorSessions = presence.filter((row) => row.person_id === lesson.tutor_id && row.role === 'tutor').map(({ joined_at, left_at }) => ({ joined_at, left_at }))
  const admins = [...new Set(presence.filter((row) => row.role !== 'tutor').map((row) => row.person_id))].map((id) => {
    const rows = presence.filter((row) => row.person_id === id && row.role !== 'tutor')
    const role = rows.some((row) => row.role === 'admin_lead') ? ('admin_lead' as const) : ('admin_watch' as const)
    return { id, name: names.get(id) || 'Admin', role, sessions: rows.map(({ joined_at, left_at }) => ({ joined_at, left_at })) }
  })
  const rows = buildAttendance({
    lesson: { started_at: lesson.lesson_started_at ?? lesson.started_at, ended_at: lesson.ended_at, now },
    tutor: { id: lesson.tutor_id, name: names.get(lesson.tutor_id) || 'Tutor' },
    tutorSessions,
    admins,
    students: studentIds.map((id) => ({ id, name: names.get(id) || 'Student', added_at: null, removed_at: null })),
    studentSessions,
  })
  return { rows, people: peopleLine(rows), missing_consent: missingConsentLine((await currentRecordingLine(lesson)).missing_names) }
}
