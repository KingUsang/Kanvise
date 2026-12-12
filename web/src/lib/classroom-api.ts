import { getApiUrl } from '@/config/api'
import { apiRequest, ApiRequestError } from '@/lib/api-request'

/*
 * The classroom around a lesson (07). Staff screens talk to /lesson-classroom with their account. A student who opens a
 * personal link talks to /public/lesson-links with the token in the address, with no sign-in.
 */

export type RecordingLine = { decision: 'recorded' | 'consent_missing' | 'recording_off'; missing_names: string[]; message: string | null }
export type WaitingStudent = { student_id: string; name: string; since: string }
export type AdminMode = 'lead' | 'watch' | null

export type StaffClassroomState = (
  | { state: 'cancelled' }
  | { state: 'ended' }
  | { state: 'ended_automatically'; ended_at: string | null; restart_until: string }
  | { state: 'running' }
  | { state: 'ready'; students_can_join_from: string | null }
) & { recording: RecordingLine; waiting: WaitingStudent[]; admin_mode: AdminMode; viewer: 'tutor' | 'admin'; concern_to_admins: boolean; lesson_started_at: string | null; lesson_ended_at: string | null }

export type StudentLinkState = { first_name: string | null; tutor_first_name: string | null; title: string; scheduled_at: string; timezone: string | null; recording: boolean; concern_to_admins: boolean; admins: Array<{ name: string; mode: 'lead' | 'watch' }>; analytics_id?: string | null } & (
  | { role: 'student'; state: 'cancelled' | 'ended' | 'go_in' }
  | { role: 'student'; state: 'opens_later'; starts_at: string; opens_at: string }
  | { role: 'student'; state: 'waiting'; running_late: boolean }
  | { role: string; state: 'sign_in' }
  | { role: 'student'; state: 'name_needed' }
)

export type LinkItem = { student_id: string; name: string; url: string; message?: string; whatsapp_url: string | null; email_url: string | null; other_device_opened_at: string | null; shared_at?: string | null }

export type AttendanceRow = {
  person_id: string | null
  name: string | null
  role: 'tutor' | 'admin_lead' | 'admin_watch' | 'student'
  deleted: boolean
  status: 'attended' | 'late' | 'left_early' | 'missed' | 'tutor_didnt_join' | 'in_progress'
  first_joined_at: string | null
  last_left_at: string | null
  seconds_connected: number
  late?: boolean
  left_early?: boolean
  rejoin_count?: number
}
export type LessonAttendance = { rows: AttendanceRow[]; people: { kind: string; count?: number }; missing_consent: string | null }

export type LastLesson = { lesson: { id: string; title: string; scheduled_at: string; timezone: string | null } | null; summary: { text: string } | null }

export type RoomToken = {
  provider?: 'plugnmeet'
  is_host?: boolean
  class_title: string
  course_name: string | null
  room_id?: string
  join_token?: string
  server_url?: string
  share_url?: string | null
  client_files?: { css_files: string[]; js_files: string[] }
}

const staffBase = () => `${getApiUrl()}/lesson-classroom`
const publicBase = () => `${getApiUrl()}/public/lesson-links`
const enc = encodeURIComponent
const json = (method: string, body?: unknown): RequestInit => ({
  method,
  headers: { 'Content-Type': 'application/json' },
  body: body === undefined ? undefined : JSON.stringify(body),
})
const staffCall = <T,>(path: string, fallback: string, init?: RequestInit) => apiRequest<{ data: T }>(`${staffBase()}${path}`, fallback, init).then((body) => body.data)

export type LinkRoom = RoomToken & { state?: string; recording?: boolean; took_over?: boolean }

export const fetchClassroomState = (id: string) => staffCall<StaffClassroomState>(`/${enc(id)}/state`, "We couldn't open the classroom.")
export const fetchStudentState = (id: string) => staffCall<StudentLinkState>(`/${enc(id)}/student-state`, "We couldn't check the lesson.")
export const fetchClassroomLinks = (id: string) => staffCall<{ items: LinkItem[] }>(`/${enc(id)}/links`, "We couldn't load the student links.")
export const fetchNewLink = (id: string, studentId: string) => staffCall<{ student_id: string; url: string }>(`/${enc(id)}/links/${enc(studentId)}/new`, "We couldn't make a new link.", json('POST'))
/** Copy, WhatsApp or Email was pressed on this link (03 DB-05 Links to send). */
/** The one link of a free one-off lesson with nobody on it; null for any other lesson. */
export const fetchOpenLink = (id: string) => staffCall<{ url: string | null; record?: boolean }>(`/${enc(id)}/open-link`, "We couldn't load the lesson link.")
export const renewOpenLink = (id: string) => staffCall<{ url: string | null; record?: boolean }>(`/${enc(id)}/open-link`, "We couldn't make a new link.", json('POST'))
export const markLinkShared = (id: string, studentId: string) => staffCall<{ shared: boolean }>(`/${enc(id)}/links/${enc(studentId)}/shared`, "We couldn't save that.", json('POST'))

export type LiveLesson = {
  lesson_id: string
  title: string
  course_id: string | null
  course_name: string | null
  tutor_name: string | null
  scheduled_at: string
  timezone: string | null
  started_at: string | null
  people: Array<{ name: string | null; role: 'tutor' | 'student'; deleted: boolean; joined: boolean }>
}
export const fetchLiveLessons = () => staffCall<{ items: LiveLesson[]; updated_at: string }>('/live', "We couldn't load the live lessons.")
export const fetchClassroomAttendance = (id: string) => staffCall<LessonAttendance>(`/${enc(id)}/attendance`, "We couldn't load who is here.")
export const fetchLastLesson = (id: string) => staffCall<LastLesson>(`/${enc(id)}/last-lesson`, "We couldn't load the last lesson.")
export const chooseAdminMode = (id: string, mode: 'lead' | 'watch') => staffCall<{ mode: 'lead' | 'watch' }>(`/${enc(id)}/admin-mode`, "We couldn't save your choice.", json('POST', { mode }))
/** CR-10: a private room for the person alone. No lesson, attendance or recording exists for it. */
export const openTestClassroom = () => staffCall<RoomToken>('/test-room', "We couldn't open the test classroom.", json('POST'))
export const startLesson = (id: string) => staffCall<{ started_at: string; first_start: boolean; recording: unknown }>(`/${enc(id)}/start`, "We couldn't start the lesson.", json('POST'))
export const remindStudent = (id: string, studentId: string) => staffCall<{ reminded_at: string }>(`/${enc(id)}/remind/${enc(studentId)}`, "We couldn't send the reminder.", json('POST'))
export const endLesson = (id: string) => staffCall<{ ending: boolean }>(`/${enc(id)}/end`, "We couldn't end the lesson.", json('POST'))
export const restartLesson = (id: string) => staffCall<unknown>(`/${enc(id)}/restart`, "We couldn't restart the lesson.", json('POST'))

/** The objectives ticked in the classroom, kept on the server so the summary starts from them (08 SM-01). */
export const fetchObjectiveTicks = (id: string) => staffCall<{ objective_ids: string[] }>(`/${enc(id)}/objective-ticks`, "We couldn't load the ticked objectives.")
export const saveObjectiveTicks = (id: string, objectiveIds: string[]) => staffCall<{ count: number }>(`/${enc(id)}/objective-ticks`, "We couldn't save the ticked objectives.", json('PUT', { objective_ids: objectiveIds }))

export type NoSummaryReason = 'trial' | 'cut_short' | 'covered' | 'other'
export const closeWithoutSummary = (id: string, input: { reason: NoSummaryReason | null; note?: string | null }) =>
  staffCall<unknown>(`/${enc(id)}/no-summary-needed`, "We couldn't close this lesson.", json('POST', input))

export type ConcernInput = { what_happened: string; send_to: 'admins' | 'support' }
export const sendConcern = (id: string, input: ConcernInput) => staffCall<{ sent_to: 'admins' | 'support' }>(`/${enc(id)}/concern`, "We couldn't send your concern.", json('POST', input))

/** A person on a personal link has no account. Errors keep the API's plain message (4xx) so a replaced link says so. */
async function publicCall<T>(token: string, path: string, fallback: string, init?: RequestInit): Promise<T> {
  let response: Response
  try {
    response = await fetch(`${publicBase()}/${enc(token)}${path}`, { cache: 'no-store', ...init })
  } catch {
    throw new ApiRequestError(0, fallback)
  }
  const body = await response.json().catch(() => null) as { data?: T; error?: string; code?: string } | null
  if (response.status === 409 && body?.data) return body.data
  if (!response.ok) throw new ApiRequestError(response.status, response.status < 500 && body?.error ? body.error : fallback, { code: body?.code ?? null })
  if (!body?.data) throw new ApiRequestError(response.status, fallback)
  return body.data
}

export const joinOpenLink = (token: string, name: string, consent = false) => publicCall<{ token: string }>(token, '/join', "We couldn't add you to the lesson.", json('POST', consent ? { name, consent } : { name }))
export const fetchLinkState = (token: string) => publicCall<StudentLinkState>(token, '', "We couldn't open your link.")
/** The visitor's own zone, so a student with no account gets lesson times and mails in their time. */
export function browserTimezone(): string | undefined {
  try { return Intl.DateTimeFormat().resolvedOptions().timeZone || undefined } catch { return undefined }
}
export const sendWaiting = (token: string) => publicCall<{ state: string }>(token, '/waiting', "We couldn't check the lesson.", json('POST', { timezone: browserTimezone() }))
export const connectWithLink = (token: string, connectionId: string, replace = false) =>
  publicCall<LinkRoom>(token, '/connect', "We couldn't open the classroom.", json('POST', { connection_id: connectionId, ...(replace ? { replace: true } : {}), timezone: browserTimezone() }))
export const disconnectWithLink = (token: string, connectionId: string) => publicCall<{ released: boolean }>(token, '/disconnect', "We couldn't leave the lesson.", json('POST', { connection_id: connectionId }))
export const keepConnection = (token: string, connectionId: string) => publicCall<{ held: boolean }>(token, '/keepalive', "We couldn't keep your place in the lesson.", json('POST', { connection_id: connectionId }))
export const sendLinkConcern = (token: string, input: ConcernInput) => publicCall<{ sent_to: 'admins' | 'support' }>(token, '/concern', "We couldn't send your concern.", json('POST', input))
