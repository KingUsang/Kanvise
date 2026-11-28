import { getApiUrl } from '@/config/api'
import { apiRequest, ApiRequestError } from '@/lib/api-request'
import type { StudentExportRow } from '@/lib/student-roster'

export type StudentStatus = 'joined' | 'invited' | 'no_email'
export type CourseLink = { id: string; name: string }

export type StudentListRow = {
  id: string
  first_name: string
  last_name: string
  email: string | null
  status: StudentStatus
  invited_at: string | null
  courses: CourseLink[]
  next_lesson_at: string | null
  recording_consent: boolean
}

export type StudentList = {
  rows: StudentListRow[]
  total: number
  page: number
  pageCount: number
  hasStudents: boolean
}

export type StudentDetail = {
  id: string
  first_name: string
  last_name: string
  email: string | null
  phone: string | null
  timezone: string | null
  status: StudentStatus
  invited_at: string | null
  goal: string | null
  courses: CourseLink[]
  next_lesson: { id: string; title: string | null; scheduled_at: string } | null
  recording: { consent: boolean; recorded_by_name: string | null; recorded_at: string | null; can_watch: boolean }
  can_manage: boolean
}

export type StudentNote = {
  id: string
  body: string
  pinned: boolean
  edited: boolean
  created_at: string
  author_name: string
  can_change: boolean
}

export type StudentFilters = { status: 'all' | StudentStatus; q: string; course_id: string; tutor_id: string; page: number }

export type StudentFormValues = {
  first_name: string
  last_name: string
  email: string
  phone: string
  timezone: string
  course_id: string
  recording_consent: boolean
}

export type ImportCheckRow = { row: number; problems: string[]; duplicate: boolean }
export type ImportCheck = { rows: ImportCheckRow[]; ready: number; need_fixing: number; already_added: number }
export type ImportBatchResult = { added: number; skipped: number; invited: number; invitation_failed: number; skipped_rows: Array<{ row: number; reason: string }> }

const base = () => `${getApiUrl()}/student-roster`
const json = (method: string, body?: unknown): RequestInit => ({
  method,
  headers: { 'Content-Type': 'application/json' },
  body: body === undefined ? undefined : JSON.stringify(body),
})

/** The student a 409 from Add or Edit points at, when the student is already in the account. */
export function duplicateStudentOf(error: unknown): { studentId: string; name: string } | null {
  if (!(error instanceof ApiRequestError) || error.code !== 'DUPLICATE_STUDENT') return null
  const details = error.details as { student_id?: string; name?: string } | undefined
  return details?.student_id ? { studentId: details.student_id, name: details.name || '' } : null
}

/** The student's profile is kept by another account, so only that account can change it (calm note, not an error). */
export function studentProfileNotYours(error: unknown) {
  return error instanceof ApiRequestError && error.code === 'STUDENT_PROFILE_NOT_YOURS'
}

/**
 * Add-student success text. When the person already existed (created is false) and an
 * invitation went out, they already use Kanvise and must accept it. The API does not
 * return needs_acceptance, so this relies on created being false.
 */
export function addStudentSuccessMessage(result: { invited: boolean; created?: boolean }, firstName: string) {
  if (result.created === false && result.invited) return `${firstName.trim() || 'This person'} already uses Kanvise. We've sent an invitation they can accept.`
  return 'Student added.'
}

const send = <T,>(path: string, fallback: string, init?: RequestInit) => apiRequest<T>(`${base()}${path}`, fallback, init)

function query(filters: Partial<StudentFilters>) {
  const params = new URLSearchParams()
  if (filters.status && filters.status !== 'all') params.set('status', filters.status)
  if (filters.q) params.set('q', filters.q)
  if (filters.course_id) params.set('course_id', filters.course_id)
  if (filters.tutor_id) params.set('tutor_id', filters.tutor_id)
  if (filters.page && filters.page > 1) params.set('page', String(filters.page))
  const text = params.toString()
  return text ? `?${text}` : ''
}

export async function fetchStudents(filters: StudentFilters): Promise<StudentList> {
  const body = await send<{ data: StudentListRow[]; pagination: { total: number; page: number; page_count: number }; has_students: boolean }>(
    query(filters), "We couldn't load your students.")
  return { rows: body.data, total: body.pagination.total, page: body.pagination.page, pageCount: body.pagination.page_count, hasStudents: body.has_students }
}

export async function fetchStudentExport(filters: StudentFilters) {
  const body = await send<{ data: StudentExportRow[] }>(`/export${query({ ...filters, page: 1 })}`, "We couldn't export your students.")
  return body.data
}

export async function fetchStudent(id: string) {
  return (await send<{ data: StudentDetail }>(`/${encodeURIComponent(id)}`, "We couldn't load this student.")).data
}

function payload(values: Partial<StudentFormValues>) {
  return { ...values, course_id: values.course_id || undefined }
}

export async function createStudent(values: StudentFormValues) {
  return (await send<{ data: { id: string; invited: boolean; created?: boolean } }>('', "We couldn't add this student. Try again.", json('POST', payload(values)))).data
}

export async function updateStudent(id: string, values: Partial<Pick<StudentFormValues, 'first_name' | 'last_name' | 'email' | 'phone' | 'timezone'>> & { goal?: string | null }) {
  return await send<{ data: StudentDetail; invited: boolean }>(`/${encodeURIComponent(id)}`, "We couldn't save these changes. Try again.", json('PATCH', values))
}

export async function setRecordingConsent(id: string, given: boolean) {
  return (await send<{ data: StudentDetail }>(`/${encodeURIComponent(id)}/recording-consent`, "We couldn't save this. Try again.", json('PUT', { given }))).data
}

export async function setRecordingAccess(id: string, allowed: boolean) {
  return (await send<{ data: StudentDetail }>(`/${encodeURIComponent(id)}/recording-access`, "We couldn't save this. Try again.", json('PUT', { allowed }))).data
}

export async function resendInvite(id: string) {
  return (await send<{ data: { email: string } }>(`/${encodeURIComponent(id)}/resend-invite`, "We couldn't send the invitation. Try again.", json('POST'))).data
}

export async function removeStudent(id: string) {
  await send(`/${encodeURIComponent(id)}`, "We couldn't remove this student. Try again.", json('DELETE'))
}

export async function checkImport(rows: Array<Record<string, string>>) {
  return (await send<{ data: ImportCheck }>('/import/check', "We couldn't check this list. Try again.", json('POST', { rows }))).data
}

export async function importBatch(rows: Array<Record<string, string>>, options: { course_id: string; send_invitations: boolean }) {
  return (await send<{ data: ImportBatchResult }>('/import', "We couldn't add these students.", json('POST', {
    rows, course_id: options.course_id || undefined, send_invitations: options.send_invitations, skip_problem_rows: true,
  }))).data
}

export async function fetchNotes(id: string) {
  return (await send<{ data: StudentNote[] }>(`/${encodeURIComponent(id)}/notes`, "We couldn't load the notes.")).data
}

export async function addNote(id: string, body: string) {
  return (await send<{ data: StudentNote }>(`/${encodeURIComponent(id)}/notes`, "We couldn't save this note. Try again.", json('POST', { body }))).data
}

export async function changeNote(id: string, noteId: string, patch: { body?: string; pinned?: boolean }) {
  return (await send<{ data: StudentNote }>(`/${encodeURIComponent(id)}/notes/${encodeURIComponent(noteId)}`, "We couldn't save this note. Try again.", json('PATCH', patch))).data
}

export async function deleteNote(id: string, noteId: string) {
  await send(`/${encodeURIComponent(id)}/notes/${encodeURIComponent(noteId)}`, "We couldn't delete this note. Try again.", json('DELETE'))
}

export async function fetchCourseOptions() {
  const body = await apiRequest<{ data?: Array<{ id: string; name: string }> }>(`${getApiUrl()}/programmes`, "We couldn't load your courses.")
  return (body.data || []).map((course) => ({ id: course.id, name: course.name }))
}

export async function addToCourse(id: string, courseId: string) {
  return (await send<{ data: StudentDetail }>(`/${encodeURIComponent(id)}/courses`, "We couldn't add this student to the course. Try again.", json('POST', { course_id: courseId }))).data
}

export async function removeFromCourse(id: string, courseId: string) {
  return (await send<{ data: StudentDetail }>(`/${encodeURIComponent(id)}/courses/${encodeURIComponent(courseId)}`, "We couldn't remove this student from the course. Try again.", json('DELETE'))).data
}
