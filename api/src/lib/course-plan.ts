import { supabase } from './supabase'
import { chunks, rethrow, taughtCourseIds, COURSE_COLUMNS, type CourseRow } from './product-courses'
import {
  isCovered,
  lastChange,
  moduleState,
  NEXT_LIMIT,
  progressOf,
  type LastChange,
  type ModuleState,
  type Progress,
  type StatusRow,
  type TopicStatus,
} from './topic-status'

/*
 * Course plan data (04 CRS-04): reading a plan with each student's statuses,
 * the numbers behind the lists and the Summary card, and the plans a course
 * can copy. Every query is scoped to the account. Reads that can pass 1,000
 * rows (statuses, objectives) are paged, because the data API silently cuts
 * a longer answer at 1,000.
 */

const db = supabase as any

export const PLAN_LIMITS = { modules: 50, topics: 100, objectives: 30 } as const
const PAGE = 1000
const MAX_COURSES = 2000

export type PlanStatus = 'draft' | 'active' | 'archived'
export type PlanRow = { id: string; course_id: string; status: PlanStatus; copied_from_plan_id: string | null; created_at: string }
export type ModuleRow = { id: string; plan_id: string; title: string; description: string | null; why_this_order?: string | null; is_edited?: boolean; position: number }
export type TopicRow = { id: string; module_id: string; title: string; position: number; seed_key: string | null }
export type ObjectiveRow = { id: string; topic_id: string; text: string; position: number }
export type PlanTree = { modules: ModuleRow[]; topics: TopicRow[]; objectives: ObjectiveRow[] }

/** Reads every page of a query, 1,000 rows at a time. The query must have a stable order. */
export async function selectAll<T>(page: (from: number, to: number) => PromiseLike<{ data: T[] | null; error: unknown }>): Promise<T[]> {
  const out: T[] = []
  for (let from = 0; ; from += PAGE) {
    const { data, error } = await page(from, from + PAGE - 1)
    if (error) throw error
    out.push(...(data || []))
    if (!data || data.length < PAGE) break
  }
  return out
}

/** A plan reads as Archived while its course is archived, and again as it was when the course is restored. */
export function effectivePlanStatus(plan: PlanStatus, courseStatus: string): PlanStatus {
  return courseStatus === 'archived' ? 'archived' : plan
}

export async function loadPlan(accountId: string, courseId: string): Promise<PlanRow | null> {
  return rethrow(await db.from('course_plans').select('id, course_id, status, copied_from_plan_id, created_at')
    .eq('school_id', accountId).eq('course_id', courseId).maybeSingle()) as PlanRow | null
}

export async function loadPlanTree(accountId: string, plan: PlanRow): Promise<PlanTree> {
  const modules = await selectAll<ModuleRow>((from, to) => db.from('plan_modules').select('id, plan_id, title, description, why_this_order, is_edited, position')
    .eq('school_id', accountId).eq('plan_id', plan.id).order('position', { ascending: true }).range(from, to))
  const topics = await selectAll<TopicRow>((from, to) => db.from('plan_topics').select('id, module_id, title, position, seed_key')
    .eq('school_id', accountId).eq('course_id', plan.course_id).order('id', { ascending: true }).range(from, to))
  const objectives: ObjectiveRow[] = []
  for (const part of chunks(topics.map((topic) => topic.id), 100)) {
    objectives.push(...await selectAll<ObjectiveRow>((from, to) => db.from('plan_objectives').select('id, topic_id, text, position')
      .eq('school_id', accountId).in('topic_id', part).order('id', { ascending: true }).range(from, to)))
  }
  return { modules, topics, objectives }
}

export async function loadStatusRows(accountId: string, courseId: string): Promise<StatusRow[]> {
  return selectAll<StatusRow>((from, to) => db.from('topic_statuses')
    .select('topic_id, student_id, status, source, next_position, changed_at, why')
    .eq('school_id', accountId).eq('course_id', courseId)
    .order('topic_id', { ascending: true }).order('student_id', { ascending: true }).range(from, to))
}

export type PlanStat = {
  course_id: string
  plan_id: string
  plan_status: PlanStatus
  modules: number
  topics: number
  objectives: number
  students: Array<{ student_id: string; covered: number }>
}

/** Counts and per-student covered topics for the courses that have a plan, in one database call. */
export async function loadPlanStats(accountId: string, courseIds: string[]): Promise<Map<string, PlanStat>> {
  const stats = new Map<string, PlanStat>()
  for (const part of chunks(courseIds, 100)) {
    const { data, error } = await db.rpc('course_plan_stats', { p_school_id: accountId, p_course_ids: part })
    if (error) throw error
    for (const row of (Array.isArray(data) ? data : []) as PlanStat[]) stats.set(row.course_id, row)
  }
  return stats
}

/** What the course list and the Summary card show: topics covered of topics, averaged over the students. */
export function progressFromStat(stat: PlanStat | undefined): Progress | null {
  if (!stat) return null
  return progressOf(stat.students.map((student) => student.covered), stat.topics)
}

// ---------------------------------------------------------------------------
// The plan as the Course plan tab shows it
// ---------------------------------------------------------------------------

export type ViewStudent = { id: string }

export type TopicOut = {
  id: string
  title: string
  position: number
  objectives: Array<{ id: string; text: string; position: number }>
  /** The viewed student's status; null in the Everyone view. */
  status: TopicStatus | null
  last_change: LastChange | null
  /** Everyone view: each student's status, and how many cover the topic. */
  statuses?: Array<{ student_id: string; status: TopicStatus; last_change: LastChange | null }>
  covered_count?: number
  student_count?: number
}

export type ModuleOut = {
  id: string
  title: string
  description: string | null
  why_this_order: string | null
  is_edited: boolean
  position: number
  state: ModuleState
  topic_count: number
  /** Topics covered for the viewed student, or for every student in the Everyone view. */
  covered_count: number
  topics: TopicOut[]
}

export type NextItem = { topic_id: string; title: string; module_id: string; module_title: string }

export type PlanView = {
  modules: ModuleOut[]
  next: NextItem[]
  next_differs: boolean
  progress: Progress
  per_student: Array<{ student_id: string; covered: number }>
}

/**
 * Puts the tree and the statuses together for one student or for Everyone.
 * Statuses of people who are not in `students` are ignored, so a student who
 * left the course never counts.
 */
export function assemblePlanView(input: { tree: PlanTree; statuses: StatusRow[]; students: ViewStudent[]; view: string }): PlanView {
  const { tree, view } = input
  const everyone = view === 'everyone'
  const allIds = input.students.map((student) => student.id)
  const viewed = everyone ? allIds : [view]
  const byKey = new Map<string, StatusRow>()
  for (const row of input.statuses) if (allIds.includes(row.student_id)) byKey.set(`${row.topic_id}|${row.student_id}`, row)
  const statusOf = (topicId: string, studentId: string): TopicStatus => (byKey.get(`${topicId}|${studentId}`)?.status ?? 'none') as TopicStatus
  const changeOf = (topicId: string, studentId: string) => {
    const row = byKey.get(`${topicId}|${studentId}`)
    return row ? lastChange(row) : null
  }

  const objectivesByTopic = new Map<string, ObjectiveRow[]>()
  for (const objective of tree.objectives) objectivesByTopic.set(objective.topic_id, [...(objectivesByTopic.get(objective.topic_id) || []), objective])
  const topicsByModule = new Map<string, TopicRow[]>()
  for (const topic of tree.topics) topicsByModule.set(topic.module_id, [...(topicsByModule.get(topic.module_id) || []), topic])
  const byPosition = <T extends { position: number; id: string }>(a: T, b: T) => a.position - b.position || a.id.localeCompare(b.id)

  const nextTitles: NextItem[] = []
  const modules: ModuleOut[] = [...tree.modules].sort(byPosition).map((module) => {
    const topics = [...(topicsByModule.get(module.id) || [])].sort(byPosition)
    let coveredEverywhere = 0
    let touched = 0
    const topicOut = topics.map((topic): TopicOut => {
      const base = {
        id: topic.id,
        title: topic.title,
        position: topic.position,
        objectives: [...(objectivesByTopic.get(topic.id) || [])].sort(byPosition).map((o) => ({ id: o.id, text: o.text, position: o.position })),
      }
      const coveredBy = viewed.filter((id) => isCovered(statusOf(topic.id, id))).length
      if (viewed.length > 0 && coveredBy === viewed.length) coveredEverywhere += 1
      if (viewed.some((id) => statusOf(topic.id, id) !== 'none')) touched += 1
      if (everyone) {
        return {
          ...base,
          status: null,
          last_change: null,
          statuses: allIds.map((id) => ({ student_id: id, status: statusOf(topic.id, id), last_change: changeOf(topic.id, id) })),
          covered_count: coveredBy,
          student_count: viewed.length,
        }
      }
      return { ...base, status: statusOf(topic.id, view), last_change: changeOf(topic.id, view) }
    })
    for (const topic of topics) nextTitles.push({ topic_id: topic.id, title: topic.title, module_id: module.id, module_title: module.title })
    return {
      id: module.id,
      title: module.title,
      description: module.description,
      why_this_order: module.why_this_order ?? null,
      is_edited: Boolean(module.is_edited),
      position: module.position,
      state: moduleState(topics.length, coveredEverywhere, touched),
      topic_count: topics.length,
      covered_count: coveredEverywhere,
      topics: topicOut,
    }
  })

  // Plan order of every topic, for the tie-break in the Next strip.
  const planOrder = new Map(nextTitles.map((item, index) => [item.topic_id, index]))
  const nextRows = (studentId: string) => input.statuses
    .filter((row) => row.student_id === studentId && row.status === 'next' && planOrder.has(row.topic_id))
    .sort((a, b) => (a.next_position ?? 1e9) - (b.next_position ?? 1e9) || (planOrder.get(a.topic_id) as number) - (planOrder.get(b.topic_id) as number))
  const itemOf = (topicId: string) => nextTitles[planOrder.get(topicId) as number]

  let next: NextItem[]
  let differs = false
  if (everyone) {
    const perStudent = allIds.map((id) => nextRows(id))
    const shared = allIds.length === 0 ? [] : perStudent[0].map((row) => row.topic_id).filter((topicId) => perStudent.every((rows) => rows.some((row) => row.topic_id === topicId)))
    const place = (topicId: string) => perStudent.reduce((sum, rows) => sum + (rows.find((row) => row.topic_id === topicId)?.next_position ?? 0), 0)
    shared.sort((a, b) => place(a) - place(b) || (planOrder.get(a) as number) - (planOrder.get(b) as number))
    next = shared.slice(0, NEXT_LIMIT).map(itemOf)
    differs = perStudent.some((rows) => rows.some((row) => !shared.includes(row.topic_id)))
  } else {
    next = nextRows(view).slice(0, NEXT_LIMIT).map((row) => itemOf(row.topic_id))
  }

  const total = tree.topics.length
  const covered = allIds.map((id) => ({
    student_id: id,
    covered: tree.topics.filter((topic) => isCovered(statusOf(topic.id, id))).length,
  }))
  const progress = progressOf(viewed.map((id) => covered.find((row) => row.student_id === id)?.covered ?? 0), total)
  return { modules, next, next_differs: differs, progress, per_student: covered }
}

// ---------------------------------------------------------------------------
// Copying a plan, and the dependency summary before a removal
// ---------------------------------------------------------------------------

export type CopyNode = { title: string; description: string | null; topics: Array<{ title: string; objectives: string[] }> }

/** Modules, topics and objectives in order. Never statuses, lessons or links, and never the sample's fixture keys. */
export function copyStructure(tree: PlanTree): CopyNode[] {
  const byPosition = <T extends { position: number; id: string }>(a: T, b: T) => a.position - b.position || a.id.localeCompare(b.id)
  return [...tree.modules].sort(byPosition).map((module) => ({
    title: module.title,
    description: module.description,
    topics: tree.topics.filter((topic) => topic.module_id === module.id).sort(byPosition).map((topic) => ({
      title: topic.title,
      objectives: tree.objectives.filter((objective) => objective.topic_id === topic.id).sort(byPosition).map((objective) => objective.text),
    })),
  }))
}

export type CopySource = {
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

/**
 * The plans a course can start from (04 CRS-06): the caller's own courses with
 * a plan that has a topic; for an admin every course of the account, the sample
 * included. Never the course itself, and never another account's.
 */
export async function loadCopySources(accountId: string, caller: { isAdmin: boolean; userId: string }, exceptCourseId: string): Promise<CopySource[]> {
  let courses = (rethrow(await db.from('courses').select(COURSE_COLUMNS)
    .eq('school_id', accountId).eq('kind', 'course').order('created_at', { ascending: false }).limit(MAX_COURSES)) as CourseRow[] | null) || []
  courses = courses.filter((course) => course.id !== exceptCourseId)
  if (!caller.isAdmin) {
    const mine = new Set(await taughtCourseIds(accountId, caller.userId))
    courses = courses.filter((course) => mine.has(course.id) && !course.is_sample)
  }
  const stats = await loadPlanStats(accountId, courses.map((course) => course.id))
  return courses
    .map((course) => ({ course, stat: stats.get(course.id) }))
    .filter((row): row is { course: CourseRow; stat: PlanStat } => Boolean(row.stat) && (row.stat as PlanStat).topics > 0 && (row.stat as PlanStat).plan_status !== 'draft')
    .map(({ course, stat }): CopySource => ({
      course_id: course.id,
      name: course.name,
      subject: course.subject,
      level: course.level,
      colour: course.colour,
      is_sample: course.is_sample,
      archived: course.status === 'archived',
      modules: stat.modules,
      topics: stat.topics,
      objectives: stat.objectives,
    }))
    .sort((a, b) => Number(a.is_sample) - Number(b.is_sample) || a.name.localeCompare(b.name) || a.course_id.localeCompare(b.course_id))
}

export type ItemKind = 'module' | 'topic' | 'objective'

export type Dependencies = {
  /** Students with a status (other than none) on the topic, or on any topic of the module. */
  students: number
  topics_with_statuses: number
  /** Lessons and quiz questions link to topics from 4b and step 7; until then these are 0. */
  lessons: number
  quiz_questions: number
  in_use: boolean
}

/** What removing a module, topic or objective takes with it (04 CRS-04, "Removing a module or topic"). */
export async function planItemDependencies(accountId: string, courseId: string, tree: PlanTree, kind: ItemKind, itemId: string): Promise<Dependencies> {
  const none: Dependencies = { students: 0, topics_with_statuses: 0, lessons: 0, quiz_questions: 0, in_use: false }
  if (kind === 'objective') return none
  const topicIds = kind === 'topic' ? [itemId] : tree.topics.filter((topic) => topic.module_id === itemId).map((topic) => topic.id)
  const students = new Set<string>()
  const topics = new Set<string>()
  for (const part of chunks(topicIds, 100)) {
    const rows = await selectAll<{ topic_id: string; student_id: string }>((from, to) => db.from('topic_statuses').select('topic_id, student_id')
      .eq('school_id', accountId).eq('course_id', courseId).in('topic_id', part).neq('status', 'none')
      .order('topic_id', { ascending: true }).order('student_id', { ascending: true }).range(from, to))
    for (const row of rows) { students.add(row.student_id); topics.add(row.topic_id) }
  }
  const out = { ...none, students: students.size, topics_with_statuses: topics.size }
  return { ...out, in_use: out.students + out.lessons + out.quiz_questions > 0 }
}

/** The removed item with everything under it, as the Undo toast needs to put it back. */
export function snapshotOf(tree: PlanTree, kind: ItemKind, itemId: string): { parent_id: string; position: number; nodes: unknown[] } | null {
  const objectivesOf = (topicId: string) => tree.objectives.filter((o) => o.topic_id === topicId).sort((a, b) => a.position - b.position).map((o) => o.text)
  if (kind === 'objective') {
    const objective = tree.objectives.find((o) => o.id === itemId)
    return objective ? { parent_id: objective.topic_id, position: objective.position, nodes: [objective.text] } : null
  }
  if (kind === 'topic') {
    const topic = tree.topics.find((t) => t.id === itemId)
    return topic ? { parent_id: topic.module_id, position: topic.position, nodes: [{ title: topic.title, objectives: objectivesOf(topic.id) }] } : null
  }
  const module = tree.modules.find((m) => m.id === itemId)
  if (!module) return null
  const topics = tree.topics.filter((t) => t.module_id === module.id).sort((a, b) => a.position - b.position)
  return {
    parent_id: module.plan_id,
    position: module.position,
    nodes: [{ title: module.title, description: module.description, topics: topics.map((t) => ({ title: t.title, objectives: objectivesOf(t.id) })) }],
  }
}
