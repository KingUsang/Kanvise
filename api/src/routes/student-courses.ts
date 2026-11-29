import { Hono } from 'hono'
import { supabase } from '../lib/supabase'
import { jwtVerificationMiddleware, profileResolutionMiddleware } from '../middleware/auth'
import { COURSE_COLUMNS, UUID_PATTERN, chunks, loadTutorCards, rethrow, type CourseRow } from '../lib/product-courses'
import { loadStudentCourseIds } from '../lib/student-course-access'
import { loadStudentPlans, type StudentPlan } from '../lib/student-course-plan'
import { loadStudentCourseItems } from '../lib/resources'
import { assertPrivateFileKey, createPresignedDownload, StorageError } from '../storage/r2'
import type { AppVariables } from '../types'

/*
 * The student's side of courses (09 SA-07, SA-08). Mounted at
 * /students/me/courses. The list spans every tutor or agency the student
 * belongs to, so the Your tutors filter in Me can narrow it. Each course is
 * checked against the student's own enrolment; a course of another person or
 * account answers 404, the same as one that does not exist.
 */

const db = supabase as any

export const studentCoursesRouter = new Hono<{ Variables: AppVariables }>()
studentCoursesRouter.use('*', jwtVerificationMiddleware, profileResolutionMiddleware)

type Mine = { course: CourseRow; account: { id: string; name: string } }

function failed(c: any, error: unknown, what: string) {
  console.error(`[student-courses] ${what} failed`, { message: error instanceof Error ? error.message : (error as any)?.message || 'unknown' })
  return c.json({ error: `We couldn't ${what}. Try again.`, code: 'STUDENT_COURSES_UNAVAILABLE' }, 503)
}
const notFound = (c: any) => c.json({ error: 'Course not found', code: 'NOT_FOUND' }, 404)

/** Active product courses the student is enrolled in, across their active tutoring accounts. Never sample or archived. */
async function loadMine(studentId: string): Promise<Mine[]> {
  const memberships = (rethrow(await db.from('account_memberships').select('school_id')
    .eq('person_id', studentId).eq('role', 'learner').eq('status', 'active')) as Array<{ school_id: string }> | null) || []
  const schoolIds = [...new Set(memberships.map((row) => row.school_id))]
  if (!schoolIds.length) return []
  const schools = (rethrow(await db.from('schools').select('id, name').eq('is_active', true).in('id', schoolIds)) as Array<{ id: string; name: string }> | null) || []
  const out: Mine[] = []
  for (const school of schools) {
    const ids = await loadStudentCourseIds(studentId, school.id)
    for (const part of chunks(ids)) {
      const rows = (rethrow(await db.from('courses').select(COURSE_COLUMNS)
        .eq('school_id', school.id).eq('kind', 'course').eq('status', 'active').eq('is_sample', false).in('id', part)) as CourseRow[] | null) || []
      for (const course of rows) out.push({ course, account: { id: school.id, name: school.name } })
    }
  }
  return out.sort((a, b) => a.account.name.localeCompare(b.account.name) || a.course.name.localeCompare(b.course.name) || a.course.id.localeCompare(b.course.id))
}

async function tutorsByCourse(accountId: string, courseIds: string[]) {
  const assigned: Array<{ tutor_id: string; course_id: string }> = []
  for (const part of chunks(courseIds)) {
    assigned.push(...((rethrow(await db.from('tutor_course_assignments').select('tutor_id, course_id')
      .eq('school_id', accountId).in('course_id', part)) as typeof assigned | null) || []))
  }
  const cards = await loadTutorCards(accountId, assigned.map((row) => row.tutor_id))
  const out = new Map<string, Array<{ id: string; first_name: string; last_name: string }>>()
  for (const row of assigned) {
    const card = cards.get(row.tutor_id)
    if (!card) continue
    out.set(row.course_id, [...(out.get(row.course_id) || []), { id: card.id, first_name: card.first_name, last_name: card.last_name }])
  }
  for (const list of out.values()) list.sort((a, b) => a.first_name.localeCompare(b.first_name) || a.last_name.localeCompare(b.last_name))
  return out
}

function courseOut(item: Mine, tutors: Array<{ id: string; first_name: string; last_name: string }>) {
  return {
    id: item.course.id,
    name: item.course.name,
    subject: item.course.subject,
    colour: item.course.colour,
    account: item.account,
    tutors,
  }
}

const progressOut = (plan: StudentPlan | undefined) => (plan ? { covered: plan.covered, total: plan.total } : null)

async function describe(userId: string, mine: Mine[]) {
  const byAccount = new Map<string, Mine[]>()
  for (const item of mine) byAccount.set(item.account.id, [...(byAccount.get(item.account.id) || []), item])
  const tutors = new Map<string, Array<{ id: string; first_name: string; last_name: string }>>()
  const plans = new Map<string, StudentPlan>()
  for (const [accountId, items] of byAccount) {
    const ids = items.map((item) => item.course.id)
    for (const [id, list] of await tutorsByCourse(accountId, ids)) tutors.set(id, list)
    for (const [id, plan] of await loadStudentPlans(accountId, userId, ids)) plans.set(id, plan)
  }
  return { tutors, plans }
}

studentCoursesRouter.get('/', async (c) => {
  try {
    const userId = c.get('user').id
    const mine = await loadMine(userId)
    const { tutors, plans } = await describe(userId, mine)
    return c.json({ data: { items: mine.map((item) => ({
      ...courseOut(item, tutors.get(item.course.id) || []),
      progress: progressOut(plans.get(item.course.id)),
      next_topic: plans.get(item.course.id)?.next_topic ?? null,
    })) } })
  } catch (error) {
    return failed(c, error, 'load your courses')
  }
})

studentCoursesRouter.get('/:id', async (c) => {
  try {
    const id = c.req.param('id') ?? ''
    if (!UUID_PATTERN.test(id)) return notFound(c)
    const userId = c.get('user').id
    const item = (await loadMine(userId)).find((entry) => entry.course.id === id)
    if (!item) return notFound(c)
    const { tutors, plans } = await describe(userId, [item])
    const plan = plans.get(id)
    return c.json({ data: {
      course: courseOut(item, tutors.get(id) || []),
      plan: plan ? { covered: plan.covered, total: plan.total, next_topic: plan.next_topic, modules: plan.modules } : null,
      resources: await loadStudentCourseItems(item.account.id, id),
    } })
  } catch (error) {
    return failed(c, error, 'load the course')
  }
})

studentCoursesRouter.get('/:id/files/:fileId/download', async (c) => {
  try {
    const id = c.req.param('id') ?? ''
    const fileId = c.req.param('fileId') ?? ''
    if (!UUID_PATTERN.test(id) || !UUID_PATTERN.test(fileId)) return notFound(c)
    const item = (await loadMine(c.get('user').id)).find((entry) => entry.course.id === id)
    if (!item) return notFound(c)
    const shared = (await loadStudentCourseItems(item.account.id, id))
      .flatMap((entry) => (entry.kind === 'file' ? [entry.file] : entry.folder.files))
    if (!shared.some((file) => file.id === fileId)) return notFound(c)
    const note = rethrow(await db.from('notes').select('file_key, file_name').eq('school_id', item.account.id).eq('id', fileId).is('deleted_at', null).maybeSingle()) as { file_key: string; file_name: string } | null
    if (!note) return notFound(c)
    assertPrivateFileKey(note.file_key, item.account.id)
    const asAttachment = c.req.query('download') === '1'
    const url = await createPresignedDownload(note.file_key, item.account.id, 900, asAttachment
      ? { responseContentDisposition: `attachment; filename="${note.file_name.replace(/[^\w. -]/g, '_')}"` }
      : undefined)
    return c.json({ data: { download_url: url, expires_in_seconds: 900, file_name: note.file_name } })
  } catch (error) {
    if (error instanceof StorageError) return c.json({ error: error.message, code: error.code }, error.status)
    return failed(c, error, 'open the file')
  }
})
