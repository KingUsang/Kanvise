import { Hono } from 'hono'
import { z } from 'zod'
import { supabase } from '../lib/supabase'
import { lessonOpenLink } from '../lib/lesson-links'
import {
  accountContextMiddleware,
  jwtVerificationMiddleware,
  profileResolutionMiddleware,
  requireMembershipRole,
} from '../middleware/auth'
import { reachLessonCourse } from '../lib/course-reach'
import {
  chunks,
  COURSE_COLUMNS,
  loadCoursePeople,
  loadStudentCards,
  loadTutorCards,
  rethrow,
  taughtCourseIds,
  UUID_PATTERN,
  type CourseRow,
} from '../lib/product-courses'
import { loadPlan, loadPlanTree, loadStatusRows } from '../lib/course-plan'
import {
  accountZone,
  lessonFailure,
  LESSON_COLUMNS,
  loadLessonById,
  loadLessonContext,
  personOut,
  shapeLesson,
  type LessonRow,
} from '../lib/lessons'
import { lessonEndsAt } from '../lib/lesson-status'
import { loadStaffSummary } from '../lib/lesson-summary'
import { isValidTimezone, localDateString, localDayRange, resolveReportingTimezone } from '../lib/reporting-period'
import {
  enqueueKaviSuggestionRefreshSafe,
  handleLessonSummaryFinalizedForKaviSafe,
} from '../kavi/jobs/maintenance'
import type { AccountContext, TenantUser, TenantVariables } from '../types'
import { eventUuid, trackForProfile } from '../lib/analytics'
import { isModelLesson } from '../lib/one-off-lessons'

/*
 * Lessons (05, 03 DB-03, 09). One router for the staff Lessons and Calendar
 * pages, mounted at /lesson-hub so it never collides with the older
 * /live-classes contract the classroom, recordings and old pages still call.
 *
 * | Who                    | Sees                          | Changes                                   |
 * |------------------------|-------------------------------|-------------------------------------------|
 * | admin (owner/agency)   | every lesson in the account   | schedule, move, cancel, students, tutor   |
 * | tutor (agency)         | only their own lessons        | their own lessons                         |
 *
 * A lesson the person may not reach answers 404, as if it did not exist
 * (standard 03). Every change is one database function, so a failed request
 * saves nothing. Join links, Join classroom and summaries are not here; they
 * come with the classroom steps (design D9, D10).
 */

export const lessonHubRouter = new Hono<{ Variables: TenantVariables }>()

lessonHubRouter.use('*', jwtVerificationMiddleware, profileResolutionMiddleware, accountContextMiddleware)

const staff = requireMembershipRole('admin', 'tutor')
const adminOnly = requireMembershipRole('admin')

const db = supabase as any
const PAGE_SIZE = 50
const MAX_CALENDAR_LESSONS = 1000
const MAX_CALENDAR_DAYS = 62
const UNDO_WINDOW_MS = 5 * 60_000
const uuid = z.string().regex(UUID_PATTERN)
const dateOnly = z.string().regex(/^\d{4}-\d{2}-\d{2}$/)
const localStart = z.string().regex(/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}(:\d{2})?$/)

function failed(c: any, error: unknown, what: string) {
  console.error(`[lesson-hub] ${what} failed`, { message: error instanceof Error ? error.message : (error as any)?.message || 'unknown', code: (error as any)?.code })
  return c.json({ error: `We couldn't ${what}. Try again.`, code: 'LESSONS_UNAVAILABLE' }, 503)
}

/** A raised lesson code answers with its own message; anything else is a generic 503. */
function answer(c: any, error: unknown, what: string) {
  return lessonFailure(c, error) ?? failed(c, error, what)
}

function invalid(c: any, field: string, message: string) {
  return c.json({ error: message, code: 'VALIDATION_ERROR', details: { field } }, 400)
}

const notFound = (c: any) => c.json({ error: 'Lesson not found', code: 'NOT_FOUND' }, 404)
const accountOf = (c: any) => c.get('account') as AccountContext
const userOf = (c: any) => c.get('user') as TenantUser
const isAdminOf = (c: any) => accountOf(c).role === 'admin'

/** The lesson, if the caller may reach it: an admin any lesson of the account, a tutor only their own. */
async function reachLesson(c: any, id: string): Promise<{ lesson: LessonRow } | { error: Response }> {
  if (!UUID_PATTERN.test(id)) return { error: notFound(c) as Response }
  const lesson = await loadLessonById(accountOf(c).id, id)
  if (!lesson || (!isAdminOf(c) && lesson.tutor_id !== userOf(c).id)) return { error: notFound(c) as Response }
  return { lesson }
}

/** Added to the result of "this and following" when a tutor's later lessons of another tutor were left alone. */
const skippedNote = (skipped: number) => (skipped > 0 ? `. ${skipped} later ${skipped === 1 ? 'lesson belongs' : 'lessons belong'} to another tutor and ${skipped === 1 ? 'was left as it is' : 'were left as they are'}.` : '')

const sampleBlocked = (c: any) => c.json({ error: 'This is a sample course. Create your own course to schedule lessons.', code: 'SAMPLE_COURSE' }, 409)

// ---------------------------------------------------------------------------
// Shared pieces: repeat rule, scoped query
// ---------------------------------------------------------------------------

const repeatSchema = z.object({
  weekdays: z.array(z.number().int().min(1).max(7)).min(1).max(7),
  every_weeks: z.number().int().min(1).max(8).default(1),
  after: z.number().int().min(1).max(52).optional(),
  until: dateOnly.optional(),
}).strict().refine((value) => (value.after === undefined) !== (value.until === undefined), { message: 'Choose how the repeat ends.' })

type Repeat = z.infer<typeof repeatSchema>

/** The database arguments for a repeat, or the no-repeat values. */
function repeatArgs(repeat: Repeat | null | undefined) {
  if (!repeat) return { p_weekdays: null, p_interval_weeks: null, p_count: null, p_until: null }
  return { p_weekdays: [...new Set(repeat.weekdays)], p_interval_weeks: repeat.every_weeks, p_count: repeat.after ?? null, p_until: repeat.until ?? null }
}

type RowFilters = { courseId?: string; tutorId?: string; studentId?: string; from?: Date; to?: Date; limit: number }

/** Lessons of the account the caller may see, newest first. A tutor gets only their own. */
async function loadScopedRows(c: any, filters: RowFilters): Promise<{ rows: LessonRow[]; truncated: boolean }> {
  const account = accountOf(c)
  let studentLessonIds: string[] | null = null
  if (filters.studentId) {
    studentLessonIds = []
    for (let page = 0; ; page += 1) {
      const rows = (rethrow(await db.from('lesson_students').select('lesson_id')
        .eq('school_id', account.id).eq('student_id', filters.studentId).is('removed_at', null)
        .order('lesson_id', { ascending: true }).range(page * 1000, page * 1000 + 999)) as Array<{ lesson_id: string }> | null) || []
      studentLessonIds.push(...rows.map((row) => row.lesson_id))
      if (rows.length < 1000 || studentLessonIds.length >= 5000) break
    }
    if (!studentLessonIds.length) return { rows: [], truncated: false }
  }
  const build = (ids?: string[]) => {
    let query = db.from('live_classes').select(LESSON_COLUMNS).eq('school_id', account.id)
    if (!isAdminOf(c)) query = query.eq('tutor_id', userOf(c).id)
    else if (filters.tutorId) query = query.eq('tutor_id', filters.tutorId)
    if (filters.courseId) query = query.eq('course_id', filters.courseId)
    if (filters.from) query = query.gte('scheduled_at', filters.from.toISOString())
    if (filters.to) query = query.lte('scheduled_at', filters.to.toISOString())
    if (ids) query = query.in('id', ids)
    return query.order('scheduled_at', { ascending: false }).order('id', { ascending: false }).limit(filters.limit + 1)
  }
  let rows: LessonRow[]
  if (studentLessonIds) {
    // The ids go in groups of 100 so the request stays well under URL limits; the groups are merged and sorted again.
    rows = []
    for (const part of chunks(studentLessonIds)) rows.push(...((rethrow(await build(part)) as LessonRow[] | null) || []))
    rows.sort((a, b) => b.scheduled_at.localeCompare(a.scheduled_at) || b.id.localeCompare(a.id))
  } else {
    rows = (rethrow(await build()) as LessonRow[] | null) || []
  }
  return { rows: rows.slice(0, filters.limit), truncated: rows.length > filters.limit }
}

// ---------------------------------------------------------------------------
// GET /lesson-hub: the list (LL-01)
// ---------------------------------------------------------------------------

const TABS = ['all', 'upcoming', 'awaiting_summary', 'not_held', 'missed', 'complete', 'cancelled'] as const
type Tab = (typeof TABS)[number]
const SORTS = ['date', '-date', 'lesson', '-lesson', 'students', '-students', 'status', '-status'] as const

const listQuerySchema = z.object({
  tab: z.enum(TABS).default('all'),
  q: z.string().trim().max(100).optional(),
  student_id: uuid.optional(),
  course_id: uuid.optional(),
  tutor_id: uuid.optional(),
  from: dateOnly.optional(),
  to: dateOnly.optional(),
  tz: z.string().max(64).optional(),
  sort: z.enum(SORTS).optional(),
  page: z.coerce.number().int().min(1).max(10_000).default(1),
})

const EMPTY_COUNTS: Record<Tab, number> = { all: 0, upcoming: 0, awaiting_summary: 0, not_held: 0, missed: 0, complete: 0, cancelled: 0 }

// The tab, search, sort and paging run in the database (lesson_hub_list), so a page loads only its own rows.
lessonHubRouter.get('/', staff, async (c) => {
  const parsed = listQuerySchema.safeParse(Object.fromEntries(new URL(c.req.url).searchParams))
  if (!parsed.success) return invalid(c, String(parsed.error.issues[0]?.path[0] ?? 'query'), 'Check the filters and try again.')
  const query = parsed.data
  try {
    const account = accountOf(c)
    const zone = resolveReportingTimezone(query.tz)
    const found = await db.rpc('lesson_hub_list', {
      p_school_id: account.id,
      // A tutor sees their own lessons whatever the filter says; an admin may filter by tutor.
      p_tutor_id: isAdminOf(c) ? (query.tutor_id ?? null) : userOf(c).id,
      p_course_id: query.course_id ?? null,
      p_student_id: query.student_id ?? null,
      p_from: query.from ? localDayRange(query.from, zone).start.toISOString() : null,
      p_to: query.to ? localDayRange(query.to, zone).end.toISOString() : null,
      p_tab: query.tab,
      p_q: query.q || null,
      p_sort: query.sort ?? (query.tab === 'upcoming' ? 'date' : '-date'),
      p_page: query.page,
      p_page_size: PAGE_SIZE,
    })
    if (found.error) throw found.error
    const result = (found.data || {}) as { ids?: string[]; total?: number; page?: number; page_count?: number; counts?: Partial<Record<Tab, number>> }
    const ids = result.ids || []
    const counts = { ...EMPTY_COUNTS, ...(result.counts || {}) }

    let rows: LessonRow[] = []
    for (const part of chunks(ids)) {
      rows.push(...((rethrow(await db.from('live_classes').select(LESSON_COLUMNS).eq('school_id', account.id).in('id', part)) as LessonRow[] | null) || []))
    }
    const order = new Map(ids.map((id, index) => [id, index]))
    rows = rows.filter((row) => order.has(row.id)).sort((a, b) => (order.get(a.id) as number) - (order.get(b.id) as number))
    const context = await loadLessonContext(account.id, rows)
    const items = rows.map((row) => shapeLesson(row, context, 3))

    const hasLessons = counts.all > 0 || await anyLesson(c)
    const courseCount = await reachableCourseCount(c)
    return c.json({
      data: items,
      pagination: { page: result.page ?? 1, page_size: PAGE_SIZE, total: result.total ?? 0, page_count: result.page_count ?? 1 },
      counts,
      has_lessons: hasLessons,
      has_courses: courseCount > 0,
      truncated: false,
    })
  } catch (error) {
    return failed(c, error, 'load your lessons')
  }
})

async function anyLesson(c: any) {
  let query = db.from('live_classes').select('id').eq('school_id', accountOf(c).id)
  if (!isAdminOf(c)) query = query.eq('tutor_id', userOf(c).id)
  const rows = (rethrow(await query.limit(1)) as Array<{ id: string }> | null) || []
  return rows.length > 0
}

/** Active courses the caller can schedule on: every real course for an admin, the taught ones for a tutor. */
async function reachableCourses(c: any): Promise<CourseRow[]> {
  const account = accountOf(c)
  let rows = (rethrow(await db.from('courses').select(COURSE_COLUMNS)
    .eq('school_id', account.id).eq('kind', 'course').eq('is_sample', false).eq('status', 'active')
    .order('name', { ascending: true }).limit(2000)) as CourseRow[] | null) || []
  if (!isAdminOf(c)) {
    const mine = new Set(await taughtCourseIds(account.id, userOf(c).id))
    rows = rows.filter((row) => mine.has(row.id))
  }
  return rows
}

async function reachableCourseCount(c: any) {
  return (await reachableCourses(c)).length
}

// ---------------------------------------------------------------------------
// GET /lesson-hub/options: what the New lesson wizard needs (LW-1, LW-2)
// ---------------------------------------------------------------------------

lessonHubRouter.get('/options', staff, async (c) => {
  const courseFilter = new URL(c.req.url).searchParams.get('course_id')
  if (courseFilter && !UUID_PATTERN.test(courseFilter)) return invalid(c, 'course_id', 'Choose a course.')
  try {
    const account = accountOf(c)
    const user = userOf(c)
    const courses = await reachableCourses(c)
    const people = await loadCoursePeople(account.id, courses.map((row) => row.id))
    // Each student's own time zone (LW-3 review step), or null when they have not set one.
    const studentZones = new Map<string, string | null>()
    const studentIds = [...new Set([...people.students.values()].flatMap((list) => list.map((student) => student.id)))]
    for (const part of chunks(studentIds)) {
      for (const row of (rethrow(await db.from('user_profiles').select('id, timezone').in('id', part)) as Array<{ id: string; timezone: string | null }> | null) || []) {
        studentZones.set(row.id, isValidTimezone(row.timezone) && row.timezone !== 'UTC' ? (row.timezone as string) : null)
      }
    }
    const [school, profile] = await Promise.all([
      db.from('schools').select('account_type, timezone, default_lesson_minutes, record_lessons').eq('id', account.id).maybeSingle(),
      db.from('user_profiles').select('timezone').eq('id', user.id).maybeSingle(),
    ])
    if (school.error || profile.error) throw school.error || profile.error
    const personZone = isValidTimezone(profile.data?.timezone) && profile.data.timezone !== 'UTC' ? profile.data.timezone : null
    const zone = personZone ?? (await accountZone(account.id))
    const minutes = Number(school.data?.default_lesson_minutes)

    let plan: unknown = null
    const planned = courseFilter ? courses.find((row) => row.id === courseFilter) : undefined
    if (planned) plan = await planOptions(account.id, planned.id)

    return c.json({
      data: {
        courses: courses.map((row) => ({
          id: row.id,
          name: row.name,
          subject: row.subject,
          colour: row.colour,
          is_trial: row.is_trial,
          tutors: (people.tutors.get(row.id) || []).map((tutor) => personOut(tutor)),
          // A person who has not accepted the invitation cannot see a lesson, so they cannot be ticked (design section 3).
          students: (people.students.get(row.id) || []).map((student) => ({ ...personOut(student), state: student.state, timezone: studentZones.get(student.id) ?? null })),
        })),
        defaults: {
          timezone: zone,
          duration_minutes: Number.isInteger(minutes) && minutes >= 15 && minutes <= 240 ? minutes : 60,
          tutor_id: user.id,
          independent: school.data?.account_type === 'independent',
          record_lessons: school.data?.record_lessons ?? true,
        },
        plan,
      },
    })
  } catch (error) {
    return failed(c, error, 'load the lesson options')
  }
})

/** The plan of one course for the topic chips: its topics and each student's Next topics (LW-2). */
async function planOptions(accountId: string, courseId: string) {
  const plan = await loadPlan(accountId, courseId)
  if (!plan || plan.status !== 'active') return { course_id: courseId, status: plan ? plan.status : 'none', topics: [], next: [] }
  const tree = await loadPlanTree(accountId, plan)
  const statuses = await loadStatusRows(accountId, courseId)
  const modules = new Map(tree.modules.map((module) => [module.id, module]))
  const titles = new Map(tree.topics.map((topic) => [topic.id, topic]))
  const next = new Map<string, { topic_id: string; title: string; position: number; student_ids: string[] }>()
  for (const row of statuses) {
    if (row.status !== 'next') continue
    const topic = titles.get(row.topic_id)
    if (!topic) continue
    const known = next.get(row.topic_id) || { topic_id: row.topic_id, title: topic.title, position: row.next_position ?? 1000, student_ids: [] }
    known.student_ids.push(row.student_id)
    known.position = Math.min(known.position, row.next_position ?? 1000)
    next.set(row.topic_id, known)
  }
  return {
    course_id: courseId,
    status: plan.status,
    topics: tree.topics
      .slice()
      .sort((a, b) => (modules.get(a.module_id)?.position ?? 0) - (modules.get(b.module_id)?.position ?? 0) || a.position - b.position)
      .slice(0, 100)
      .map((topic) => ({ id: topic.id, title: topic.title, module_title: modules.get(topic.module_id)?.title ?? '' })),
    next: [...next.values()].sort((a, b) => a.position - b.position || b.student_ids.length - a.student_ids.length).slice(0, 10)
      .map(({ topic_id, title, student_ids }) => ({ topic_id, title, student_ids })),
  }
}

// ---------------------------------------------------------------------------
// GET /lesson-hub/calendar: lessons in a range, with the selected day (CAL-01)
// ---------------------------------------------------------------------------

const calendarQuerySchema = z.object({
  from: dateOnly,
  to: dateOnly,
  day: dateOnly.optional(),
  tz: z.string().max(64).optional(),
  course_id: uuid.optional(),
  tutor_id: uuid.optional(),
  student_id: uuid.optional(),
})

lessonHubRouter.get('/calendar', staff, async (c) => {
  const parsed = calendarQuerySchema.safeParse(Object.fromEntries(new URL(c.req.url).searchParams))
  if (!parsed.success) return invalid(c, String(parsed.error.issues[0]?.path[0] ?? 'query'), 'Choose the dates to show.')
  const query = parsed.data
  const zone = resolveReportingTimezone(query.tz)
  const from = localDayRange(query.from, zone).start
  const to = localDayRange(query.to, zone).end
  if (Number.isNaN(from.getTime()) || Number.isNaN(to.getTime()) || to < from) return invalid(c, 'to', 'The end date must be after the start date.')
  if ((to.getTime() - from.getTime()) / 86_400_000 > MAX_CALENDAR_DAYS) return invalid(c, 'to', 'Choose a range of two months or less.')
  try {
    const { rows, truncated } = await loadScopedRows(c, {
      courseId: query.course_id, tutorId: query.tutor_id, studentId: query.student_id, from, to, limit: MAX_CALENDAR_LESSONS,
    })
    const ascending = [...rows].reverse()
    const context = await loadLessonContext(accountOf(c).id, ascending, { students: false })
    const lessons = ascending.map((row) => ({ ...shapeLesson(row, context, 0), day: localDateString(new Date(row.scheduled_at), zone) }))

    const days: Record<string, number> = {}
    for (const lesson of lessons) if (lesson.status !== 'cancelled') days[lesson.day] = (days[lesson.day] || 0) + 1

    let selected: { date: string; lessons: typeof lessons } | null = null
    if (query.day) {
      const range = localDayRange(query.day, zone)
      const inDay = lessons.filter((lesson) => {
        const at = new Date(lesson.scheduled_at).getTime()
        return at >= range.start.getTime() && at <= range.end.getTime()
      })
      // Students are named only for the day the person is looking at.
      const dayRows = ascending.filter((row) => inDay.some((lesson) => lesson.id === row.id))
      const dayContext = await loadLessonContext(accountOf(c).id, dayRows)
      selected = { date: query.day, lessons: dayRows.map((row) => ({ ...shapeLesson(row, dayContext, 3), day: query.day as string })) }
    }
    return c.json({ data: { timezone: zone, lessons, days, selected_day: selected, truncated } })
  } catch (error) {
    return failed(c, error, 'load the calendar')
  }
})

// ---------------------------------------------------------------------------
// POST /lesson-hub/clashes: the warning in LW-2 (never blocks)
// ---------------------------------------------------------------------------

const timeFields = {
  timezone: z.string().trim().min(1).max(64),
  starts_at_local: localStart,
  duration_minutes: z.number().int().min(15).max(240),
  repeat: repeatSchema.nullish(),
}

const clashBodySchema = z.object({
  course_id: uuid,
  tutor_id: uuid.optional(),
  student_ids: z.array(uuid).max(50).default([]),
  exclude_lesson_id: uuid.optional(),
  // A move of an existing lesson. starts_at_local is the new start of that lesson. With scope 'following' every
  // later lesson of its series that the move would change is checked too, each at its own new start.
  reschedule: z.object({ lesson_id: uuid, scope: z.enum(['this', 'following']).default('this') }).strict().optional(),
  ...timeFields,
}).strict()

lessonHubRouter.post('/clashes', staff, async (c) => {
  const parsed = clashBodySchema.safeParse(await c.req.json().catch(() => null))
  if (!parsed.success) return invalid(c, String(parsed.error.issues[0]?.path[0] ?? 'body'), 'Check the lesson time and try again.')
  const input = parsed.data
  try {
    const account = accountOf(c)
    const user = userOf(c)
    const course = await reachLessonCourse(c, input.course_id)
    if (!course) return c.json({ error: 'Course not found', code: 'NOT_FOUND' }, 404)
    // An agency tutor schedules for themselves, so only their own lessons can clash with theirs.
    const tutorId = isAdminOf(c) ? (input.tutor_id ?? user.id) : user.id

    // Which tutor's lessons are checked at which starts. A new lesson or a repeat: one tutor, the occurrences.
    // A move: each lesson the move would change, at its new start, for its own tutor.
    let groups: Array<{ tutorId: string; starts: string[] }>
    let exclude: string[]
    let occurrenceCount: number
    if (input.reschedule) {
      const target = await reachLesson(c, input.reschedule.lesson_id)
      if ('error' in target) return target.error
      if (target.lesson.course_id !== course.id) return notFound(c)
      const moves = await db.rpc('lesson_move_starts', {
        p_school_id: account.id, p_actor_id: user.id, p_lesson_id: target.lesson.id, p_local_start: input.starts_at_local, p_scope: input.reschedule.scope,
      })
      if (moves.error) return answer(c, moves.error, 'check for clashes')
      const movers = (moves.data || []) as Array<{ mover_id: string; mover_tutor_id: string; new_start: string }>
      const byTutor = new Map<string, string[]>()
      for (const mover of movers) byTutor.set(mover.mover_tutor_id, [...(byTutor.get(mover.mover_tutor_id) || []), mover.new_start])
      groups = [...byTutor.entries()].map(([tutorId, starts]) => ({ tutorId, starts }))
      exclude = movers.map((mover) => mover.mover_id)
      occurrenceCount = movers.length
    } else {
      const occurrences = await db.rpc('lesson_occurrences', {
        p_local_start: input.starts_at_local, p_timezone: input.timezone, ...repeatArgs(input.repeat),
      })
      if (occurrences.error) return answer(c, occurrences.error, 'check for clashes')
      const starts = ((occurrences.data || []) as Array<{ scheduled_at: string }>).map((row) => row.scheduled_at)
      groups = [{ tutorId, starts }]
      exclude = input.exclude_lesson_id ? [input.exclude_lesson_id] : []
      occurrenceCount = starts.length
    }
    // Only students of this course count. An id from elsewhere in the account is dropped, so a tutor
    // cannot learn about a student they could not put on this lesson.
    const onCourse = new Set(((await loadCoursePeople(account.id, [course.id])).students.get(course.id) || []).filter((student) => student.state === 'enrolled').map((student) => student.id))
    const studentIds = [...new Set(input.student_ids)].filter((id) => onCourse.has(id))
    const found: { error: unknown; data: unknown[] } = { error: null, data: [] }
    for (const group of groups) {
      const part = await db.rpc('lesson_clashes', {
        p_school_id: account.id,
        p_tutor_id: group.tutorId,
        p_student_ids: studentIds,
        p_starts: group.starts,
        p_duration_minutes: input.duration_minutes,
        p_exclude_lesson_ids: exclude,
      })
      if (part.error) { found.error = part.error; break }
      found.data.push(...((part.data || []) as unknown[]))
    }
    if (found.error) return answer(c, found.error, 'check for clashes')
    // The same student lesson can clash with several groups; list each clash once, in start order.
    const seen = new Set<string>()
    found.data = (found.data as Array<{ kind: string; lesson_id: string; student_id: string | null; for_start: string }>).filter((row) => {
      const key = `${row.kind}:${row.lesson_id}:${row.student_id ?? ''}:${row.for_start}`
      if (seen.has(key)) return false
      seen.add(key)
      return true
    }).sort((a, b) => a.for_start.localeCompare(b.for_start))
    const rows = (found.data || []) as Array<{
      kind: 'tutor' | 'student'; lesson_id: string; student_id: string | null; tutor_id: string; course_id: string | null; title: string
      scheduled_at: string; duration_minutes: number; for_start: string
    }>

    // Names for what the caller may see. Another tutor's lesson is shown only as a busy time (an admin sees all of it).
    const admin = isAdminOf(c)
    const students = await loadStudentCards(account.id, rows.flatMap((row) => (row.student_id ? [row.student_id] : [])))
    const tutors = await loadTutorCards(account.id, rows.map((row) => row.tutor_id))
    const courseIds = [...new Set(rows.flatMap((row) => (row.course_id ? [row.course_id] : [])))]
    const courseNames = new Map<string, string>()
    for (const part of chunks(courseIds)) {
      for (const row of (rethrow(await db.from('courses').select('id, name').eq('school_id', account.id).in('id', part)) as Array<{ id: string; name: string }> | null) || []) courseNames.set(row.id, row.name)
    }
    return c.json({
      data: {
        occurrences: occurrenceCount,
        clashes: rows.map((row) => {
          const own = row.tutor_id === user.id
          const open = admin || own
          const student = row.student_id ? students.get(row.student_id) : undefined
          return {
            kind: row.kind,
            for_start: row.for_start,
            scheduled_at: row.scheduled_at,
            ends_at: lessonEndsAt(row).toISOString(),
            lesson_id: open ? row.lesson_id : null,
            title: open ? row.title : null,
            course_name: open && row.course_id ? (courseNames.get(row.course_id) ?? null) : null,
            tutor: open && tutors.get(row.tutor_id) ? personOut(tutors.get(row.tutor_id) as any) : null,
            student: student ? personOut(student) : null,
          }
        }),
      },
    })
  } catch (error) {
    return failed(c, error, 'check for clashes')
  }
})

// ---------------------------------------------------------------------------
// POST /lesson-hub: schedule one lesson or a series (LW-3)
// ---------------------------------------------------------------------------

const createBodySchema = z.object({
  course_id: uuid,
  tutor_id: uuid.optional(),
  title: z.string().trim().min(1).max(160),
  plan_topic_id: uuid.nullish(),
  student_ids: z.array(uuid).min(1).max(50),
  ...timeFields,
}).strict()

function createProblem(c: any, issue: z.ZodIssue | undefined) {
  const field = String(issue?.path[0] ?? 'body')
  const messages: Record<string, string> = {
    course_id: 'Choose a course.',
    title: 'Add a lesson topic.',
    student_ids: 'Choose at least one student.',
    starts_at_local: 'Choose when the lesson starts.',
    duration_minutes: 'A lesson is 15 minutes to 4 hours long.',
    timezone: 'Choose a time zone.',
    repeat: 'Check how the lesson repeats.',
  }
  return invalid(c, field, messages[field] || 'Check the lesson details and try again.')
}

lessonHubRouter.post('/', staff, async (c) => {
  const parsed = createBodySchema.safeParse(await c.req.json().catch(() => null))
  if (!parsed.success) return createProblem(c, parsed.error.issues[0])
  const input = parsed.data
  try {
    const account = accountOf(c)
    const user = userOf(c)
    const course = await reachLessonCourse(c, input.course_id)
    if (!course) return c.json({ error: 'Course not found', code: 'NOT_FOUND' }, 404)
    if (course.is_sample) return sampleBlocked(c)
    if (course.status === 'archived') return c.json({ error: 'Restore this course before you schedule lessons.', code: 'COURSE_ARCHIVED' }, 409)
    const tutorId = isAdminOf(c) ? (input.tutor_id ?? user.id) : user.id
    const { data, error } = await db.rpc('schedule_lessons_with_lifecycle_outbox', {
      p_school_id: account.id,
      p_actor_id: user.id,
      p_course_id: course.id,
      p_tutor_id: tutorId,
      p_title: input.title,
      p_plan_topic_id: input.plan_topic_id ?? null,
      p_timezone: input.timezone,
      p_local_start: input.starts_at_local,
      p_duration_minutes: input.duration_minutes,
      p_student_ids: [...new Set(input.student_ids)],
      ...repeatArgs(input.repeat),
    })
    if (error) return answer(c, error, 'schedule the lesson')
    const ids = ((data as any)?.lesson_ids || []) as string[]
    if (ids[0]) {
      trackForProfile('lesson_scheduled', user.id, {
        account_id: account.id, course_id: course.id, lesson_id: ids[0], recurring: ids.length > 1, lesson_count: ids.length,
      }, { uuid: eventUuid('lesson_scheduled', ids[0]) })
    }
    return c.json({
      data: { lesson_ids: ids, first_lesson_id: ids[0] ?? null, count: ids.length, series_id: (data as any)?.series_id ?? null },
      message: ids.length === 1 ? 'Lesson scheduled' : `${ids.length} lessons scheduled`,
    }, 201)
  } catch (error) {
    return failed(c, error, 'schedule the lesson')
  }
})

// ---------------------------------------------------------------------------
// POST /lesson-hub/one-off: one lesson with no visible course (22 payments and booking)
// ---------------------------------------------------------------------------

const oneOffBodySchema = z.object({
  tutor_id: uuid.optional(),
  title: z.string().trim().min(1).max(160),
  // A paid lesson may be made before anyone has paid; the payer becomes the student.
  student_ids: z.array(uuid).max(50).default([]),
  allow_empty: z.boolean().optional(),
  /** Record a lesson joined by its shared link. Each joiner agrees first. */
  record: z.boolean().optional(),
  timezone: timeFields.timezone,
  starts_at_local: timeFields.starts_at_local,
  duration_minutes: timeFields.duration_minutes,
}).strict()

/**
 * Refusals only schedule_one_off_lesson raises. With no other tutor chosen the admin is the tutor, so a tutor who is
 * not eligible means the admin's own teaching is off. Without this they read as a 503 that asks the admin to try again.
 */
function oneOffFailure(c: any, error: unknown, otherTutorChosen: boolean) {
  const code = String((error as any)?.message || '')
  if (code === 'TUTOR_NOT_ELIGIBLE') {
    return otherTutorChosen
      ? c.json({ error: 'That tutor is not on your team.', code: 'TUTOR_NOT_FOUND', details: { field: 'tutor_id' } }, 400)
      : c.json({ error: 'Turn on teaching for yourself, or choose another tutor, before you schedule this lesson.', code: 'TEACHING_OFF' }, 409)
  }
  if (code === 'STUDENT_NOT_FOUND') {
    return c.json({ error: 'One of those students is not in your account.', code: 'STUDENT_NOT_FOUND', details: { field: 'student_ids' } }, 400)
  }
  return null
}

// Admin only: it can add students to the account's roster, which agency tutors may not do (00 section 14c).
lessonHubRouter.post('/one-off', adminOnly, async (c) => {
  const parsed = oneOffBodySchema.safeParse(await c.req.json().catch(() => null))
  if (!parsed.success) return createProblem(c, parsed.error.issues[0])
  const input = parsed.data
  const studentIds = [...new Set(input.student_ids)]
  if (studentIds.length === 0 && !input.allow_empty) return invalid(c, 'student_ids', 'Choose at least one student.')
  try {
    const account = accountOf(c)
    const user = userOf(c)
    const { data, error } = await db.rpc('schedule_one_off_lesson', {
      p_school_id: account.id,
      p_actor_id: user.id,
      p_tutor_id: input.tutor_id ?? user.id,
      p_title: input.title,
      p_timezone: input.timezone,
      p_local_start: input.starts_at_local,
      p_duration_minutes: input.duration_minutes,
      p_student_ids: studentIds,
      p_allow_empty: Boolean(input.allow_empty),
    })
    if (error) return oneOffFailure(c, error, Boolean(input.tutor_id) && input.tutor_id !== user.id) ?? answer(c, error, 'schedule the lesson')
    const ids = ((data as any)?.lesson_ids || []) as string[]
    // The choice is stored on the shared link, so the link is made here. If that fails the lesson is still saved; a
    // link made later is not recorded, and says so.
    if (input.record && studentIds.length === 0 && ids[0]) {
      await lessonOpenLink({ schoolId: account.id, actorId: user.id, lessonId: ids[0], replace: false, record: true })
        .catch((cause) => console.error('open_link_record_failed', cause instanceof Error ? cause.message : cause))
    }
    return c.json({
      data: { lesson_ids: ids, first_lesson_id: ids[0] ?? null, course_id: (data as any)?.course_id ?? null, count: ids.length },
      message: 'Lesson scheduled',
    }, 201)
  } catch (error) {
    return failed(c, error, 'schedule the lesson')
  }
})

// ---------------------------------------------------------------------------
// POST /lesson-hub/restore and /change-tutor (before /:id)
// ---------------------------------------------------------------------------

const restoreBodySchema = z.object({ lesson_ids: z.array(uuid).min(1).max(60) }).strict()

// Undo after a cancel, for five minutes (LP-04). The database refuses anything later.
lessonHubRouter.post('/restore', staff, async (c) => {
  const parsed = restoreBodySchema.safeParse(await c.req.json().catch(() => null))
  if (!parsed.success) return invalid(c, 'lesson_ids', 'Choose the lessons to put back.')
  try {
    const account = accountOf(c)
    const { data, error } = await db.rpc('restore_lessons', { p_school_id: account.id, p_actor_id: userOf(c).id, p_lesson_ids: [...new Set(parsed.data.lesson_ids)] })
    if (error) return answer(c, error, 'undo the cancel')
    return c.json({ data: { lesson_ids: (data as any)?.lesson_ids || [] }, message: 'Lesson restored' })
  } catch (error) {
    return failed(c, error, 'undo the cancel')
  }
})

const changeTutorBodySchema = z.object({ lesson_ids: z.array(uuid).min(1).max(200), tutor_id: uuid }).strict()

// Hands lessons to another tutor of their course, for example when a tutor leaves a course.
lessonHubRouter.post('/change-tutor', adminOnly, async (c) => {
  const parsed = changeTutorBodySchema.safeParse(await c.req.json().catch(() => null))
  if (!parsed.success) return invalid(c, 'tutor_id', 'Choose a tutor.')
  try {
    const { data, error } = await db.rpc('set_lesson_tutor', {
      p_school_id: accountOf(c).id, p_actor_id: userOf(c).id, p_lesson_ids: [...new Set(parsed.data.lesson_ids)], p_tutor_id: parsed.data.tutor_id,
    })
    if (error) return answer(c, error, 'change the tutor')
    return c.json({ data: { lesson_ids: (data as any)?.lesson_ids || [] }, message: 'Tutor changed' })
  } catch (error) {
    return failed(c, error, 'change the tutor')
  }
})

// ---------------------------------------------------------------------------
// One lesson (LP-01, LP-02)
// ---------------------------------------------------------------------------

async function lessonDetail(c: any, row: LessonRow) {
  const account = accountOf(c)
  const context = await loadLessonContext(account.id, [row])
  const lesson = shapeLesson(row, context, 100)
  const students = context.students.get(row.id) || []
  const [zones, notes, activity, series, objectives, beforeHomework] = await Promise.all([
    (async () => {
      const out = new Map<string, string | null>()
      for (const part of chunks(students.map((student) => student.id))) {
        for (const profile of (rethrow(await db.from('user_profiles').select('id, timezone').in('id', part)) as Array<{ id: string; timezone: string | null }> | null) || []) {
          out.set(profile.id, isValidTimezone(profile.timezone) ? profile.timezone : null)
        }
      }
      return out
    })(),
    rethrow(await db.from('lesson_notes').select('body, updated_at, updated_by').eq('school_id', account.id).eq('lesson_id', row.id).maybeSingle()) as { body: string; updated_at: string; updated_by: string | null } | null,
    (rethrow(await db.from('lesson_activity').select('id, event, actor_id, details, created_at')
      .eq('school_id', account.id).eq('lesson_id', row.id).order('created_at', { ascending: false }).limit(50)) as Array<{ id: string; event: string; actor_id: string | null; details: Record<string, unknown>; created_at: string }> | null) || [],
    row.series_id
      ? (rethrow(await db.from('live_classes').select('id, status, occurrence_date, scheduled_at')
        .eq('school_id', account.id).eq('series_id', row.series_id).order('scheduled_at', { ascending: true }).limit(60)) as Array<{ id: string; status: string; occurrence_date: string | null; scheduled_at: string }> | null) || []
      : Promise.resolve([]),
    row.plan_topic_id
      ? (rethrow(await db.from('plan_objectives').select('id, text, position').eq('school_id', account.id).eq('topic_id', row.plan_topic_id).order('position', { ascending: true })) as Array<{ id: string; text: string; position: number }> | null) || []
      : Promise.resolve([]),
    row.course_id
      ? (rethrow(await db.from('assignments').select('id, title, deadline_at, closed_at')
        .eq('school_id', account.id).eq('course_id', row.course_id).eq('is_published', true)
        .lte('deadline_at', row.scheduled_at).order('deadline_at', { ascending: false }).limit(20)) as Array<{ id: string; title: string; deadline_at: string; closed_at: string | null }> | null) || []
      : Promise.resolve([]),
  ])
  const actors = await loadTutorCards(account.id, [...activity.flatMap((event) => (event.actor_id ? [event.actor_id] : [])), ...(notes?.updated_by ? [notes.updated_by] : [])])
  const now = Date.now()
  // A one-off lesson has no course to be archived, so it stays open while it is scheduled.
  const open = row.status === 'scheduled' && (row.course_id
    ? context.courses.get(row.course_id)?.status === 'active'
    : Boolean(row.students_managed))
  const ends = lessonEndsAt(row).getTime()
  const position = series.findIndex((item) => item.id === row.id)
  const admin = isAdminOf(c)
  return {
    ...lesson,
    students: {
      count: students.length,
      items: students.map((student) => ({ ...personOut(student), has_email: student.has_email, timezone: zones.get(student.id) ?? null })),
    },
    objectives: objectives.map((objective) => ({ id: objective.id, text: objective.text })),
    notes: notes ? { body: notes.body, updated_at: notes.updated_at, updated_by: notes.updated_by && actors.get(notes.updated_by) ? personOut(actors.get(notes.updated_by) as any) : null } : { body: '', updated_at: null, updated_by: null },
    activity: activity.map((event) => ({
      id: event.id,
      event: event.event,
      at: event.created_at,
      actor: event.actor_id && actors.get(event.actor_id) ? personOut(actors.get(event.actor_id) as any) : null,
      details: activityDetails(event.event, event.details),
    })),
    series: row.series_id
      ? {
        id: row.series_id,
        position: position + 1,
        total: series.length,
        following: series.filter((item, index) => index > position && item.status === 'scheduled').length,
      }
      : null,
    permissions: {
      can_reschedule: open,
      // A Not held lesson (its end has passed, never started) can be closed as cancelled; Undo does not apply to it.
      can_cancel: open,
      can_edit_students: open,
      can_change_tutor: open && admin,
      can_undo: row.status === 'cancelled' && Boolean(row.cancelled_at) && now - new Date(row.cancelled_at as string).getTime() <= UNDO_WINDOW_MS && ends > now,
    },
    before_homework: beforeHomework.map((item) => ({
      id: item.id,
      title: item.title,
      deadline_at: item.deadline_at,
      status: item.closed_at ? 'closed' : new Date(item.deadline_at).getTime() < now ? 'past_due' : 'open',
    })),
  }
}

/** Only what the page shows: times and counts, never free text a student typed. */
function activityDetails(event: string, details: Record<string, unknown>) {
  if (event === 'rescheduled') return { from: details.from ?? null, to: details.to ?? null, timezone: details.timezone ?? null }
  if (event === 'cancelled') return { reason: typeof details.reason === 'string' ? details.reason : null }
  if (event === 'students_changed') return { added: Number(details.added) || 0, removed: Number(details.removed) || 0 }
  return {}
}

lessonHubRouter.get('/:id', staff, async (c) => {
  try {
    const found = await reachLesson(c, c.req.param('id') as string)
    if ('error' in found) return found.error
    return c.json({ data: await lessonDetail(c, found.lesson) })
  } catch (error) {
    return failed(c, error, 'load this lesson')
  }
})

const patchBodySchema = z.object({
  title: z.string().trim().min(1).max(160).optional(),
  plan_topic_id: uuid.nullable().optional(),
}).strict().refine((value) => Object.keys(value).length > 0)

// PATCH /lesson-hub/:id: the topic, and the plan topic it is linked to (linking changes no status, LW-2).
lessonHubRouter.patch('/:id', staff, async (c) => {
  const parsed = patchBodySchema.safeParse(await c.req.json().catch(() => null))
  if (!parsed.success) return invalid(c, String(parsed.error.issues[0]?.path[0] ?? 'title'), 'Add a lesson topic.')
  try {
    const found = await reachLesson(c, c.req.param('id') as string)
    if ('error' in found) return found.error
    const { lesson } = found
    const account = accountOf(c)
    if (!isModelLesson(lesson) || lesson.status !== 'scheduled') return c.json({ error: 'This lesson can no longer be changed.', code: 'LESSON_NOT_EDITABLE' }, 409)
    const patch: Record<string, unknown> = {}
    if (parsed.data.title !== undefined) patch.title = parsed.data.title
    if (parsed.data.plan_topic_id !== undefined) {
      if (parsed.data.plan_topic_id) {
        // A one-off lesson has no course plan to link to.
        if (!lesson.course_id) return invalid(c, 'plan_topic_id', 'That topic is not in this course plan.')
        const topic = rethrow(await db.from('plan_topics').select('id').eq('school_id', account.id).eq('course_id', lesson.course_id).eq('id', parsed.data.plan_topic_id).maybeSingle())
        if (!topic) return invalid(c, 'plan_topic_id', 'That topic is not in this course plan.')
      }
      patch.plan_topic_id = parsed.data.plan_topic_id
    }
    const { error } = await db.from('live_classes').update(patch).eq('school_id', account.id).eq('id', lesson.id).eq('status', 'scheduled')
    if (error) throw error
    const fresh = await loadLessonById(account.id, lesson.id)
    return c.json({ data: fresh ? await lessonDetail(c, fresh) : null })
  } catch (error) {
    return failed(c, error, 'save these changes')
  }
})

const rescheduleBodySchema = z.object({
  starts_at_local: localStart,
  duration_minutes: z.number().int().min(15).max(240).optional(),
  scope: z.enum(['this', 'following']).default('this'),
}).strict()

// POST /lesson-hub/:id/reschedule (LP-03). The time is wall time in the lesson's own zone.
lessonHubRouter.post('/:id/reschedule', staff, async (c) => {
  const parsed = rescheduleBodySchema.safeParse(await c.req.json().catch(() => null))
  if (!parsed.success) return invalid(c, String(parsed.error.issues[0]?.path[0] ?? 'starts_at_local'), 'Choose a time in the future.')
  try {
    const found = await reachLesson(c, c.req.param('id') as string)
    if ('error' in found) return found.error
    const account = accountOf(c)
    const { data, error } = await db.rpc('reschedule_lessons_with_lifecycle_outbox', {
      p_school_id: account.id,
      p_actor_id: userOf(c).id,
      p_lesson_id: found.lesson.id,
      p_local_start: parsed.data.starts_at_local,
      p_duration_minutes: parsed.data.duration_minutes ?? null,
      p_scope: parsed.data.scope,
    })
    if (error) return answer(c, error, 'move the lesson')
    const fresh = await loadLessonById(account.id, found.lesson.id)
    const ids = ((data as any)?.lesson_ids || []) as string[]
    const skipped = Number((data as any)?.skipped) || 0
    const heldMessageId = (data as any)?.held_message_id ?? null
    return c.json({ data: { lesson_ids: ids, skipped, series_id: (data as any)?.series_id ?? null, series_split: Boolean((data as any)?.series_split), lesson: fresh ? await lessonDetail(c, fresh) : null, undo_seconds: UNDO_WINDOW_MS / 1000, held_message_id: heldMessageId }, message: (ids.length === 1 ? 'Lesson moved' : `${ids.length} lessons moved`) + skippedNote(skipped) })
  } catch (error) {
    return failed(c, error, 'move the lesson')
  }
})

const cancelBodySchema = z.object({
  scope: z.enum(['this', 'following']).default('this'),
  reason: z.string().trim().max(500).nullish().transform((value) => (value ? value : null)),
  let_students_know: z.boolean().default(false),
}).strict()

// POST /lesson-hub/:id/cancel (LP-04). Students get the cancellation notice five minutes later, so Undo can stop it.
lessonHubRouter.post('/:id/cancel', staff, async (c) => {
  try {
    const raw = await c.req.text()
    const parsed = cancelBodySchema.safeParse(raw ? JSON.parse(raw.trim() || '{}') : {})
    if (!parsed.success) return invalid(c, String(parsed.error.issues[0]?.path[0] ?? 'reason'), 'Keep the reason under 500 characters.')
    const found = await reachLesson(c, c.req.param('id') as string)
    if ('error' in found) return found.error
    const account = accountOf(c)
    const { data, error } = await db.rpc(parsed.data.let_students_know ? 'cancel_lessons_with_exception_outbox' : 'cancel_lessons', {
      p_school_id: account.id, p_actor_id: userOf(c).id, p_lesson_id: found.lesson.id, p_scope: parsed.data.scope, p_reason: parsed.data.reason,
      ...(parsed.data.let_students_know ? { p_let_students_know: true } : {}),
    })
    if (error) return answer(c, error, 'cancel the lesson')
    const ids = ((data as any)?.lesson_ids || []) as string[]
    const skipped = Number((data as any)?.skipped) || 0
    // Counted when cancelled. An Undo within five minutes is not subtracted.
    for (const lessonId of ids) {
      trackForProfile('lesson_cancelled', userOf(c).id, { account_id: account.id, course_id: found.lesson.course_id ?? null, lesson_id: lessonId }, { uuid: eventUuid('lesson_cancelled', lessonId) })
    }
    return c.json({
      data: { lesson_ids: ids, cancelled_at: (data as any)?.cancelled_at ?? null, undo_seconds: UNDO_WINDOW_MS / 1000, skipped },
      message: (ids.length === 1 ? 'Lesson cancelled' : `${ids.length} lessons cancelled`) + skippedNote(skipped),
    })
  } catch (error) {
    if (error instanceof SyntaxError) return invalid(c, 'body', 'Check the request and try again.')
    return failed(c, error, 'cancel the lesson')
  }
})

const studentsBodySchema = z.object({ student_ids: z.array(uuid).max(50) }).strict()

// PUT /lesson-hub/:id/students: who is in this lesson (untick someone who is away).
lessonHubRouter.put('/:id/students', staff, async (c) => {
  const parsed = studentsBodySchema.safeParse(await c.req.json().catch(() => null))
  if (!parsed.success) return invalid(c, 'student_ids', 'Choose at least one student.')
  try {
    const found = await reachLesson(c, c.req.param('id') as string)
    if ('error' in found) return found.error
    const account = accountOf(c)
    const requestedIds = [...new Set(parsed.data.student_ids)]
    const { data, error } = await db.rpc('set_lesson_students_with_lifecycle_outbox', {
      p_school_id: account.id, p_actor_id: userOf(c).id, p_lesson_id: found.lesson.id, p_student_ids: requestedIds,
    })
    if (error) return answer(c, error, 'save the students')
    const heldMessageIds = ((data as any)?.held_message_ids || []) as string[]
    const fresh = await loadLessonById(account.id, found.lesson.id)
    return c.json({ data: fresh ? await lessonDetail(c, fresh) : null, undo_seconds: heldMessageIds.length ? UNDO_WINDOW_MS / 1000 : 0, held_message_ids: heldMessageIds })
  } catch (error) {
    return failed(c, error, 'save the students')
  }
})

const tutorBodySchema = z.object({ tutor_id: uuid }).strict()

// PUT /lesson-hub/:id/tutor: an admin hands this lesson to another tutor of its course.
lessonHubRouter.put('/:id/tutor', adminOnly, async (c) => {
  const parsed = tutorBodySchema.safeParse(await c.req.json().catch(() => null))
  if (!parsed.success) return invalid(c, 'tutor_id', 'Choose a tutor.')
  try {
    const found = await reachLesson(c, c.req.param('id') as string)
    if ('error' in found) return found.error
    const account = accountOf(c)
    const { error } = await db.rpc('set_lesson_tutor', {
      p_school_id: account.id, p_actor_id: userOf(c).id, p_lesson_ids: [found.lesson.id], p_tutor_id: parsed.data.tutor_id,
    })
    if (error) return answer(c, error, 'change the tutor')
    const fresh = await loadLessonById(account.id, found.lesson.id)
    return c.json({ data: fresh ? await lessonDetail(c, fresh) : null })
  } catch (error) {
    return failed(c, error, 'change the tutor')
  }
})

const notesBodySchema = z.object({ body: z.string().max(20_000) }).strict()

// PUT /lesson-hub/:id/notes: one note per lesson, saved as you type. Students never read it.
lessonHubRouter.put('/:id/notes', staff, async (c) => {
  const parsed = notesBodySchema.safeParse(await c.req.json().catch(() => null))
  if (!parsed.success) return invalid(c, 'body', 'Keep the note under 20,000 characters.')
  try {
    const found = await reachLesson(c, c.req.param('id') as string)
    if ('error' in found) return found.error
    const { data, error } = await db.rpc('save_lesson_notes', {
      p_school_id: accountOf(c).id, p_actor_id: userOf(c).id, p_lesson_id: found.lesson.id, p_body: parsed.data.body,
    })
    if (error) return answer(c, error, 'save the note')
    return c.json({ data: { updated_at: data } })
  } catch (error) {
    return failed(c, error, 'save the note')
  }
})

const planLine = z.string().max(500)
const planSchema = z.object({
  objectives: z.array(planLine).max(30),
  timed_structure: z.array(z.object({ title: z.string().max(200), minutes: z.number().int().min(1).max(600), details: z.string().max(2000) }).strict()).max(30),
  activities: z.array(planLine).max(30),
  check_for_understanding: z.array(planLine).max(30),
}).strict()
const planBodySchema = z.object({
  plan: planSchema,
  source: z.enum(['kavi', 'manual']),
  kavi_draft_id: uuid.nullable().optional(),
  edited: z.boolean().default(false),
}).strict()

type StoredPlan = { plan: z.infer<typeof planSchema>; source: 'kavi' | 'manual'; kavi_draft_id: string | null; edited: boolean; updated_at: string }

// GET /lesson-hub/:id/plan: the lesson plan (05 LP-01), or null. Staff only; students never read it.
lessonHubRouter.get('/:id/plan', staff, async (c) => {
  try {
    const found = await reachLesson(c, c.req.param('id') as string)
    if ('error' in found) return found.error
    const row = rethrow(await db.from('lesson_plans').select('plan, source, kavi_draft_id, edited, updated_at').eq('school_id', accountOf(c).id).eq('lesson_id', found.lesson.id).maybeSingle()) as StoredPlan | null
    return c.json({ data: row ?? null })
  } catch (error) {
    return failed(c, error, 'load the lesson plan')
  }
})

// PUT /lesson-hub/:id/plan: keep or save the lesson plan.
lessonHubRouter.put('/:id/plan', staff, async (c) => {
  const parsed = planBodySchema.safeParse(await c.req.json().catch(() => null))
  if (!parsed.success) return invalid(c, 'plan', 'This lesson plan has something we can\'t save. Check it and try again.')
  try {
    const found = await reachLesson(c, c.req.param('id') as string)
    if ('error' in found) return found.error
    const { data, error } = await db.rpc('save_lesson_plan', {
      p_school_id: accountOf(c).id, p_actor_id: userOf(c).id, p_lesson_id: found.lesson.id,
      p_plan: parsed.data.plan, p_source: parsed.data.source, p_kavi_draft_id: parsed.data.kavi_draft_id ?? null, p_edited: parsed.data.edited,
    })
    if (error) return answer(c, error, 'save the lesson plan')
    return c.json({ data: { updated_at: data } })
  } catch (error) {
    return failed(c, error, 'save the lesson plan')
  }
})

// DELETE /lesson-hub/:id/plan: clear the lesson plan.
lessonHubRouter.delete('/:id/plan', staff, async (c) => {
  try {
    const found = await reachLesson(c, c.req.param('id') as string)
    if ('error' in found) return found.error
    const { error } = await db.rpc('clear_lesson_plan', { p_school_id: accountOf(c).id, p_actor_id: userOf(c).id, p_lesson_id: found.lesson.id })
    if (error) return answer(c, error, 'clear the lesson plan')
    return c.json({ data: { cleared: true } })
  } catch (error) {
    return failed(c, error, 'clear the lesson plan')
  }
})

// ---------------------------------------------------------------------------
// Lesson summary (08 SM-01 to SM-06)
// ---------------------------------------------------------------------------

const summaryBodySchema = z.object({
  went_well: z.string().max(5000),
  work_on: z.string().max(5000),
  per_student: z.boolean().default(false),
  no_homework: z.boolean().default(false),
  topic_ids: z.array(uuid).max(100).default([]),
  extra_covered: z.array(z.string().max(200)).max(20).default([]),
  marks: z.array(z.object({ topic_id: uuid, student_id: uuid, mark: z.enum(['got_it', 'needs_more_work']) }).strict()).max(2000).default([]),
  students: z.array(z.object({
    student_id: uuid,
    went_well: z.string().max(5000).nullable().optional(),
    work_on: z.string().max(5000).nullable().optional(),
    include_anyway: z.boolean().optional(),
  }).strict()).max(200).default([]),
  kavi_draft_used: z.boolean().optional(),
}).strict()

async function summaryOf(c: any, lesson: LessonRow) {
  return loadStaffSummary({ id: lesson.id, school_id: lesson.school_id, course_id: lesson.course_id, tutor_id: lesson.tutor_id, status: lesson.status, students_managed: lesson.students_managed, plan_topic_id: lesson.plan_topic_id, title: lesson.title })
}

// GET /lesson-hub/:id/summary: the editor and the Summary tab read this one answer. Staff only; it carries the lesson notes.
lessonHubRouter.get('/:id/summary', staff, async (c) => {
  try {
    const found = await reachLesson(c, c.req.param('id') as string)
    if ('error' in found) return found.error
    return c.json({ data: await summaryOf(c, found.lesson) })
  } catch (error) {
    return failed(c, error, 'load the summary')
  }
})

// PUT /lesson-hub/:id/summary: autosave of the whole editor, and an edit after Complete.
lessonHubRouter.put('/:id/summary', staff, async (c) => {
  const parsed = summaryBodySchema.safeParse(await c.req.json().catch(() => null))
  if (!parsed.success) return invalid(c, 'summary', 'Check the summary and try again. Each section can be 5,000 characters.')
  try {
    const found = await reachLesson(c, c.req.param('id') as string)
    if ('error' in found) return found.error
    const { kavi_draft_used, ...summaryPayload } = parsed.data
    const { data, error } = await db.rpc('save_lesson_summary', {
      p_school_id: accountOf(c).id, p_actor_id: userOf(c).id, p_lesson_id: found.lesson.id, p_body: summaryPayload,
    })
    if (error) return answer(c, error, 'save the summary')
    if (kavi_draft_used !== undefined) {
      await db
        .from('lesson_summaries')
        .update({ kavi_draft_used })
        .eq('school_id', accountOf(c).id)
        .eq('lesson_id', found.lesson.id)
    }
    return c.json({ data })
  } catch (error) {
    return failed(c, error, 'save the summary')
  }
})

// POST /lesson-hub/:id/summary/complete: Complete. The Review changes proposals are made in the same step.
lessonHubRouter.post('/:id/summary/complete', staff, async (c) => {
  try {
    const found = await reachLesson(c, c.req.param('id') as string)
    if ('error' in found) return found.error
    const { data, error } = await db.rpc('complete_lesson_summary', { p_school_id: accountOf(c).id, p_actor_id: userOf(c).id, p_lesson_id: found.lesson.id })
    if (error) return answer(c, error, 'complete the summary')
    // Fired when the summary is completed, not on each autosave of the note.
    trackForProfile('lesson_notes_saved', userOf(c).id, { account_id: accountOf(c).id, course_id: found.lesson.course_id ?? null, lesson_id: found.lesson.id }, { uuid: eventUuid('lesson_notes_saved', found.lesson.id) })
    await handleLessonSummaryFinalizedForKaviSafe({
      schoolId: accountOf(c).id,
      lessonId: found.lesson.id,
    })
    if (found.lesson.course_id) {
      await enqueueKaviSuggestionRefreshSafe({
        schoolId: accountOf(c).id,
        courseId: found.lesson.course_id,
        tutorId: found.lesson.tutor_id ?? userOf(c).id,
        trigger: 'summary_completed',
        sourceEntityId: found.lesson.id,
      })
    }
    return c.json({ data })
  } catch (error) {
    return failed(c, error, 'complete the summary')
  }
})

// POST /lesson-hub/:id/summary/reopen: Undo on "Lesson complete" (within 5 minutes). Withdraws and sets back its course plan changes.
lessonHubRouter.post('/:id/summary/reopen', staff, async (c) => {
  try {
    const found = await reachLesson(c, c.req.param('id') as string)
    if ('error' in found) return found.error
    const { data, error } = await db.rpc('reopen_lesson_summary', { p_school_id: accountOf(c).id, p_actor_id: userOf(c).id, p_lesson_id: found.lesson.id })
    if (error) return answer(c, error, 'reopen the lesson')
    return c.json({ data })
  } catch (error) {
    return failed(c, error, 'reopen the lesson')
  }
})

const missedBodySchema = z.object({ let_know: z.boolean().default(false) }).strict()

// POST /lesson-hub/:id/missed: Mark as missed (SM-06), only when nobody joined.
lessonHubRouter.post('/:id/missed', staff, async (c) => {
  const parsed = missedBodySchema.safeParse(await c.req.json().catch(() => ({})))
  if (!parsed.success) return invalid(c, 'let_know', 'Choose whether to let the student know.')
  try {
    const found = await reachLesson(c, c.req.param('id') as string)
    if ('error' in found) return found.error
    const { data, error } = await db.rpc('mark_lesson_missed', { p_school_id: accountOf(c).id, p_actor_id: userOf(c).id, p_lesson_id: found.lesson.id, p_let_know: parsed.data.let_know })
    if (error) return answer(c, error, 'mark the lesson as missed')
    return c.json({ data })
  } catch (error) {
    return failed(c, error, 'mark the lesson as missed')
  }
})
