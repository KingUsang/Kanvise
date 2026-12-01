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

const base = () => `${getApiUrl()}/starting-checks`
const request = (method: string, body?: unknown): RequestInit => ({ method, headers: { 'Content-Type': 'application/json' }, body: body === undefined ? undefined : JSON.stringify(body) })

export async function createStartingCheck(input: StartingCheckDraft) {
  return (await apiRequest<{ data: StartingCheck }>(base(), "We couldn't save the starting check.", request('POST', input))).data
}

export async function saveStartingCheck(id: string, input: Omit<StartingCheckDraft, 'course_id'>) {
  return (await apiRequest<{ data: StartingCheck }>(`${base()}/${encodeURIComponent(id)}`, "We couldn't save the starting check.", request('PUT', input))).data
}

export async function sendStartingCheck(id: string) {
  return (await apiRequest<{ data: { check_id: string; students: Array<{ id: string; name: string; delivery: string; link: string | null }> } }>(`${base()}/${encodeURIComponent(id)}/send`, "We couldn't send the starting check.", request('POST'))).data
}

export async function fetchStartingCheckResults(id: string) {
  return (await apiRequest<{ data: Array<{ id: string; student_id: string; finished_at: string | null; results: Array<{ topic_id: string; result: string; correct_count: number; question_count: number }> }> }>(`${base()}/${encodeURIComponent(id)}/results`, "We couldn't load starting check results.")).data
}
