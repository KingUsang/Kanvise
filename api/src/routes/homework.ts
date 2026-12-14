import { Hono } from 'hono'
import { z } from 'zod'
import { supabase } from '../lib/supabase'
import {
  accountContextMiddleware,
  jwtVerificationMiddleware,
  profileResolutionMiddleware,
} from '../middleware/auth'
import type { AccountContext, TenantVariables, TenantUser } from '../types'
import { tutorCanManageCourse } from '../lib/course-management-access'
import { hasActiveLearnerMembership, loadStudentCourseIds } from '../lib/student-course-access'
import { mapSafeRpcError } from '../lib/safe-rpc-error'
import { canOpenNote, loadActor, NOTE_COLUMNS, type NoteRow } from '../lib/resources'
import { enqueueKaviSuggestionRefreshSafe } from '../kavi/jobs/maintenance'
import { trackForProfile } from '../lib/analytics'
import { lessonIsOnCourse } from '../lib/lesson-target'
import {
  canManageWork, oneOffLessonIdsForStudent, oneOffLessonIdsForTutor, studentOnWork, workLearnerIds, workOwnerFilter, type WorkOwner,
} from '../lib/one-off-lessons'

/*
 * Homework routes (10 HW-01 to HW-05, 20 DM-12). The DB functions hand_in_homework and mark_homework do the
 * actual writes. This file owns the API shape, auth, and read queries.
 *
 * Routes:
 *   GET  /homework                   - list all homework (tutor/admin)
 *   POST /homework                   - set homework
 *   GET  /homework/:id               - homework page
 *   PATCH /homework/:id              - edit
 *   POST /homework/:id/close         - close
 *   POST /homework/:id/remind/:student - send a reminder
 *   POST /homework/:id/hand-in       - student hand in
 *   POST /homework/:id/mark/:student - tutor mark
 *
 *   GET  /courses/:courseId/homework - course homework tab
 */

export const homeworkRouter = new Hono<{ Variables: TenantVariables }>()
export const courseHomeworkRouter = new Hono<{ Variables: TenantVariables }>()

const db = supabase as any

function projectUser(c: any) {
  const user = c.get('user')
  const account = c.get('account') as AccountContext | undefined
  if (!account) return null
  return { ...user, school_id: account.id, role: account.role === 'learner' ? 'student' : account.role } as TenantUser
}

for (const router of [homeworkRouter, courseHomeworkRouter]) {
  router.use('/*', jwtVerificationMiddleware, profileResolutionMiddleware, accountContextMiddleware)
  router.use('/*', async (c, next) => {
    const user = projectUser(c)
    if (!user) return c.json({ error: 'A valid tutoring account must be selected', code: 'ACCOUNT_CONTEXT_REQUIRED' }, 400)
    c.set('user', user)
    await next()
  })
}

// ----------------------------------------------------------------------------
// Schemas
// ----------------------------------------------------------------------------

const setHomeworkSchema = z.object({
  // A one-off lesson has no course: its homework names the lesson alone.
  course_id: z.string().uuid().optional().nullable(),
  title: z.string().trim().min(2).max(120),
  deadline_at: z.string().datetime({ offset: true }),
  description: z.string().trim().max(10_000).optional().nullable(),
  for_student_ids: z.array(z.string().uuid()).min(1).optional().nullable(),
  hand_in_mode: z.enum(['both', 'files', 'text']).optional().default('both'),
  marking_mode: z.enum(['mark', 'feedback']).optional().default('mark'),
  max_mark: z.number().positive().max(1000).optional().default(10),
  lesson_id: z.string().uuid().optional().nullable(),
  topic_ids: z.array(z.string().uuid()).optional().default([]),
  // Library files for students (10 HW-01): up to 10, in this order.
  resource_ids: z.array(z.string().uuid()).max(10).optional().default([]),
}).strict()

const editHomeworkSchema = z.object({
  title: z.string().trim().min(2).max(120).optional(),
  deadline_at: z.string().datetime({ offset: true }).optional(),
  description: z.string().trim().max(10_000).optional().nullable(),
  resource_ids: z.array(z.string().uuid()).max(10).optional(),
}).strict()
  .refine((v) => Object.keys(v).length > 0, { message: 'At least one field is required' })

const handInSchema = z.object({
  answer_text: z.string().trim().max(20_000).optional().nullable(),
  files: z.array(z.object({
    file_key: z.string().trim().min(1).max(512),
    file_name: z.string().trim().min(1).max(255),
    content_type: z.string().trim().max(127).optional(),
    size_bytes: z.number().int().positive().max(500 * 1024 * 1024).optional(),
  })).max(10).optional().default([]),
}).strict()

const markSchema = z.object({
  mark: z.number().min(0).max(1000).nullable().optional(),
  feedback: z.string().trim().max(5000).optional().nullable(),
  choices: z.array(z.object({
    topic_id: z.string().uuid(),
    choice: z.enum(['got_it', 'needs_more_work']),
  })).optional().default([]),
  redo: z.boolean().optional().default(false),
}).strict()

// ----------------------------------------------------------------------------
// Helpers
// ----------------------------------------------------------------------------

async function canManageHomework(user: TenantUser, courseId: string) {
  if (user.role !== 'admin' && user.role !== 'tutor') return false
  const result = await tutorCanManageCourse(user, courseId)
  return result.allowed
}

/**
 * The library files a tutor may put on homework: in the account, not deleted,
 * and openable by them (their own, team-shared, or shared to a course they teach).
 * Returns null when any id fails, so nothing half-attaches.
 */
async function usableResourceIds(user: TenantUser, ids: string[]): Promise<string[] | null> {
  const unique = [...new Set(ids)]
  if (!unique.length) return []
  const { data, error } = await db.from('notes').select(NOTE_COLUMNS).eq('school_id', user.school_id).is('deleted_at', null).in('id', unique)
  if (error) throw error
  const notes = (data || []) as NoteRow[]
  if (notes.length !== unique.length) return null
  const actor = await loadActor({ id: user.school_id, role: user.role }, user.id)
  for (const note of notes) {
    if (!(await canOpenNote(actor, note))) return null
  }
  return unique
}

async function replaceHomeworkFiles(schoolId: string, assignmentId: string, userId: string, noteIds: string[]) {
  const removed = await db.from('assignment_resources').delete().eq('school_id', schoolId).eq('assignment_id', assignmentId)
  if (removed.error) throw removed.error
  if (!noteIds.length) return
  const inserted = await db.from('assignment_resources').insert(noteIds.map((noteId, position) => ({
    school_id: schoolId, assignment_id: assignmentId, note_id: noteId, position, attached_by: userId,
  })))
  if (inserted.error) throw inserted.error
}

/** Files on the homework as students see them; deleted library files are left out. */
async function homeworkFiles(schoolId: string, assignmentId: string) {
  const { data: links, error } = await db.from('assignment_resources').select('note_id, position')
    .eq('school_id', schoolId).eq('assignment_id', assignmentId).order('position')
  if (error) throw error
  const ids = ((links || []) as Array<{ note_id: string }>).map((row) => row.note_id)
  if (!ids.length) return []
  const { data: notes, error: notesError } = await db.from('notes').select('id, title, file_name, file_type, file_size_bytes')
    .eq('school_id', schoolId).is('deleted_at', null).in('id', ids)
  if (notesError) throw notesError
  const byId = new Map(((notes || []) as Array<{ id: string; title: string; file_name: string; file_type: string; file_size_bytes: number }>).map((note) => [note.id, note]))
  return ids.flatMap((id) => {
    const note = byId.get(id)
    return note ? [{ id: note.id, title: note.title, file_name: note.file_name, file_type: note.file_type, size_bytes: note.file_size_bytes }] : []
  })
}

async function homeworkRow(schoolId: string, id: string) {
  const { data, error } = await db.from('assignments')
    .select('id, school_id, course_id, title, description, deadline_at, is_published, hand_in_mode, marking_mode, max_mark, lesson_id, topic_ids, from_suggestion, closed_at, for_student_ids, attachment_file_key, attachment_file_name')
    .eq('id', id).eq('school_id', schoolId).maybeSingle()
  if (error) throw error
  return data as HomeworkRow | null
}

type HomeworkRow = {
  id: string; school_id: string; course_id: string | null; title: string; description: string | null
  deadline_at: string; is_published: boolean; hand_in_mode: string; marking_mode: string
  max_mark: number; lesson_id: string | null; topic_ids: string[]; from_suggestion: boolean
  closed_at: string | null; for_student_ids: string[] | null; attachment_file_key: string | null; attachment_file_name: string | null
}

function homeworkStatus(hw: HomeworkRow) {
  if (hw.closed_at) return 'closed'
  if (new Date(hw.deadline_at) < new Date()) return 'past_due'
  return 'open'
}

async function submissionRows(schoolId: string, assignmentId: string) {
  const { data, error } = await db.from('submissions')
    .select('id, student_id, submitted_at, is_late, score, feedback, reviewed_at, redo_asked_at, answer_text, version, changed_at')
    .eq('school_id', schoolId).eq('assignment_id', assignmentId)
  if (error) throw error
  return (data || []) as Array<{
    id: string; student_id: string; submitted_at: string; is_late: boolean; score: number | null
    feedback: string | null; reviewed_at: string | null; redo_asked_at: string | null
    answer_text: string | null; version: number; changed_at: string | null
  }>
}

function submissionStatus(sub: { submitted_at: string; is_late: boolean; score: number | null; reviewed_at: string | null; redo_asked_at: string | null } | null) {
  if (!sub) return 'not_handed_in'
  if (sub.redo_asked_at) return 'redo_asked'
  if (sub.reviewed_at) return 'marked'
  return 'handed_in'
}

// ----------------------------------------------------------------------------
// GET /homework  --  tutor/admin list
// ----------------------------------------------------------------------------

homeworkRouter.get('/', async (c) => {
  const user = c.get('user')
  const tab = c.req.query('tab') ?? 'all'
  const courseId = c.req.query('course_id')

  if (user.role === 'student') {
    const enrolledCourseIds = await loadStudentCourseIds(user.id, user.school_id)
    const targetCourseIds = courseId
      ? (enrolledCourseIds.includes(courseId) ? [courseId] : [])
      : enrolledCourseIds
    // Homework for a one-off lesson they are in has no course.
    let oneOffIds: string[] = []
    if (!courseId) {
      try {
        oneOffIds = (await hasActiveLearnerMembership(user.id, user.school_id)) ? await oneOffLessonIdsForStudent(user.school_id, user.id) : []
      } catch {
        return c.json({ error: 'Failed to load homework', code: 'DB_ERROR' }, 503)
      }
    }
    const owners = workOwnerFilter(targetCourseIds, oneOffIds)
    if (!owners) return c.json({ data: [] })

    const { data, error } = await db.from('assignments')
      .select('id, course_id, lesson_id, title, deadline_at, hand_in_mode, marking_mode, max_mark, closed_at, for_student_ids, is_published')
      .eq('school_id', user.school_id)
      .eq('is_published', true)
      .or(owners)
      .order('deadline_at', { ascending: true })
      .limit(200)
    if (error) return c.json({ error: 'Failed to load homework', code: 'DB_ERROR' }, 503)

    const visible = (data || []).filter((hw: HomeworkRow) => !hw.for_student_ids || hw.for_student_ids.includes(user.id))
    const ids = visible.map((hw: HomeworkRow) => hw.id)
    const courseIds = [...new Set(visible.flatMap((hw: HomeworkRow) => hw.course_id ? [hw.course_id] : []))]
    const lessonIds = [...new Set(visible.flatMap((hw: HomeworkRow) => hw.course_id || !hw.lesson_id ? [] : [hw.lesson_id]))]

    const [{ data: subs }, { data: courseRows }, { data: lessonRows }] = await Promise.all([
      ids.length
        ? db.from('submissions')
          .select('assignment_id, submitted_at, is_late, score, reviewed_at, redo_asked_at')
          .eq('school_id', user.school_id)
          .eq('student_id', user.id)
          .in('assignment_id', ids)
        : Promise.resolve({ data: [] }),
      courseIds.length
        ? db.from('courses').select('id, name, colour').eq('school_id', user.school_id).in('id', courseIds)
        : Promise.resolve({ data: [] }),
      lessonIds.length
        ? db.from('live_classes').select('id, title').eq('school_id', user.school_id).in('id', lessonIds)
        : Promise.resolve({ data: [] }),
    ])

    const subMap = new Map<string, any>((subs || []).map((s: any) => [s.assignment_id, s]))
    const courseMap = new Map<string, { id: string; name: string; colour: string | null }>((courseRows || []).map((r: any) => [r.id, r]))
    const lessonTitles = new Map<string, string>((lessonRows || []).map((r: any) => [r.id, r.title]))

    const mapped = visible.map((hw: HomeworkRow) => {
      const sub = subMap.get(hw.id) ?? null
      const subStatus = submissionStatus(sub)
      const status = homeworkStatus(hw)
      const course = hw.course_id ? courseMap.get(hw.course_id) : undefined
      return {
        id: hw.id,
        course_id: hw.course_id,
        // A one-off lesson's homework is named by the lesson.
        course_name: course?.name ?? (hw.lesson_id ? lessonTitles.get(hw.lesson_id) ?? '' : ''),
        course_colour: course?.colour ?? null,
        title: hw.title,
        deadline_at: hw.deadline_at,
        status,
        submission_status: subStatus,
        is_late: sub?.is_late ?? false,
        score: sub?.score ?? null,
        max_mark: hw.max_mark,
        marking_mode: hw.marking_mode,
        submitted_at: sub?.submitted_at ?? null,
        reviewed_at: sub?.reviewed_at ?? null,
        redo_asked_at: sub?.redo_asked_at ?? null,
      }
    }).filter((row: any) => {
      if (tab === 'to_do') return (row.submission_status === 'not_handed_in' || row.submission_status === 'redo_asked') && row.status !== 'closed'
      if (tab === 'handed_in') return row.submission_status === 'handed_in'
      if (tab === 'marked') return row.submission_status === 'marked'
      return true
    })

    return c.json({ data: mapped })
  }

  if (user.role !== 'admin' && user.role !== 'tutor') {
    return c.json({ error: 'Forbidden', code: 'FORBIDDEN' }, 403)
  }

  let query = db.from('assignments')
    .select('id, course_id, title, deadline_at, hand_in_mode, marking_mode, max_mark, closed_at, for_student_ids, is_published')
    .eq('school_id', user.school_id)
    .eq('is_published', true)
    .order('deadline_at', { ascending: false })
    .limit(200)

  if (courseId) query = query.eq('course_id', courseId)

  if (tab === 'to_mark') {
    // Handed in, not marked, not redo
    const { data: toMarkSubs, error: toMarkError } = await db.from('submissions')
      .select('assignment_id')
      .eq('school_id', user.school_id)
      .is('reviewed_at', null)
      .is('redo_asked_at', null)
      .not('submitted_at', 'is', null)
    if (toMarkError) return c.json({ error: 'Failed to load homework', code: 'DB_ERROR' }, 503)
    const toMarkIds = Array.from(new Set((toMarkSubs || []).map((r: any) => r.assignment_id).filter(Boolean)))
    if (!toMarkIds.length) return c.json({ data: [] })
    query = query.in('id', toMarkIds)
  } else if (tab === 'past_due') {
    query = query.lt('deadline_at', new Date().toISOString()).is('closed_at', null)
  }

  if (user.role === 'tutor') {
    const courseIds = (await db.from('tutor_course_assignments').select('course_id').eq('school_id', user.school_id).eq('tutor_id', user.id)).data?.map((r: any) => r.course_id) ?? []
    let oneOffIds: string[]
    try {
      oneOffIds = courseId ? [] : await oneOffLessonIdsForTutor(user.school_id, user.id)
    } catch {
      return c.json({ error: 'Failed to load homework', code: 'DB_ERROR' }, 503)
    }
    const owners = workOwnerFilter(courseIds, oneOffIds)
    if (!owners) return c.json({ data: [] })
    query = query.or(owners)
  }

  const { data, error } = await query
  if (error) return c.json({ error: 'Failed to load homework', code: 'DB_ERROR' }, 503)

  // Count submissions per assignment
  const ids = (data || []).map((r: any) => r.id)
  const submissionCounts = new Map<string, { total: number; to_mark: number }>()
  if (ids.length) {
    const { data: subs } = await db.from('submissions').select('assignment_id, reviewed_at, redo_asked_at, submitted_at')
      .eq('school_id', user.school_id).in('assignment_id', ids)
    for (const sub of subs || []) {
      const counts = submissionCounts.get(sub.assignment_id) ?? { total: 0, to_mark: 0 }
      counts.total += 1
      if (!sub.reviewed_at && !sub.redo_asked_at && sub.submitted_at) counts.to_mark += 1
      submissionCounts.set(sub.assignment_id, counts)
    }
  }

  const rows = (data || []).map((hw: HomeworkRow) => {
    const counts = submissionCounts.get(hw.id) ?? { total: 0, to_mark: 0 }
    return {
      id: hw.id,
      course_id: hw.course_id,
      title: hw.title,
      deadline_at: hw.deadline_at,
      status: homeworkStatus(hw),
      handed_in: counts.total,
      to_mark: counts.to_mark,
    }
  })

  return c.json({ data: rows })
})

// ----------------------------------------------------------------------------
// POST /homework  --  set homework
// ----------------------------------------------------------------------------

homeworkRouter.post('/', async (c) => {
  const user = c.get('user')
  if (user.role !== 'admin' && user.role !== 'tutor') {
    return c.json({ error: 'Forbidden', code: 'FORBIDDEN' }, 403)
  }
  const body = await c.req.json().catch(() => null)
  const parsed = setHomeworkSchema.safeParse(body)
  if (!parsed.success) return c.json({ error: 'Invalid request', code: 'VALIDATION_ERROR' }, 400)
  const { data } = parsed

  const owner: WorkOwner = { course_id: data.course_id ?? null, lesson_id: data.lesson_id ?? null }
  if (!owner.course_id && !owner.lesson_id) return c.json({ error: 'Invalid request', code: 'VALIDATION_ERROR' }, 400)
  if (!(await canManageWork(user, owner))) {
    return c.json({ error: 'Forbidden', code: 'FORBIDDEN' }, 403)
  }

  const deadline = new Date(data.deadline_at)
  if (deadline.getTime() < Date.now()) {
    return c.json({ error: 'The due date has already passed', code: 'DEADLINE_PASSED' }, 400)
  }

  // Homework set from a lesson must name a lesson on the same course.
  if (data.lesson_id && data.course_id) {
    try {
      if (!(await lessonIsOnCourse(user.school_id, data.lesson_id, data.course_id))) {
        return c.json({ error: 'That lesson is not on this course', code: 'LESSON_NOT_ON_COURSE' }, 400)
      }
    } catch {
      return c.json({ error: 'Could not check the lesson', code: 'DB_ERROR' }, 503)
    }
  }

  // Validate the course relationship and canonical active account membership
  // before creating participant-scoped homework.
  const studentIds = data.for_student_ids ?? null
  let courseStudentIds: string[]
  try {
    courseStudentIds = await workLearnerIds(user.school_id, owner)
  } catch {
    return c.json({ error: 'Could not resolve course students', code: 'DB_ERROR' }, 503)
  }
  if (studentIds) {
    const allowedIds = new Set(courseStudentIds)
    if (studentIds.some((id) => !allowedIds.has(id))) {
      return c.json({ error: 'One or more students are not on this course', code: 'STUDENT_NOT_ON_COURSE' }, 400)
    }
  }

  let resourceIds: string[] | null
  try {
    resourceIds = await usableResourceIds(user, data.resource_ids)
  } catch {
    return c.json({ error: 'Could not check the files', code: 'DB_ERROR' }, 503)
  }
  if (!resourceIds) {
    return c.json({ error: "One of those files isn't in your library any more. Choose it again.", code: 'RESOURCE_NOT_ALLOWED' }, 400)
  }

  const { data: hw, error } = await db.from('assignments').insert({
    school_id: user.school_id,
    course_id: owner.course_id,
    title: data.title,
    description: data.description ?? '',
    deadline_at: data.deadline_at,
    is_published: true,
    hand_in_mode: data.hand_in_mode,
    marking_mode: data.marking_mode,
    max_mark: data.max_mark,
    lesson_id: data.lesson_id ?? null,
    topic_ids: data.topic_ids,
    for_student_ids: studentIds,
    tutor_id: user.id,
  }).select('id').maybeSingle()

  if (error || !hw) return c.json({ error: 'Failed to set homework', code: 'DB_ERROR' }, 503)

  try {
    await replaceHomeworkFiles(user.school_id, hw.id, user.id, resourceIds)
  } catch {
    // Students are not told about homework without its files: undo it.
    await db.from('assignments').delete().eq('school_id', user.school_id).eq('id', hw.id)
    return c.json({ error: 'Failed to set homework', code: 'DB_ERROR' }, 503)
  }

  // Count students it was set for
  let studentCount = 0
  if (studentIds) {
    studentCount = studentIds.length
  } else {
    studentCount = courseStudentIds.length
  }

  trackForProfile('homework_assigned', user.id, { account_id: user.school_id, course_id: data.course_id ?? null, homework_id: hw.id, student_count: studentCount })
  return c.json({ data: { id: hw.id, student_count: studentCount } }, 201)
})

// ----------------------------------------------------------------------------
// GET /homework/:id
// ----------------------------------------------------------------------------

homeworkRouter.get('/:id', async (c) => {
  const user = c.get('user')
  const id = c.req.param('id')
  if (!id.match(/^[0-9a-f-]{36}$/i)) return c.json({ error: 'Not found', code: 'NOT_FOUND' }, 404)

  const hw = await homeworkRow(user.school_id, id)
  if (!hw) return c.json({ error: 'Not found', code: 'NOT_FOUND' }, 404)

  const isStaff = user.role === 'admin' || user.role === 'tutor'
  if (isStaff) {
    if (!(await canManageWork(user, hw))) {
      return c.json({ error: 'Forbidden', code: 'FORBIDDEN' }, 403)
    }
    const subs = await submissionRows(user.school_id, id)
    // Enrolment supplies the course relationship; active account membership
    // is the authority for participant reads.
    const courseStudentIds = await workLearnerIds(user.school_id, hw)
    const allIds = courseStudentIds.filter((sid: string) => !hw.for_student_ids || hw.for_student_ids.includes(sid))
    const { data: profiles } = await db.from('user_profiles').select('id, first_name, last_name').in('id', allIds)
    const profileMap = new Map((profiles || []).map((p: any) => [p.id, p]))
    const subMap = new Map(subs.map((s) => [s.student_id, s]))
    const students = allIds.map((sid: string) => {
      const profile = profileMap.get(sid) as { id: string; first_name: string; last_name: string } | undefined
      const sub = subMap.get(sid)
      return {
        id: sid,
        first_name: profile?.first_name ?? '',
        last_name: profile?.last_name ?? '',
        status: submissionStatus(sub ?? null),
        is_late: sub?.is_late ?? false,
        submitted_at: sub?.submitted_at ?? null,
        score: sub?.score ?? null,
        feedback: sub?.feedback ?? null,
        reviewed_at: sub?.reviewed_at ?? null,
        redo_asked_at: sub?.redo_asked_at ?? null,
        submission_id: sub?.id ?? null,
      }
    })
    return c.json({
      data: {
        id: hw.id,
        course_id: hw.course_id,
        title: hw.title,
        description: hw.description,
        deadline_at: hw.deadline_at,
        status: homeworkStatus(hw),
        hand_in_mode: hw.hand_in_mode,
        marking_mode: hw.marking_mode,
        max_mark: hw.max_mark,
        lesson_id: hw.lesson_id,
        topic_ids: hw.topic_ids,
        closed_at: hw.closed_at,
        files: await homeworkFiles(user.school_id, hw.id),
        students,
      },
    })
  }

  // Student view
  if (!hw.is_published) return c.json({ error: 'Not found', code: 'NOT_FOUND' }, 404)
  if (!(hw.course_id
    ? (await loadStudentCourseIds(user.id, user.school_id)).includes(hw.course_id)
    : await studentOnWork(user.id, user.school_id, hw).catch(() => false))) {
    return c.json({ error: 'Not found', code: 'NOT_FOUND' }, 404)
  }
  if (hw.for_student_ids && !hw.for_student_ids.includes(user.id)) {
    return c.json({ error: 'Not found', code: 'NOT_FOUND' }, 404)
  }
  const { data: subs } = await db.from('submissions').select('id, submitted_at, is_late, score, feedback, reviewed_at, redo_asked_at, answer_text, version, changed_at').eq('school_id', user.school_id).eq('assignment_id', id).eq('student_id', user.id).maybeSingle()
  const { data: subFiles } = subs
    ? await db.from('submission_files').select('position, file_key, file_name, content_type, size_bytes').eq('submission_id', subs.id).order('position')
    : { data: [] }
  return c.json({
    data: {
      id: hw.id,
      course_id: hw.course_id,
      title: hw.title,
      description: hw.description,
      deadline_at: hw.deadline_at,
      status: homeworkStatus(hw),
      hand_in_mode: hw.hand_in_mode,
      marking_mode: hw.marking_mode,
      max_mark: hw.max_mark,
      attachment_file_key: hw.attachment_file_key,
      attachment_file_name: hw.attachment_file_name,
      files: await homeworkFiles(user.school_id, hw.id),
      submission_status: submissionStatus(subs ?? null),
      submission: subs ? { ...subs, files: subFiles ?? [] } : null,
    },
  })
})

// ----------------------------------------------------------------------------
// PATCH /homework/:id  --  edit
// ----------------------------------------------------------------------------

homeworkRouter.patch('/:id', async (c) => {
  const user = c.get('user')
  if (user.role !== 'admin' && user.role !== 'tutor') return c.json({ error: 'Forbidden', code: 'FORBIDDEN' }, 403)
  const id = c.req.param('id')
  const hw = await homeworkRow(user.school_id, id)
  if (!hw) return c.json({ error: 'Not found', code: 'NOT_FOUND' }, 404)
  if (!(await canManageWork(user, hw))) return c.json({ error: 'Forbidden', code: 'FORBIDDEN' }, 403)

  const body = await c.req.json().catch(() => null)
  const parsed = editHomeworkSchema.safeParse(body)
  if (!parsed.success) return c.json({ error: 'Invalid request', code: 'VALIDATION_ERROR' }, 400)
  const { data } = parsed

  if (data.deadline_at && new Date(data.deadline_at) < new Date()) {
    return c.json({ error: 'The due date has already passed', code: 'DEADLINE_PASSED' }, 400)
  }

  const update: Record<string, unknown> = {}
  if (data.title !== undefined) update.title = data.title
  if (data.description !== undefined) update.description = data.description
  if (data.deadline_at !== undefined) update.deadline_at = data.deadline_at

  let resourceIds: string[] | null = null
  if (data.resource_ids !== undefined) {
    try {
      resourceIds = await usableResourceIds(user, data.resource_ids)
    } catch {
      return c.json({ error: 'Could not check the files', code: 'DB_ERROR' }, 503)
    }
    if (!resourceIds) return c.json({ error: "One of those files isn't in your library any more. Choose it again.", code: 'RESOURCE_NOT_ALLOWED' }, 400)
  }

  if (Object.keys(update).length) {
    const { error } = await db.from('assignments').update(update).eq('id', id).eq('school_id', user.school_id)
    if (error) return c.json({ error: 'Failed to update', code: 'DB_ERROR' }, 503)
  }
  if (resourceIds) {
    try {
      await replaceHomeworkFiles(user.school_id, id, user.id, resourceIds)
    } catch {
      return c.json({ error: "The files couldn't be saved. Try again.", code: 'DB_ERROR' }, 503)
    }
  }
  return c.json({ data: { id } })
})

// ----------------------------------------------------------------------------
// POST /homework/:id/close
// ----------------------------------------------------------------------------

homeworkRouter.post('/:id/close', async (c) => {
  const user = c.get('user')
  if (user.role !== 'admin' && user.role !== 'tutor') return c.json({ error: 'Forbidden', code: 'FORBIDDEN' }, 403)
  const id = c.req.param('id')
  const hw = await homeworkRow(user.school_id, id)
  if (!hw) return c.json({ error: 'Not found', code: 'NOT_FOUND' }, 404)
  if (!(await canManageWork(user, hw))) return c.json({ error: 'Forbidden', code: 'FORBIDDEN' }, 403)

  const { error } = await db.from('assignments').update({ closed_at: new Date().toISOString() }).eq('id', id).eq('school_id', user.school_id).is('closed_at', null)
  if (error) return c.json({ error: 'Failed to close', code: 'DB_ERROR' }, 503)
  return c.json({ data: { id, closed: true } })
})

// ----------------------------------------------------------------------------
// POST /homework/:id/remind/:studentId
// ----------------------------------------------------------------------------

homeworkRouter.post('/:id/remind/:studentId', async (c) => {
  const user = c.get('user')
  if (user.role !== 'admin' && user.role !== 'tutor') return c.json({ error: 'Forbidden', code: 'FORBIDDEN' }, 403)
  const id = c.req.param('id')
  const studentId = c.req.param('studentId')
  const hw = await homeworkRow(user.school_id, id)
  if (!hw) return c.json({ error: 'Not found', code: 'NOT_FOUND' }, 404)
  if (!(await canManageWork(user, hw))) return c.json({ error: 'Forbidden', code: 'FORBIDDEN' }, 403)
  if (!await studentOnWork(studentId, user.school_id, hw).catch(() => false)) {
    return c.json({ error: 'Student is not on this homework', code: 'NOT_FOUND' }, 404)
  }
  if (hw.for_student_ids && !hw.for_student_ids.includes(studentId)) return c.json({ error: 'Student is not on this homework', code: 'NOT_FOUND' }, 404)

  const { data: submission, error: submissionError } = await db.from('submissions').select('id')
    .eq('school_id', user.school_id).eq('assignment_id', id).eq('student_id', studentId).maybeSingle()
  if (submissionError) return c.json({ error: 'Could not verify hand-in status', code: 'DB_ERROR' }, 503)
  if (submission) return c.json({ error: 'This student has already handed in', code: 'ALREADY_SUBMITTED' }, 409)

  const today = new Date().toISOString().slice(0, 10)
  const { data: existing } = await db.from('homework_reminders')
    .select('reminded_at').eq('assignment_id', id).eq('student_id', studentId)
    .eq('reminded_on', today).maybeSingle()
  if (existing) return c.json({ data: { sent: false, reason: 'already_reminded_today' } })

  const { error: reminderError } = await db.from('homework_reminders').upsert({ assignment_id: id, student_id: studentId, school_id: user.school_id, reminded_by: user.id, reminded_at: new Date().toISOString(), reminded_on: today })
  if (reminderError) return c.json({ error: 'Could not send reminder', code: 'DB_ERROR' }, 503)
  return c.json({ data: { sent: true } })
})

// ----------------------------------------------------------------------------
// POST /homework/:id/hand-in  --  student
// ----------------------------------------------------------------------------

homeworkRouter.post('/:id/hand-in', async (c) => {
  const user = c.get('user')
  const id = c.req.param('id')
  const body = await c.req.json().catch(() => null)
  const parsed = handInSchema.safeParse(body)
  if (!parsed.success) return c.json({ error: 'Invalid request', code: 'VALIDATION_ERROR' }, 400)
  const { data } = parsed

  const { data: result, error } = await db.rpc('hand_in_homework', {
    p_school_id: user.school_id,
    p_student_id: user.id,
    p_assignment_id: id,
    p_answer: data.answer_text ?? null,
    p_files: JSON.stringify(data.files),
  })

  if (error) {
    const mapped = mapSafeRpcError(error, 'Could not hand in homework', {
      NOT_FOUND: 404,
      NOT_ON_HOMEWORK: 404,
      HOMEWORK_CLOSED: 409,
      ALREADY_MARKED: 409,
    })
    return c.json({ error: mapped.error, code: mapped.code }, mapped.status as any)
  }

  return c.json({ data: result })
})

// ----------------------------------------------------------------------------
// POST /homework/:id/mark/:studentId  --  tutor/admin
// ----------------------------------------------------------------------------

homeworkRouter.post('/:id/mark/:studentId', async (c) => {
  const user = c.get('user')
  if (user.role !== 'admin' && user.role !== 'tutor') return c.json({ error: 'Forbidden', code: 'FORBIDDEN' }, 403)
  const id = c.req.param('id')
  const studentId = c.req.param('studentId')

  const hw = await homeworkRow(user.school_id, id)
  if (!hw) return c.json({ error: 'Not found', code: 'NOT_FOUND' }, 404)
  if (!(await canManageWork(user, hw))) return c.json({ error: 'Forbidden', code: 'FORBIDDEN' }, 403)
  if (!await studentOnWork(studentId, user.school_id, hw).catch(() => false)) return c.json({ error: 'Not found', code: 'NOT_FOUND' }, 404)

  const body = await c.req.json().catch(() => null)
  const parsed = markSchema.safeParse(body)
  if (!parsed.success) return c.json({ error: 'Invalid request', code: 'VALIDATION_ERROR' }, 400)
  const { data } = parsed

  const { data: result, error } = await db.rpc('mark_homework', {
    p_school_id: user.school_id,
    p_actor_id: user.id,
    p_assignment_id: id,
    p_student_id: studentId,
    p_mark: data.mark ?? null,
    p_feedback: data.feedback ?? null,
    p_choices: JSON.stringify(data.choices),
    p_redo: data.redo,
  })

  if (error) {
    const mapped = mapSafeRpcError(error, 'Could not mark homework', {
      NOT_FOUND: 404,
      NOT_HANDED_IN: 409,
    })
    return c.json({ error: mapped.error, code: mapped.code }, mapped.status as any)
  }

  if (!data.redo && hw.course_id) {
    await enqueueKaviSuggestionRefreshSafe({
      schoolId: user.school_id,
      courseId: hw.course_id,
      tutorId: user.id,
      trigger: 'homework_marked',
      sourceEntityId: id,
    })
  }

  return c.json({ data: result })
})

// ----------------------------------------------------------------------------
// GET /homework/:id/submission/:studentId  --  staff reads one hand-in
// ----------------------------------------------------------------------------

homeworkRouter.get('/:id/submission/:studentId', async (c) => {
  const user = c.get('user')
  if (user.role !== 'admin' && user.role !== 'tutor') return c.json({ error: 'Forbidden', code: 'FORBIDDEN' }, 403)
  const id = c.req.param('id')
  const studentId = c.req.param('studentId')

  const hw = await homeworkRow(user.school_id, id)
  if (!hw) return c.json({ error: 'Not found', code: 'NOT_FOUND' }, 404)
  if (!(await canManageWork(user, hw))) return c.json({ error: 'Forbidden', code: 'FORBIDDEN' }, 403)
  if (!await studentOnWork(studentId, user.school_id, hw).catch(() => false)) return c.json({ error: 'Not found', code: 'NOT_FOUND' }, 404)

  const { data: sub, error } = await db.from('submissions')
    .select('id, student_id, submitted_at, is_late, score, feedback, reviewed_at, redo_asked_at, answer_text, version, changed_at')
    .eq('school_id', user.school_id).eq('assignment_id', id).eq('student_id', studentId).maybeSingle()
  if (error) return c.json({ error: 'Failed to load', code: 'DB_ERROR' }, 503)
  if (!sub) return c.json({ error: 'Not handed in yet', code: 'NOT_HANDED_IN' }, 404)

  const { data: files } = await db.from('submission_files').select('position, file_key, file_name, content_type, size_bytes').eq('submission_id', sub.id).order('position')
  const { data: choices } = await db.from('submission_topic_choices').select('topic_id, choice').eq('submission_id', sub.id)

  return c.json({
    data: {
      ...sub,
      files: files ?? [],
      topic_choices: choices ?? [],
    },
  })
})

// ----------------------------------------------------------------------------
// GET /courses/:courseId/homework  --  course Homework tab
// ----------------------------------------------------------------------------

courseHomeworkRouter.get('/:courseId/homework', async (c) => {
  const user = c.get('user')
  const courseId = c.req.param('courseId')
  if (user.role !== 'admin' && user.role !== 'tutor') {
    return c.json({ error: 'Forbidden', code: 'FORBIDDEN' }, 403)
  }
  if (!(await canManageHomework(user, courseId))) return c.json({ error: 'Forbidden', code: 'FORBIDDEN' }, 403)

  const { data, error } = await db.from('assignments')
    .select('id, course_id, title, deadline_at, hand_in_mode, marking_mode, max_mark, closed_at, for_student_ids, is_published')
    .eq('school_id', user.school_id).eq('course_id', courseId).eq('is_published', true)
    .order('deadline_at', { ascending: false }).limit(200)
  if (error) return c.json({ error: 'Failed to load', code: 'DB_ERROR' }, 503)

  const ids = (data || []).map((r: any) => r.id)
  const submissionCounts = new Map<string, { total: number; to_mark: number }>()
  if (ids.length) {
    const { data: subs } = await db.from('submissions').select('assignment_id, reviewed_at, redo_asked_at, submitted_at')
      .eq('school_id', user.school_id).in('assignment_id', ids)
    for (const sub of subs || []) {
      const counts = submissionCounts.get(sub.assignment_id) ?? { total: 0, to_mark: 0 }
      counts.total += 1
      if (!sub.reviewed_at && !sub.redo_asked_at && sub.submitted_at) counts.to_mark += 1
      submissionCounts.set(sub.assignment_id, counts)
    }
  }

  const rows = (data || []).map((hw: HomeworkRow) => {
    const counts = submissionCounts.get(hw.id) ?? { total: 0, to_mark: 0 }
    return {
      id: hw.id,
      course_id: hw.course_id,
      title: hw.title,
      deadline_at: hw.deadline_at,
      status: homeworkStatus(hw),
      handed_in: counts.total,
      to_mark: counts.to_mark,
    }
  })

  return c.json({ data: rows })
})

// ----------------------------------------------------------------------------
// Dashboard count helpers (used by dashboard routes for DB-05)
// ----------------------------------------------------------------------------

/** How many hand-ins are waiting to be marked for this tutor (or the whole account for admins). */
export async function countHomeworkToMark(schoolId: string, tutorId: string | null): Promise<{ count: number; oldest_days: number | null }> {
  let courseQuery = db.from('assignments').select('id').eq('school_id', schoolId).eq('is_published', true)
  if (tutorId) {
    const { data: courseIds } = await db.from('tutor_course_assignments').select('course_id').eq('school_id', schoolId).eq('tutor_id', tutorId)
    const ids = (courseIds || []).map((r: any) => r.course_id)
    const owners = workOwnerFilter(ids, await oneOffLessonIdsForTutor(schoolId, tutorId).catch(() => []))
    if (!owners) return { count: 0, oldest_days: null }
    courseQuery = courseQuery.or(owners)
  }
  const { data: assignmentIds } = await courseQuery
  if (!assignmentIds?.length) return { count: 0, oldest_days: null }
  const ids = assignmentIds.map((r: any) => r.id)

  const { data, error } = await db.from('submissions')
    .select('submitted_at')
    .eq('school_id', schoolId)
    .in('assignment_id', ids)
    .is('reviewed_at', null)
    .is('redo_asked_at', null)
    .not('submitted_at', 'is', null)
    .order('submitted_at', { ascending: true })
    .limit(1000)

  if (error || !data?.length) return { count: 0, oldest_days: null }

  const oldest = data[0].submitted_at ? Math.floor((Date.now() - new Date(data[0].submitted_at).getTime()) / 86_400_000) : null
  return { count: data.length, oldest_days: oldest }
}

/** How many are waiting more than 3 days (admin DB-05). */
export async function countHomeworkWaitingOver3Days(schoolId: string): Promise<{ count: number; oldest_student: string | null; oldest_days: number | null }> {
  const cutoff = new Date(Date.now() - 3 * 86_400_000).toISOString()
  const { data: assignmentIds } = await db.from('assignments').select('id').eq('school_id', schoolId).eq('is_published', true)
  if (!assignmentIds?.length) return { count: 0, oldest_student: null, oldest_days: null }
  const ids = assignmentIds.map((r: any) => r.id)

  const { data, error } = await db.from('submissions')
    .select('submitted_at, student_id')
    .eq('school_id', schoolId)
    .in('assignment_id', ids)
    .is('reviewed_at', null)
    .is('redo_asked_at', null)
    .not('submitted_at', 'is', null)
    .lt('submitted_at', cutoff)
    .order('submitted_at', { ascending: true })
    .limit(1000)

  if (error || !data?.length) return { count: 0, oldest_student: null, oldest_days: null }

  const oldest = data[0]
  const days = oldest.submitted_at ? Math.floor((Date.now() - new Date(oldest.submitted_at).getTime()) / 86_400_000) : null
  const { data: profile } = await db.from('user_profiles').select('first_name, last_name').eq('id', oldest.student_id).maybeSingle()
  const name = profile ? `${profile.first_name ?? ''} ${profile.last_name ?? ''}`.trim() || 'A student' : 'A student'

  return { count: data.length, oldest_student: name, oldest_days: days }
}
