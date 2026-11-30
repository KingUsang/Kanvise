import { authenticatedApiFetch } from './authenticated-fetch'
import { getApiUrl } from '@/config/api'

/*
 * Homework API client (10 HW-01 to HW-05). Thin wrappers over the API routes.
 * All paths go through the API, never Supabase directly from the client.
 */

export type HomeworkStatus = 'open' | 'past_due' | 'closed'

export type HomeworkListItem = {
  id: string
  course_id: string
  title: string
  deadline_at: string
  status: HomeworkStatus
  handed_in: number
  to_mark: number
}

export type HomeworkDetail = {
  id: string
  course_id: string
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
  course_id: string
  title: string
  deadline_at: string
  description?: string | null
  for_student_ids?: string[] | null
  hand_in_mode?: 'both' | 'files' | 'text'
  marking_mode?: 'mark' | 'feedback'
  max_mark?: number
  lesson_id?: string | null
  topic_ids?: string[]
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
  await authenticatedApiFetch(`${getApiUrl()}/homework/${encodeURIComponent(homeworkId)}/remind/${encodeURIComponent(studentId)}`, { method: 'POST' })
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
