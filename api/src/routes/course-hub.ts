import { Hono } from 'hono'
import { z } from 'zod'
import { supabase } from '../lib/supabase'
import {
  accountContextMiddleware,
  jwtVerificationMiddleware,
  profileResolutionMiddleware,
  requireMembershipRole,
} from '../middleware/auth'
import { loadProductCourse, reachProductCourse } from '../lib/course-reach'
import { COURSE_COLOURS, leastUsedColour } from '../lib/course-palette'
import {
  COURSE_COLUMNS,
  loadCoursePeople,
  loadStudentCards,
  newCourseSlug,
  personName,
  rethrow,
  taughtCourseIds,
  UUID_PATTERN,
  type CourseRow,
  type PersonCard,
  type StudentOnCourse,
} from '../lib/product-courses'
import { attachStudentsToCourse, detachStudentFromCourse } from '../lib/course-links'
import {
  deleteSampleCourse,
  ensureSampleCourse,
  ensureSamplePlan,
  findSampleCourse,
  sampleCoveredPerStudent,
  sampleKeysInPlan,
  SAMPLE_STUDENTS,
  SAMPLE_TUTOR,
  type SampleCourseRow,
} from '../lib/sample-course'
import { effectivePlanStatus, loadPlanStats, type PlanStat } from '../lib/course-plan'
import { loadNextLessons } from '../lib/lessons'
import { progressOf } from '../lib/topic-status'
import type { AccountContext, TenantUser, TenantVariables } from '../types'
import { eventUuid, trackForProfile } from '../lib/analytics'

/*
 * Courses (04). One router for the staff Courses pages, mounted at /course-hub
 * so it never collides with the older /courses contract (subjects) that Notes,
 * Homework, Attendance and the schedule still call.
 *
 * | Who                    | Sees                         | Changes                                  |
 * |------------------------|------------------------------|------------------------------------------|
 * | admin (owner/agency)   | every course in the account  | create, edit, archive, delete, people   |
 * | tutor (agency)         | only courses they teach      | edit those courses                       |
 *
 * A course the person may not reach answers 404, as if it did not exist
 * (standard 03). The sample course (Algebra 1 Small Group) is real only as a
 * course row; its students and tutor come from a fixture and are marked demo.
 */

export const courseHubRouter = new Hono<{ Variables: TenantVariables }>()

courseHubRouter.use('*', jwtVerificationMiddleware, profileResolutionMiddleware, accountContextMiddleware)

const staff = requireMembershipRole('admin', 'tutor')
const adminOnly = requireMembershipRole('admin')

const db = supabase as any
const PAGE_SIZE = 50
const MAX_COURSES = 2000
const uuid = z.string().regex(UUID_PATTERN)

function failed(c: any, error: unknown, what: string) {
  console.error(`[course-hub] ${what} failed`, { message: error instanceof Error ? error.message : (error as any)?.message || 'unknown', code: (error as any)?.code })
  return c.json({ error: `We couldn't ${what}. Try again.`, code: 'COURSES_UNAVAILABLE' }, 503)
}

function invalid(c: any, field: string, message: string) {
  return c.json({ error: message, code: 'VALIDATION_ERROR', details: { field } }, 400)
}

const notFound = (c: any) => c.json({ error: 'Course not found', code: 'NOT_FOUND' }, 404)

const accountOf = (c: any) => c.get('account') as AccountContext

/** The database raises plain codes from its commands; the message carries the code. */
const dbCode = (error: unknown) => String((error as any)?.message || '')

async function accountIsIndependent(accountId: string) {
  const school = rethrow(await db.from('schools').select('account_type').eq('id', accountId).maybeSingle()) as { account_type?: string } | null
  return school?.account_type === 'independent'
}

async function loadCourse(accountId: string, id: string): Promise<CourseRow | null> {
  return loadProductCourse(accountId, id)
}

/** The course, if the caller may reach it (see course-reach.ts); otherwise the 404 to send. */
async function reach(c: any, id: string): Promise<{ course: CourseRow } | { error: Response }> {
  const course = await reachProductCourse(c, id)
  return course ? { course } : { error: notFound(c) as Response }
}

const futureStatuses = ['scheduled', 'starting', 'ready']

async function futureLessonCount(accountId: string, courseId: string) {
  const { count, error } = await db.from('live_classes').select('id', { count: 'exact', head: true })
    .eq('school_id', accountId).eq('course_id', courseId).in('status', futureStatuses).gte('scheduled_at', new Date().toISOString())
  if (error) throw error
  return count || 0
}

async function hasTaughtLessons(accountId: string, courseId: string) {
  const started = await db.from('live_classes').select('id')
    .eq('school_id', accountId).eq('course_id', courseId).not('status', 'in', '(scheduled,cancelled)').limit(1)
  if (started.error) throw started.error
  if ((started.data || []).length) return true
  const recaps = await db.from('live_class_recaps').select('id').eq('school_id', accountId).eq('course_id', courseId).limit(1)
  if (recaps.error) throw recaps.error
  return (recaps.data || []).length > 0
}

type TutorOut = { id: string; first_name: string; last_name: string; is_demo?: true }
type StudentOut = StudentOnCourse & { is_demo?: true }

const tutorOut = (card: PersonCard): TutorOut => ({ id: card.id, first_name: card.first_name, last_name: card.last_name })

function courseFields(course: CourseRow) {
  return {
    id: course.id,
    name: course.name,
    subject: course.subject,
    level: course.level,
    colour: course.colour,
    description: course.description,
    is_trial: course.is_trial,
    is_sample: course.is_sample,
    status: course.status,
    archived_at: course.archived_at,
    created_at: course.created_at,
  }
}

function permissionsFor(account: AccountContext, course: CourseRow) {
  const isAdmin = account.role === 'admin'
  const open = course.status === 'active' && !course.is_sample
  return {
    can_edit: open,
    can_manage_students: isAdmin && open,
    can_manage_tutors: isAdmin && open,
    can_archive: isAdmin && open,
    can_restore: isAdmin && course.status === 'archived' && !course.is_sample,
    can_delete: isAdmin,
  }
}

/**
 * What a list row shows: topics covered of topics (the average over the
 * students), or null while there is nothing to show yet: no plan, a Draft, or
 * an Active plan with no topic. `plan_status` tells those apart.
 */
function planColumns(course: CourseRow, stat: PlanStat | undefined) {
  if (!stat) return { plan: null, plan_status: 'none' as const }
  const status = effectivePlanStatus(stat.plan_status, course.status)
  if (status === 'draft' || stat.topics === 0) return { plan: null, plan_status: status }
  const progress = progressOf(stat.students.map((student) => student.covered), stat.topics)
  return { plan: { covered: progress.covered, total: progress.total }, plan_status: status }
}

/**
 * The Course plan card on Summary (CRS-03 item 4) and the state of the plan.
 * `plan_outline` is null until the course has a plan that students could see
 * (no plan, or a Draft); `plan_status` says which of the two it is. The sample
 * course's progress comes from its fixture, counted over the topics still in
 * its plan; every other course counts the statuses stored for its students.
 */
async function planFields(accountId: string, course: CourseRow) {
  let stat: PlanStat | undefined = (await loadPlanStats(accountId, [course.id])).get(course.id)
  if (!stat && course.is_sample) {
    await ensureSamplePlan(accountId, course)
    stat = (await loadPlanStats(accountId, [course.id])).get(course.id)
  }
  if (!stat) return { plan_status: 'none' as const, plan_outline: null }
  const status = effectivePlanStatus(stat.plan_status, course.status)
  if (status === 'draft') return { plan_status: 'draft' as const, plan_outline: null }
  const students = course.is_sample ? sampleCoveredPerStudent(await sampleKeysInPlan(accountId, course.id)) : stat.students
  const progress = progressOf(students.map((student) => student.covered), stat.topics)
  return {
    plan_status: status,
    plan_outline: { modules: stat.modules, topics: stat.topics, objectives: stat.objectives, covered: progress.covered, students: progress.students, average: progress.average },
  }
}

/** Facts, students with their invite state, tutors and counts (CRS-03). Lessons are 4b, so only what blocks Archive and Delete is read. */
async function courseDetail(c: any, course: CourseRow) {
  const account = accountOf(c)
  if (course.is_sample) {
    return {
      ...courseFields(course),
      students: SAMPLE_STUDENTS.map((student): StudentOut => ({ ...student, state: 'enrolled' })),
      tutors: [{ id: SAMPLE_TUTOR.id, first_name: SAMPLE_TUTOR.first_name, last_name: SAMPLE_TUTOR.last_name, is_demo: true as const }],
      counts: { students: SAMPLE_STUDENTS.length, tutors: 1 },
      ...(await planFields(account.id, course)),
      future_lessons: 0,
      next_lesson: null,
      has_taught_lessons: false,
      permissions: permissionsFor(account, course),
    }
  }
  const [people, future, taught, plan, next] = await Promise.all([
    loadCoursePeople(account.id, [course.id]),
    futureLessonCount(account.id, course.id),
    hasTaughtLessons(account.id, course.id),
    planFields(account.id, course),
    loadNextLessons(account.id, [course.id]),
  ])
  const students = people.students.get(course.id) || []
  const tutors = (people.tutors.get(course.id) || []).map(tutorOut)
  return {
    ...courseFields(course),
    students,
    tutors,
    counts: { students: students.length, tutors: tutors.length },
    ...plan,
    future_lessons: future,
    next_lesson: next.get(course.id) ?? null,
    has_taught_lessons: taught,
    permissions: permissionsFor(account, course),
  }
}

/**
 * The account's sample course for an admin, created the first time it is
 * wanted when the owner said they have no students yet and never deleted it.
 */
async function sampleFor(c: any): Promise<SampleCourseRow | null> {
  const account = accountOf(c)
  if (account.role !== 'admin') return null
  const existing = await findSampleCourse(account.id)
  if (existing) return existing
  const answers = rethrow(await db.from('account_onboarding_answers').select('has_students').eq('school_id', account.id).maybeSingle()) as { has_students: boolean } | null
  if (!answers || answers.has_students !== false) return null
  return ensureSampleCourse(account.id, c.get('user').id)
}

// ---------------------------------------------------------------------------
// GET /course-hub: the list (CRS-01)
// ---------------------------------------------------------------------------

const listQuerySchema = z.object({
  q: z.string().trim().max(100).optional(),
  student_id: uuid.optional(),
  tutor_id: uuid.optional(),
  subject: z.string().trim().min(1).max(60).optional(),
  status: z.enum(['active', 'trial', 'archived']).optional(),
  sort: z.enum(['course', '-course']).optional(),
  page: z.coerce.number().int().min(1).max(10_000).default(1),
})

courseHubRouter.get('/', staff, async (c) => {
  const parsed = listQuerySchema.safeParse(Object.fromEntries(new URL(c.req.url).searchParams))
  if (!parsed.success) return invalid(c, String(parsed.error.issues[0]?.path[0] ?? 'query'), 'Check the filters and try again.')
  const query = parsed.data
  try {
    const account = accountOf(c)
    const isAdmin = account.role === 'admin'
    let rows = (rethrow(await db.from('courses').select(COURSE_COLUMNS)
      .eq('school_id', account.id).eq('kind', 'course').eq('is_sample', false)
      .order('created_at', { ascending: false }).order('id', { ascending: false }).limit(MAX_COURSES)) as CourseRow[] | null) || []

    // An agency tutor, and an admin in the tutor view, see only the courses they teach.
    if (!isAdmin) {
      const mine = new Set(await taughtCourseIds(account.id, c.get('user').id))
      rows = rows.filter((row) => mine.has(row.id))
    }
    const subjects = [...new Set(rows.map((row) => row.subject).filter((subject): subject is string => Boolean(subject)))].sort((a, b) => a.localeCompare(b))
    const hasCourses = rows.length > 0

    if (query.tutor_id && isAdmin) {
      const taught = new Set(await taughtCourseIds(account.id, query.tutor_id))
      rows = rows.filter((row) => taught.has(row.id))
    }
    if (query.student_id) {
      const onCourse = new Set<string>()
      const enrolled = (rethrow(await db.from('enrolments').select('course_id').eq('school_id', account.id).eq('student_id', query.student_id).not('course_id', 'is', null)) as Array<{ course_id: string }> | null) || []
      const waiting = (rethrow(await db.from('pending_student_enrolments').select('course_id').eq('school_id', account.id).eq('student_profile_id', query.student_id).not('course_id', 'is', null)) as Array<{ course_id: string }> | null) || []
      for (const row of [...enrolled, ...waiting]) onCourse.add(row.course_id)
      rows = rows.filter((row) => onCourse.has(row.id))
    }
    if (query.subject) rows = rows.filter((row) => row.subject === query.subject)
    if (query.status === 'archived') rows = rows.filter((row) => row.status === 'archived')
    else {
      // Without a status the list shows what is running, trials included.
      rows = rows.filter((row) => row.status === 'active')
      if (query.status === 'trial') rows = rows.filter((row) => row.is_trial)
      if (query.status === 'active') rows = rows.filter((row) => !row.is_trial)
    }
    if (query.q) {
      const term = query.q.toLowerCase()
      rows = rows.filter((row) => row.name.toLowerCase().includes(term))
    }
    if (query.sort) {
      const direction = query.sort === 'course' ? 1 : -1
      rows = [...rows].sort((a, b) => direction * a.name.localeCompare(b.name) || a.id.localeCompare(b.id))
    }

    const total = rows.length
    const pageCount = Math.max(1, Math.ceil(total / PAGE_SIZE))
    const page = Math.min(query.page, pageCount)
    const slice = rows.slice((page - 1) * PAGE_SIZE, page * PAGE_SIZE)
    const people = await loadCoursePeople(account.id, slice.map((row) => row.id))
    const planStats = await loadPlanStats(account.id, slice.map((row) => row.id))
    const nextLessons = await loadNextLessons(account.id, slice.map((row) => row.id))
    const sample = await sampleFor(c).catch((error) => {
      console.error('[course-hub] sample lookup failed', { code: (error as any)?.code })
      return null
    })
    return c.json({
      data: slice.map((row) => {
        const students = people.students.get(row.id) || []
        return {
          ...courseFields(row),
          tutors: (people.tutors.get(row.id) || []).map(tutorOut),
          students: students.slice(0, 4),
          student_count: students.length,
          ...planColumns(row, planStats.get(row.id)),
          next_lesson: nextLessons.get(row.id) ?? null,
        }
      }),
      pagination: { page, page_size: PAGE_SIZE, total, page_count: pageCount },
      has_courses: hasCourses,
      subjects,
      sample_course_id: sample?.id ?? null,
    })
  } catch (error) {
    return failed(c, error, 'load your courses')
  }
})

// ---------------------------------------------------------------------------
// GET /course-hub/options: active courses for pickers (Students, Add tutor, import)
// ---------------------------------------------------------------------------

courseHubRouter.get('/options', staff, async (c) => {
  try {
    const account = accountOf(c)
    let rows = (rethrow(await db.from('courses').select(COURSE_COLUMNS)
      .eq('school_id', account.id).eq('kind', 'course').eq('is_sample', false).eq('status', 'active')
      .order('name', { ascending: true }).limit(MAX_COURSES)) as CourseRow[] | null) || []
    if (account.role !== 'admin') {
      const mine = new Set(await taughtCourseIds(account.id, c.get('user').id))
      rows = rows.filter((row) => mine.has(row.id))
    }
    const people = await loadCoursePeople(account.id, rows.map((row) => row.id))
    const usedColours = rows.map((row) => row.colour)
    return c.json({
      data: rows.map((row) => ({
        id: row.id,
        name: row.name,
        subject: row.subject,
        colour: row.colour,
        is_trial: row.is_trial,
        tutors: (people.tutors.get(row.id) || []).map(tutorOut),
      })),
      meta: { suggested_colour: leastUsedColour(usedColours) },
    })
  } catch (error) {
    return failed(c, error, 'load your courses')
  }
})

// ---------------------------------------------------------------------------
// The sample course (before /:id so "sample" is never read as an id)
// ---------------------------------------------------------------------------

courseHubRouter.get('/sample', adminOnly, async (c) => {
  try {
    const sample = await sampleFor(c)
    if (!sample) return c.json({ data: null })
    const course = await loadCourse(accountOf(c).id, sample.id)
    return c.json({ data: course ? await courseDetail(c, course) : null })
  } catch (error) {
    return failed(c, error, 'load the sample course')
  }
})

// DELETE /course-hub/sample: "Delete sample data". It never comes back.
courseHubRouter.delete('/sample', adminOnly, async (c) => {
  try {
    await deleteSampleCourse(accountOf(c).id)
    return c.json({ data: { deleted: true } })
  } catch (error) {
    return failed(c, error, 'delete the sample course')
  }
})

// ---------------------------------------------------------------------------
// POST /course-hub: the New course wizard (CW-1 to CW-3)
// ---------------------------------------------------------------------------

const optionalText = (max: number) => z.string().trim().max(max).nullish().transform((value) => (value ? value : null))

const createBodySchema = z.object({
  name: z.string().trim().max(80).default(''),
  subject: z.string().trim().min(1).max(60),
  level: optionalText(40),
  description: optionalText(500),
  colour: z.enum(COURSE_COLOURS).optional(),
  is_trial: z.boolean().default(false),
  // A paid course may start with nobody on it: the people who pay become its students.
  student_ids: z.array(uuid).max(50).default([]),
  paid: z.boolean().default(false),
  seat_limit: z.number().int().min(1).max(500).nullish(),
  tutor_ids: z.array(uuid).max(50).default([]),
}).strict()

function createProblem(c: any, issue: z.ZodIssue | undefined) {
  const field = String(issue?.path[0] ?? 'body')
  const messages: Record<string, string> = {
    name: 'Add a course name.',
    subject: 'Choose a subject.',
    student_ids: 'Choose at least one student.',
    seat_limit: 'Seats are a whole number from 1 to 500.',
    tutor_ids: 'Choose at least one tutor.',
    description: 'Keep the description to 500 characters.',
    level: 'Keep the level to 40 characters.',
  }
  return invalid(c, field, messages[field] || 'Check the course details and try again.')
}

courseHubRouter.post('/', adminOnly, async (c) => {
  const parsed = createBodySchema.safeParse(await c.req.json().catch(() => null))
  if (!parsed.success) return createProblem(c, parsed.error.issues[0])
  const input = parsed.data
  try {
    const account = accountOf(c)
    const user = c.get('user') as TenantUser
    const independent = await accountIsIndependent(account.id)
    // An independent tutor is the tutor; an agency admin chooses (CW-2).
    const tutorIds = independent ? [user.id] : [...new Set(input.tutor_ids)]
    if (!tutorIds.length) return invalid(c, 'tutor_ids', 'Choose at least one tutor.')
    const studentIds = [...new Set(input.student_ids)]
    if (studentIds.length === 0 && !input.paid) return invalid(c, 'student_ids', 'Choose at least one student.')
    if (input.seat_limit && studentIds.length > input.seat_limit) return invalid(c, 'seat_limit', `${studentIds.length} students are already on this course.`)
    const students = await loadStudentCards(account.id, studentIds)
    if (studentIds.some((id) => !students.has(id))) {
      return c.json({ error: 'One of those students is not in your account.', code: 'STUDENT_NOT_FOUND', details: { field: 'student_ids' } }, 400)
    }

    // A trial can leave the name empty: it becomes "Trial: {first student}" (CW-1).
    let name = input.name
    if (!name && input.is_trial && studentIds.length > 0) name = `Trial: ${personName(students.get(studentIds[0]) as PersonCard)}`.slice(0, 80).trim()
    if (name.length < 2) return invalid(c, 'name', 'Add a course name.')

    let colour = input.colour
    if (!colour) {
      const used = (rethrow(await db.from('courses').select('colour').eq('school_id', account.id).eq('kind', 'course').eq('status', 'active')) as Array<{ colour: string | null }> | null) || []
      colour = leastUsedColour(used.map((row) => row.colour))
    }

    let created: { course_id: string; enrolled: number; pending: number } | null = null
    for (let attempt = 0; attempt < 3 && !created; attempt += 1) {
      const { data, error } = await db.rpc('create_product_course', {
        p_school_id: account.id,
        p_created_by: user.id,
        p_name: name,
        p_slug: newCourseSlug(name),
        p_subject: input.subject,
        p_level: input.level,
        p_colour: colour,
        p_description: input.description,
        p_is_trial: input.is_trial,
        p_tutor_ids: tutorIds,
        p_student_ids: studentIds,
        p_allow_empty: input.paid,
        p_seat_limit: input.paid ? (input.seat_limit ?? null) : null,
      })
      if (!error) { created = data; break }
      if (error.code === '23505') continue
      const code = dbCode(error)
      if (code === 'TUTOR_NOT_ELIGIBLE') {
        return independent
          ? c.json({ error: 'Turn on teaching for yourself before you create a course.', code: 'TEACHING_OFF' }, 409)
          : c.json({ error: 'One of those tutors is not on your team.', code: 'TUTOR_NOT_FOUND', details: { field: 'tutor_ids' } }, 400)
      }
      if (code === 'STUDENT_NOT_FOUND') return c.json({ error: 'One of those students is not in your account.', code: 'STUDENT_NOT_FOUND', details: { field: 'student_ids' } }, 400)
      throw error
    }
    if (!created) return failed(c, new Error('slug clash'), 'create this course')
    trackForProfile('course_created', user.id, {
      account_id: account.id, course_id: created.course_id, is_trial: Boolean(input.is_trial),
      student_count: (Number(created.enrolled) || 0) + (Number(created.pending) || 0),
    }, { uuid: eventUuid('course_created', created.course_id) })
    return c.json({
      data: { id: created.course_id, name, subject: input.subject, colour, is_trial: input.is_trial, enrolled: created.enrolled, pending: created.pending },
      message: 'Course created',
    }, 201)
  } catch (error) {
    return failed(c, error, 'create this course')
  }
})

// ---------------------------------------------------------------------------
// One course
// ---------------------------------------------------------------------------

courseHubRouter.get('/:id', staff, async (c) => {
  try {
    const found = await reach(c, c.req.param('id') as string)
    if ('error' in found) return found.error
    return c.json({ data: await courseDetail(c, found.course) })
  } catch (error) {
    return failed(c, error, 'load this course')
  }
})

const patchBodySchema = z.object({
  name: z.string().trim().min(2).max(80),
  subject: z.string().trim().min(1).max(60),
  level: optionalText(40),
  description: optionalText(500),
  colour: z.enum(COURSE_COLOURS),
  is_trial: z.boolean(),
}).partial().strict().refine((value) => Object.keys(value).length > 0)

courseHubRouter.patch('/:id', staff, async (c) => {
  const parsed = patchBodySchema.safeParse(await c.req.json().catch(() => null))
  if (!parsed.success) return createProblem(c, parsed.error.issues[0])
  try {
    const found = await reach(c, c.req.param('id') as string)
    if ('error' in found) return found.error
    const { course } = found
    if (course.is_sample) return c.json({ error: 'This is a sample course. Create your own course to change it.', code: 'SAMPLE_COURSE' }, 409)
    if (course.status === 'archived') return c.json({ error: 'Restore this course before you change it.', code: 'COURSE_ARCHIVED' }, 409)
    const patch: Record<string, unknown> = { ...parsed.data, updated_at: new Date().toISOString() }
    // Only an existing trial can be turned into a full course.
    if (patch.is_trial === true && !course.is_trial) delete patch.is_trial
    const { error } = await db.from('courses').update(patch)
      .eq('school_id', accountOf(c).id).eq('id', course.id).eq('kind', 'course')
    if (error) throw error
    const fresh = await loadCourse(accountOf(c).id, course.id)
    return c.json({ data: fresh ? await courseDetail(c, fresh) : null })
  } catch (error) {
    return failed(c, error, 'save these changes')
  }
})

// POST /course-hub/:id/archive: hides it from the list. Lessons still to come stop it, unless the body says
// { "cancel_lessons": true } (Cancel them and archive): those lessons are cancelled first and their students told.
courseHubRouter.post('/:id/archive', adminOnly, async (c) => {
  const body = z.object({ cancel_lessons: z.boolean().optional() }).strict().safeParse(await c.req.json().catch(() => ({})))
  if (!body.success) return invalid(c, 'cancel_lessons', 'Check the request and try again.')
  try {
    const found = await reach(c, c.req.param('id') as string)
    if ('error' in found) return found.error
    const { course } = found
    if (course.is_sample) return c.json({ error: 'This is a sample course. Delete the sample data instead.', code: 'SAMPLE_COURSE' }, 409)
    if (course.status === 'archived') return c.json({ data: await courseDetail(c, course) })
    const account = accountOf(c)
    if (body.data.cancel_lessons) {
      const { error: cancelError } = await db.rpc('cancel_course_lessons', {
        p_school_id: account.id, p_actor_id: c.get('user').id, p_course_id: course.id, p_reason: 'This course has been archived.',
      })
      if (cancelError) throw cancelError
    }
    const future = await futureLessonCount(account.id, course.id)
    if (future > 0) {
      return c.json({ error: `${future} ${future === 1 ? 'lesson is' : 'lessons are'} still scheduled. Cancel ${future === 1 ? 'it' : 'them'} first.`, code: 'FUTURE_LESSONS', details: { count: future } }, 409)
    }
    const now = new Date().toISOString()
    const { error } = await db.from('courses').update({ status: 'archived', archived_at: now, updated_at: now })
      .eq('school_id', account.id).eq('id', course.id).eq('kind', 'course').eq('status', 'active')
    if (error) throw error
    const fresh = await loadCourse(account.id, course.id)
    return c.json({ data: fresh ? await courseDetail(c, fresh) : null })
  } catch (error) {
    return failed(c, error, 'archive this course')
  }
})

// POST /course-hub/:id/restore: Restore course, the way back from Archive.
courseHubRouter.post('/:id/restore', adminOnly, async (c) => {
  try {
    const found = await reach(c, c.req.param('id') as string)
    if ('error' in found) return found.error
    const { course } = found
    const account = accountOf(c)
    if (course.status === 'active') return c.json({ data: await courseDetail(c, course) })
    const { error } = await db.from('courses').update({ status: 'active', archived_at: null, updated_at: new Date().toISOString() })
      .eq('school_id', account.id).eq('id', course.id).eq('kind', 'course').eq('status', 'archived')
    if (error) throw error
    const fresh = await loadCourse(account.id, course.id)
    return c.json({ data: fresh ? await courseDetail(c, fresh) : null })
  } catch (error) {
    return failed(c, error, 'restore this course')
  }
})

// DELETE /course-hub/:id: not once a lesson has started or been marked complete.
courseHubRouter.delete('/:id', adminOnly, async (c) => {
  try {
    const found = await reach(c, c.req.param('id') as string)
    if ('error' in found) return found.error
    const account = accountOf(c)
    if (found.course.is_sample) {
      await deleteSampleCourse(account.id)
      return c.json({ data: { deleted: true } })
    }
    const { data, error } = await db.rpc('delete_product_course', { p_school_id: account.id, p_course_id: found.course.id })
    if (error) throw error
    if (data === 'taught') {
      return c.json({ error: 'Archive it instead. Lessons on this course have been taught.', code: 'COURSE_HAS_TAUGHT_LESSONS' }, 409)
    }
    if (data !== 'deleted') return notFound(c)
    return c.json({ data: { deleted: true } })
  } catch (error) {
    return failed(c, error, 'delete this course')
  }
})

// ---------------------------------------------------------------------------
// Students and tutors on a course
// ---------------------------------------------------------------------------

const sampleBlocked = (c: any) => c.json({ error: 'This is a sample course. Create your own course to do that.', code: 'SAMPLE_COURSE' }, 409)

const studentsBodySchema = z.object({ student_ids: z.array(uuid).min(1).max(50) }).strict()

courseHubRouter.post('/:id/students', adminOnly, async (c) => {
  const parsed = studentsBodySchema.safeParse(await c.req.json().catch(() => null))
  if (!parsed.success) return invalid(c, 'student_ids', 'Choose at least one student.')
  try {
    const found = await reach(c, c.req.param('id') as string)
    if ('error' in found) return found.error
    const { course } = found
    if (course.is_sample) return sampleBlocked(c)
    if (course.status === 'archived') return c.json({ error: 'Restore this course before you add students.', code: 'COURSE_ARCHIVED' }, 409)
    const account = accountOf(c)
    const ids = [...new Set(parsed.data.student_ids)]
    const known = await loadStudentCards(account.id, ids)
    if (ids.some((id) => !known.has(id))) return c.json({ error: 'One of those students is not in your account.', code: 'STUDENT_NOT_FOUND', details: { field: 'student_ids' } }, 400)
    try {
      await attachStudentsToCourse(account.id, c.get('user').id, course.id, ids)
    } catch (error) {
      if (dbCode(error) === 'COURSE_NOT_AVAILABLE') return c.json({ error: 'This course cannot take students now.', code: 'COURSE_NOT_AVAILABLE' }, 409)
      throw error
    }
    return c.json({ data: await courseDetail(c, course) }, 201)
  } catch (error) {
    return failed(c, error, 'add these students')
  }
})

courseHubRouter.delete('/:id/students/:studentId', adminOnly, async (c) => {
  const studentId = c.req.param('studentId') as string
  if (!UUID_PATTERN.test(studentId)) return c.json({ error: 'Student not found', code: 'NOT_FOUND' }, 404)
  try {
    const found = await reach(c, c.req.param('id') as string)
    if ('error' in found) return found.error
    if (found.course.is_sample) return sampleBlocked(c)
    await detachStudentFromCourse(accountOf(c).id, studentId, found.course.id)
    return c.json({ data: await courseDetail(c, found.course) })
  } catch (error) {
    return failed(c, error, 'remove this student')
  }
})

const tutorsBodySchema = z.object({ tutor_ids: z.array(uuid).min(1).max(20) }).strict()

courseHubRouter.post('/:id/tutors', adminOnly, async (c) => {
  const parsed = tutorsBodySchema.safeParse(await c.req.json().catch(() => null))
  if (!parsed.success) return invalid(c, 'tutor_ids', 'Choose at least one tutor.')
  try {
    const found = await reach(c, c.req.param('id') as string)
    if ('error' in found) return found.error
    const { course } = found
    if (course.is_sample) return sampleBlocked(c)
    if (course.status === 'archived') return c.json({ error: 'Restore this course before you add tutors.', code: 'COURSE_ARCHIVED' }, 409)
    const account = accountOf(c)
    const { error } = await db.rpc('add_course_tutors', {
      p_school_id: account.id,
      p_course_id: course.id,
      p_assigned_by: c.get('user').id,
      p_tutor_ids: [...new Set(parsed.data.tutor_ids)],
    })
    if (error) {
      if (dbCode(error) === 'TUTOR_NOT_ELIGIBLE') return c.json({ error: 'One of those tutors is not on your team.', code: 'TUTOR_NOT_FOUND', details: { field: 'tutor_ids' } }, 400)
      if (dbCode(error) === 'COURSE_NOT_AVAILABLE') return c.json({ error: 'This course cannot take tutors now.', code: 'COURSE_NOT_AVAILABLE' }, 409)
      throw error
    }
    return c.json({ data: await courseDetail(c, course) }, 201)
  } catch (error) {
    return failed(c, error, 'add these tutors')
  }
})

courseHubRouter.delete('/:id/tutors/:tutorId', adminOnly, async (c) => {
  const tutorId = c.req.param('tutorId') as string
  if (!UUID_PATTERN.test(tutorId)) return c.json({ error: 'Tutor not found', code: 'NOT_FOUND' }, 404)
  try {
    const found = await reach(c, c.req.param('id') as string)
    if ('error' in found) return found.error
    if (found.course.is_sample) return sampleBlocked(c)
    const { data, error } = await db.rpc('remove_course_tutor', { p_school_id: accountOf(c).id, p_course_id: found.course.id, p_tutor_id: tutorId })
    if (error) throw error
    if (data === 'last_tutor') return c.json({ error: 'A course keeps at least one tutor. Add another tutor first.', code: 'LAST_TUTOR' }, 409)
    if (data === 'has_lessons') return c.json({ error: 'This tutor has lessons still to teach on this course. Move or cancel them first.', code: 'TUTOR_HAS_LESSONS' }, 409)
    if (data !== 'removed') return c.json({ error: 'Tutor not found', code: 'NOT_FOUND' }, 404)
    return c.json({ data: await courseDetail(c, found.course) })
  } catch (error) {
    return failed(c, error, 'remove this tutor')
  }
})
