import { getApiUrl } from '@/config/api'
import { apiRequest } from '@/lib/api-request'
import type { CoursePlanModuleDraft } from '@/lib/kavi/types'

/*
 * Course plans (04 CRS-04, CRS-06, CRS-08). The plan, its statuses and the
 * changes waiting for review all live under /course-hub/:id (FEAT-004).
 */

export type TopicStatus = 'none' | 'next' | 'taught' | 'needs_work' | 'knows_it'
export type StatusSource = 'by_hand' | 'lesson_summary' | 'starting_check' | 'homework' | 'quiz'
export type PlanState = 'none' | 'draft' | 'active' | 'archived'
export type ModuleState = 'not_started' | 'in_progress' | 'complete'

export type LastChange = { source: StatusSource; source_label: string; changed_at: string; why: string | null }

export type PlanStudent = { id: string; first_name: string; last_name: string; is_demo?: true }

export type PlanObjective = { id: string; text: string; position: number }

export type PlanTopicStatus = { student_id: string; status: TopicStatus; last_change: LastChange | null }

export type PlanTopic = {
  id: string
  title: string
  position: number
  objectives: PlanObjective[]
  /** The viewed student's status. Null in the Everyone view. */
  status: TopicStatus | null
  last_change: LastChange | null
  /** Everyone view only. */
  statuses?: PlanTopicStatus[]
  covered_count?: number
  student_count?: number
}

export type PlanModule = {
  id: string
  title: string
  description: string | null
  why_this_order?: string | null
  is_edited?: boolean
  position: number
  state: ModuleState
  topic_count: number
  covered_count: number
  topics: PlanTopic[]
}

export type NextItem = { topic_id: string; title: string; module_id: string; module_title: string }

export type PlanProgress = { covered: number; total: number; percent: number; students: number; average: boolean }

export type CoursePlan = {
  course: { id: string; name: string; subject: string | null; level: string | null; colour: string | null; status: 'active' | 'archived'; is_sample: boolean }
  students: PlanStudent[]
  view: { student_id: string; one_to_one: boolean }
  /** Null when the course has no plan. */
  plan: { id: string; status: PlanState; counts: { modules: number; topics: number; objectives: number }; created_at: string } | null
  can: { edit_plan: boolean; set_status: boolean }
  modules: PlanModule[]
  next: NextItem[]
  next_differs: boolean
  progress: PlanProgress
  per_student: Array<{ student_id: string; covered: number }>
  pending_proposals: number
}

export type PlanSource = {
  course_id: string
  name: string
  subject: string | null
  level: string | null
  colour: string | null
  is_sample: boolean
  archived: boolean
  modules: number
  topics: number
  objectives: number
}

export type ItemKind = 'module' | 'topic' | 'objective'

/** What a removal returns so the browser can put the item back (the server keeps nothing). */
export type PlanUndo = { kind: ItemKind; parent_id: string; position: number; nodes: unknown[] }

export type RemoveResult = { removed: true; kind: ItemKind; id: string; undo: PlanUndo | null }

export type ProposalRow = {
  id: string
  topic_id: string
  topic_title: string
  module_title: string
  student_id: string
  student: { first_name: string; last_name: string }
  current_status: TopicStatus
  proposed_status: Exclude<TopicStatus, 'none' | 'next'>
  source: Exclude<StatusSource, 'by_hand'>
  source_label: string
  source_id: string | null
  created_at: string
  replaces_hand_choice: boolean
  replaces_since: string | null
  superseded: boolean
  superseded_by: string | null
  is_demo?: true
}

export type ProposalList = { rows: ProposalRow[]; pendingCount: number }

export type AcceptResult = { accepted: number; skipped: Array<{ id: string; reason: 'not_pending' | 'absent' | 'superseded' }> }

export type TopicHistoryEntry = {
  id: string
  student_id: string
  event_type: string
  old_status: TopicStatus | null
  new_status: TopicStatus
  source: StatusSource
  source_label: string
  changed_at: string
  why: string | null
  changed_by: { id: string; first_name: string; last_name: string } | null
}

export const PLAN_VIEW_EVERYONE = 'everyone'

const base = () => `${getApiUrl()}/course-hub`
const json = (method: string, body?: unknown): RequestInit => ({
  method,
  headers: { 'Content-Type': 'application/json' },
  body: body === undefined ? undefined : JSON.stringify(body),
})
const send = <T,>(path: string, fallback: string, init?: RequestInit) => apiRequest<T>(`${base()}${path}`, fallback, init)
const enc = encodeURIComponent
const plan = (courseId: string, rest = '') => `/${enc(courseId)}/plan${rest}`

export async function fetchCoursePlan(courseId: string, view?: string | null): Promise<CoursePlan> {
  const query = view ? `?student_id=${enc(view)}` : ''
  return (await send<{ data: CoursePlan }>(`/${enc(courseId)}/plan${query}`, "We couldn't load this course plan.")).data
}

export async function startBlankPlan(courseId: string): Promise<CoursePlan> {
  return (await send<{ data: CoursePlan }>(plan(courseId, '/start-blank'), "We couldn't start the plan. Try again.", json('POST'))).data
}

export async function fetchPlanSources(courseId: string): Promise<PlanSource[]> {
  return (await send<{ data: PlanSource[] }>(plan(courseId, '/sources'), "We couldn't load your plans.")).data
}

export async function copyPlanFrom(courseId: string, sourceCourseId: string): Promise<{ plan: CoursePlan; message: string }> {
  const body = await send<{ data: CoursePlan; message?: string }>(plan(courseId, '/copy-from'), "We couldn't copy this plan. Try again.", json('POST', { source_course_id: sourceCourseId }))
  return { plan: body.data, message: body.message ?? 'Plan copied.' }
}

/** Use this plan: a Draft becomes Active. */
export async function activateDraftPlan(courseId: string): Promise<CoursePlan> {
  return (await send<{ data: CoursePlan }>(plan(courseId, '/use'), "We couldn't use this plan. Try again.", json('POST'))).data
}

export async function deleteCoursePlan(courseId: string): Promise<void> {
  await send(plan(courseId), "We couldn't delete this course plan. Try again.", json('DELETE'))
}

export async function saveKaviCoursePlanDraft(
  courseId: string,
  input: { draft_id: string; modules: CoursePlanModuleDraft[] },
): Promise<CoursePlan> {
  return (
    await send<{ data: CoursePlan }>(
      plan(courseId, '/from-kavi'),
      "We couldn't save this draft plan. Try again.",
      json('POST', input),
    )
  ).data
}

export async function applyKaviModuleReplacements(
  courseId: string,
  input: {
    draft_id: string
    decisions: Array<{ source_module_id: string; decision: 'replace' | 'keep' }>
  },
): Promise<{ plan: CoursePlan; replaced_count: number; kept_count: number }> {
  const body = await send<{ data: CoursePlan; replaced_count: number; kept_count: number }>(
    plan(courseId, '/apply-kavi-replacements'),
    "We couldn't update the course plan modules. Try again.",
    json('POST', input),
  )
  return {
    plan: body.data,
    replaced_count: body.replaced_count,
    kept_count: body.kept_count,
  }
}

export async function addModule(courseId: string, input: { title: string; description?: string | null; position?: number }) {
  return (await send<{ data: { id: string } }>(plan(courseId, '/modules'), "We couldn't add this module. Try again.", json('POST', input))).data
}

export async function addTopic(courseId: string, moduleId: string, input: { title: string; position?: number }) {
  return (await send<{ data: { id: string } }>(plan(courseId, `/modules/${enc(moduleId)}/topics`), "We couldn't add this topic. Try again.", json('POST', input))).data
}

export async function addObjective(courseId: string, topicId: string, input: { text: string; position?: number }) {
  return (await send<{ data: { id: string } }>(plan(courseId, `/topics/${enc(topicId)}/objectives`), "We couldn't add this objective. Try again.", json('POST', input))).data
}

const SEGMENT: Record<ItemKind, string> = { module: 'modules', topic: 'topics', objective: 'objectives' }

export async function editPlanItem(courseId: string, kind: ItemKind, itemId: string, input: { title?: string; description?: string | null; why_this_order?: string | null; text?: string }) {
  await send(plan(courseId, `/${SEGMENT[kind]}/${enc(itemId)}`), `We couldn't save this ${kind}. Try again.`, json('PATCH', input))
}

export async function movePlanItem(courseId: string, kind: ItemKind, itemId: string, to: { position: number } | { direction: 'up' | 'down' }) {
  return (await send<{ data: { position: number } }>(plan(courseId, `/${SEGMENT[kind]}/${enc(itemId)}/move`), `We couldn't move this ${kind}. Try again.`, json('POST', to))).data
}

/**
 * Removes a module, topic or objective. Something in use answers 409
 * PLAN_ITEM_IN_USE with the warning text as the error message; the person
 * confirms and the call is repeated with `confirm`.
 */
export async function removePlanItem(courseId: string, kind: ItemKind, itemId: string, confirm = false): Promise<RemoveResult> {
  return (await send<{ data: RemoveResult }>(plan(courseId, `/${SEGMENT[kind]}/${enc(itemId)}${confirm ? '?confirm=true' : ''}`), `We couldn't remove this ${kind}. Try again.`, json('DELETE'))).data
}

/** Undo: posts the `undo` object from a removal back as it is. */
export async function restorePlanItem(courseId: string, undo: PlanUndo) {
  await send(plan(courseId, '/restore'), "We couldn't put it back. Try again.", json('POST', undo))
}

export async function setTopicStatus(courseId: string, topicId: string, input: { student_id: string; status: TopicStatus; why?: string | null }) {
  return (await send<{ data: { topic_id: string; changed: number; statuses: PlanTopicStatus[] } }>(`/${enc(courseId)}/topics/${enc(topicId)}/status`, "We couldn't save this status. Try again.", json('PUT', input))).data
}

export async function removeFromNext(courseId: string, topicId: string, studentId: string) {
  await send(`/${enc(courseId)}/next/${enc(topicId)}?student_id=${enc(studentId)}`, "We couldn't take this topic off Next. Try again.", json('DELETE'))
}

export async function orderNext(courseId: string, studentId: string, topicIds: string[]) {
  await send(`/${enc(courseId)}/next/order`, "We couldn't reorder Next. Try again.", json('PUT', { student_id: studentId, topic_ids: topicIds }))
}

export async function fetchTopicHistory(courseId: string, topicId: string, studentId?: string | null): Promise<TopicHistoryEntry[]> {
  const query = studentId ? `?student_id=${enc(studentId)}` : ''
  return (await send<{ data: TopicHistoryEntry[] }>(`/${enc(courseId)}/topics/${enc(topicId)}/history${query}`, "We couldn't load the history.")).data
}

export async function fetchProposals(courseId: string): Promise<ProposalList> {
  const body = await send<{ data: ProposalRow[]; pending_count: number }>(`/${enc(courseId)}/proposals`, "We couldn't load the changes to review.")
  return { rows: body.data, pendingCount: body.pending_count }
}

export async function acceptProposals(courseId: string, ids: string[]): Promise<AcceptResult> {
  return (await send<{ data: AcceptResult }>(`/${enc(courseId)}/proposals/accept`, "We couldn't update the course plan. Try again.", json('POST', { ids }))).data
}

export async function dismissProposals(courseId: string, ids: string[]) {
  await send(`/${enc(courseId)}/proposals/dismiss`, "We couldn't dismiss these changes. Try again.", json('POST', { ids }))
}

/** The pencil beside the plan title: the course's level, up to 40 characters, or empty to clear it. */
export async function saveCourseLevel(courseId: string, level: string | null) {
  await send(`/${enc(courseId)}`, "We couldn't save the level. Try again.", json('PATCH', { level }))
}
