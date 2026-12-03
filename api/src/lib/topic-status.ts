/*
 * The topic status model (04 "Topic status model"), as pure rules with no
 * database in them, so each rule has one place and one test.
 *
 * One status per student per topic: none, Next, Taught, Needs work, Knows it.
 * Covered means Taught or Knows it. A hand change wins over everything and is
 * never replaced without the tutor seeing it. Progress counts topics, and a
 * group's bar is the average of its students.
 */

export const TOPIC_STATUSES = ['none', 'next', 'taught', 'needs_work', 'knows_it'] as const
export type TopicStatus = (typeof TOPIC_STATUSES)[number]

/** What an automated source may propose. Next and none are only ever set by hand. */
export const PROPOSABLE_STATUSES = ['taught', 'needs_work', 'knows_it'] as const
export type ProposableStatus = (typeof PROPOSABLE_STATUSES)[number]

export const PROPOSAL_SOURCES = ['lesson_summary', 'starting_check', 'homework', 'quiz'] as const
export type ProposalSource = (typeof PROPOSAL_SOURCES)[number]
export type StatusSource = 'by_hand' | ProposalSource

/** The Next strip shows at most this many topics per student. */
export const NEXT_LIMIT = 5
/** A proposal nobody reviewed in this many days is dropped (CRS-08). */
export const PROPOSAL_EXPIRY_DAYS = 30

/** Words for "last change" lines: "Needs work · from the starting check · 26 Nov". */
export const SOURCE_LABELS: Record<StatusSource, string> = {
  by_hand: 'set by hand',
  lesson_summary: 'from a lesson summary',
  starting_check: 'from the starting check',
  homework: 'from homework',
  quiz: 'from a quiz',
}

export const isCovered = (status: string | null | undefined) => status === 'taught' || status === 'knows_it'

export type LastChange = { source: StatusSource; source_label: string; changed_at: string; why: string | null }

export function lastChange(row: { source: string; changed_at: string; why?: string | null }): LastChange {
  const source = (row.source in SOURCE_LABELS ? row.source : 'by_hand') as StatusSource
  return { source, source_label: SOURCE_LABELS[source], changed_at: row.changed_at, why: row.why ?? null }
}

export type Progress = {
  covered: number
  total: number
  percent: number
  students: number
  /** True when more than one student is averaged. */
  average: boolean
}

/**
 * Topics covered of topics in the plan. For one student it is their count; for
 * a group it is the average of the students' counts, rounded to a whole topic.
 */
export function progressOf(coveredPerStudent: number[], total: number): Progress {
  const students = coveredPerStudent.length
  if (students === 0 || total === 0) return { covered: 0, total, percent: 0, students, average: students > 1 }
  const mean = coveredPerStudent.reduce((sum, count) => sum + count, 0) / students
  const covered = Math.min(total, Math.round(mean))
  return { covered, total, percent: Math.round((mean / total) * 100), students, average: students > 1 }
}

export type ModuleState = 'not_started' | 'in_progress' | 'complete'

/**
 * A module is Complete when every topic is covered for the viewed student (or
 * for every student in the Everyone view), In progress once any topic has a
 * status other than none, and Not started otherwise.
 */
export function moduleState(topicCount: number, coveredEverywhere: number, touched: number): ModuleState {
  if (topicCount > 0 && coveredEverywhere === topicCount) return 'complete'
  return touched > 0 ? 'in_progress' : 'not_started'
}

export type StatusRow = { topic_id: string; student_id: string; status: string; source: string; next_position: number | null; changed_at: string; why: string | null }

/**
 * Proposals show newest first for one topic and student; older waiting rows
 * for the same pair are marked superseded and listed under it (04 CRS-08
 * rule 3). Returns rows in display order: groups ordered by their newest row,
 * newest first inside each group.
 */
export function orderProposals<T extends { id: string; topic_id: string; student_id: string; created_at: string }>(rows: T[]): Array<T & { superseded: boolean; superseded_by: string | null }> {
  const newestFirst = [...rows].sort((a, b) => (a.created_at < b.created_at ? 1 : a.created_at > b.created_at ? -1 : a.id < b.id ? 1 : -1))
  const groups = new Map<string, T[]>()
  for (const row of newestFirst) {
    const key = `${row.topic_id}|${row.student_id}`
    groups.set(key, [...(groups.get(key) || []), row])
  }
  const out: Array<T & { superseded: boolean; superseded_by: string | null }> = []
  for (const group of groups.values()) {
    group.forEach((row, index) => out.push({ ...row, superseded: index > 0, superseded_by: index > 0 ? group[0].id : null }))
  }
  return out
}

/**
 * Whether accepting a proposal would replace something the tutor set by hand
 * (marked "Replaces your choice from 3 Dec"). Same status, or no row, replaces nothing.
 */
export function replacesHandChoice(current: { status: string; source: string; changed_at: string } | undefined, proposed: string): { replaces: boolean; since: string | null } {
  if (!current || current.source !== 'by_hand' || current.status === proposed) return { replaces: false, since: null }
  return { replaces: true, since: current.changed_at }
}
