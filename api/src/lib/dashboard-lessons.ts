import { supabase } from './supabase'
import { chunks, rethrow } from './product-courses'
import { loadPlan, loadPlanTree, loadStatusRows } from './course-plan'
import { loadLessonStudentIds } from './lesson-classroom'
import { coursesNothingNextWeek, lessonsWithoutTutor, pickNextTopic, summariseNotHeld } from './dashboard-overview'

/*
 * What the dashboard needs from lessons beyond the week and Today lists (03
 * DB-05, DB-06): the Needs attention rows for agency admins and the two
 * suggestions. Rows that need the classroom or summaries (Links to send,
 * Lesson summaries to write, Live now) are not built yet and not returned.
 */

const db = supabase as any
const NOT_HELD_DAYS = 30
const MAX_ROWS = 1000

async function courseNames(accountId: string, ids: string[]) {
  const out = new Map<string, string>()
  for (const part of chunks([...new Set(ids)])) {
    for (const row of (rethrow(await db.from('courses').select('id, name').eq('school_id', accountId).in('id', part)) as Array<{ id: string; name: string }> | null) || []) out.set(row.id, row.name)
  }
  return out
}

/** Lessons that did not start in the last 30 days, and lessons to come whose tutor no longer teaches the course. */
export async function loadLessonAttention(accountId: string, now = new Date()) {
  const since = new Date(now.getTime() - NOT_HELD_DAYS * 86_400_000).toISOString()
  const [past, future] = await Promise.all([
    db.from('live_classes').select('id, title, course_id, scheduled_at, duration_minutes')
      .eq('school_id', accountId).eq('status', 'scheduled').not('course_id', 'is', null)
      .gte('scheduled_at', since).lte('scheduled_at', now.toISOString()).order('scheduled_at', { ascending: false }).limit(MAX_ROWS),
    db.from('live_classes').select('id, course_id, tutor_id')
      .eq('school_id', accountId).eq('status', 'scheduled').not('course_id', 'is', null)
      .gt('scheduled_at', now.toISOString()).limit(MAX_ROWS),
  ])
  if (past.error) throw past.error
  if (future.error) throw future.error
  const missed = (past.data || []) as Array<{ id: string; title: string; course_id: string; scheduled_at: string; duration_minutes: number }>
  const coming = (future.data || []) as Array<{ id: string; course_id: string; tutor_id: string }>

  // Who still teaches: an active tutor, or an admin who teaches, who is assigned to the course.
  const tutorIds = [...new Set(coming.map((lesson) => lesson.tutor_id))]
  const eligible = new Set<string>()
  for (const part of chunks(tutorIds)) {
    const memberships = (rethrow(await db.from('account_memberships').select('person_id, role, can_teach')
      .eq('school_id', accountId).eq('status', 'active').in('person_id', part)) as Array<{ person_id: string; role: string; can_teach: boolean }> | null) || []
    const profiles = (rethrow(await db.from('user_profiles').select('id, is_active').in('id', part)) as Array<{ id: string; is_active: boolean | null }> | null) || []
    const active = new Set(profiles.filter((profile) => profile.is_active !== false).map((profile) => profile.id))
    for (const row of memberships) if (active.has(row.person_id) && (row.role === 'tutor' || (row.role === 'admin' && row.can_teach))) eligible.add(row.person_id)
  }
  const teaching = new Set<string>()
  for (const part of chunks([...new Set(coming.map((lesson) => lesson.course_id))])) {
    for (const row of (rethrow(await db.from('tutor_course_assignments').select('course_id, tutor_id').eq('school_id', accountId).in('course_id', part)) as Array<{ course_id: string; tutor_id: string }> | null) || []) {
      if (eligible.has(row.tutor_id)) teaching.add(`${row.course_id}:${row.tutor_id}`)
    }
  }
  const names = await courseNames(accountId, [...missed.map((lesson) => lesson.course_id), ...coming.map((lesson) => lesson.course_id)])
  return {
    lessons_not_started: summariseNotHeld(missed.map((lesson) => ({ ...lesson, course_name: names.get(lesson.course_id) ?? null })), now),
    lessons_without_tutor: lessonsWithoutTutor(coming, teaching, names),
  }
}

export type DashboardSuggestion =
  | { kind: 'next_lesson_no_topic'; lesson_id: string; lesson_title: string; scheduled_at: string; course_id: string; course_name: string; topic: { id: string; title: string } }
  | { kind: 'nothing_booked_next_week'; course_id: string; course_name: string }

/**
 * DB-06 rules for the courses this person teaches. Suggestions never repeat a
 * Needs attention row, and there are at most three.
 */
export async function loadLessonSuggestions(
  accountId: string,
  personId: string,
  nextWeek: { start: Date; end: Date },
  now = new Date(),
): Promise<DashboardSuggestion[]> {
  const assigned = (rethrow(await db.from('tutor_course_assignments').select('course_id').eq('school_id', accountId).eq('tutor_id', personId)) as Array<{ course_id: string }> | null) || []
  const courses: Array<{ id: string; name: string }> = []
  for (const part of chunks(assigned.map((row) => row.course_id))) {
    courses.push(...((rethrow(await db.from('courses').select('id, name').eq('school_id', accountId).eq('kind', 'course').eq('status', 'active').eq('is_sample', false).in('id', part)) as typeof courses | null) || []))
  }
  courses.sort((a, b) => a.name.localeCompare(b.name) || a.id.localeCompare(b.id))
  if (!courses.length) return []
  const ids = courses.map((course) => course.id)

  const rows: Array<{ id: string; title: string; course_id: string | null; status: string; scheduled_at: string; plan_topic_id: string | null; students_managed: boolean }> = []
  for (const part of chunks(ids)) {
    rows.push(...((rethrow(await db.from('live_classes').select('id, title, course_id, status, scheduled_at, plan_topic_id, students_managed')
      .eq('school_id', accountId).eq('tutor_id', personId).in('course_id', part)
      .gte('scheduled_at', new Date(now.getTime() - 14 * 86_400_000).toISOString()).lte('scheduled_at', nextWeek.end.toISOString()).limit(MAX_ROWS)) as typeof rows | null) || []))
  }

  const suggestions: DashboardSuggestion[] = []
  // A lesson in the next 3 days with no linked topic, where the plan has a Next topic to offer.
  const soon = rows.filter((lesson) => lesson.status === 'scheduled' && !lesson.plan_topic_id && lesson.course_id
    && new Date(lesson.scheduled_at).getTime() > now.getTime() && new Date(lesson.scheduled_at).getTime() <= now.getTime() + 3 * 86_400_000)
    .sort((a, b) => a.scheduled_at.localeCompare(b.scheduled_at))
  const done = new Set<string>()
  for (const lesson of soon) {
    const courseId = lesson.course_id as string
    if (done.has(courseId) || suggestions.length >= 3) continue
    done.add(courseId)
    const plan = await loadPlan(accountId, courseId)
    if (!plan || plan.status !== 'active') continue
    const tree = await loadPlanTree(accountId, plan)
    const students = new Set(((rethrow(await db.from('lesson_students').select('student_id').eq('school_id', accountId).eq('lesson_id', lesson.id).is('removed_at', null)) as Array<{ student_id: string }> | null) || []).map((row) => row.student_id))
    const statuses = await loadStatusRows(accountId, courseId)
    // A managed lesson with nobody left on it (all erased) has no one to suggest a topic for.
    if (lesson.students_managed && !students.size) continue
    const topic = pickNextTopic(statuses, students.size ? students : new Set(statuses.map((row) => row.student_id)), new Map(tree.topics.map((item) => [item.id, item.title])))
    if (!topic) continue
    suggestions.push({
      kind: 'next_lesson_no_topic', lesson_id: lesson.id, lesson_title: lesson.title, scheduled_at: lesson.scheduled_at,
      course_id: courseId, course_name: courses.find((course) => course.id === courseId)?.name ?? '', topic,
    })
  }
  for (const courseId of coursesNothingNextWeek(rows, ids, now, nextWeek)) {
    if (suggestions.length >= 3) break
    suggestions.push({ kind: 'nothing_booked_next_week', course_id: courseId, course_name: courses.find((course) => course.id === courseId)?.name ?? '' })
  }
  return suggestions
}

const LINK_DAYS = 7

export type LinksToSend = {
  /** Links nobody has copied or sent yet. */
  count: number
  students: Array<{ first_name: string; lessons: number }>
  /** The next lesson with a link still to send, where Copy, WhatsApp and Email are. */
  lesson_id: string
}

/**
 * Links to send (03 DB-05): students without an email who have one of this tutor's lessons in the next 7 days, where
 * nobody has pressed Copy, WhatsApp or Email on their link yet. Students with an email get their lessons in their
 * account, so they never appear. Null when there is nothing to send.
 */
export async function loadLinksToSend(accountId: string, tutorId: string, now = new Date()): Promise<LinksToSend | null> {
  const until = new Date(now.getTime() + LINK_DAYS * 86_400_000).toISOString()
  const lessons = (rethrow(await db.from('live_classes')
    .select('id, school_id, course_id, students_managed, scheduled_at')
    .eq('school_id', accountId).eq('tutor_id', tutorId).eq('status', 'scheduled').not('course_id', 'is', null)
    .gt('scheduled_at', now.toISOString()).lte('scheduled_at', until).order('scheduled_at', { ascending: true }).limit(100)) as Array<{ id: string; school_id: string; course_id: string; students_managed: boolean; scheduled_at: string }> | null) || []
  if (!lessons.length) return null
  const byLesson = new Map<string, string[]>()
  for (const lesson of lessons) byLesson.set(lesson.id, await loadLessonStudentIds(lesson))
  const studentIds = [...new Set([...byLesson.values()].flat())]
  if (!studentIds.length) return null
  const noEmail = new Map<string, string>()
  for (const part of chunks(studentIds)) {
    for (const row of (rethrow(await db.from('user_profiles').select('id, first_name, email').in('id', part)) as Array<{ id: string; first_name: string | null; email: string | null }> | null) || []) {
      if (!row.email) noEmail.set(row.id, row.first_name || 'A student')
    }
  }
  if (!noEmail.size) return null
  const shared = new Set<string>()
  for (const part of chunks(lessons.map((lesson) => lesson.id))) {
    for (const row of (rethrow(await db.from('lesson_join_links').select('lesson_id, person_id')
      .eq('role', 'student').is('revoked_at', null).not('shared_at', 'is', null).in('lesson_id', part)) as Array<{ lesson_id: string; person_id: string }> | null) || []) {
      shared.add(`${row.lesson_id}:${row.person_id}`)
    }
  }
  const perStudent = new Map<string, number>()
  let count = 0
  let first: string | null = null
  for (const lesson of lessons) {
    for (const studentId of byLesson.get(lesson.id) || []) {
      if (!noEmail.has(studentId) || shared.has(`${lesson.id}:${studentId}`)) continue
      count += 1
      first ??= lesson.id
      perStudent.set(studentId, (perStudent.get(studentId) || 0) + 1)
    }
  }
  if (!count || !first) return null
  return { count, lesson_id: first, students: [...perStudent.entries()].map(([id, lessonsCount]) => ({ first_name: noEmail.get(id) as string, lessons: lessonsCount })) }
}

/** Lessons running now, for the Live now link (03 DB-08). */
export async function countLiveLessons(accountId: string): Promise<number> {
  const { count, error } = await db.from('live_classes').select('id', { count: 'exact', head: true }).eq('school_id', accountId).in('status', ['live', 'ending'])
  if (error) throw error
  return count ?? 0
}
