import { getApiUrl } from '@/config/api'
import { apiRequest } from '@/lib/api-request'

/*
 * Lesson summaries (08). Staff read and write them under /lesson-hub/:id/summary; a student reads a completed one
 * inside the lesson (lessons-api, student-lessons). The staff answer carries the lesson notes, so it is never used
 * on a student page.
 */

export type SummaryState = 'unavailable' | 'awaiting' | 'missed' | 'closed' | 'complete'
export type SummaryMark = 'got_it' | 'needs_more_work'
export type TopicResultStatus = 'taught' | 'knows_it' | 'needs_work'

export type SummaryTopic = {
  id: string
  title: string
  module_title: string
  position: number
  objectives: Array<{ id: string; text: string; ticked_in_lesson: boolean }>
}

export type SummaryStudent = { id: string; first_name: string; last_name: string; joined: boolean; included: boolean }
export type HomeworkSummaryItem = { id: string; title: string; deadline_at: string; status: 'open' | 'past_due' | 'closed' }

export type StaffSummary = {
  state: SummaryState
  nobody_came: boolean
  closed: { reason: string | null; note: string | null } | null
  missed: { let_know: boolean } | null
  summary: {
    status: 'draft' | 'complete'
    went_well: string
    work_on: string
    per_student: boolean
    no_homework: boolean
    extra_covered: string[]
    kavi_draft_used?: boolean
    completed_at: string | null
    edited_at: string | null
  } | null
  topic_ids: string[]
  ticked_in_lesson_topic_ids: string[]
  marks: Array<{ topic_id: string; student_id: string; mark: SummaryMark }>
  students_notes: Array<{ student_id: string; went_well: string | null; work_on: string | null; include_anyway: boolean }>
  students: SummaryStudent[]
  topics: SummaryTopic[]
  plan: { total: number; covered: number }
  outcomes: Array<{ topic_id: string; student_id: string; proposed_status: TopicResultStatus; state: 'pending' | 'accepted' }>
  notes: { body: string; updated_at: string | null }
  undo_until: string | null
  homework: HomeworkSummaryItem[]
}

export type SummaryInput = {
  went_well: string
  work_on: string
  per_student: boolean
  no_homework: boolean
  kavi_draft_used?: boolean
  topic_ids: string[]
  extra_covered: string[]
  marks: Array<{ topic_id: string; student_id: string; mark: SummaryMark }>
  students: Array<{ student_id: string; went_well?: string | null; work_on?: string | null; include_anyway?: boolean }>
}

/** What a student reads of a completed summary (09 SA-05). */
export type StudentSummary = {
  completed_at: string | null
  edited_at: string | null
  went_well: string
  work_on: string
  covered: Array<{ topic_id: string; title: string; mark: SummaryMark | null }>
  extra_covered: string[]
  homework: HomeworkSummaryItem[]
}

export const summaryQueryKeys = {
  detail: (accountId: string | null | undefined, lessonId: string) => ['lessons', accountId ?? null, 'summary', lessonId] as const,
}

const base = () => `${getApiUrl()}/lesson-hub`
const classroom = () => `${getApiUrl()}/lesson-classroom`
const json = (method: string, body?: unknown): RequestInit => ({
  method,
  headers: { 'Content-Type': 'application/json' },
  body: body === undefined ? undefined : JSON.stringify(body),
})
const enc = encodeURIComponent

export async function fetchSummary(lessonId: string) {
  return (await apiRequest<{ data: StaffSummary }>(`${base()}/${enc(lessonId)}/summary`, "We couldn't load the summary.")).data
}

export async function saveSummary(lessonId: string, input: SummaryInput) {
  return (await apiRequest<{ data: { status: 'draft' | 'complete'; proposals_added: number } }>(`${base()}/${enc(lessonId)}/summary`, "We couldn't save the summary.", json('PUT', input))).data
}

export async function completeSummary(lessonId: string) {
  return (await apiRequest<{ data: { completed_at: string; already: boolean; proposals_added: number } }>(`${base()}/${enc(lessonId)}/summary/complete`, "We couldn't complete the summary. Nothing was changed. Try again.", json('POST'))).data
}

export async function reopenSummary(lessonId: string) {
  return (await apiRequest<{ data: { set_back: number; withdrawn: number } }>(`${base()}/${enc(lessonId)}/summary/reopen`, "We couldn't undo that. The lesson stays complete.", json('POST'))).data
}

export async function markLessonMissed(lessonId: string, letKnow: boolean) {
  return (await apiRequest<{ data: { missed: boolean } }>(`${base()}/${enc(lessonId)}/missed`, "We couldn't mark the lesson as missed. Try again.", json('POST', { let_know: letKnow }))).data
}

export async function undoCloseWithoutSummary(lessonId: string) {
  return (await apiRequest<{ data: { reopened: boolean } }>(`${classroom()}/${enc(lessonId)}/no-summary-needed/undo`, "We couldn't undo that. The lesson stays closed.", json('POST'))).data
}

export async function closeLessonWithoutSummary(lessonId: string, input: { reason: string | null; note: string | null }) {
  return (await apiRequest<{ data: unknown }>(`${classroom()}/${enc(lessonId)}/no-summary-needed`, "We couldn't close this lesson. Try again.", json('POST', input))).data
}
