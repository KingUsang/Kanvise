import { Hono } from 'hono'
import { z } from 'zod'
import { supabase } from '../lib/supabase'
import { jwtVerificationMiddleware, profileResolutionMiddleware } from '../middleware/auth'
import { chunks, rethrow, UUID_PATTERN } from '../lib/product-courses'
import { loadStudentCourseIds } from '../lib/student-course-access'
import { LESSON_COLUMNS, loadLessonContext, shapeLesson, type LessonRow } from '../lib/lessons'
import { isUpcoming } from '../lib/lesson-status'
import { loadStudentSummary } from '../lib/lesson-summary'
import type { AppVariables } from '../types'

/*
 * The student's side of lessons (09 SA-04, SA-05). Mounted at
 * /students/me/lessons. The list spans every tutor or agency the student
 * belongs to. A student sees only lessons they are on; a lesson of another
 * person or account answers 404, the same as one that does not exist.
 *
 * What a student never receives: the other students, the tutor's notes, any
 * join link or classroom data (those come with the classroom step). A completed
 * summary is returned to the student it includes (lesson-summary.ts). Join and Add to calendar are not here yet.
 */

const db = supabase as any
const PAGE_SIZE = 50
const MAX_LESSONS = 500

export const studentLessonsRouter = new Hono<{ Variables: AppVariables }>()
studentLessonsRouter.use('*', jwtVerificationMiddleware, profileResolutionMiddleware)

function failed(c: any, error: unknown, what: string) {
  console.error(`[student-lessons] ${what} failed`, { message: error instanceof Error ? error.message : (error as any)?.message || 'unknown', code: (error as any)?.code })
  return c.json({ error: `We couldn't ${what}. Try again.`, code: 'STUDENT_LESSONS_UNAVAILABLE' }, 503)
}
const notFound = (c: any) => c.json({ error: 'Lesson not found', code: 'NOT_FOUND' }, 404)

type Mine = { account: { id: string; name: string }; rows: LessonRow[] }

/**
 * The student's lessons in each account they are an active student of. A lesson
 * made by the lesson commands is theirs when they have a row on it that was not
 * removed. An older lesson (students_managed false) belongs to every student of
 * its course (design D6). The flag, not the absence of rows, tells them apart,
 * so a lesson whose students were all erased is not shown to the course.
 */
async function loadMine(studentId: string, accountId?: string): Promise<Mine[]> {
  const memberships = (rethrow(await db.from('account_memberships').select('school_id')
    .eq('person_id', studentId).eq('role', 'learner').eq('status', 'active')) as Array<{ school_id: string }> | null) || []
  const schoolIds = [...new Set(memberships.map((row) => row.school_id))].filter((id) => !accountId || id === accountId)
  if (!schoolIds.length) return []
  const schools = (rethrow(await db.from('schools').select('id, name').eq('is_active', true).in('id', schoolIds)) as Array<{ id: string; name: string }> | null) || []
  const out: Mine[] = []
  for (const school of schools) {
    const own = (rethrow(await db.from('lesson_students').select('lesson_id')
      .eq('school_id', school.id).eq('student_id', studentId).is('removed_at', null).limit(MAX_LESSONS)) as Array<{ lesson_id: string }> | null) || []
    const rows: LessonRow[] = []
    for (const part of chunks(own.map((row) => row.lesson_id))) {
      rows.push(...((rethrow(await db.from('live_classes').select(LESSON_COLUMNS).eq('school_id', school.id).in('id', part)) as LessonRow[] | null) || []))
    }
    const courseIds = await loadStudentCourseIds(studentId, school.id)
    for (const part of chunks(courseIds)) {
      const older = (rethrow(await db.from('live_classes').select(LESSON_COLUMNS)
        .eq('school_id', school.id).eq('students_managed', false).in('course_id', part).order('scheduled_at', { ascending: false }).limit(MAX_LESSONS)) as LessonRow[] | null) || []
      const known = new Set(rows.map((row) => row.id))
      rows.push(...older.filter((row) => !row.students_managed && !known.has(row.id)))
    }
    if (rows.length) out.push({ account: school, rows })
  }
  return out
}

async function describe(mine: Mine[]) {
  const lessons: Array<ReturnType<typeof lessonOut>> = []
  for (const item of mine) {
    const context = await loadLessonContext(item.account.id, item.rows, { students: false })
    // A course that is the sample, or a lesson with no course, is never shown to a student.
    for (const row of item.rows) {
      if (!row.course_id || context.courses.get(row.course_id)?.is_sample) continue
      lessons.push(lessonOut(shapeLesson(row, context, 0), item.account))
    }
  }
  return lessons
}

type Shaped = ReturnType<typeof shapeLesson>

/** The lesson as a student reads it: no other students, no notes, no join data. */
function lessonOut(lesson: Shaped, account: { id: string; name: string }) {
  return {
    id: lesson.id,
    title: lesson.title,
    scheduled_at: lesson.scheduled_at,
    ends_at: lesson.ends_at,
    duration_minutes: lesson.duration_minutes,
    timezone: lesson.timezone,
    status: lesson.status,
    starting_soon: lesson.starting_soon,
    topic: lesson.topic ? { id: lesson.topic.id, title: lesson.topic.title } : null,
    course: lesson.course,
    tutor: lesson.tutor,
    account: { id: account.id, name: account.name },
  }
}

const listQuerySchema = z.object({
  tab: z.enum(['upcoming', 'past']).default('upcoming'),
  page: z.coerce.number().int().min(1).max(10_000).default(1),
})

studentLessonsRouter.get('/', async (c) => {
  const parsed = listQuerySchema.safeParse(Object.fromEntries(new URL(c.req.url).searchParams))
  if (!parsed.success) return c.json({ error: 'Check the filters and try again.', code: 'VALIDATION_ERROR' }, 400)
  try {
    const all = await describe(await loadMine(c.get('user').id))
    const upcoming = all.filter((lesson) => isUpcoming(lesson.status)).sort((a, b) => a.scheduled_at.localeCompare(b.scheduled_at) || a.id.localeCompare(b.id))
    const past = all.filter((lesson) => !isUpcoming(lesson.status)).sort((a, b) => b.scheduled_at.localeCompare(a.scheduled_at) || a.id.localeCompare(b.id))
    const list = parsed.data.tab === 'upcoming' ? upcoming : past
    const pageCount = Math.max(1, Math.ceil(list.length / PAGE_SIZE))
    const page = Math.min(parsed.data.page, pageCount)
    return c.json({
      data: list.slice((page - 1) * PAGE_SIZE, page * PAGE_SIZE),
      pagination: { page, page_size: PAGE_SIZE, total: list.length, page_count: pageCount },
      counts: { upcoming: upcoming.length, past: past.length },
    })
  } catch (error) {
    return failed(c, error, 'load your lessons')
  }
})

studentLessonsRouter.get('/:id', async (c) => {
  try {
    const id = c.req.param('id') ?? ''
    if (!UUID_PATTERN.test(id)) return notFound(c)
    const mine = await loadMine(c.get('user').id)
    const item = mine.find((entry) => entry.rows.some((row) => row.id === id))
    const row = item?.rows.find((entry) => entry.id === id)
    if (!item || !row) return notFound(c)
    const context = await loadLessonContext(item.account.id, [row], { students: false })
    if (!row.course_id || context.courses.get(row.course_id)?.is_sample) return notFound(c)
    const lesson = lessonOut(shapeLesson(row, context, 0), item.account)
    let cancelReason: string | null = null
    if (lesson.status === 'cancelled') {
      const event = rethrow(await db.from('lesson_activity').select('details').eq('school_id', item.account.id).eq('lesson_id', id).eq('event', 'cancelled')
        .order('created_at', { ascending: false }).limit(1).maybeSingle()) as { details?: { reason?: unknown } } | null
      cancelReason = typeof event?.details?.reason === 'string' ? event.details.reason : null
    }
    // The summary appears only once the tutor has completed it, and only for a student it includes (08 SM-04, 09 SA-05).
    const summary = lesson.status === 'complete'
      ? await loadStudentSummary({ id: row.id, school_id: row.school_id, course_id: row.course_id, tutor_id: row.tutor_id, status: row.status, students_managed: row.students_managed }, c.get('user').id)
      : null
    return c.json({ data: {
      ...lesson,
      cancelled_at: row.cancelled_at,
      cancel_reason: cancelReason,
      summary,
    } })
  } catch (error) {
    return failed(c, error, 'load the lesson')
  }
})
