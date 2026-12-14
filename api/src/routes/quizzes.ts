import { Hono } from 'hono'
import { z } from 'zod'
import { supabase } from '../lib/supabase'
import {
  accountContextMiddleware,
  jwtVerificationMiddleware,
  profileResolutionMiddleware,
} from '../middleware/auth'
import type { AccountContext, TenantVariables, TenantUser } from '../types'
import { filterActiveLearnerIds, hasActiveLearnerMembership, loadStudentCourseIds } from '../lib/student-course-access'
import { mapSafeRpcError } from '../lib/safe-rpc-error'
import { lessonIsOnCourse } from '../lib/lesson-target'
import {
  canManageOneOffLesson, canManageWork, loadOneOffLesson, oneOffLessonIdsForStudent, oneOffLessonIdsForTutor,
  studentOnWork, workLearnerIds, workOwnerFilter, type WorkOwner,
} from '../lib/one-off-lessons'

/*
 * Quiz routes (11 QZ-01 to QZ-06, 20 DM-13). The DB functions save_quiz_draft, send_quiz, close_quiz,
 * quiz_start, quiz_save_answer and quiz_finish do the actual writes.
 *
 * Routes:
 *   GET  /quizzes                    - list quizzes (tutor/admin)
 *   POST /quizzes                    - save draft (new or update)
 *   GET  /quizzes/:id                - quiz page (tutor/admin) or take screen (student)
 *   POST /quizzes/:id/send           - send to students
 *   POST /quizzes/:id/close          - close
 *   POST /quizzes/:id/wording        - edit wording on a sent quiz
 *   POST /quizzes/:id/start          - student starts the attempt
 *   PUT  /quizzes/:id/answer/:question - student saves an answer
 *   POST /quizzes/:id/finish         - student finishes
 *
 *   GET  /courses/:courseId/quizzes  - course Quizzes tab
 */

export const quizzesRouter = new Hono<{ Variables: TenantVariables }>()
export const courseQuizzesRouter = new Hono<{ Variables: TenantVariables }>()

const db = supabase as any

function projectUser(c: any): TenantUser | null {
  const user = c.get('user')
  const account = c.get('account') as AccountContext | undefined
  if (!account) return null
  return { ...user, school_id: account.id, role: account.role === 'learner' ? 'student' : account.role } as TenantUser
}

for (const router of [quizzesRouter, courseQuizzesRouter]) {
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

const optionSchema = z.object({
  id: z.string().uuid().optional(),
  body: z.string().max(500).default(''),
  is_correct: z.boolean().default(false),
})

const questionSchema = z.object({
  id: z.string().uuid().optional(),
  body: z.string().max(3000).default(''),
  topic_id: z.string().uuid().nullable().optional(),
  explanation: z.string().max(2000).optional().default(''),
  kavi_drafted: z.boolean().optional().default(false),
  checked: z.boolean().optional().default(false),
  options: z.array(optionSchema).max(6).optional().default([]),
})

const saveDraftSchema = z.object({
  quiz_id: z.string().uuid().optional().nullable(),
  /** A quiz belongs to a course, or to a one-off lesson (lesson_id, no course). */
  course_id: z.string().uuid().optional().nullable(),
  /** A new quiz set from a lesson's page names that lesson. */
  lesson_id: z.string().uuid().optional().nullable(),
  title: z.string().max(120).optional().default(''),
  questions: z.array(questionSchema).max(100).optional().default([]),
}).strict()

const sendSchema = z.object({
  student_ids: z.array(z.string().uuid()).min(1),
  due_at: z.string().datetime({ offset: true }).optional().nullable(),
  show_answers: z.boolean().optional().default(true),
  shuffle_options: z.boolean().optional().default(true),
}).strict()

const wordingSchema = z.object({
  title: z.string().max(120).optional(),
  questions: z.array(z.object({
    id: z.string().uuid(),
    body: z.string().max(3000),
    explanation: z.string().max(2000).optional(),
    options: z.array(z.object({ id: z.string().uuid(), body: z.string().max(500) })).optional(),
  })).optional(),
}).strict()

const saveAnswerSchema = z.object({
  option_id: z.string().uuid(),
})

// ----------------------------------------------------------------------------
// Helpers
// ----------------------------------------------------------------------------

/** A quiz belongs to a course, or to a one-off lesson when it has no course. */
async function canManageQuiz(user: TenantUser, quiz: WorkOwner): Promise<boolean> {
  return canManageWork(user, quiz)
}

async function studentCanUseQuiz(user: TenantUser, quiz: WorkOwner) {
  return studentOnWork(user.id, user.school_id, quiz).catch(() => false)
}

async function quizRow(schoolId: string, id: string) {
  const { data, error } = await db.from('quizzes')
    .select('id, school_id, course_id, lesson_id, created_by, title, status, due_at, show_answers, shuffle_options, sent_at, closed_at, created_at, updated_at')
    .eq('id', id).eq('school_id', schoolId).maybeSingle()
  if (error) throw error
  return data as QuizRow | null
}

type QuizRow = {
  id: string; school_id: string; course_id: string | null; lesson_id: string | null; created_by: string | null; title: string
  status: 'draft' | 'sent' | 'closed'; due_at: string | null; show_answers: boolean
  shuffle_options: boolean; sent_at: string | null; closed_at: string | null
  created_at: string; updated_at: string
}

async function quizQuestions(schoolId: string, quizId: string) {
  const { data: questions } = await db.from('quiz_questions')
    .select('id, position, body, topic_id, explanation, kavi_drafted, checked')
    .eq('school_id', schoolId).eq('quiz_id', quizId).order('position')
  const qIds = (questions || []).map((q: any) => q.id)
  const { data: options } = qIds.length
    ? await db.from('quiz_options').select('id, question_id, position, body, is_correct').in('question_id', qIds).order('position')
    : { data: [] }
  const optionsByQ = new Map<string, any[]>()
  for (const opt of options || []) {
    if (!optionsByQ.has(opt.question_id)) optionsByQ.set(opt.question_id, [])
    optionsByQ.get(opt.question_id)!.push(opt)
  }
  return (questions || []).map((q: any) => ({ ...q, options: optionsByQ.get(q.id) ?? [] }))
}

async function quizReviewQuestions(schoolId: string, quizId: string, attemptId: string | null | undefined) {
  const questions = await quizQuestions(schoolId, quizId)
  const { data: answers } = attemptId
    ? await db.from('quiz_answers').select('question_id, option_id').eq('attempt_id', attemptId)
    : { data: [] }
  const chosenMap = new Map((answers || []).map((a: any) => [a.question_id, a.option_id]))
  return questions.map((q: any) => {
    const correctOpt = q.options.find((o: any) => o.is_correct)
    const chosenId = chosenMap.get(q.id)
    return {
      id: q.id,
      body: q.body,
      chosen_option_id: chosenId ?? null,
      correct_option_id: correctOpt?.id ?? null,
      correct_option_body: correctOpt?.body ?? '',
      is_correct: chosenId === correctOpt?.id,
      explanation: q.explanation,
      options: q.options,
    }
  })
}

// ----------------------------------------------------------------------------
// GET /quizzes  --  list (tutor/admin)
// ----------------------------------------------------------------------------

quizzesRouter.get('/', async (c) => {
  const user = c.get('user')
  const tab = c.req.query('tab') ?? 'sent'
  const courseId = c.req.query('course_id')

  if (user.role === 'student') {
    const enrolledCourseIds = await loadStudentCourseIds(user.id, user.school_id)
    const targetCourseIds = courseId
      ? (enrolledCourseIds.includes(courseId) ? [courseId] : [])
      : enrolledCourseIds
    // Quizzes for a one-off lesson they are in have no course.
    let oneOffIds: string[] = []
    if (!courseId) {
      try {
        oneOffIds = (await hasActiveLearnerMembership(user.id, user.school_id)) ? await oneOffLessonIdsForStudent(user.school_id, user.id) : []
      } catch {
        return c.json({ error: 'Failed to load quizzes', code: 'DB_ERROR' }, 503)
      }
    }
    const owners = workOwnerFilter(targetCourseIds, oneOffIds)
    if (!owners) return c.json({ data: [] })

    const { data: assigned } = await db.from('quiz_students').select('quiz_id').eq('student_id', user.id)
    const assignedIds = (assigned || []).map((r: any) => r.quiz_id).filter(Boolean)
    if (!assignedIds.length) return c.json({ data: [] })

    const { data: quizRows, error } = await db.from('quizzes')
      .select('id, course_id, lesson_id, title, status, due_at, sent_at, closed_at, created_at, show_answers')
      .eq('school_id', user.school_id)
      .in('id', assignedIds)
      .or(owners)
      .in('status', ['sent', 'closed'])
      .order('due_at', { ascending: true })
      .limit(200)
    if (error) return c.json({ error: 'Failed to load quizzes', code: 'DB_ERROR' }, 503)

    const visibleIds = (quizRows || []).map((q: any) => q.id)
    const courseIds = [...new Set((quizRows || []).flatMap((q: any) => q.course_id ? [q.course_id] : []))]
    const lessonIds = [...new Set((quizRows || []).flatMap((q: any) => !q.course_id && q.lesson_id ? [q.lesson_id] : []))]
    const [{ data: attempts }, { data: courseRows }, { data: lessonRows }] = await Promise.all([
      visibleIds.length
        ? db.from('quiz_attempts').select('quiz_id, started_at, finished_at, score, total, is_late').eq('student_id', user.id).in('quiz_id', visibleIds)
        : Promise.resolve({ data: [] }),
      courseIds.length
        ? db.from('courses').select('id, name, colour').eq('school_id', user.school_id).in('id', courseIds)
        : Promise.resolve({ data: [] }),
      lessonIds.length
        ? db.from('live_classes').select('id, title').eq('school_id', user.school_id).in('id', lessonIds)
        : Promise.resolve({ data: [] }),
    ])
    const lessonTitles = new Map<string, string>((lessonRows || []).map((r: any) => [r.id, r.title]))
    const attemptMap = new Map<string, any>((attempts || []).map((a: any) => [a.quiz_id, a]))
    const courseMap = new Map<string, any>((courseRows || []).map((r: any) => [r.id, r]))

    const mapped = (quizRows || []).map((quiz: any) => {
      const attempt = attemptMap.get(quiz.id) ?? null
      const course = quiz.course_id ? courseMap.get(quiz.course_id) : undefined
      return {
        id: quiz.id,
        course_id: quiz.course_id,
        // A one-off lesson's quiz is named by the lesson.
        course_name: course?.name ?? (quiz.lesson_id ? lessonTitles.get(quiz.lesson_id) ?? '' : ''),
        course_colour: course?.colour ?? null,
        title: quiz.title,
        status: quiz.status,
        due_at: quiz.due_at,
        show_answers: quiz.show_answers,
        attempt: attempt ? {
          started_at: attempt.started_at,
          finished_at: attempt.finished_at,
          score: quiz.show_answers && attempt.finished_at ? attempt.score : null,
          total: quiz.show_answers && attempt.finished_at ? attempt.total : null,
          is_late: attempt.is_late ?? false,
        } : null,
      }
    }).filter((row: any) => {
      if (tab === 'to_take') return !row.attempt?.finished_at && row.status === 'sent'
      if (tab === 'done') return Boolean(row.attempt?.finished_at)
      return true
    })

    return c.json({ data: mapped })
  }

  if (user.role !== 'admin' && user.role !== 'tutor') return c.json({ error: 'Forbidden', code: 'FORBIDDEN' }, 403)

  let query = db.from('quizzes').select('id, course_id, lesson_id, title, status, due_at, sent_at, closed_at, created_at')
    .eq('school_id', user.school_id).order('created_at', { ascending: false }).limit(200)

  if (tab === 'sent') query = query.eq('status', 'sent')
  else if (tab === 'drafts') query = query.eq('status', 'draft')
  else if (tab === 'closed') query = query.eq('status', 'closed')

  if (courseId) query = query.eq('course_id', courseId)

  if (user.role === 'tutor') {
    const { data: courses } = await db.from('tutor_course_assignments').select('course_id').eq('school_id', user.school_id).eq('tutor_id', user.id)
    const ids = (courses || []).map((r: any) => r.course_id)
    let oneOffIds: string[]
    try {
      oneOffIds = courseId ? [] : await oneOffLessonIdsForTutor(user.school_id, user.id)
    } catch {
      return c.json({ error: 'Failed to load quizzes', code: 'DB_ERROR' }, 503)
    }
    const owners = workOwnerFilter(ids, oneOffIds)
    if (!owners) return c.json({ data: [] })
    query = query.or(owners)
  }

  const { data, error } = await query
  if (error) return c.json({ error: 'Failed to load quizzes', code: 'DB_ERROR' }, 503)

  // Count attempts per quiz
  const quizIds = (data || []).map((r: any) => r.id)
  const attemptCounts = new Map<string, { total: number; done: number }>()
  if (quizIds.length) {
    const { data: attempts } = await db.from('quiz_attempts').select('quiz_id, finished_at').eq('school_id', user.school_id).in('quiz_id', quizIds)
    for (const a of attempts || []) {
      const counts = attemptCounts.get(a.quiz_id) ?? { total: 0, done: 0 }
      counts.total += 1
      if (a.finished_at) counts.done += 1
      attemptCounts.set(a.quiz_id, counts)
    }
  }

  const rows = (data || []).map((quiz: QuizRow) => {
    const counts = attemptCounts.get(quiz.id) ?? { total: 0, done: 0 }
    return { ...quiz, attempts: counts }
  })
  return c.json({ data: rows })
})

// ----------------------------------------------------------------------------
// POST /quizzes  --  save draft
// ----------------------------------------------------------------------------

quizzesRouter.post('/', async (c) => {
  const user = c.get('user')
  if (user.role !== 'admin' && user.role !== 'tutor') return c.json({ error: 'Forbidden', code: 'FORBIDDEN' }, 403)
  const body = await c.req.json().catch(() => null)
  const parsed = saveDraftSchema.safeParse(body)
  if (!parsed.success) return c.json({ error: 'Invalid request', code: 'VALIDATION_ERROR' }, 400)
  const { data } = parsed

  let courseId = data.course_id ?? null
  // Only a new quiz takes a lesson; an existing draft keeps the one it was made for.
  const lessonId = data.quiz_id ? null : data.lesson_id ?? null
  if (data.quiz_id) {
    const existing = await quizRow(user.school_id, data.quiz_id)
    if (!existing) return c.json({ error: 'Not found', code: 'NOT_FOUND' }, 404)
    if (!(await canManageQuiz(user, existing))) return c.json({ error: 'Forbidden', code: 'FORBIDDEN' }, 403)
    courseId = existing.course_id
  } else if (courseId) {
    if (!(await canManageQuiz(user, { course_id: courseId, lesson_id: null }))) return c.json({ error: 'Forbidden', code: 'FORBIDDEN' }, 403)
    if (lessonId && !(await lessonIsOnCourse(user.school_id, lessonId, courseId))) {
      return c.json({ error: 'That lesson is not on this course', code: 'LESSON_NOT_ON_COURSE' }, 400)
    }
  } else {
    // No course: the quiz is for a one-off lesson.
    if (!lessonId) return c.json({ error: 'Invalid request', code: 'VALIDATION_ERROR' }, 400)
    let lesson
    try {
      lesson = await loadOneOffLesson(user.school_id, lessonId)
    } catch {
      return c.json({ error: 'Could not save quiz', code: 'DB_ERROR' }, 503)
    }
    if (!lesson) return c.json({ error: 'Lesson not found', code: 'NOT_FOUND' }, 404)
    if (!(await canManageOneOffLesson(user, lessonId).catch(() => false))) return c.json({ error: 'Forbidden', code: 'FORBIDDEN' }, 403)
  }

  const { data: quizId, error } = await db.rpc('save_quiz_draft', {
    p_school_id: user.school_id,
    p_actor_id: user.id,
    p_course_id: courseId,
    p_quiz_id: data.quiz_id ?? null,
    p_body: JSON.stringify({ title: data.title, questions: data.questions }),
    p_lesson_id: lessonId,
  })

  if (error) {
    const mapped = mapSafeRpcError(error, 'Could not save quiz', { QUIZ_NOT_FOUND: 404, QUIZ_LOCKED: 409 })
    return c.json({ error: mapped.error, code: mapped.code }, mapped.status as any)
  }

  return c.json({ data: { id: quizId } }, data.quiz_id ? 200 : 201)
})

// ----------------------------------------------------------------------------
// GET /quizzes/:id  --  quiz page (tutor/admin shows full; student shows take screen)
// ----------------------------------------------------------------------------

quizzesRouter.get('/:id', async (c) => {
  const user = c.get('user')
  const id = c.req.param('id')
  if (!id.match(/^[0-9a-f-]{36}$/i)) return c.json({ error: 'Not found', code: 'NOT_FOUND' }, 404)

  const quiz = await quizRow(user.school_id, id)
  if (!quiz) return c.json({ error: 'Not found', code: 'NOT_FOUND' }, 404)

  const isStaff = user.role === 'admin' || user.role === 'tutor'
  if (isStaff) {
    if (!(await canManageQuiz(user, quiz))) return c.json({ error: 'Forbidden', code: 'FORBIDDEN' }, 403)
    const questions = await quizQuestions(user.school_id, id)

    // Load students and their attempt status
    const { data: quizStudents } = await db.from('quiz_students').select('student_id').eq('quiz_id', id)
    const studentIds = await filterActiveLearnerIds(user.school_id, (quizStudents || []).map((r: any) => r.student_id))
    const { data: attempts } = studentIds.length
      ? await db.from('quiz_attempts').select('student_id, started_at, finished_at, score, total, is_late').eq('quiz_id', id)
      : { data: [] }
    const attemptMap = new Map((attempts || []).map((a: any) => [a.student_id, a]))
    const { data: profiles } = studentIds.length
      ? await db.from('user_profiles').select('id, first_name, last_name').in('id', studentIds)
      : { data: [] }
    const profileMap = new Map((profiles || []).map((p: any) => [p.id, p]))

    const studentList = studentIds.map((sid: string) => {
      const profile = profileMap.get(sid) as { id: string; first_name: string | null; last_name: string | null } | undefined
      const attempt = attemptMap.get(sid) as { finished_at: string | null; score: number | null; total: number | null; is_late: boolean; started_at: string } | undefined
      return {
        id: sid,
        first_name: profile?.first_name ?? '',
        last_name: profile?.last_name ?? '',
        status: attempt?.finished_at ? 'done' : attempt ? 'in_progress' : 'not_started',
        score: attempt?.score ?? null,
        total: attempt?.total ?? null,
        is_late: attempt?.is_late ?? false,
        started_at: attempt?.started_at ?? null,
        finished_at: attempt?.finished_at ?? null,
      }
    })

    // By topic
    const topicStats = new Map<string, { correct: number; total: number }>()
    if (attempts?.length) {
      const attemptIds = (attempts as any[]).filter((a) => a.finished_at).map((a) => a.id).filter(Boolean)
      if (attemptIds.length) {
        const { data: answers } = await db.from('quiz_answers').select('question_id, option_id').in('attempt_id', attemptIds)
        const correctOptions = new Set<string>(
          questions.flatMap((q: any) => q.options.filter((o: any) => o.is_correct).map((o: any) => o.id))
        )
        for (const q of questions) {
          if (!q.topic_id) continue
          const stats = topicStats.get(q.topic_id) ?? { correct: 0, total: 0 }
          for (const a of (answers || []).filter((ans: any) => ans.question_id === q.id)) {
            stats.total += 1
            if (correctOptions.has(a.option_id)) stats.correct += 1
          }
          topicStats.set(q.topic_id, stats)
        }
      }
    }

    // Load topic names
    const topicIds = [...new Set(questions.map((q: any) => q.topic_id).filter(Boolean))]
    const { data: topics } = topicIds.length
      ? await db.from('plan_topics').select('id, title').in('id', topicIds)
      : { data: [] }
    const topicNames = new Map((topics || []).map((t: any) => [t.id, t.title]))

    const doneCount = studentList.filter((s: { status: string }) => s.status === 'done').length
    const totalScore = (attempts as any[] || []).filter((a) => a.finished_at && a.score != null).reduce((sum: number, a: any) => sum + (a.score ?? 0), 0)
    const doneWithScore = (attempts as any[] || []).filter((a) => a.finished_at && a.score != null).length
    // One decimal, so 3 and 2 correct read 2.5, not a rounded-up 3 (11 QZ-06 Summary).
    const avgScore = doneWithScore > 0 ? Math.round((totalScore / doneWithScore) * 10) / 10 : null

    return c.json({
      data: {
        ...quiz,
        questions,
        students: studentList,
        summary: { total: studentIds.length, done: doneCount, avg_score: avgScore },
        by_topic: [...topicStats.entries()].map(([topicId, stats]) => ({
          topic_id: topicId,
          title: topicNames.get(topicId) ?? '',
          correct: stats.correct,
          total: stats.total,
        })),
      },
    })
  }

  // Student: take screen
  if (!(await studentCanUseQuiz(user, quiz))) return c.json({ error: 'Not found', code: 'NOT_FOUND' }, 404)
  if (quiz.status === 'draft') return c.json({ error: 'Not found', code: 'NOT_FOUND' }, 404)
  const { data: enrolled } = await db.from('quiz_students').select('student_id').eq('quiz_id', id).eq('student_id', user.id).maybeSingle()
  if (!enrolled) return c.json({ error: 'Not on this quiz', code: 'NOT_ON_QUIZ' }, 403)

  // Return question count and quiz metadata; questions revealed after start
  const { count: qCount } = await db.from('quiz_questions').select('id', { count: 'exact', head: true }).eq('quiz_id', id)
  const { data: attempt } = await db.from('quiz_attempts').select('id, started_at, finished_at, score, total').eq('quiz_id', id).eq('student_id', user.id).maybeSingle()
  const reviewQuestions = quiz.show_answers && attempt?.finished_at
    ? await quizReviewQuestions(user.school_id, id, attempt.id)
    : undefined

  return c.json({
    data: {
      id: quiz.id,
      course_id: quiz.course_id,
      title: quiz.title,
      status: quiz.status,
      due_at: quiz.due_at,
      question_count: qCount ?? 0,
      show_answers: quiz.show_answers,
      attempt: attempt ? {
        id: attempt.id,
        started_at: attempt.started_at,
        finished_at: attempt.finished_at,
        score: quiz.show_answers && attempt.finished_at ? attempt.score : null,
        total: quiz.show_answers && attempt.finished_at ? attempt.total : null,
      } : null,
      ...(reviewQuestions ? { review_questions: reviewQuestions } : {}),
    },
  })
})

// ----------------------------------------------------------------------------
// POST /quizzes/:id/send
// ----------------------------------------------------------------------------

quizzesRouter.post('/:id/send', async (c) => {
  const user = c.get('user')
  if (user.role !== 'admin' && user.role !== 'tutor') return c.json({ error: 'Forbidden', code: 'FORBIDDEN' }, 403)
  const id = c.req.param('id')
  const quiz = await quizRow(user.school_id, id)
  if (!quiz) return c.json({ error: 'Not found', code: 'NOT_FOUND' }, 404)
  if (!(await canManageQuiz(user, quiz))) return c.json({ error: 'Forbidden', code: 'FORBIDDEN' }, 403)

  const body = await c.req.json().catch(() => null)
  const parsed = sendSchema.safeParse(body)
  if (!parsed.success) return c.json({ error: 'Invalid request', code: 'VALIDATION_ERROR' }, 400)
  const { data } = parsed

  const requestedStudentIds = [...new Set(data.student_ids)]
  const allowedStudentIds = await workLearnerIds(user.school_id, quiz).catch(() => null)
  if (!allowedStudentIds) return c.json({ error: 'Could not resolve course students', code: 'DB_ERROR' }, 503)
  if (requestedStudentIds.some((studentId) => !allowedStudentIds.includes(studentId))) {
    return c.json({ error: 'One or more selected students are not on this course', code: 'STUDENT_NOT_ON_COURSE' }, 400)
  }

  const { data: count, error } = await db.rpc('send_quiz', {
    p_school_id: user.school_id,
    p_quiz_id: id,
    p_student_ids: requestedStudentIds,
    p_due_at: data.due_at ?? null,
    p_show_answers: data.show_answers,
    p_shuffle: data.shuffle_options,
  })

  if (error) {
    const mapped = mapSafeRpcError(error, 'Could not send quiz', { QUIZ_NOT_FOUND: 404, QUIZ_LOCKED: 409 })
    return c.json({ error: mapped.error, code: mapped.code }, mapped.status as any)
  }

  return c.json({ data: { student_count: count } })
})

// ----------------------------------------------------------------------------
// POST /quizzes/:id/close
// ----------------------------------------------------------------------------

quizzesRouter.post('/:id/close', async (c) => {
  const user = c.get('user')
  if (user.role !== 'admin' && user.role !== 'tutor') return c.json({ error: 'Forbidden', code: 'FORBIDDEN' }, 403)
  const id = c.req.param('id')
  const quiz = await quizRow(user.school_id, id)
  if (!quiz) return c.json({ error: 'Not found', code: 'NOT_FOUND' }, 404)
  if (!(await canManageQuiz(user, quiz))) return c.json({ error: 'Forbidden', code: 'FORBIDDEN' }, 403)

  const { error } = await db.rpc('close_quiz', { p_school_id: user.school_id, p_quiz_id: id })
  if (error) {
    const mapped = mapSafeRpcError(error, 'Could not close quiz', { QUIZ_NOT_FOUND: 404 })
    return c.json({ error: mapped.error, code: mapped.code }, mapped.status as any)
  }
  return c.json({ data: { id, closed: true } })
})

// ----------------------------------------------------------------------------
// POST /quizzes/:id/wording  --  edit wording on sent quiz
// ----------------------------------------------------------------------------

quizzesRouter.post('/:id/wording', async (c) => {
  const user = c.get('user')
  if (user.role !== 'admin' && user.role !== 'tutor') return c.json({ error: 'Forbidden', code: 'FORBIDDEN' }, 403)
  const id = c.req.param('id')
  const quiz = await quizRow(user.school_id, id)
  if (!quiz) return c.json({ error: 'Not found', code: 'NOT_FOUND' }, 404)
  if (!(await canManageQuiz(user, quiz))) return c.json({ error: 'Forbidden', code: 'FORBIDDEN' }, 403)

  const body = await c.req.json().catch(() => null)
  const parsed = wordingSchema.safeParse(body)
  if (!parsed.success) return c.json({ error: 'Invalid request', code: 'VALIDATION_ERROR' }, 400)

  const { error } = await db.rpc('edit_quiz_wording', { p_school_id: user.school_id, p_quiz_id: id, p_body: JSON.stringify(parsed.data) })
  if (error) {
    const mapped = mapSafeRpcError(error, 'Could not update quiz wording', { QUIZ_NOT_FOUND: 404 })
    return c.json({ error: mapped.error, code: mapped.code }, mapped.status as any)
  }
  return c.json({ data: { id } })
})

// ----------------------------------------------------------------------------
// POST /quizzes/:id/start  --  student starts attempt
// ----------------------------------------------------------------------------

quizzesRouter.post('/:id/start', async (c) => {
  const user = c.get('user')
  const id = c.req.param('id')
  const quiz = await quizRow(user.school_id, id)
  if (!quiz || quiz.status === 'draft') return c.json({ error: 'Not found', code: 'NOT_FOUND' }, 404)
  if (!await studentCanUseQuiz(user, quiz)) return c.json({ error: 'Not found', code: 'NOT_FOUND' }, 404)

  const { data: result, error } = await db.rpc('quiz_start', { p_school_id: user.school_id, p_student_id: user.id, p_quiz_id: id })
  if (error) {
    const mapped = mapSafeRpcError(error, 'Could not start quiz', { QUIZ_NOT_FOUND: 404, QUIZ_NOT_OPEN: 409, NOT_ON_QUIZ: 403 })
    return c.json({ error: mapped.error, code: mapped.code }, mapped.status as any)
  }

  // Load questions (shuffle if the quiz requires it)
  const questions = await quizQuestions(user.school_id, id)
  const { shuffle_options } = quiz

  // Load saved answers for resuming
  const { data: answers } = await db.from('quiz_answers').select('question_id, option_id').eq('attempt_id', result.attempt_id)
  const savedAnswers = new Map((answers || []).map((a: any) => [a.question_id, a.option_id]))

  const questionsOut = questions.map((q: any) => {
    let opts = [...q.options]
    if (shuffle_options) opts = opts.sort(() => Math.random() - 0.5)
    return {
      id: q.id,
      body: q.body,
      options: opts.map((o: any) => ({ id: o.id, body: o.body })),
      saved_option_id: savedAnswers.get(q.id) ?? null,
    }
  })

  return c.json({
    data: {
      attempt_id: result.attempt_id,
      finished: result.finished,
      questions: questionsOut,
    },
  })
})

// ----------------------------------------------------------------------------
// PUT /quizzes/:id/answer/:questionId  --  student saves an answer
// ----------------------------------------------------------------------------

quizzesRouter.put('/:id/answer/:questionId', async (c) => {
  const user = c.get('user')
  const id = c.req.param('id')
  const questionId = c.req.param('questionId')
  const quiz = await quizRow(user.school_id, id)
  if (!quiz || !await studentCanUseQuiz(user, quiz)) return c.json({ error: 'Not found', code: 'NOT_FOUND' }, 404)
  const body = await c.req.json().catch(() => null)
  const parsed = saveAnswerSchema.safeParse(body)
  if (!parsed.success) return c.json({ error: 'Invalid request', code: 'VALIDATION_ERROR' }, 400)

  const { data: result, error } = await db.rpc('quiz_save_answer', {
    p_school_id: user.school_id,
    p_student_id: user.id,
    p_quiz_id: id,
    p_question_id: questionId,
    p_option_id: parsed.data.option_id,
  })

  if (error) {
    const mapped = mapSafeRpcError(error, 'Could not save quiz answer', { NOT_STARTED: 409, ALREADY_FINISHED: 409 })
    return c.json({ error: mapped.error, code: mapped.code }, mapped.status as any)
  }

  return c.json({ data: result })
})

// ----------------------------------------------------------------------------
// POST /quizzes/:id/finish  --  student finishes
// ----------------------------------------------------------------------------

quizzesRouter.post('/:id/finish', async (c) => {
  const user = c.get('user')
  const id = c.req.param('id')
  const quiz = await quizRow(user.school_id, id)
  if (!quiz || !await studentCanUseQuiz(user, quiz)) return c.json({ error: 'Not found', code: 'NOT_FOUND' }, 404)

  const { data: result, error } = await db.rpc('quiz_finish', { p_school_id: user.school_id, p_student_id: user.id, p_quiz_id: id })
  if (error) {
    const mapped = mapSafeRpcError(error, 'Could not finish quiz', { NOT_STARTED: 409, ALREADY_FINISHED: 409 })
    return c.json({ error: mapped.error, code: mapped.code }, mapped.status as any)
  }

  // If show_answers, load per-question result
  if (quiz?.show_answers) {
    const { data: attempt } = await db.from('quiz_attempts').select('id, score, total').eq('quiz_id', id).eq('student_id', user.id).maybeSingle()
    const questionResults = await quizReviewQuestions(user.school_id, id, attempt?.id)
    return c.json({
      data: {
        ...result,
        score: attempt?.score ?? result.score,
        total: attempt?.total ?? result.total,
        questions: questionResults,
      },
    })
  }

  return c.json({ data: result })
})

// ----------------------------------------------------------------------------
// GET /courses/:courseId/quizzes  --  course Quizzes tab
// ----------------------------------------------------------------------------

courseQuizzesRouter.get('/:courseId/quizzes', async (c) => {
  const user = c.get('user')
  const courseId = c.req.param('courseId')
  if (user.role === 'student') {
    const enrolledCourseIds = await loadStudentCourseIds(user.id, user.school_id)
    if (!enrolledCourseIds.includes(courseId)) return c.json({ error: 'Not found', code: 'NOT_FOUND' }, 404)

    const { data: assigned } = await db.from('quiz_students').select('quiz_id').eq('student_id', user.id)
    const assignedIds = (assigned || []).map((r: any) => r.quiz_id).filter(Boolean)
    if (!assignedIds.length) return c.json({ data: [] })

    const { data: quizRows, error } = await db.from('quizzes')
      .select('id, course_id, title, status, due_at, sent_at, closed_at, created_at, show_answers')
      .eq('school_id', user.school_id)
      .eq('course_id', courseId)
      .in('id', assignedIds)
      .in('status', ['sent', 'closed'])
      .order('created_at', { ascending: false })
      .limit(200)
    if (error) return c.json({ error: 'Failed to load', code: 'DB_ERROR' }, 503)

    const visibleIds = (quizRows || []).map((q: any) => q.id)
    const { data: attempts } = visibleIds.length
      ? await db.from('quiz_attempts').select('quiz_id, started_at, finished_at, score, total, is_late').eq('student_id', user.id).in('quiz_id', visibleIds)
      : { data: [] }
    const attemptMap = new Map<string, any>((attempts || []).map((a: any) => [a.quiz_id, a]))

    return c.json({
      data: (quizRows || []).map((quiz: any) => {
        const attempt = attemptMap.get(quiz.id) ?? null
        return {
          id: quiz.id,
          course_id: quiz.course_id,
          title: quiz.title,
          status: quiz.status,
          due_at: quiz.due_at,
          show_answers: quiz.show_answers,
          attempt: attempt ? {
            started_at: attempt.started_at,
            finished_at: attempt.finished_at,
            score: quiz.show_answers && attempt.finished_at ? attempt.score : null,
            total: quiz.show_answers && attempt.finished_at ? attempt.total : null,
            is_late: attempt.is_late ?? false,
          } : null,
        }
      }),
    })
  }

  if (user.role !== 'admin' && user.role !== 'tutor') return c.json({ error: 'Forbidden', code: 'FORBIDDEN' }, 403)
  if (!(await canManageQuiz(user, { course_id: courseId, lesson_id: null }))) return c.json({ error: 'Forbidden', code: 'FORBIDDEN' }, 403)

  const { data, error } = await db.from('quizzes')
    .select('id, course_id, title, status, due_at, sent_at, closed_at, created_at')
    .eq('school_id', user.school_id).eq('course_id', courseId)
    .order('created_at', { ascending: false }).limit(200)
  if (error) return c.json({ error: 'Failed to load', code: 'DB_ERROR' }, 503)

  const quizIds = (data || []).map((r: any) => r.id)
  const attemptCounts = new Map<string, { total: number; done: number }>()
  if (quizIds.length) {
    const { data: attempts } = await db.from('quiz_attempts').select('quiz_id, finished_at').eq('school_id', user.school_id).in('quiz_id', quizIds)
    for (const a of attempts || []) {
      const counts = attemptCounts.get(a.quiz_id) ?? { total: 0, done: 0 }
      counts.total += 1
      if (a.finished_at) counts.done += 1
      attemptCounts.set(a.quiz_id, counts)
    }
  }

  return c.json({
    data: (data || []).map((quiz: QuizRow) => ({
      ...quiz,
      attempts: attemptCounts.get(quiz.id) ?? { total: 0, done: 0 },
    })),
  })
})
