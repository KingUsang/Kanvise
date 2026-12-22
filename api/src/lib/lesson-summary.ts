import { supabase } from './supabase'
import { chunks, loadStudentCards, rethrow } from './product-courses'
import { loadLessonStudentIds } from './lesson-classroom'
import { isModelLesson } from './one-off-lessons'

/*
 * Lesson summaries as the routes read them (08, 09 SA-05, 20 DM-10). Every change is a database function
 * (save_lesson_summary, complete_lesson_summary, reopen_lesson_summary, mark_lesson_missed); this file reads.
 *
 * Private notes rule (00 section 16): lesson notes are returned only by the staff reader below, and never by
 * the student reader.
 *
 * Homework seam: linked, published assignments are included in both summary readers. Student results are filtered
 * to the active account audience before the assignment's optional per-student target is applied.
 */

const db = supabase as any

/** The undo window after Complete (08 SM-04). The same number is in reopen_lesson_summary. */
export const SUMMARY_UNDO_MS = 5 * 60_000

export type SummaryLesson = { id: string; school_id: string; course_id: string | null; tutor_id: string; status: string; students_managed: boolean; plan_topic_id?: string | null }

type SummaryRow = {
  lesson_id: string
  status: 'draft' | 'complete'
  went_well: string
  work_on: string
  extra_covered: string[]
  per_student: boolean
  no_homework: boolean
  completed_at: string | null
  edited_at: string | null
  earlier_summary?: string | null
  kavi_draft_used?: boolean
}

type StudentRow = { student_id: string; went_well: string | null; work_on: string | null; include_anyway: boolean }
type MarkRow = { topic_id: string; student_id: string; mark: 'got_it' | 'needs_more_work' }
export type HomeworkSummaryItem = { id: string; title: string; deadline_at: string; status: 'open' | 'past_due' | 'closed' }

/** Who the summary is for. A student who did not join is left out unless Include anyway is on; if nobody joined, all are in. */
export async function loadSummaryAudience(lesson: SummaryLesson, overrides: StudentRow[]) {
  const [ids, attendance] = await Promise.all([
    loadLessonStudentIds({ id: lesson.id, school_id: lesson.school_id, course_id: lesson.course_id, students_managed: lesson.students_managed }),
    db.from('lesson_presence').select('person_id').eq('lesson_id', lesson.id).eq('role', 'student'),
  ])
  if (attendance.error) throw attendance.error
  const came = new Set((attendance.data || []).map((row: { person_id: string }) => row.person_id))
  const include = new Set(overrides.filter((row) => row.include_anyway).map((row) => row.student_id))
  const cards = await loadStudentCards(lesson.school_id, ids)
  return {
    nobodyCame: came.size === 0,
    students: ids.flatMap((id) => {
      const card = cards.get(id)
      if (!card) return []
      const joined = came.has(id)
      return [{ id, first_name: card.first_name, last_name: card.last_name, joined, included: came.size === 0 || joined || include.has(id) }]
    }).sort((a, b) => `${a.first_name} ${a.last_name}`.localeCompare(`${b.first_name} ${b.last_name}`) || a.id.localeCompare(b.id)),
  }
}

async function loadChildren(accountId: string, lessonId: string) {
  const memberships = await db.from('account_memberships').select('person_id')
    .eq('school_id', accountId).eq('role', 'learner').eq('status', 'active')
  if (memberships.error) throw memberships.error
  const activeIds = (memberships.data || []).map((row: { person_id: string }) => row.person_id)
  const [topics, marks, students] = await Promise.all([
    db.from('lesson_summary_topics').select('topic_id').eq('lesson_id', lessonId),
    activeIds.length
      ? db.from('lesson_summary_marks').select('topic_id, student_id, mark').eq('lesson_id', lessonId).in('student_id', activeIds)
      : { data: [], error: null },
    activeIds.length
      ? db.from('lesson_summary_students').select('student_id, went_well, work_on, include_anyway').eq('lesson_id', lessonId).in('student_id', activeIds)
      : { data: [], error: null },
  ])
  for (const result of [topics, marks, students]) if (result.error) throw result.error
  return {
    topicIds: (topics.data || []).map((row: { topic_id: string }) => row.topic_id) as string[],
    marks: (marks.data || []) as MarkRow[],
    students: (students.data || []) as StudentRow[],
  }
}

async function loadSummaryRow(accountId: string, lessonId: string) {
  return rethrow(await db.from('lesson_summaries').select('lesson_id, status, went_well, work_on, extra_covered, per_student, no_homework, completed_at, edited_at, earlier_summary, kavi_draft_used')
    .eq('school_id', accountId).eq('lesson_id', lessonId).maybeSingle()) as SummaryRow | null
}

async function loadLessonHomework(accountId: string, lessonId: string, studentId?: string): Promise<HomeworkSummaryItem[]> {
  const result = await db.from('assignments')
    .select('id, title, deadline_at, closed_at, for_student_ids')
    .eq('school_id', accountId)
    .eq('lesson_id', lessonId)
    .eq('is_published', true)
    .order('deadline_at', { ascending: true })
  if (result.error) throw result.error
  const now = Date.now()
  return ((result.data || []) as Array<{ id: string; title: string; deadline_at: string; closed_at: string | null; for_student_ids: string[] | null }>)
    .filter((row) => !studentId || !row.for_student_ids || row.for_student_ids.includes(studentId))
    .map((row) => ({
      id: row.id,
      title: row.title,
      deadline_at: row.deadline_at,
      status: row.closed_at ? 'closed' : new Date(row.deadline_at).getTime() < now ? 'past_due' : 'open',
    }))
}

type PlanTopic = { id: string; title: string; module_title: string; position: number; objectives: Array<{ id: string; text: string; ticked_in_lesson: boolean }> }

/** The course plan's topics with their objectives, in plan order, for the What we covered picker. */
async function loadPlanTopics(accountId: string, courseId: string, ticked: Set<string>): Promise<PlanTopic[]> {
  const plan = rethrow(await db.from('course_plans').select('id').eq('school_id', accountId).eq('course_id', courseId).maybeSingle()) as { id: string } | null
  if (!plan) return []
  const modules = (rethrow(await db.from('plan_modules').select('id, title, position').eq('school_id', accountId).eq('plan_id', plan.id)) as Array<{ id: string; title: string; position: number }> | null) || []
  const topics = (rethrow(await db.from('plan_topics').select('id, module_id, title, position').eq('school_id', accountId).eq('course_id', courseId)) as Array<{ id: string; module_id: string; title: string; position: number }> | null) || []
  const objectives: Array<{ id: string; topic_id: string; text: string; position: number }> = []
  for (const part of chunks(topics.map((topic) => topic.id))) {
    objectives.push(...((rethrow(await db.from('plan_objectives').select('id, topic_id, text, position').eq('school_id', accountId).in('topic_id', part)) as typeof objectives | null) || []))
  }
  const moduleOf = new Map(modules.map((module) => [module.id, module]))
  return topics
    .sort((a, b) => (moduleOf.get(a.module_id)?.position ?? 0) - (moduleOf.get(b.module_id)?.position ?? 0) || a.position - b.position)
    .map((topic, index) => ({
      id: topic.id,
      title: topic.title,
      module_title: moduleOf.get(topic.module_id)?.title ?? '',
      position: index + 1,
      objectives: objectives.filter((objective) => objective.topic_id === topic.id).sort((a, b) => a.position - b.position)
        .map((objective) => ({ id: objective.id, text: objective.text, ticked_in_lesson: ticked.has(objective.id) })),
    }))
}

export type SummaryState = 'unavailable' | 'awaiting' | 'missed' | 'closed' | 'complete'

/** What the staff screens (editor, Summary tab) read. Includes lesson notes. */
export async function loadStaffSummary(lesson: SummaryLesson & { title: string }) {
  const accountId = lesson.school_id
  const [recap, summary, children, tickRows, notes, homework] = await Promise.all([
    rethrow(await db.from('live_class_recaps').select('published_at, closed_without_summary, closed_reason, closed_note, missed_at, missed_let_know')
      .eq('school_id', accountId).eq('live_class_id', lesson.id).maybeSingle()) as { published_at: string | null; closed_without_summary: boolean; closed_reason: string | null; closed_note: string | null; missed_at: string | null; missed_let_know: boolean } | null,
    loadSummaryRow(accountId, lesson.id),
    loadChildren(accountId, lesson.id),
    db.from('lesson_objective_ticks').select('objective_id').eq('school_id', accountId).eq('lesson_id', lesson.id),
    rethrow(await db.from('lesson_notes').select('body, updated_at').eq('school_id', accountId).eq('lesson_id', lesson.id).maybeSingle()) as { body: string; updated_at: string } | null,
    loadLessonHomework(accountId, lesson.id),
  ])
  if (tickRows.error) throw tickRows.error
  const ticked = new Set<string>((tickRows.data || []).map((row: { objective_id: string }) => row.objective_id))
  const ended = lesson.status === 'completed' || lesson.status === 'interrupted'
  const state: SummaryState = !ended || !isModelLesson(lesson) ? 'unavailable'
    : recap?.missed_at ? 'missed'
      : recap?.closed_without_summary ? 'closed'
        : summary?.status === 'complete' ? 'complete' : 'awaiting'
  const audience = await loadSummaryAudience(lesson, children.students)
  const topics = lesson.course_id ? await loadPlanTopics(accountId, lesson.course_id, ticked) : []

  // The topics the classroom ticks point to (an objective ticked in the lesson ticks its topic here, 08 SM-01).
  const fromLesson = topics.filter((topic) => topic.objectives.some((objective) => objective.ticked_in_lesson)).map((topic) => topic.id)

  const outcomes = summary?.status === 'complete'
    ? ((rethrow(await db.from('topic_status_proposals').select('topic_id, student_id, proposed_status, state')
      .eq('school_id', accountId).eq('source', 'lesson_summary').eq('source_id', lesson.id).in('state', ['pending', 'accepted'])) as Array<{ topic_id: string; student_id: string; proposed_status: string; state: string }> | null) || [])
    : []
  let planCovered = 0
  if (lesson.course_id && topics.length) {
    const rows = (rethrow(await db.from('topic_statuses').select('topic_id, status').eq('school_id', accountId).eq('course_id', lesson.course_id).in('status', ['taught', 'knows_it'])) as Array<{ topic_id: string; status: string }> | null) || []
    planCovered = new Set(rows.map((row) => row.topic_id)).size
  }

  return {
    state,
    nobody_came: audience.nobodyCame,
    closed: recap?.closed_without_summary ? { reason: recap.closed_reason, note: recap.closed_note } : null,
    missed: recap?.missed_at ? { let_know: recap.missed_let_know } : null,
    summary: summary
      ? {
          status: summary.status,
          went_well: summary.went_well,
          work_on: summary.work_on,
          per_student: summary.per_student,
          no_homework: summary.no_homework,
          extra_covered: summary.extra_covered,
          completed_at: summary.completed_at,
          edited_at: summary.edited_at,
          earlier_summary: summary.earlier_summary ?? null,
          kavi_draft_used: Boolean(summary.kavi_draft_used),
        }
      : null,
    topic_ids: children.topicIds,
    ticked_in_lesson_topic_ids: fromLesson,
    marks: children.marks,
    students_notes: children.students.map((row) => ({ student_id: row.student_id, went_well: row.went_well, work_on: row.work_on, include_anyway: row.include_anyway })),
    students: audience.students,
    topics,
    plan: { total: topics.length, covered: planCovered },
    outcomes,
    notes: { body: notes?.body ?? '', updated_at: notes?.updated_at ?? null },
    undo_until: summary?.status === 'complete' && summary.completed_at ? new Date(new Date(summary.completed_at).getTime() + SUMMARY_UNDO_MS).toISOString() : null,
    homework,
  }
}

/** What a student reads (09 SA-05): only a completed summary, only for a student it includes. No notes, no Kavi picks. */
export async function loadStudentSummary(lesson: SummaryLesson, studentId: string) {
  const accountId = lesson.school_id
  const summary = await loadSummaryRow(accountId, lesson.id)
  if (!summary || summary.status !== 'complete') return null
  const recap = rethrow(await db.from('live_class_recaps').select('closed_without_summary, missed_at').eq('school_id', accountId).eq('live_class_id', lesson.id).maybeSingle()) as { closed_without_summary: boolean; missed_at: string | null } | null
  if (recap?.closed_without_summary || recap?.missed_at) return null
  const children = await loadChildren(accountId, lesson.id)
  const audience = await loadSummaryAudience(lesson, children.students)
  if (!audience.students.some((student) => student.id === studentId && student.included)) return null
  const own = children.students.find((row) => row.student_id === studentId)
  const titles = new Map<string, string>()
  for (const part of chunks(children.topicIds)) {
    for (const row of (rethrow(await db.from('plan_topics').select('id, title').eq('school_id', accountId).in('id', part)) as Array<{ id: string; title: string }> | null) || []) titles.set(row.id, row.title)
  }
  const marks = new Map(children.marks.filter((row) => row.student_id === studentId).map((row) => [row.topic_id, row.mark]))
  const homework = await loadLessonHomework(accountId, lesson.id, studentId)
  return {
    completed_at: summary.completed_at,
    edited_at: summary.edited_at,
    went_well: own?.went_well || summary.went_well,
    work_on: own?.work_on || summary.work_on,
    ...(summary.earlier_summary ? { earlier_summary: summary.earlier_summary } : {}),
    covered: children.topicIds.flatMap((id) => (titles.has(id) ? [{ topic_id: id, title: titles.get(id) as string, mark: marks.get(id) ?? null }] : [])),
    extra_covered: summary.extra_covered,
    homework,
  }
}
