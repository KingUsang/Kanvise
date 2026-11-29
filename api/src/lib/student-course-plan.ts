import { supabase } from './supabase'
import { chunks, rethrow } from './product-courses'
import { selectAll } from './course-plan'

/*
 * What a student sees of a course plan (04 "What students see", 09 SA-08).
 *
 * Only the student's own statuses are read. Needs work is tutor-only: the
 * student gets Taught when the topic was ever Taught, otherwise no mark. The
 * 'why' lines, sources, proposals, history and every other student's rows are
 * never selected here, so they cannot reach the payload. A Draft plan is not
 * shown.
 */

const db = supabase as any

export type StudentTopicStatus = 'none' | 'next' | 'taught' | 'knows_it'

/** The one place Needs work is turned into something a student may see. */
export function studentFacingStatus(status: string, everTaught: boolean): StudentTopicStatus {
  if (status === 'taught' || status === 'knows_it' || status === 'next') return status
  if (status === 'needs_work' && everTaught) return 'taught'
  return 'none'
}

export type StudentPlanTopic = { id: string; title: string; status: StudentTopicStatus }
export type StudentPlanModule = { id: string; title: string; description: string | null; topics: StudentPlanTopic[] }
export type StudentPlan = {
  /** Topics Taught or Knows it, as the student sees them, of all topics. */
  covered: number
  total: number
  next_topic: string | null
  modules: StudentPlanModule[]
}

type ModuleRow = { id: string; plan_id: string; title: string; description: string | null; position: number }
type TopicRow = { id: string; module_id: string; course_id: string; title: string; position: number }
type StatusRow = { topic_id: string; course_id: string; status: string; next_position: number | null }

/**
 * The student's view of each course's Active plan, keyed by course id. A course
 * with no plan, or only a Draft, has no entry.
 */
export async function loadStudentPlans(accountId: string, studentId: string, courseIds: string[]): Promise<Map<string, StudentPlan>> {
  const plans = new Map<string, StudentPlan>()
  for (const part of chunks(courseIds)) {
    const planRows = (rethrow(await db.from('course_plans').select('id, course_id')
      .eq('school_id', accountId).eq('status', 'active').in('course_id', part)) as Array<{ id: string; course_id: string }> | null) || []
    if (!planRows.length) continue
    const planIds = planRows.map((plan) => plan.id)
    const activeCourseIds = planRows.map((plan) => plan.course_id)

    const modules = await selectAll<ModuleRow>((from, to) => db.from('plan_modules').select('id, plan_id, title, description, position')
      .eq('school_id', accountId).in('plan_id', planIds).order('position', { ascending: true }).order('id', { ascending: true }).range(from, to))
    const topics = await selectAll<TopicRow>((from, to) => db.from('plan_topics').select('id, module_id, course_id, title, position')
      .eq('school_id', accountId).in('course_id', activeCourseIds).order('id', { ascending: true }).range(from, to))
    // Only this student's rows, and only the columns a student may see.
    const statuses = await selectAll<StatusRow>((from, to) => db.from('topic_statuses').select('topic_id, course_id, status, next_position')
      .eq('school_id', accountId).eq('student_id', studentId).in('course_id', activeCourseIds).order('topic_id', { ascending: true }).range(from, to))
    const taughtEvents = await selectAll<{ topic_id: string | null }>((from, to) => db.from('topic_status_events').select('topic_id')
      .eq('school_id', accountId).eq('student_id', studentId).eq('event_type', 'changed').eq('new_status', 'taught')
      .in('course_id', activeCourseIds).order('id', { ascending: true }).range(from, to))

    const everTaught = new Set(taughtEvents.flatMap((row) => (row.topic_id ? [row.topic_id] : [])))
    const statusOf = new Map(statuses.map((row) => [row.topic_id, row]))

    for (const plan of planRows) {
      const planModules = modules.filter((module) => module.plan_id === plan.id)
      let covered = 0
      let total = 0
      const nexts: Array<{ position: number; title: string }> = []
      const out: StudentPlanModule[] = planModules.map((module) => {
        const moduleTopics = topics.filter((topic) => topic.module_id === module.id && topic.course_id === plan.course_id)
          .sort((a, b) => a.position - b.position || a.id.localeCompare(b.id))
        return {
          id: module.id,
          title: module.title,
          description: module.description,
          topics: moduleTopics.map((topic) => {
            const row = statusOf.get(topic.id)
            const status = row ? studentFacingStatus(row.status, everTaught.has(topic.id)) : 'none'
            total += 1
            if (status === 'taught' || status === 'knows_it') covered += 1
            if (status === 'next') nexts.push({ position: row?.next_position ?? Number.MAX_SAFE_INTEGER, title: topic.title })
            return { id: topic.id, title: topic.title, status }
          }),
        }
      })
      nexts.sort((a, b) => a.position - b.position)
      plans.set(plan.course_id, { covered, total, next_topic: nexts[0]?.title ?? null, modules: out })
    }
  }
  return plans
}
