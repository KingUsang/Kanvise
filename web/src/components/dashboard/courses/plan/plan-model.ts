import type { CoursePlan, LastChange, ModuleState, PlanModule, PlanStudent, ProposalRow, TopicStatus } from '@/lib/course-plan-api'

/*
 * The words and the arithmetic of the Course plan screens (04 CRS-04). Pure
 * functions, so each rule has one place and one test.
 */

/** The five choices in the chip menu, in the order the menu shows them. */
export const STATUS_CHOICES: TopicStatus[] = ['none', 'next', 'taught', 'needs_work', 'knows_it']

/** "Not yet" is the word for no status (04: grey on hover and focus; for screen readers "No status"). */
export const STATUS_LABEL: Record<TopicStatus, string> = {
  none: 'Not yet',
  next: 'Next',
  taught: 'Taught',
  needs_work: 'Needs work',
  knows_it: 'Knows it',
}

/** What a screen reader says for a topic with no status. */
export const statusSpokenLabel = (status: TopicStatus) => (status === 'none' ? 'No status' : STATUS_LABEL[status])

export const MODULE_STATE_LABEL: Record<ModuleState, string> = {
  not_started: 'Not started',
  in_progress: 'In progress',
  complete: 'Complete',
}

export const plural = (count: number, one: string, many = `${one}s`) => `${count} ${count === 1 ? one : many}`

/** "8 modules · 32 topics · 96 objectives". */
export function countsLine(counts: { modules: number; topics: number; objectives: number }) {
  return `${plural(counts.modules, 'module')} · ${plural(counts.topics, 'topic')} · ${plural(counts.objectives, 'objective')}`
}

/** "8 modules · 32 topics", the line on each plan in the copy dialog. */
export const shortCountsLine = (counts: { modules: number; topics: number }) => `${plural(counts.modules, 'module')} · ${plural(counts.topics, 'topic')}`

/** "12 of 32 topics covered". */
export const coveredLine = (covered: number, total: number) => `${covered} of ${total} ${total === 1 ? 'topic' : 'topics'} covered`

export const percentOf = (covered: number, total: number) => (total <= 0 ? 0 : Math.round((covered / total) * 100))

/** The plan's level line: "Mathematics · High School", or the subject alone. */
export const planTitle = (course: Pick<CoursePlan['course'], 'subject' | 'level' | 'name'>) => [course.subject, course.level].filter(Boolean).join(' · ') || course.name

/**
 * How many of `segments` are filled for `covered` of `total`, as a number
 * with a fraction (the last filled segment can be partly full).
 */
export function segmentFill(covered: number, total: number, segments: number) {
  if (total <= 0 || segments <= 0) return 0
  return Math.min(segments, Math.max(0, (covered / total) * segments))
}

/** Segments in the header bar: one per module, between 1 and 12. */
export const segmentCount = (modules: number) => Math.max(1, Math.min(12, modules))

/**
 * The six-segment mini bar of a module: filled segments for `covered` of
 * `count` topics. Never full until every topic is covered and never empty once
 * one is, so the bar and "3 of 6" agree.
 */
export function miniBarFilled(covered: number, count: number) {
  if (count <= 0 || covered <= 0) return 0
  if (covered >= count) return 6
  return Math.min(5, Math.max(1, Math.round((covered / count) * 6)))
}

export const firstNameOf = (person: { first_name: string; last_name: string }) => person.first_name.trim() || person.last_name.trim() || 'Student'
export const fullNameOf = (person: { first_name: string; last_name: string }) => `${person.first_name} ${person.last_name}`.trim() || 'Student'
export const initialsOf = (person: { first_name: string; last_name: string }) => `${person.first_name.trim()[0] ?? ''}${person.last_name.trim()[0] ?? ''}`.toUpperCase() || '?'

/** "26 Nov", the date in the last-change line. */
export function shortDate(iso: string) {
  const date = new Date(iso)
  if (Number.isNaN(date.getTime())) return ''
  return date.toLocaleDateString('en-GB', { day: 'numeric', month: 'short' })
}

/** "Needs work · from the starting check · 26 Nov" (04 History). Null when nothing was ever set. */
export function lastChangeLine(status: TopicStatus, change: LastChange | null) {
  if (!change) return null
  return [STATUS_LABEL[status], change.source_label, shortDate(change.changed_at)].filter(Boolean).join(' · ')
}

/** "Casey and Alex have different next topics." */
export function differentNextLine(students: PlanStudent[]) {
  const names = students.map(firstNameOf)
  if (names.length === 0) return 'Students have different next topics.'
  if (names.length === 2) return `${names[0]} and ${names[1]} have different next topics.`
  return 'Students have different next topics.'
}

/** "From Casey's starting check" in a Review changes row. */
export function proposalSourceLine(row: Pick<ProposalRow, 'source' | 'student'>) {
  const name = row.student.first_name.trim() || 'the student'
  const owner = name.endsWith('s') ? `${name}'` : `${name}'s`
  const what = { starting_check: 'starting check', lesson_summary: 'lesson summary', homework: 'homework', quiz: 'quiz' }[row.source]
  return `From ${owner} ${what}`
}

/** Moves `id` to the 0-based `toIndex`, then numbers `position` 1, 2, 3 again. */
export function reorder<T extends { id: string; position: number }>(items: T[], id: string, toIndex: number): T[] {
  const from = items.findIndex((item) => item.id === id)
  if (from < 0) return items
  const target = Math.max(0, Math.min(items.length - 1, toIndex))
  if (from === target) return items
  const next = items.slice()
  const [moved] = next.splice(from, 1)
  next.splice(target, 0, moved)
  return next.map((item, index) => ({ ...item, position: index + 1 }))
}

/** The plan with a module or topic moved, for showing the move before the server answers. */
export function withMove(plan: CoursePlan, kind: 'module' | 'topic', id: string, toIndex: number): CoursePlan {
  if (kind === 'module') return { ...plan, modules: reorder(plan.modules, id, toIndex) }
  return {
    ...plan,
    modules: plan.modules.map((module) => (module.topics.some((topic) => topic.id === id) ? { ...module, topics: reorder(module.topics, id, toIndex) } : module)),
  }
}

/** The Next strip with a topic moved. */
export function withNextMove(plan: CoursePlan, topicId: string, toIndex: number): CoursePlan {
  const from = plan.next.findIndex((item) => item.topic_id === topicId)
  if (from < 0) return plan
  const target = Math.max(0, Math.min(plan.next.length - 1, toIndex))
  const next = plan.next.slice()
  const [moved] = next.splice(from, 1)
  next.splice(target, 0, moved)
  return { ...plan, next }
}

/** The text copied by Export › Copy as text: modules, topics and objectives, no statuses (04). */
export function planAsText(title: string, modules: PlanModule[]) {
  const lines: string[] = [title, '']
  modules.forEach((module, index) => {
    lines.push(`${index + 1}. ${module.title}`)
    if (module.description) lines.push(`   ${module.description}`)
    module.topics.forEach((topic) => {
      lines.push(`   - ${topic.title}`)
      topic.objectives.forEach((objective) => lines.push(`      * ${objective.text}`))
    })
    lines.push('')
  })
  return lines.join('\n').trimEnd()
}

/** Whether a student's status counts as covered (Taught or Knows it). */
export const isCovered = (status: TopicStatus | null | undefined) => status === 'taught' || status === 'knows_it'
