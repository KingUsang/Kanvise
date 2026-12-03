import { getApiUrl } from '@/config/api'
import { apiRequest } from '@/lib/api-request'

export type StartingCheckQuestion = {
  id?: string
  topic_id: string
  position: number
  body: string
  options: string[]
  correct_option: number
}

export type StartingCheckDraft = {
  course_id: string
  topic_ids: string[]
  student_ids: string[]
  length: 'quick' | 'standard' | 'full'
  questions: StartingCheckQuestion[]
}

export type StartingCheck = { id: string; course_id: string; status: 'draft' | 'sent' | 'cancelled'; length: StartingCheckDraft['length']; questions: StartingCheckQuestion[] }

export type StartingCheckSummary = {
  id: string
  course_id: string
  status: 'draft' | 'sent' | 'cancelled'
  length: StartingCheckDraft['length']
  sent_at: string | null
  created_at: string
}

export type StartingCheckAttemptResult = {
  id: string
  student_id: string
  started_at: string | null
  finished_at: string | null
  token_expires_at: string | null
  results: Array<{
    attempt_id?: string
    topic_id: string
    result: 'knows_it' | 'needs_work' | 'not_sure_yet' | 'skipped' | string
    correct_count: number
    question_count: number
  }>
}

const base = () => `${getApiUrl()}/starting-checks`
const request = (method: string, body?: unknown): RequestInit => ({ method, headers: { 'Content-Type': 'application/json' }, body: body === undefined ? undefined : JSON.stringify(body) })

export async function fetchCourseStartingChecks(courseId: string): Promise<StartingCheckSummary[]> {
  return (await apiRequest<{ data: StartingCheckSummary[] }>(`${base()}?course_id=${encodeURIComponent(courseId)}`, "We couldn't load starting checks.")).data
}

export async function createStartingCheck(input: StartingCheckDraft) {
  return (await apiRequest<{ data: StartingCheck }>(base(), "We couldn't save the starting check.", request('POST', input))).data
}

export async function saveStartingCheck(id: string, input: Omit<StartingCheckDraft, 'course_id'>) {
  return (await apiRequest<{ data: StartingCheck }>(`${base()}/${encodeURIComponent(id)}`, "We couldn't save the starting check.", request('PUT', input))).data
}

export async function sendStartingCheck(id: string) {
  return (await apiRequest<{ data: { check_id: string; students: Array<{ id: string; name: string; delivery: string; link: string | null; message: string | null; whatsapp_url: string | null }> } }>(`${base()}/${encodeURIComponent(id)}/send`, "We couldn't send the starting check.", request('POST'))).data
}

export async function remindStartingCheck(id: string, studentId: string) {
  return (await apiRequest<{ data: { sent: boolean; code?: string; message?: string } }>(`${base()}/${encodeURIComponent(id)}/remind/${encodeURIComponent(studentId)}`, "We couldn't send the reminder.", request('POST'))).data
}

export async function fetchStartingCheckResults(id: string): Promise<StartingCheckAttemptResult[]> {
  return (await apiRequest<{ data: StartingCheckAttemptResult[] }>(`${base()}/${encodeURIComponent(id)}/results`, "We couldn't load starting check results.")).data
}

export async function acceptStartingCheckResults(
  id: string,
  input: { student_id: string; attempt_id: string; topic_ids: string[] },
): Promise<{ accepted: number }> {
  return (await apiRequest<{ data: { accepted: number } }>(`${base()}/${encodeURIComponent(id)}/results/accept`, "We couldn't accept those starting check results.", request('POST', input))).data
}
