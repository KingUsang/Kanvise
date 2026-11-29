import { supabase } from './supabase'
import { chunks, rethrow, type PersonCard } from './product-courses'
import { selectAll, type PlanTree } from './course-plan'
import {
  orderProposals,
  PROPOSABLE_STATUSES,
  PROPOSAL_SOURCES,
  replacesHandChoice,
  SOURCE_LABELS,
  type ProposableStatus,
  type ProposalSource,
  type StatusRow,
  type TopicStatus,
} from './topic-status'

/*
 * Proposed topic status changes and the Review changes sheet (04 CRS-08).
 *
 * WHO CREATES PROPOSALS. Nothing in the 4a build does. Lesson summaries (step
 * 6), homework marking and quizzes (step 7) and the starting check (step 8)
 * call `createTopicStatusProposals` below when they have a result, once per
 * source row, and the tutor accepts or ignores them in the sheet. Nothing
 * changes a status without a person (00 section 17). Call it like this:
 *
 *   await createTopicStatusProposals(accountId, courseId, [
 *     { topic_id, student_id, status: 'taught', source: 'lesson_summary', source_id: lessonId },
 *   ])
 *
 * - `status` is taught, needs_work or knows_it. Next and none are only set by hand.
 * - `source_id` is the lesson, homework, quiz or check the row came from. A
 *   repeat of the same source row for the same topic and student is ignored,
 *   so a retry is safe, and a row that would not change the student's status
 *   is left out.
 * - The student must be on the course (enrolled) and the topic in its plan,
 *   otherwise the database raises TOPIC_NOT_FOUND or STUDENT_NOT_ON_COURSE.
 * - A lesson summary's source_id is the lesson (live_classes) id. When that
 *   lesson has attendance rows, a student without one was absent and is never
 *   listed or changed by it (04 "Groups and absence").
 * - Pressing Undo on "Lesson complete" (08 SM-04) withdraws a summary's
 *   proposals: set state = 'withdrawn' for source = 'lesson_summary' and that
 *   source_id. That call is added with the summaries.
 *
 * Reading and accepting follow the "Topic status model" precedence rules:
 * a hand change is flagged when a proposal would replace it, the newest
 * proposal for a topic and student is the one listed and older ones sit under
 * it as superseded, and proposals nobody reviewed in 30 days expire.
 */

const db = supabase as any

export type ProposalInput = {
  topic_id: string
  student_id: string
  status: ProposableStatus
  source: ProposalSource
  source_id?: string | null
}

const BATCH = 200

/** Adds proposals. Returns how many were added (repeats and no-change rows are skipped by the database). */
export async function createTopicStatusProposals(accountId: string, courseId: string, rows: ProposalInput[]): Promise<number> {
  for (const row of rows) {
    if (!(PROPOSABLE_STATUSES as readonly string[]).includes(row.status)) throw new Error(`A proposal cannot be ${row.status}`)
    if (!(PROPOSAL_SOURCES as readonly string[]).includes(row.source)) throw new Error(`Unknown proposal source ${row.source}`)
  }
  let added = 0
  for (const part of chunks(rows, BATCH)) {
    const { data, error } = await db.rpc('create_topic_status_proposals', { p_school_id: accountId, p_course_id: courseId, p_rows: part.map((row) => ({ ...row, source_id: row.source_id ?? null })) })
    if (error) throw error
    added += Number(data) || 0
  }
  return added
}

/** Drops proposals older than 30 days and notes "Not reviewed" in the history. Run before every read. */
export async function expireStaleProposals(accountId: string, courseId: string): Promise<number> {
  const { data, error } = await db.rpc('expire_topic_status_proposals', { p_school_id: accountId, p_course_id: courseId })
  if (error) throw error
  return Number(data) || 0
}

export type ProposalRow = {
  id: string
  topic_id: string
  student_id: string
  proposed_status: ProposableStatus
  source: ProposalSource
  source_id: string | null
  created_at: string
}

export async function loadPendingProposals(accountId: string, courseId: string): Promise<ProposalRow[]> {
  return selectAll<ProposalRow>((from, to) => db.from('topic_status_proposals')
    .select('id, topic_id, student_id, proposed_status, source, source_id, created_at')
    .eq('school_id', accountId).eq('course_id', courseId).eq('state', 'pending')
    .order('created_at', { ascending: false }).order('id', { ascending: false }).range(from, to))
}

/**
 * Ids of the proposals about a student who was absent from the lesson the
 * summary is for. Only a lesson that has attendance rows says anyone was absent.
 */
export async function absentProposalIds(accountId: string, rows: ProposalRow[]): Promise<Set<string>> {
  const lessonIds = [...new Set(rows.filter((row) => row.source === 'lesson_summary' && row.source_id).map((row) => row.source_id as string))]
  if (!lessonIds.length) return new Set()
  const present = new Map<string, Set<string>>()
  for (const part of chunks(lessonIds, 100)) {
    const records = await selectAll<{ live_class_id: string; student_id: string }>((from, to) => db.from('attendance_records')
      .select('live_class_id, student_id').eq('school_id', accountId).in('live_class_id', part)
      .order('id', { ascending: true }).range(from, to))
    for (const record of records) present.set(record.live_class_id, (present.get(record.live_class_id) || new Set()).add(record.student_id))
  }
  return new Set(rows.filter((row) => {
    if (row.source !== 'lesson_summary' || !row.source_id) return false
    const there = present.get(row.source_id)
    return Boolean(there && there.size > 0 && !there.has(row.student_id))
  }).map((row) => row.id))
}

/** The pending proposals the tutor can act on: expired ones are dropped first, absent students are left out. */
export async function loadReviewableProposals(accountId: string, courseId: string): Promise<{ rows: ProposalRow[]; absent: Set<string>; all: ProposalRow[] }> {
  await expireStaleProposals(accountId, courseId)
  const all = await loadPendingProposals(accountId, courseId)
  const absent = await absentProposalIds(accountId, all)
  return { rows: all.filter((row) => !absent.has(row.id)), absent, all }
}

export type ProposalOut = {
  id: string
  topic_id: string
  topic_title: string
  module_title: string
  student_id: string
  student: { first_name: string; last_name: string }
  current_status: TopicStatus
  proposed_status: ProposableStatus
  source: ProposalSource
  source_label: string
  source_id: string | null
  created_at: string
  /** Accepting would replace a status the tutor set by hand ("Replaces your choice from 3 Dec"). */
  replaces_hand_choice: boolean
  replaces_since: string | null
  /** An older proposal for the same topic and student, shown under the newest one. */
  superseded: boolean
  superseded_by: string | null
}

/** The rows of the Review changes sheet, newest topic and student first, older proposals under their newest. */
export function describeProposals(rows: ProposalRow[], tree: PlanTree, statuses: StatusRow[], people: Map<string, PersonCard>): ProposalOut[] {
  const topics = new Map(tree.topics.map((topic) => [topic.id, topic]))
  const modules = new Map(tree.modules.map((module) => [module.id, module]))
  const current = new Map(statuses.map((row) => [`${row.topic_id}|${row.student_id}`, row]))
  return orderProposals(rows).flatMap((row) => {
    const topic = topics.get(row.topic_id)
    if (!topic) return []
    const now = current.get(`${row.topic_id}|${row.student_id}`)
    const replace = replacesHandChoice(now, row.proposed_status)
    const person = people.get(row.student_id)
    return [{
      id: row.id,
      topic_id: row.topic_id,
      topic_title: topic.title,
      module_title: modules.get(topic.module_id)?.title ?? '',
      student_id: row.student_id,
      student: { first_name: person?.first_name ?? '', last_name: person?.last_name ?? '' },
      current_status: (now?.status ?? 'none') as TopicStatus,
      proposed_status: row.proposed_status,
      source: row.source,
      source_label: SOURCE_LABELS[row.source],
      source_id: row.source_id,
      created_at: row.created_at,
      replaces_hand_choice: replace.replaces,
      replaces_since: replace.since,
      superseded: row.superseded,
      superseded_by: row.superseded_by,
    } satisfies ProposalOut]
  })
}

export type PlannedChange = {
  topic_id: string
  student_id: string
  status: ProposableStatus
  source: ProposalSource
  source_id: string | null
  why: null
  proposal_ids: string[]
  withdraw_ids: string[]
}

export type SkipReason = 'not_pending' | 'absent' | 'superseded'

/**
 * Which of the requested proposals to accept. Per topic and student only the
 * newest proposal is written, and the older ones it supersedes are withdrawn
 * with it, so two proposals make one change. A request for an older proposal
 * alone is skipped (its newer one has not been accepted). A proposal that is
 * not pending, or is about an absent student, is skipped.
 */
export function planAcceptance(pending: ProposalRow[], absent: Set<string>, requested: string[]): { changes: PlannedChange[]; skipped: Array<{ id: string; reason: SkipReason }> } {
  const visible = orderProposals(pending.filter((row) => !absent.has(row.id)))
  const byId = new Map(visible.map((row) => [row.id, row]))
  const pendingIds = new Set(pending.map((row) => row.id))
  const ids = [...new Set(requested)]
  const changes: PlannedChange[] = []
  const skipped: Array<{ id: string; reason: SkipReason }> = []
  for (const id of ids) {
    const row = byId.get(id)
    if (!row) {
      skipped.push({ id, reason: pendingIds.has(id) ? 'absent' : 'not_pending' })
      continue
    }
    if (row.superseded) {
      if (!ids.includes(row.superseded_by as string)) skipped.push({ id, reason: 'superseded' })
      continue
    }
    changes.push({
      topic_id: row.topic_id,
      student_id: row.student_id,
      status: row.proposed_status,
      source: row.source,
      source_id: row.source_id,
      why: null,
      proposal_ids: [row.id],
      withdraw_ids: visible.filter((other) => other.superseded_by === row.id).map((other) => other.id),
    })
  }
  return { changes, skipped }
}

/** Writes the accepted statuses, their history and the proposals' new state in one database call. */
export async function acceptProposals(accountId: string, courseId: string, actorId: string, requested: string[]) {
  const { all, absent } = await loadReviewableProposals(accountId, courseId)
  const plan = planAcceptance(all, absent, requested)
  if (plan.changes.length) {
    const { error } = await db.rpc('apply_topic_status_changes', { p_school_id: accountId, p_course_id: courseId, p_actor: actorId, p_changes: plan.changes })
    if (error) throw error
  }
  return { accepted: plan.changes.length, skipped: plan.skipped }
}

/**
 * Which proposals to close when the tutor dismisses some: the ones asked for,
 * and the older ones listed under a dismissed newest, so they cannot come
 * back as a row of their own.
 */
export function planDismissal(pending: ProposalRow[], absent: Set<string>, requested: string[]): string[] {
  const visible = orderProposals(pending.filter((row) => !absent.has(row.id)))
  const wanted = new Set(requested)
  const close = new Set<string>()
  for (const row of visible) {
    if (wanted.has(row.id)) close.add(row.id)
    if (row.superseded && row.superseded_by && wanted.has(row.superseded_by)) close.add(row.id)
  }
  return [...close]
}

export async function dismissProposals(accountId: string, courseId: string, actorId: string, requested: string[]): Promise<number> {
  const { all, absent } = await loadReviewableProposals(accountId, courseId)
  const ids = planDismissal(all, absent, requested)
  if (!ids.length) return 0
  const closed = rethrow(await db.from('topic_status_proposals')
    .update({ state: 'dismissed', decided_by: actorId, decided_at: new Date().toISOString() })
    .eq('school_id', accountId).eq('course_id', courseId).eq('state', 'pending').in('id', ids).select('id')) as Array<{ id: string }> | null
  return (closed || []).length
}
