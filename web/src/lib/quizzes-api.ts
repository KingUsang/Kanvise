import { authenticatedApiFetch } from './authenticated-fetch'
import { getApiUrl } from '@/config/api'

/*
 * Quiz API client (11 QZ-01 to QZ-06). Thin wrappers over the API routes.
 */

export type QuizStatus = 'draft' | 'sent' | 'closed'

export type QuizListItem = {
  id: string
  course_id: string | null
  title: string
  status: QuizStatus
  due_at: string | null
  sent_at: string | null
  closed_at: string | null
  created_at: string
  attempts: { total: number; done: number }
}

export type QuizQuestion = {
  id: string
  position: number
  body: string
  topic_id: string | null
  explanation: string
  kavi_drafted: boolean
  checked: boolean
  options: Array<{ id: string; position: number; body: string; is_correct: boolean }>
}

export type QuizDetail = {
  id: string
  course_id: string | null
  /** A quiz with no course belongs to this one-off lesson. */
  lesson_id?: string | null
  title: string
  status: QuizStatus
  due_at: string | null
  show_answers: boolean
  shuffle_options: boolean
  sent_at: string | null
  closed_at: string | null
  questions: QuizQuestion[]
  students: Array<{
    id: string
    first_name: string
    last_name: string
    status: 'not_started' | 'in_progress' | 'done'
    score: number | null
    total: number | null
    is_late: boolean
    started_at: string | null
    finished_at: string | null
  }>
  summary: { total: number; done: number; avg_score: number | null }
  by_topic: Array<{ topic_id: string; title: string; correct: number; total: number }>
}

export type SaveQuizDraftBody = {
  quiz_id?: string | null
  course_id: string | null
  lesson_id?: string | null
  title?: string
  questions?: Array<{
    id?: string
    body?: string
    topic_id?: string | null
    explanation?: string
    kavi_drafted?: boolean
    checked?: boolean
    options?: Array<{ id?: string; body?: string; is_correct?: boolean }>
  }>
}

export async function listQuizzes(tab: 'sent' | 'drafts' | 'closed' = 'sent', courseId?: string): Promise<QuizListItem[]> {
  const params = new URLSearchParams({ tab })
  if (courseId) params.set('course_id', courseId)
  const response = await authenticatedApiFetch(`${getApiUrl()}/quizzes?${params}`)
  if (!response.ok) throw new Error('Failed to load quizzes')
  const body = await response.json()
  return body.data ?? []
}

export async function listCourseQuizzes(courseId: string): Promise<QuizListItem[]> {
  const response = await authenticatedApiFetch(`${getApiUrl()}/courses/${encodeURIComponent(courseId)}/quizzes`)
  if (!response.ok) throw new Error('Failed to load course quizzes')
  const body = await response.json()
  return body.data ?? []
}

export async function getQuiz(id: string): Promise<QuizDetail> {
  const response = await authenticatedApiFetch(`${getApiUrl()}/quizzes/${encodeURIComponent(id)}`)
  if (!response.ok) {
    if (response.status === 404) throw new Error('NOT_FOUND')
    throw new Error('Failed to load quiz')
  }
  const body = await response.json()
  return body.data
}

export async function saveQuizDraft(data: SaveQuizDraftBody): Promise<{ id: string }> {
  const response = await authenticatedApiFetch(`${getApiUrl()}/quizzes`, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify(data),
  })
  if (!response.ok) {
    const body = await response.json().catch(() => ({}))
    throw new Error(body.code ?? 'Failed to save quiz')
  }
  const body = await response.json()
  return body.data
}

export async function sendQuiz(id: string, data: { student_ids: string[]; due_at?: string | null; show_answers?: boolean; shuffle_options?: boolean }): Promise<{ student_count: number }> {
  const response = await authenticatedApiFetch(`${getApiUrl()}/quizzes/${encodeURIComponent(id)}/send`, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify(data),
  })
  if (!response.ok) {
    const body = await response.json().catch(() => ({}))
    throw new Error(body.code ?? 'Failed to send quiz')
  }
  const body = await response.json()
  return body.data
}

export async function closeQuiz(id: string): Promise<void> {
  const response = await authenticatedApiFetch(`${getApiUrl()}/quizzes/${encodeURIComponent(id)}/close`, { method: 'POST' })
  if (!response.ok) throw new Error('Failed to close quiz')
}

/** Label for a quiz: "3 of 5 done" */
export function quizProgressLabel(done: number, total: number): string {
  return `${done} of ${total} done`
}

/** Status chip label */
export function quizStatusLabel(status: QuizStatus): string {
  if (status === 'sent') return 'Sent'
  if (status === 'closed') return 'Closed'
  return 'Draft'
}

/** Validation: missing body / options / correct / topic */
export type QuizValidationError = { question_index: number; kind: 'missing_body' | 'missing_options' | 'missing_correct' | 'missing_topic' }

/** A topic is needed only on a course quiz; a one-off lesson has no course plan to pick from. */
export function validateQuizQuestions(
  questions: SaveQuizDraftBody['questions'] = [],
  { topicsRequired = true }: { topicsRequired?: boolean } = {},
): QuizValidationError[] {
  const errors: QuizValidationError[] = []
  for (let i = 0; i < questions.length; i++) {
    const q = questions[i]
    if (!q.body?.trim()) errors.push({ question_index: i, kind: 'missing_body' })
    const opts = (q.options ?? []).filter((o) => o.body?.trim())
    if (opts.length < 2) errors.push({ question_index: i, kind: 'missing_options' })
    if (!opts.some((o) => o.is_correct)) errors.push({ question_index: i, kind: 'missing_correct' })
    if (topicsRequired && !q.topic_id) errors.push({ question_index: i, kind: 'missing_topic' })
  }
  return errors
}

export type StudentQuizListItem = {
  id: string
  course_id: string | null
  course_name?: string
  course_colour?: string | null
  title: string
  status: QuizStatus
  due_at: string | null
  show_answers: boolean
  attempt: {
    started_at: string
    finished_at: string | null
    score: number | null
    total: number | null
    is_late: boolean
  } | null
}

export type StudentQuizReviewQuestion = {
  id: string
  body: string
  chosen_option_id: string | null
  correct_option_id: string | null
  correct_option_body: string
  is_correct: boolean
  explanation: string
  options: Array<{ id: string; body: string; is_correct?: boolean }>
}

export type StudentQuizDetail = {
  id: string
  course_id: string | null
  title: string
  status: QuizStatus
  due_at: string | null
  question_count: number
  show_answers: boolean
  attempt: {
    id: string
    started_at: string
    finished_at: string | null
    score: number | null
    total: number | null
  } | null
  review_questions?: StudentQuizReviewQuestion[]
}

export type StudentQuizQuestion = {
  id: string
  body: string
  options: Array<{ id: string; body: string }>
  saved_option_id: string | null
}

export type StudentQuizFinishResult = {
  attempt_id?: string
  score?: number | null
  total?: number | null
  is_late?: boolean
  questions?: StudentQuizReviewQuestion[]
}

export const studentQuizKeys = {
  all: ['student', 'quizzes'] as const,
  list: (accountId: string | null, tab: 'to_take' | 'done' | 'all') => ['student', 'quizzes', accountId, tab] as const,
  course: (accountId: string | null, courseId: string) => ['student', 'quizzes', accountId, 'course', courseId] as const,
  detail: (accountId: string | null, id: string) => ['student', 'quizzes', accountId, 'detail', id] as const,
}

export async function listStudentQuizzes(tab: 'to_take' | 'done' | 'all' = 'to_take'): Promise<StudentQuizListItem[]> {
  const response = await authenticatedApiFetch(`${getApiUrl()}/quizzes?tab=${tab}`)
  if (!response.ok) throw new Error('Failed to load quizzes')
  const body = await response.json()
  return body.data ?? []
}

export async function listStudentCourseQuizzes(courseId: string): Promise<StudentQuizListItem[]> {
  const response = await authenticatedApiFetch(`${getApiUrl()}/courses/${encodeURIComponent(courseId)}/quizzes`)
  if (!response.ok) throw new Error('Failed to load course quizzes')
  const body = await response.json()
  return body.data ?? []
}

export async function getStudentQuiz(id: string): Promise<StudentQuizDetail> {
  const response = await authenticatedApiFetch(`${getApiUrl()}/quizzes/${encodeURIComponent(id)}`)
  if (!response.ok) {
    if (response.status === 404) throw new Error('NOT_FOUND')
    throw new Error('Failed to load quiz')
  }
  const body = await response.json()
  return body.data
}

export async function startStudentQuiz(id: string): Promise<{ attempt_id: string; finished: boolean; questions: StudentQuizQuestion[] }> {
  const response = await authenticatedApiFetch(`${getApiUrl()}/quizzes/${encodeURIComponent(id)}/start`, { method: 'POST' })
  if (!response.ok) {
    const body = await response.json().catch(() => ({}))
    throw new Error(body.error ?? body.code ?? 'Could not start quiz')
  }
  const body = await response.json()
  return body.data
}

export async function saveStudentQuizAnswer(quizId: string, questionId: string, optionId: string): Promise<void> {
  const response = await authenticatedApiFetch(
    `${getApiUrl()}/quizzes/${encodeURIComponent(quizId)}/answer/${encodeURIComponent(questionId)}`,
    {
      method: 'PUT',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ option_id: optionId }),
    },
  )
  if (!response.ok) throw new Error('Could not save answer')
}

export async function finishStudentQuiz(id: string): Promise<StudentQuizFinishResult> {
  const response = await authenticatedApiFetch(`${getApiUrl()}/quizzes/${encodeURIComponent(id)}/finish`, { method: 'POST' })
  if (!response.ok) {
    const body = await response.json().catch(() => ({}))
    throw new Error(body.error ?? body.code ?? 'Could not hand in quiz')
  }
  const body = await response.json()
  return body.data
}
