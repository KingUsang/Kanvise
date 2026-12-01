import { Hono } from 'hono'
import { randomBytes, createHash } from 'node:crypto'
import { z } from 'zod'
import { supabase } from '../lib/supabase'
import { accountUserProjection } from '../middleware/account-projection'
import {
  accountContextMiddleware,
  jwtVerificationMiddleware,
  profileResolutionMiddleware,
  requireMembershipRole,
} from '../middleware/auth'
import type { TenantVariables, TenantUser } from '../types'
import { tutorCanManageCourse } from '../lib/course-management-access'
import { studentHasCourseAccess } from '../lib/student-course-access'
import { mapSafeRpcError } from '../lib/safe-rpc-error'
import { enqueueKaviSuggestionRefreshSafe } from '../kavi/jobs/maintenance'
import { notifyStartingCheckFinished, notifyStartingCheckReminder, notifyStartingCheckSent } from '../notifications/triggers'

/** Step 8's bounded Without-Kavi diagnostic flow (04 DIAG-D/P/S/R). */
export const startingChecksRouter = new Hono<{ Variables: TenantVariables }>()
export const publicStartingChecksRouter = new Hono()

// The checked-in generated database contract predates this forward migration.
// Keep the new table boundary local and explicit; the migration/type-drift gate
// must regenerate database.types.ts from a clean local database before merge.
const db = supabase as any

const uuid = z.string().uuid()
const option = z.string().trim().min(1).max(500)
const question = z.object({
  id: uuid.optional(),
  topic_id: uuid,
  position: z.number().int().min(1).max(2),
  body: z.string().trim().min(1).max(3000),
  options: z.array(option).length(4),
  correct_option: z.number().int().min(0).max(3),
}).strict()
const draft = z.object({
  course_id: uuid,
  topic_ids: z.array(uuid).min(1).max(24),
  student_ids: z.array(uuid).min(1).max(100),
  length: z.enum(['quick', 'standard', 'full']).default('standard'),
  questions: z.array(question).max(48).default([]),
}).strict()
const update = z.object({
  topic_ids: z.array(uuid).min(1).max(24),
  student_ids: z.array(uuid).min(1).max(100),
  length: z.enum(['quick', 'standard', 'full']),
  questions: z.array(question).max(48),
}).strict()
const answer = z.object({ question_id: uuid, option_index: z.number().int().min(0).max(4) }).strict()
const accept = z.object({ student_id: uuid, attempt_id: uuid, topic_ids: z.array(uuid).min(1).max(48) }).strict()

type AccountUser = TenantUser & { school_id: string }
type IssuedStudent = {
  student: { id: string; first_name?: string | null; last_name?: string | null; email?: string | null }
  generated: { raw: string; hash: string }
  student_id: string
  token_hash: string
}

function accountUser(c: any) {
  return c.get('user') as AccountUser
}

function safeRpc(c: any, error: unknown, fallback: string, statuses: Record<string, number> = {}) {
  const mapped = mapSafeRpcError(error, fallback, {
    CHECK_NOT_FOUND: 404,
    ATTEMPT_UNAVAILABLE: 404,
    QUESTION_NOT_FOUND: 400,
    QUESTIONS_REMAINING: 409,
    ...statuses,
  })
  return c.json({ error: mapped.error, code: mapped.code }, mapped.status as any)
}

function frontendUrl() {
  return (process.env.FRONTEND_URL || 'http://localhost:3000').replace(/\/$/, '')
}

async function loadCourseName(schoolId: string, courseId: string) {
  const { data, error } = await db.from('courses').select('name').eq('school_id', schoolId).eq('id', courseId).maybeSingle()
  if (error) throw error
  return data?.name || 'your course'
}

async function loadCourseStaffIds(schoolId: string, courseId: string) {
  const { data, error } = await db.from('tutor_course_assignments').select('tutor_id').eq('school_id', schoolId).eq('course_id', courseId)
  if (error) throw error
  return [...new Set((data || []).map((row: any) => row.tutor_id).filter(Boolean))] as string[]
}

function displayName(profile: { first_name?: string | null; last_name?: string | null } | null | undefined, fallback: string) {
  return [profile?.first_name, profile?.last_name].filter(Boolean).join(' ') || fallback
}

async function notifyFinishedStartingCheck(schoolId: string, check: any, studentId: string) {
  const [courseName, tutorIds, profile] = await Promise.all([
    loadCourseName(schoolId, check.course_id),
    loadCourseStaffIds(schoolId, check.course_id),
    db.from('user_profiles').select('first_name, last_name').eq('school_id', schoolId).eq('id', studentId).maybeSingle(),
  ])
  await notifyStartingCheckFinished({
    id: check.id,
    schoolId,
    courseId: check.course_id,
    tutorIds,
    studentName: displayName(profile.data, 'Student'),
    courseName,
  })
}

function token() {
  const raw = randomBytes(32).toString('base64url')
  return { raw, hash: createHash('sha256').update(raw).digest('hex') }
}

function checkQuestionsComplete(topicIds: string[], questions: Array<z.infer<typeof question>>) {
  if (questions.length !== topicIds.length * 2) return false
  return topicIds.every(topicId => questions.filter(item => item.topic_id === topicId).length === 2)
}

async function canManage(user: AccountUser, courseId: string) {
  const result = await tutorCanManageCourse(user, courseId)
  if (result.error) return { kind: 'error' as const }
  return result.allowed ? { kind: 'allowed' as const } : { kind: 'denied' as const }
}

async function loadCheck(schoolId: string, id: string) {
  const { data, error } = await db.from('starting_checks')
    .select('id, school_id, course_id, created_by, status, length, sent_at, cancelled_at, created_at, updated_at')
    .eq('school_id', schoolId).eq('id', id).maybeSingle()
  if (error) throw error
  return data
}

async function loadQuestions(schoolId: string, checkId: string, includeAnswers: boolean) {
  const { data, error } = await db.from('starting_check_questions')
    .select('id, topic_id, position, body, options, correct_option')
    .eq('school_id', schoolId).eq('check_id', checkId)
    .order('topic_id', { ascending: true }).order('position', { ascending: true })
  if (error) throw error
  return (data || []).map((row: any) => ({
    id: row.id, topic_id: row.topic_id, position: row.position, body: row.body,
    options: row.options, ...(includeAnswers ? { correct_option: row.correct_option } : {}),
  }))
}

async function validateTopics(schoolId: string, courseId: string, topicIds: string[]) {
  const { data, error } = await db.from('plan_topics').select('id').eq('school_id', schoolId).eq('course_id', courseId).in('id', topicIds)
  if (error) throw error
  return (data || []).length === new Set(topicIds).size
}

async function insertDraft(user: AccountUser, data: z.infer<typeof draft>) {
  const access = await canManage(user, data.course_id)
  // The caller's role is checked before this helper; this second resource check
  // is deliberately kept at the write boundary too.
  if (access.kind !== 'allowed') return { kind: access.kind }
  if (!(await validateTopics(user.school_id, data.course_id, data.topic_ids))) return { kind: 'topics' as const }
  if (!checkQuestionsComplete(data.topic_ids, data.questions) && data.questions.length > 0) return { kind: 'questions' as const }

  const { data: check, error } = await db.from('starting_checks').insert({
    school_id: user.school_id, course_id: data.course_id, created_by: user.id, length: data.length,
  }).select('id, school_id, course_id, status, length, created_at').single()
  if (error) throw error
  const topics = data.topic_ids.map((topicId, index) => ({ school_id: user.school_id, check_id: check.id, topic_id: topicId, position: index + 1 }))
  const { error: topicError } = await db.from('starting_check_topics').insert(topics)
  if (topicError) throw topicError
  if (data.questions.length) {
    const { error: questionError } = await db.from('starting_check_questions').insert(data.questions.map(item => ({
      school_id: user.school_id, check_id: check.id, topic_id: item.topic_id, position: item.position,
      body: item.body, options: item.options, correct_option: item.correct_option,
    })))
    if (questionError) throw questionError
  }
  const { error: recipientError } = await db.from('starting_check_recipients').insert(data.student_ids.map(studentId => ({
    school_id: user.school_id, check_id: check.id, student_id: studentId,
  })))
  if (recipientError) throw recipientError
  return { kind: 'created' as const, check }
}

startingChecksRouter.use('/*', jwtVerificationMiddleware, profileResolutionMiddleware, accountContextMiddleware, accountUserProjection)

startingChecksRouter.get('/', requireMembershipRole('admin', 'tutor'), async c => {
  const courseId = new URL(c.req.url).searchParams.get('course_id') || ''
  if (!uuid.safeParse(courseId).success) {
    return c.json({ error: 'Choose a valid course.', code: 'VALIDATION_ERROR' }, 400)
  }
  const user = accountUser(c)
  const access = await canManage(user, courseId)
  if (access.kind === 'error') return c.json({ error: 'Could not verify course access', code: 'COURSE_ACCESS_UNAVAILABLE' }, 503)
  if (access.kind === 'denied') return c.json({ error: 'This course is not available to you', code: 'NOT_FOUND' }, 404)
  const { data, error } = await db
    .from('starting_checks')
    .select('id, course_id, status, length, sent_at, created_at')
    .eq('school_id', user.school_id)
    .eq('course_id', courseId)
    .neq('status', 'cancelled')
    .order('created_at', { ascending: false })
  if (error) return c.json({ error: 'Could not load starting checks', code: 'DATABASE_ERROR' }, 503)
  return c.json({ data: data || [] })
})

startingChecksRouter.post('/', requireMembershipRole('admin', 'tutor'), async c => {
  const parsed = draft.safeParse(await c.req.json().catch(() => null))
  if (!parsed.success) return c.json({ error: 'Choose a course, topics, students and valid questions.', code: 'VALIDATION_ERROR' }, 400)
  const user = accountUser(c)
  const access = await canManage(user, parsed.data.course_id)
  if (access.kind === 'error') return c.json({ error: 'Could not verify course access', code: 'COURSE_ACCESS_UNAVAILABLE' }, 503)
  if (access.kind === 'denied') return c.json({ error: 'This course is not available to you', code: 'NOT_FOUND' }, 404)
  try {
    const result = await insertDraft(user, parsed.data)
    if (result.kind === 'topics') return c.json({ error: 'One or more topics are not on this course', code: 'TOPICS_NOT_ON_COURSE' }, 400)
    if (result.kind === 'questions') return c.json({ error: 'Write two questions for each topic before saving', code: 'QUESTIONS_INCOMPLETE' }, 400)
    if (result.kind !== 'created') return c.json({ error: 'This course is not available to you', code: 'NOT_FOUND' }, 404)
    return c.json({ data: { ...result.check, questions: await loadQuestions(user.school_id, result.check.id, true) } }, 201)
  } catch (error) {
    console.error('starting_check.create_failed', { code: (error as any)?.code })
    return c.json({ error: 'Could not save the starting check', code: 'DATABASE_ERROR' }, 503)
  }
})

startingChecksRouter.put('/:id', requireMembershipRole('admin', 'tutor'), async c => {
  const parsed = update.safeParse(await c.req.json().catch(() => null))
  if (!parsed.success) return c.json({ error: 'Complete the starting check questions before saving.', code: 'VALIDATION_ERROR' }, 400)
  const user = accountUser(c)
  const check = await loadCheck(user.school_id, c.req.param('id') || '')
  if (!check) return c.json({ error: 'Starting check not found', code: 'NOT_FOUND' }, 404)
  const access = await canManage(user, check.course_id)
  if (access.kind === 'error') return c.json({ error: 'Could not verify course access', code: 'COURSE_ACCESS_UNAVAILABLE' }, 503)
  if (access.kind === 'denied') return c.json({ error: 'Starting check not found', code: 'NOT_FOUND' }, 404)
  if (check.status !== 'draft') return c.json({ error: 'A sent starting check cannot be edited', code: 'CHECK_LOCKED' }, 409)
  if (!(await validateTopics(user.school_id, check.course_id, parsed.data.topic_ids))) return c.json({ error: 'One or more topics are not on this course', code: 'TOPICS_NOT_ON_COURSE' }, 400)
  if (!checkQuestionsComplete(parsed.data.topic_ids, parsed.data.questions)) return c.json({ error: 'Write two questions for each topic before sending', code: 'QUESTIONS_INCOMPLETE' }, 400)
  const { data, error } = await db.rpc('replace_starting_check_draft', {
    p_school_id: user.school_id,
    p_check_id: check.id,
    p_length: parsed.data.length,
    p_topic_ids: parsed.data.topic_ids,
    p_questions: parsed.data.questions,
    p_student_ids: parsed.data.student_ids,
  })
  if (error) return safeRpc(c, error, 'Could not save the starting check', {
    CHECK_LOCKED: 409,
    QUESTIONS_INCOMPLETE: 400,
    TOPICS_NOT_ON_COURSE: 400,
    STUDENTS_NOT_ACTIVE: 400,
  })
  return c.json({ data: { ...data, questions: await loadQuestions(user.school_id, check.id, true) } })
})

startingChecksRouter.post('/:id/send', requireMembershipRole('admin', 'tutor'), async c => {
  const user = accountUser(c)
  const check = await loadCheck(user.school_id, c.req.param('id') || '')
  if (!check) return c.json({ error: 'Starting check not found', code: 'NOT_FOUND' }, 404)
  const access = await canManage(user, check.course_id)
  if (access.kind === 'error') return c.json({ error: 'Could not verify course access', code: 'COURSE_ACCESS_UNAVAILABLE' }, 503)
  if (access.kind === 'denied') return c.json({ error: 'Starting check not found', code: 'NOT_FOUND' }, 404)
  const topicRows = await db.from('starting_check_topics').select('topic_id').eq('school_id', user.school_id).eq('check_id', check.id)
  const questions = await loadQuestions(user.school_id, check.id, true)
  const topicIds = (topicRows.data || []).map((row: any) => row.topic_id)
  if (!checkQuestionsComplete(topicIds, questions)) return c.json({ error: 'Write two questions for each topic before sending', code: 'QUESTIONS_INCOMPLETE' }, 409)
  const recipients = await db.from('starting_check_recipients').select('student_id').eq('school_id', user.school_id).eq('check_id', check.id)
  if (recipients.error) return c.json({ error: 'Could not load starting check students', code: 'DATABASE_ERROR' }, 503)
  if (!recipients.data?.length) return c.json({ error: 'Select at least one Student', code: 'NO_STUDENTS' }, 400)
  const students = await db.from('user_profiles').select('id, first_name, last_name, email').eq('school_id', user.school_id).in('id', recipients.data.map((row: any) => row.student_id))
  if (students.error) return c.json({ error: 'Could not load starting check students', code: 'DATABASE_ERROR' }, 503)
  const issued: IssuedStudent[] = (students.data || []).map((student: IssuedStudent['student']) => {
    const generated = token()
    return { student, generated, student_id: student.id, token_hash: generated.hash }
  })
  const expiresAt = new Date(Date.now() + 14 * 86_400_000).toISOString()
  const { data: attempts, error } = await db.rpc('send_starting_check', {
    p_school_id: user.school_id, p_check_id: check.id,
    p_students: issued.map((item: IssuedStudent) => ({ student_id: item.student_id, token_hash: item.token_hash })),
    p_expires_at: expiresAt,
  })
  if (error) return safeRpc(c, error, 'Could not send the starting check', { STUDENT_NOT_ON_COURSE: 400 })
  const byStudent = new Map<string, { attempt_id?: string }>((attempts || []).map((row: any) => [row.student_id, row]))
  try {
    const courseName = await loadCourseName(user.school_id, check.course_id)
    const tutorName = displayName(user, 'Your tutor')
    await Promise.allSettled(issued.map(async (item) => notifyStartingCheckSent({
      id: check.id,
      schoolId: user.school_id,
      studentId: item.student_id,
      tutorName,
      courseName,
      checkUrl: `${frontendUrl()}/starting-check/${item.generated.raw}`,
    })))
  } catch (notificationError) {
    console.error('starting_check.notification_setup_failed', { code: (notificationError as any)?.code })
  }
  return c.json({ data: {
    check_id: check.id,
    students: issued.map((item: IssuedStudent) => ({
      id: item.student.id,
      name: [item.student.first_name, item.student.last_name].filter(Boolean).join(' ') || 'Student',
      delivery: item.student.email ? 'deferred_to_notification_step' : 'copy_link',
      link: item.student.email ? null : `${frontendUrl()}/starting-check/${item.generated.raw}`,
      attempt_id: byStudent.get(item.student.id)?.attempt_id ?? null,
      expires_at: item.student.email ? null : expiresAt,
    })),
  }, message: 'Starting check prepared. Students with no email have a personal link to copy.' })
})

startingChecksRouter.post('/:id/remind/:studentId', requireMembershipRole('admin', 'tutor'), async c => {
  const user = accountUser(c)
  const check = await loadCheck(user.school_id, c.req.param('id') || '')
  if (!check) return c.json({ error: 'Starting check not found', code: 'NOT_FOUND' }, 404)
  const access = await canManage(user, check.course_id)
  if (access.kind === 'error') return c.json({ error: 'Could not verify course access', code: 'COURSE_ACCESS_UNAVAILABLE' }, 503)
  if (access.kind === 'denied') return c.json({ error: 'Starting check not found', code: 'NOT_FOUND' }, 404)
  if (check.status !== 'sent') return c.json({ error: 'This starting check is not waiting for a response', code: 'CHECK_NOT_SENT' }, 409)
  const studentId = c.req.param('studentId') || ''
  const recipient = await db.from('starting_check_recipients').select('student_id').eq('school_id', user.school_id).eq('check_id', check.id).eq('student_id', studentId).maybeSingle()
  if (recipient.error) return c.json({ error: 'Could not load starting check Student', code: 'DATABASE_ERROR' }, 503)
  if (!recipient.data) return c.json({ error: 'Starting check Student not found', code: 'NOT_FOUND' }, 404)
  const profile = await db.from('user_profiles').select('id, first_name, last_name, email').eq('school_id', user.school_id).eq('id', studentId).maybeSingle()
  if (profile.error) return c.json({ error: 'Could not load starting check Student', code: 'DATABASE_ERROR' }, 503)
  if (!profile.data?.email) return c.json({ data: { sent: false, code: 'NO_EMAIL', message: 'This Student has no email address. Use their personal link or WhatsApp.' } })
  const attempt = await loadAttempt(user.school_id, check.id, studentId)
  if (!attempt || attempt.finished_at) return c.json({ error: 'Starting check response not found', code: 'ATTEMPT_UNAVAILABLE' }, 404)
  const generated = token()
  const { data: rotated, error: rotateError } = await db.from('starting_check_attempts').update({ token_hash: generated.hash, token_expires_at: new Date(Date.now() + 14 * 86_400_000).toISOString() }).eq('school_id', user.school_id).eq('id', attempt.id).is('revoked_at', null).select('id').maybeSingle()
  if (rotateError) return c.json({ error: 'Could not prepare the reminder', code: 'DATABASE_ERROR' }, 503)
  if (!rotated) return c.json({ error: 'Starting check response not found', code: 'ATTEMPT_UNAVAILABLE' }, 404)
  try {
    await notifyStartingCheckReminder({
      id: check.id,
      schoolId: user.school_id,
      studentId,
      tutorName: displayName(user, 'Your tutor'),
      checkUrl: `${frontendUrl()}/starting-check/${generated.raw}`,
    })
  } catch (notificationError) {
    console.error('starting_check.reminder_failed', { code: (notificationError as any)?.code })
    return c.json({ error: 'Could not send the reminder', code: 'NOTIFICATION_UNAVAILABLE' }, 503)
  }
  return c.json({ data: { sent: true, message: 'Reminder sent.' } })
})

async function loadAttempt(schoolId: string, checkId: string, studentId: string) {
  const { data, error } = await db.from('starting_check_attempts')
    .select('id, school_id, check_id, student_id, token_expires_at, revoked_at, started_at, finished_at, current_position, open_count')
    .eq('school_id', schoolId).eq('check_id', checkId).eq('student_id', studentId)
    .is('revoked_at', null).order('created_at', { ascending: false }).limit(1).maybeSingle()
  if (error) throw error
  return data
}

async function checkStudentAccess(c: any, check: any) {
  const user = accountUser(c)
  try { return await studentHasCourseAccess(user.id, user.school_id, check.course_id) } catch { return null }
}

async function studentPayload(schoolId: string, check: any, attempt: any) {
  const questions = await loadQuestions(schoolId, check.id, false)
  const answers = await db.from('starting_check_answers').select('question_id, option_index').eq('school_id', schoolId).eq('attempt_id', attempt.id)
  return {
    id: check.id, course_id: check.course_id, status: check.status, attempt_id: attempt.id,
    finished: Boolean(attempt.finished_at), current_position: attempt.current_position,
    questions: questions.map((item: any) => ({ ...item, options: [...item.options, 'Not sure'], saved_option_index: (answers.data || []).find((row: any) => row.question_id === item.id)?.option_index ?? null })),
  }
}

startingChecksRouter.get('/:id', async c => {
  const user = accountUser(c)
  const check = await loadCheck(user.school_id, c.req.param('id') || '')
  if (!check) return c.json({ error: 'Starting check not found', code: 'NOT_FOUND' }, 404)
  if (user.role === 'student') {
    const access = await checkStudentAccess(c, check)
    if (access === null) return c.json({ error: 'Could not verify course access', code: 'COURSE_ACCESS_UNAVAILABLE' }, 503)
    if (!access) return c.json({ error: 'Starting check not found', code: 'NOT_FOUND' }, 404)
    const attempt = await loadAttempt(user.school_id, check.id, user.id)
    if (!attempt) return c.json({ error: 'Starting check not found', code: 'NOT_FOUND' }, 404)
    return c.json({ data: await studentPayload(user.school_id, check, attempt) })
  }
  const access = await canManage(user, check.course_id)
  if (access.kind === 'error') return c.json({ error: 'Could not verify course access', code: 'COURSE_ACCESS_UNAVAILABLE' }, 503)
  if (access.kind === 'denied') return c.json({ error: 'Starting check not found', code: 'NOT_FOUND' }, 404)
  return c.json({ data: { ...check, questions: await loadQuestions(user.school_id, check.id, true) } })
})

startingChecksRouter.post('/:id/answers', async c => {
  const user = accountUser(c)
  if (user.role !== 'student') return c.json({ error: 'This action is only available to Students', code: 'INSUFFICIENT_ROLE' }, 403)
  const parsed = answer.safeParse(await c.req.json().catch(() => null))
  if (!parsed.success) return c.json({ error: 'Choose an answer.', code: 'VALIDATION_ERROR' }, 400)
  const check = await loadCheck(user.school_id, c.req.param('id') || '')
  if (!check) return c.json({ error: 'Starting check not found', code: 'NOT_FOUND' }, 404)
  const access = await checkStudentAccess(c, check)
  if (access === null) return c.json({ error: 'Could not verify course access', code: 'COURSE_ACCESS_UNAVAILABLE' }, 503)
  if (!access) return c.json({ error: 'Starting check not found', code: 'NOT_FOUND' }, 404)
  const attempt = await loadAttempt(user.school_id, check.id, user.id)
  if (!attempt) return c.json({ error: 'Starting check not found', code: 'NOT_FOUND' }, 404)
  const { data, error } = await db.rpc('save_starting_check_answer', { p_school_id: user.school_id, p_attempt_id: attempt.id, p_question_id: parsed.data.question_id, p_option_index: parsed.data.option_index })
  if (error) return safeRpc(c, error, 'Could not save your answer')
  return c.json({ data: { saved: true, position: data?.position ?? null } })
})

startingChecksRouter.post('/:id/finish', async c => {
  const user = accountUser(c)
  if (user.role !== 'student') return c.json({ error: 'This action is only available to Students', code: 'INSUFFICIENT_ROLE' }, 403)
  const check = await loadCheck(user.school_id, c.req.param('id') || '')
  if (!check) return c.json({ error: 'Starting check not found', code: 'NOT_FOUND' }, 404)
  const access = await checkStudentAccess(c, check)
  if (access === null) return c.json({ error: 'Could not verify course access', code: 'COURSE_ACCESS_UNAVAILABLE' }, 503)
  if (!access) return c.json({ error: 'Starting check not found', code: 'NOT_FOUND' }, 404)
  const attempt = await loadAttempt(user.school_id, check.id, user.id)
  if (!attempt) return c.json({ error: 'Starting check not found', code: 'NOT_FOUND' }, 404)
  const wasFinished = Boolean(attempt.finished_at)
  const { data, error } = await db.rpc('finish_starting_check', { p_school_id: user.school_id, p_attempt_id: attempt.id })
  if (error) return safeRpc(c, error, 'Could not finish the starting check')
  await enqueueKaviSuggestionRefreshSafe({
    schoolId: user.school_id,
    courseId: check.course_id,
    trigger: 'starting_check_finished',
    sourceEntityId: attempt.id,
  })
  if (!wasFinished) {
    try {
      await notifyFinishedStartingCheck(user.school_id, check, user.id)
    } catch (notificationError) {
      console.error('starting_check.finished_notification_failed', { code: (notificationError as any)?.code })
    }
  }
  return c.json({ data: { finished: true, message: 'All done, thanks. Your tutor will use this to plan your lessons.', result_count: data?.results?.length ?? 0 } })
})

startingChecksRouter.get('/:id/results', requireMembershipRole('admin', 'tutor'), async c => {
  const user = accountUser(c)
  const check = await loadCheck(user.school_id, c.req.param('id') || '')
  if (!check) return c.json({ error: 'Starting check not found', code: 'NOT_FOUND' }, 404)
  const access = await canManage(user, check.course_id)
  if (access.kind === 'error') return c.json({ error: 'Could not verify course access', code: 'COURSE_ACCESS_UNAVAILABLE' }, 503)
  if (access.kind === 'denied') return c.json({ error: 'Starting check not found', code: 'NOT_FOUND' }, 404)
  const { data, error } = await db.from('starting_check_attempts').select('id, student_id, started_at, finished_at, token_expires_at').eq('school_id', user.school_id).eq('check_id', check.id).is('revoked_at', null)
  if (error) return c.json({ error: 'Could not load starting check results', code: 'DATABASE_ERROR' }, 503)
  const rows = data || []
  const results = rows.length ? await db.from('starting_check_results').select('attempt_id, topic_id, correct_count, question_count, result').eq('school_id', user.school_id).in('attempt_id', rows.map((row: any) => row.id)) : { data: [] }
  return c.json({ data: rows.map((attempt: any) => ({ ...attempt, results: (results.data || []).filter((row: any) => row.attempt_id === attempt.id) })) })
})

startingChecksRouter.post('/:id/results/accept', requireMembershipRole('admin', 'tutor'), async c => {
  const parsed = accept.safeParse(await c.req.json().catch(() => null))
  if (!parsed.success) return c.json({ error: 'Choose the Student and result topics to accept.', code: 'VALIDATION_ERROR' }, 400)
  const user = accountUser(c)
  const check = await loadCheck(user.school_id, c.req.param('id') || '')
  if (!check) return c.json({ error: 'Starting check not found', code: 'NOT_FOUND' }, 404)
  const access = await canManage(user, check.course_id)
  if (access.kind === 'error') return c.json({ error: 'Could not verify course access', code: 'COURSE_ACCESS_UNAVAILABLE' }, 503)
  if (access.kind === 'denied') return c.json({ error: 'Starting check not found', code: 'NOT_FOUND' }, 404)
  const attempt = await db.from('starting_check_attempts').select('id, student_id, finished_at').eq('school_id', user.school_id).eq('id', parsed.data.attempt_id).eq('check_id', check.id).maybeSingle()
  if (attempt.error) return c.json({ error: 'Could not load starting check results', code: 'DATABASE_ERROR' }, 503)
  if (!attempt.data || attempt.data.student_id !== parsed.data.student_id || !attempt.data.finished_at) {
    return c.json({ error: 'Starting check results not found', code: 'NOT_FOUND' }, 404)
  }
  const { data: resultRows, error: resultError } = await db.from('starting_check_results').select('attempt_id, topic_id, result').eq('school_id', user.school_id).eq('attempt_id', parsed.data.attempt_id).in('topic_id', parsed.data.topic_ids)
  if (resultError) return c.json({ error: 'Could not load starting check results', code: 'DATABASE_ERROR' }, 503)
  const chosen = (resultRows || []).filter((row: any) => row.result === 'knows_it' || row.result === 'needs_work')
  const { data: proposals } = await db.from('topic_status_proposals').select('id, topic_id, proposed_status').eq('school_id', user.school_id).eq('course_id', check.course_id).eq('student_id', parsed.data.student_id).eq('source', 'starting_check').eq('source_id', parsed.data.attempt_id).in('topic_id', chosen.map((row: any) => row.topic_id))
  const changes = chosen.map((row: any) => ({ topic_id: row.topic_id, student_id: parsed.data.student_id, status: row.result, source: 'starting_check', source_id: parsed.data.attempt_id, proposal_ids: (proposals || []).filter((proposal: any) => proposal.topic_id === row.topic_id).map((proposal: any) => proposal.id) }))
  const { data, error } = await db.rpc('apply_topic_status_changes', { p_school_id: user.school_id, p_course_id: check.course_id, p_actor: user.id, p_changes: changes })
  if (error) return safeRpc(c, error, 'Could not update the course plan')
  return c.json({ data: { accepted: Number(data?.changed) || 0 } })
})

async function publicAttempt(tokenValue: string) {
  const hash = createHash('sha256').update(tokenValue).digest('hex')
  const { data, error } = await db.from('starting_check_attempts').select('id, school_id, check_id, student_id, token_expires_at, revoked_at, started_at, finished_at, current_position, open_count').eq('token_hash', hash).maybeSingle()
  if (error) throw error
  if (!data || data.revoked_at || data.finished_at || (data.token_expires_at && new Date(data.token_expires_at).getTime() <= Date.now())) return null
  const check = await loadCheck(data.school_id, data.check_id)
  if (!check || check.status === 'cancelled') return null
  return data
}

publicStartingChecksRouter.get('/:token', async c => {
  const attempt = await publicAttempt(c.req.param('token'))
  if (!attempt) return c.json({ error: 'This link has expired. Ask your tutor for a new one.', code: 'LINK_EXPIRED' }, 410)
  const check = await loadCheck(attempt.school_id, attempt.check_id)
  if (!check) return c.json({ error: 'This link has expired. Ask your tutor for a new one.', code: 'LINK_EXPIRED' }, 410)
  return c.json({ data: await studentPayload(attempt.school_id, check, attempt) })
})

publicStartingChecksRouter.post('/:token/answers', async c => {
  const parsed = answer.safeParse(await c.req.json().catch(() => null))
  if (!parsed.success) return c.json({ error: 'Choose an answer.', code: 'VALIDATION_ERROR' }, 400)
  const attempt = await publicAttempt(c.req.param('token'))
  if (!attempt) return c.json({ error: 'This link has expired. Ask your tutor for a new one.', code: 'LINK_EXPIRED' }, 410)
  const { data, error } = await db.rpc('save_starting_check_answer', { p_school_id: attempt.school_id, p_attempt_id: attempt.id, p_question_id: parsed.data.question_id, p_option_index: parsed.data.option_index })
  if (error) return safeRpc(c, error, 'Could not save your answer')
  return c.json({ data: { saved: true, position: data?.position ?? null } })
})

publicStartingChecksRouter.post('/:token/finish', async c => {
  const attempt = await publicAttempt(c.req.param('token'))
  if (!attempt) return c.json({ error: 'This link has expired. Ask your tutor for a new one.', code: 'LINK_EXPIRED' }, 410)
  const wasFinished = Boolean(attempt.finished_at)
  const { error } = await db.rpc('finish_starting_check', { p_school_id: attempt.school_id, p_attempt_id: attempt.id })
  if (error) return safeRpc(c, error, 'Could not finish the starting check')
  const check = await loadCheck(attempt.school_id, attempt.check_id)
  if (check) {
    await enqueueKaviSuggestionRefreshSafe({
      schoolId: attempt.school_id,
      courseId: check.course_id,
      trigger: 'starting_check_finished',
      sourceEntityId: attempt.id,
    })
    if (!wasFinished) {
      try {
        await notifyFinishedStartingCheck(attempt.school_id, check, attempt.student_id)
      } catch (notificationError) {
        console.error('starting_check.finished_notification_failed', { code: (notificationError as any)?.code })
      }
    }
  }
  return c.json({ data: { finished: true, message: 'All done, thanks. Your tutor will use this to plan your lessons.' } })
})
