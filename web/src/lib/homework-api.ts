import { authenticatedApiFetch } from './authenticated-fetch'
import { getApiUrl } from '@/config/api'

/*
 * Homework API client (10 HW-01 to HW-05). Thin wrappers over the API routes.
 * All paths go through the API, never Supabase directly from the client.
 */

export type HomeworkStatus = 'open' | 'past_due' | 'closed'

export type HomeworkListItem = {
  id: string
  course_id: string | null
  title: string
  deadline_at: string
  status: HomeworkStatus
  handed_in: number
  to_mark: number
}

/** A library file on the homework, as students see it (10 HW-01). Opened through the resources download route. */
export type HomeworkResourceFile = { id: string; title: string; file_name: string; file_type: string; size_bytes: number }

export type HomeworkDetail = {
  id: string
  course_id: string | null
  title: string
  description: string | null
  deadline_at: string
  status: HomeworkStatus
  hand_in_mode: 'both' | 'files' | 'text'
  marking_mode: 'mark' | 'feedback'
  max_mark: number
  lesson_id: string | null
  topic_ids: string[]
  closed_at: string | null
  /** Older API responses have no files. */
  files?: HomeworkResourceFile[]
  students: Array<{
    id: string
    first_name: string
    last_name: string
    status: 'not_handed_in' | 'handed_in' | 'marked' | 'redo_asked'
    is_late: boolean
    submitted_at: string | null
    score: number | null
    feedback: string | null
    reviewed_at: string | null
    redo_asked_at: string | null
    submission_id: string | null
  }>
}

export type SetHomeworkBody = {
  course_id: string | null
  title: string
  deadline_at: string
  description?: string | null
  for_student_ids?: string[] | null
  hand_in_mode?: 'both' | 'files' | 'text'
  marking_mode?: 'mark' | 'feedback'
  max_mark?: number
  lesson_id?: string | null
  topic_ids?: string[]
  /** Library files for students, up to 10, in order. */
  resource_ids?: string[]
}

export async function listHomework(tab: 'all' | 'to_mark' | 'past_due' = 'all'): Promise<HomeworkListItem[]> {
  const response = await authenticatedApiFetch(`${getApiUrl()}/homework?tab=${tab}`)
  if (!response.ok) throw new Error('Failed to load homework')
  const body = await response.json()
  return body.data ?? []
}

export async function listCourseHomework(courseId: string): Promise<HomeworkListItem[]> {
  const response = await authenticatedApiFetch(`${getApiUrl()}/courses/${encodeURIComponent(courseId)}/homework`)
  if (!response.ok) throw new Error('Failed to load course homework')
  const body = await response.json()
  return body.data ?? []
}

export async function getHomework(id: string): Promise<HomeworkDetail> {
  const response = await authenticatedApiFetch(`${getApiUrl()}/homework/${encodeURIComponent(id)}`)
  if (!response.ok) {
    if (response.status === 404) throw new Error('NOT_FOUND')
    throw new Error('Failed to load homework')
  }
  const body = await response.json()
  return body.data
}

export async function setHomework(data: SetHomeworkBody): Promise<{ id: string; student_count: number }> {
  const response = await authenticatedApiFetch(`${getApiUrl()}/homework`, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify(data),
  })
  if (!response.ok) {
    const body = await response.json().catch(() => ({}))
    throw new Error(body.code ?? 'Failed to set homework')
  }
  const body = await response.json()
  return body.data
}

export async function closeHomework(id: string): Promise<void> {
  const response = await authenticatedApiFetch(`${getApiUrl()}/homework/${encodeURIComponent(id)}/close`, { method: 'POST' })
  if (!response.ok) throw new Error('Failed to close homework')
}

export async function remindStudent(homeworkId: string, studentId: string): Promise<void> {
  const response = await authenticatedApiFetch(`${getApiUrl()}/homework/${encodeURIComponent(homeworkId)}/remind/${encodeURIComponent(studentId)}`, { method: 'POST' })
  if (!response.ok) throw new Error('Failed to send reminder')
}

export type HomeworkSubmissionDetail = {
  id: string
  student_id: string
  submitted_at: string | null
  is_late: boolean
  score: number | null
  feedback: string | null
  reviewed_at: string | null
  redo_asked_at: string | null
  answer_text: string | null
  version: number
  changed_at: string | null
  files: Array<{
    position: number
    file_key: string
    file_name: string
    content_type: string
    size_bytes: number
  }>
}

export async function getHomeworkSubmission(homeworkId: string, studentId: string): Promise<HomeworkSubmissionDetail | null> {
  const response = await authenticatedApiFetch(
    `${getApiUrl()}/homework/${encodeURIComponent(homeworkId)}/submission/${encodeURIComponent(studentId)}`,
  )
  if (response.status === 404) return null
  if (!response.ok) throw new Error('Failed to load submission')
  const body = await response.json()
  return body.data ?? null
}

export type MarkBody = {
  mark?: number | null
  feedback?: string | null
  choices?: Array<{ topic_id: string; choice: 'got_it' | 'needs_more_work' }>
  redo?: boolean
}

export async function markHomework(homeworkId: string, studentId: string, data: MarkBody): Promise<{ status: string; proposals: number }> {
  const response = await authenticatedApiFetch(
    `${getApiUrl()}/homework/${encodeURIComponent(homeworkId)}/mark/${encodeURIComponent(studentId)}`,
    { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(data) },
  )
  if (!response.ok) throw new Error('Failed to mark homework')
  const body = await response.json()
  return body.data
}

/** "Handed in 2 of 3" */
export function handedInLabel(handedIn: number, total: number) {
  return `${handedIn} of ${total}`
}

/** "Due Fri" / "Due tomorrow" / "Overdue" */
export function dueDateLabel(deadlineAt: string, now = new Date()): { text: string; overdue: boolean } {
  const deadline = new Date(deadlineAt)
  const diffMs = deadline.getTime() - now.getTime()
  const overdue = diffMs < 0
  if (overdue) return { text: 'Overdue', overdue: true }
  const diffDays = Math.floor(diffMs / 86_400_000)
  if (diffDays === 0) return { text: 'Due today', overdue: false }
  if (diffDays === 1) return { text: 'Due tomorrow', overdue: false }
  const day = new Intl.DateTimeFormat('en-GB', { weekday: 'short' }).format(deadline)
  return { text: `Due ${day}`, overdue: false }
}

/** Homework status chip label */
export function statusLabel(status: HomeworkStatus): string {
  if (status === 'past_due') return 'Past due'
  if (status === 'closed') return 'Closed'
  return 'Open'
}

/** "2 submissions to mark" */
export function toMarkLabel(count: number): string {
  return count === 1 ? '1 submission to mark' : `${count} submissions to mark`
}

/** "Handed in · on time" or "Handed in · 1 day late" */
export function submissionLabel(isLate: boolean, days: number): string {
  if (!isLate) return 'Handed in on time'
  if (days <= 1) return 'Handed in 1 day late'
  return `Handed in ${days} days late`
}

export type StudentHomeworkTab = 'to_do' | 'handed_in' | 'marked'
export type StudentSubmissionStatus = 'not_handed_in' | 'handed_in' | 'marked' | 'redo_asked'

export type StudentHomeworkListItem = {
  id: string
  course_id: string | null
  course_name: string
  course_colour: string | null
  title: string
  deadline_at: string
  status: HomeworkStatus
  submission_status: StudentSubmissionStatus
  is_late: boolean
  score: number | null
  max_mark: number
  marking_mode: 'mark' | 'feedback'
  submitted_at: string | null
  reviewed_at: string | null
  redo_asked_at: string | null
}

export type StudentSubmissionFile = {
  position?: number
  file_key: string
  file_name: string
  content_type?: string
  size_bytes?: number
}

export type StudentHomeworkDetail = {
  id: string
  course_id: string | null
  title: string
  description: string | null
  deadline_at: string
  status: HomeworkStatus
  hand_in_mode: 'both' | 'files' | 'text'
  marking_mode: 'mark' | 'feedback'
  max_mark: number
  attachment_file_key: string | null
  attachment_file_name: string | null
  files?: HomeworkResourceFile[]
  submission_status: StudentSubmissionStatus
  submission: {
    id: string
    submitted_at: string
    is_late: boolean
    score: number | null
    feedback: string | null
    reviewed_at: string | null
    redo_asked_at: string | null
    answer_text: string | null
    version: number
    changed_at: string | null
    files: StudentSubmissionFile[]
  } | null
}

export const studentHomeworkKeys = {
  all: ['student', 'homework'] as const,
  list: (accountId: string | null, tab: StudentHomeworkTab | 'all') => ['student', 'homework', accountId, tab] as const,
  detail: (accountId: string | null, id: string) => ['student', 'homework', accountId, 'detail', id] as const,
}

export async function listStudentHomework(tab: StudentHomeworkTab | 'all' = 'to_do'): Promise<StudentHomeworkListItem[]> {
  const response = await authenticatedApiFetch(`${getApiUrl()}/homework?tab=${tab}`)
  if (!response.ok) throw new Error('Failed to load homework')
  const body = await response.json()
  return body.data ?? []
}

export async function getStudentHomework(id: string): Promise<StudentHomeworkDetail> {
  const response = await authenticatedApiFetch(`${getApiUrl()}/homework/${encodeURIComponent(id)}`)
  if (!response.ok) {
    if (response.status === 404) throw new Error('NOT_FOUND')
    throw new Error('Failed to load homework')
  }
  const body = await response.json()
  return body.data
}

export async function handInHomework(
  id: string,
  data: { answer_text?: string | null; files?: StudentSubmissionFile[] },
): Promise<{ submission_id: string; version: number; is_late: boolean }> {
  const response = await authenticatedApiFetch(`${getApiUrl()}/homework/${encodeURIComponent(id)}/hand-in`, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify(data),
  })
  if (!response.ok) {
    const body = await response.json().catch(() => ({}))
    throw new Error(body.error ?? body.code ?? 'Failed to hand in homework')
  }
  const body = await response.json()
  return body.data
}

export async function presignHomeworkSubmission(assignmentId: string, file: File): Promise<{ presigned_url: string; file_key: string }> {
  const response = await authenticatedApiFetch(`${getApiUrl()}/storage/presign/upload`, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({
      file_name: file.name,
      content_type: file.type || 'application/octet-stream',
      file_size_bytes: file.size,
      entity_type: 'submission',
      assignment_id: assignmentId,
    }),
  })
  if (!response.ok) throw new Error("That didn't upload. Check your connection and try again.")
  const body = await response.json()
  return body.data
}

export async function presignHomeworkDownload(fileKey: string): Promise<string> {
  const response = await authenticatedApiFetch(`${getApiUrl()}/storage/presign/download`, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ file_key: fileKey }),
  })
  if (!response.ok) throw new Error('Failed to open file')
  const body = await response.json()
  return body.data?.presigned_url ?? body.url
}
