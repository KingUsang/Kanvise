import { Hono } from 'hono'
import { createHash } from 'node:crypto'
import { supabase } from '../lib/supabase'
import { filterActiveLearnerIds } from '../lib/student-course-access'
import { accountContextMiddleware, jwtVerificationMiddleware, profileResolutionMiddleware } from '../middleware/auth'
import { strictBooleanQuerySchema, uuidSchema } from '../lib/api-contract'
import type { AccountContext } from '../types'
import { STUDENT_STAY_COLUMNS, studentStays } from '../domain/attendance'

type Variables = { user: any }
type SubjectInput = { name?: unknown; description?: unknown; tutor_ids?: unknown }

export const programmesRouter = new Hono<{ Variables: Variables }>()

const accountUserProjection = async (c: any, next: any) => {
  const user = c.get('user')
  const account = c.get('account') as AccountContext | undefined
  if (!account) return c.json({ error: 'Tutoring account context is required', code: 'ACCOUNT_CONTEXT_REQUIRED' }, 400)
  c.set('user', {
    ...user,
    school_id: account.id,
    role: account.role === 'learner' ? 'student' : account.role,
  })
  await next()
}

programmesRouter.use('*', jwtVerificationMiddleware, profileResolutionMiddleware, accountContextMiddleware, accountUserProjection)

const enforceAdmin = async (c: any, next: any) => {
  const profile = c.get('user')
  if (profile.role !== 'admin') {
    return c.json({ error: 'Only admins can perform this action', code: 'FORBIDDEN' }, 403)
  }
  await next()
}

const enforceAdminOrTutor = async (c: any, next: any) => {
  const profile = c.get('user')
  if (!['admin', 'tutor'].includes(profile.role)) {
    return c.json({ error: 'Students cannot access curriculum management', code: 'FORBIDDEN' }, 403)
  }
  await next()
}

function slugify(value: string) {
  return value.toLowerCase().normalize('NFKD').replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-z0-9]+/g, '-').replace(/(^-|-$)/g, '')
}

function parseTutorIds(value: unknown) {
  if (value === undefined) return [] as string[]
  if (!Array.isArray(value) || value.some(id => !uuidSchema.safeParse(id).success)) return null
  return [...new Set(value)] as string[]
}

function normaliseSubjects(subjects: unknown[]) {
  const normalized: Array<{ name: string; slug: string; description: string; tutor_ids: string[]; sort_order: number }> = []
  for (const [index, value] of subjects.entries()) {
    const subject = value && typeof value === 'object' ? value as SubjectInput : {}
    const tutorIds = parseTutorIds(subject.tutor_ids)
    if (!tutorIds) return null
    const name = typeof subject.name === 'string' ? subject.name.trim() : ''
    normalized.push({
      name,
      slug: slugify(name),
      description: typeof subject.description === 'string' ? subject.description.trim() : '',
      tutor_ids: tutorIds,
      sort_order: index,
    })
  }
  return normalized
}

async function hasPayoutAccount(schoolId: string) {
  const { data, error } = await supabase.from('paystack_subaccounts')
    .select('subaccount_code').eq('school_id', schoolId).maybeSingle()
  if (error) throw error
  return Boolean(data?.subaccount_code)
}

async function requirePayoutAccount(c: any, schoolId: string) {
  if (await hasPayoutAccount(schoolId)) return null
  return c.json({
    error: 'Add a bank account for payouts before creating a paid programme.',
    code: 'PAYOUT_NOT_CONFIGURED',
  }, 409)
}

async function loadProgrammeSubjects(schoolId: string, programmeId: string) {
  const [{ data: subProgrammes, error: subError }, { data: allCourses, error: courseError }] = await Promise.all([
    supabase.from('sub_programmes').select('id').eq('school_id', schoolId).eq('programme_id', programmeId),
    // Only this Class's Subjects, not every Subject in the account (DEV-CLS-005).
    supabase.from('courses').select('*').eq('school_id', schoolId).eq('programme_id', programmeId),
  ])
  if (subError) throw subError
  if (courseError) throw courseError
  const subIds = new Set((subProgrammes || []).map(item => item.id))
  let nested: any[] = []
  if (subIds.size) {
    const { data: nestedCourses, error: nestedError } = await supabase.from('courses').select('*')
      .eq('school_id', schoolId).in('sub_programme_id', [...subIds])
    if (nestedError) throw nestedError
    nested = nestedCourses || []
  }
  const merged = new Map<string, any>()
  for (const course of [...(allCourses || []), ...nested]) merged.set(course.id, course)
  return [...merged.values()]
    .filter(course => course.programme_id === programmeId || (course.sub_programme_id && subIds.has(course.sub_programme_id)))
    .sort((a: any, b: any) => (a.sort_order || 0) - (b.sort_order || 0) || a.name.localeCompare(b.name))
}

// Compatibility create endpoint. New UI uses /setup so a programme cannot be created empty.
programmesRouter.post('/', enforceAdmin, async (c) => {
  try {
    const profile = c.get('user')
    if (!profile.school_id) return c.json({ error: 'Admin has no school setup', code: 'NO_SCHOOL' }, 400)
    const body = await c.req.json()
    const name = typeof body.name === 'string' ? body.name.trim() : ''
    const slug = slugify(typeof body.slug === 'string' ? body.slug : name)
    if (!name || !slug) return c.json({ error: 'Missing required fields', code: 'BAD_REQUEST' }, 400)

    const price = Number.isFinite(Number(body.price)) ? Math.max(Number(body.price), 0) : 0
    if (price > 0) {
      const payoutError = await requirePayoutAccount(c, profile.school_id)
      if (payoutError) return payoutError
    }

    const { data, error } = await supabase.from('programmes').insert({
      school_id: profile.school_id,
      name,
      slug,
      description: typeof body.description === 'string' ? body.description.trim() || null : null,
      price,
      currency: body.currency || 'NGN',
      thumbnail_url: null,
      is_published: false,
      created_by: profile.id,
    }).select().single()
    if (error) throw error
    return c.json({ data, message: 'Programme created successfully' }, 201)
  } catch (error: any) {
    const status = error.code === '23505' ? 409 : 500
    if (status === 500) console.error('[programmes] create failed', { code: error.code })
    return c.json({ error: status === 409 ? 'A programme with this name already exists' : 'Internal server error', code: status === 409 ? 'SLUG_TAKEN' : undefined }, status)
  }
})

// Atomically creates a draft programme, its subjects, and optional teaching assignments.
programmesRouter.post('/setup', enforceAdmin, async (c) => {
  let requestedSlug = ''
  try {
    const profile = c.get('user')
    if (!profile.school_id) return c.json({ error: 'Admin has no school setup', code: 'NO_SCHOOL' }, 400)
    const body = await c.req.json()
    const suppliedCreationKey = c.req.header('Idempotency-Key')?.trim()
    if (suppliedCreationKey && !/^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(suppliedCreationKey)) {
      return c.json({ error: 'Invalid class creation key', code: 'INVALID_IDEMPOTENCY_KEY' }, 400)
    }
    // Retry-sensitive creation needs a caller-owned key; a server-minted one cannot replay (DEV-CLS-019).
    if (!suppliedCreationKey) {
      return c.json({ error: 'An Idempotency-Key header is required to create a class', code: 'IDEMPOTENCY_KEY_REQUIRED' }, 400)
    }
    const creationKey = suppliedCreationKey
    const name = typeof body.name === 'string' ? body.name.trim() : ''
    const programmeSlug = slugify(name)
    requestedSlug = programmeSlug
    const subjects = (Array.isArray(body.subjects) ? normaliseSubjects(body.subjects) : [])
    if (subjects === null) {
      return c.json({ error: 'tutor_ids must be an array of valid UUIDs', code: 'INVALID_TUTOR_IDS' }, 400)
    }
    const normalizedSubjects = subjects
      .map(subject => ({ ...subject, slug: slugify(`${programmeSlug}-${subject.name}`) }))
    if (!name) return c.json({ error: 'Programme name is required', code: 'PROGRAMME_NAME_REQUIRED' }, 400)
    if (normalizedSubjects.length === 0) return c.json({ error: 'Add at least one subject', code: 'SUBJECT_REQUIRED' }, 400)
    if (normalizedSubjects.some(subject => !subject.name || !subject.slug)) {
      return c.json({ error: 'Every subject needs a name', code: 'SUBJECT_NAME_REQUIRED' }, 400)
    }
    const names = normalizedSubjects.map(subject => subject.name.toLocaleLowerCase())
    if (new Set(names).size !== names.length) {
      return c.json({ error: 'Subject names must be unique within a programme', code: 'DUPLICATE_SUBJECTS' }, 400)
    }

    const price = Number(body.price)
    if (!Number.isFinite(price) || price < 0) {
      return c.json({ error: 'Enter a valid programme fee', code: 'INVALID_PRICE' }, 400)
    }
    if (price > 0) {
      const payoutError = await requirePayoutAccount(c, profile.school_id)
      if (payoutError) return payoutError
    }

    // Bind the key to the request so a retry with edited input is rejected, not silently replayed (DEV-CLS-012).
    const fingerprint = createHash('sha256').update(JSON.stringify({
      name, description: typeof body.description === 'string' ? body.description.trim() : '', price,
      currency: body.currency || 'NGN', teaching_mode: typeof body.teaching_mode === 'string' ? body.teaching_mode : null,
      subjects: normalizedSubjects,
    })).digest('hex')
    const { data: prior, error: priorError } = await (supabase as any).from('programmes')
      .select('id, creation_fingerprint').eq('school_id', profile.school_id).eq('creation_key', creationKey).maybeSingle()
    if (priorError) throw priorError
    if (prior?.creation_fingerprint && prior.creation_fingerprint !== fingerprint) {
      return c.json({ error: 'This creation key was already used with different details', code: 'IDEMPOTENCY_KEY_REUSED' }, 409)
    }
    const { data, error } = await (supabase as any).rpc('setup_programme', {
      p_school_id: profile.school_id,
      p_created_by: profile.id,
      p_name: name,
      p_slug: programmeSlug,
      p_description: typeof body.description === 'string' ? body.description.trim() : '',
      p_price: price,
      p_currency: body.currency || 'NGN',
      p_subjects: normalizedSubjects,
      p_creation_key: creationKey,
      p_creation_fingerprint: fingerprint,
      p_teaching_mode: typeof body.teaching_mode === 'string' ? body.teaching_mode : null,
    })
    if (error) throw error
    return c.json({ data, message: data?.replayed ? 'Existing class creation recovered' : 'Programme setup saved as a draft' }, data?.replayed ? 200 : 201)
  } catch (error: any) {
    const code = error.message === 'TUTOR_SCHOOL_MISMATCH' ? 'INVALID_TUTOR'
      : error.message === 'DUPLICATE_SUBJECTS' ? 'DUPLICATE_SUBJECTS'
      : error.message === 'IDEMPOTENCY_KEY_REUSED' ? 'IDEMPOTENCY_KEY_REUSED'
      : error.code === '23505' ? 'SLUG_TAKEN' : 'SETUP_FAILED'
    const status = ['INVALID_TUTOR', 'DUPLICATE_SUBJECTS'].includes(code) ? 400 : code === 'SLUG_TAKEN' ? 409 : 500
    if (code === 'SLUG_TAKEN') {
      const profile = c.get('user')
      const { data: existing } = requestedSlug ? await supabase.from('programmes').select('id')
        .eq('school_id', profile.school_id).eq('slug', requestedSlug).maybeSingle() : { data: null }
      return c.json({
        error: 'A class with this name already exists.',
        code: 'CLASS_NAME_TAKEN',
        existing_class_id: existing?.id || null,
      }, 409)
    }
    if (code === 'IDEMPOTENCY_KEY_REUSED') return c.json({ error: 'This creation key was already used with different details', code }, 409)
    if (status === 500) console.error('[programmes] setup failed', { code: error.code })
    return c.json({ error: code === 'INVALID_TUTOR' ? 'A selected tutor does not belong to this centre' : code === 'DUPLICATE_SUBJECTS' ? 'Subjects must be unique' : 'Programme setup failed', code }, status)
  }
})

programmesRouter.get('/', enforceAdminOrTutor, async (c) => {
  try {
    const profile = c.get('user')
    if (!profile.school_id) return c.json({ data: [] })
    const isPublished = c.req.query('is_published')
    const parsedIsPublished = strictBooleanQuerySchema.safeParse(isPublished)
    if (isPublished !== undefined && !parsedIsPublished.success) {
      return c.json({ error: 'is_published must be true or false', code: 'VALIDATION_ERROR' }, 400)
    }
    let query = supabase.from('programmes').select('*, enrolments!enrolments_programme_id_fkey(count)').eq('school_id', profile.school_id)
    if (parsedIsPublished.success) query = query.eq('is_published', parsedIsPublished.data === 'true')
    const [{ data: programmes, error }, { data: subProgrammes, error: subError }, { data: courses, error: courseError }, { data: assignments, error: assignmentError }] = await Promise.all([
      query.order('created_at', { ascending: false }),
      supabase.from('sub_programmes').select('id, programme_id').eq('school_id', profile.school_id),
      supabase.from('courses').select('*').eq('school_id', profile.school_id),
      supabase.from('tutor_course_assignments').select('course_id, tutor_id').eq('school_id', profile.school_id),
    ])
    if (error) throw error
    if (subError) throw subError
    if (courseError) throw courseError
    if (assignmentError) throw assignmentError

    const parentBySub = new Map((subProgrammes || []).map(item => [item.id, item.programme_id]))
    const tutorsByCourse = new Map<string, string[]>()
    for (const assignment of assignments || []) {
      tutorsByCourse.set(assignment.course_id, [...(tutorsByCourse.get(assignment.course_id) || []), assignment.tutor_id])
    }
    const enhanced = (programmes || []).map(programme => {
      const allSubjects = (courses || []).filter(course => course.programme_id === programme.id || parentBySub.get(course.sub_programme_id || '') === programme.id)
        .map((course: any) => ({ ...course, tutor_ids: tutorsByCourse.get(course.id) || [] }))
        .sort((a: any, b: any) => (a.sort_order || 0) - (b.sort_order || 0) || a.name.localeCompare(b.name))
      // A tutor may only receive the subject rows they are assigned to.  The
      // programme remains visible as the class container, but returning its
      // other subjects here would leak learners, materials and assessment
      // context through the class workspace.
      const subjects = profile.role === 'tutor'
        ? allSubjects.filter(subject => subject.tutor_ids.includes(profile.id))
        : allSubjects
      return {
        ...programme,
        courses: subjects,
        courses_count: subjects.length,
        assigned_subjects_count: subjects.filter(subject => subject.tutor_ids.length > 0).length,
        tutors_complete: subjects.length > 0 && subjects.every(subject => subject.tutor_ids.length > 0),
        enrolled_count: programme.enrolments?.[0]?.count || 0,
      }
    })
    return c.json({ data: profile.role === 'tutor'
      ? enhanced.filter(programme => programme.courses.some(subject => subject.tutor_ids.includes(profile.id)))
      : enhanced })
  } catch (error: any) {
    console.error('[programmes] request failed', { code: error?.code, message: error?.message })
    return c.json({ error: 'Internal server error', code: 'INTERNAL_ERROR' }, 500)
  }
})

programmesRouter.get('/:id', enforceAdminOrTutor, async (c) => {
  try {
    const profile = c.get('user')
    const id = c.req.param('id')
    const { data: programme, error } = await supabase.from('programmes').select('*, enrolments!enrolments_programme_id_fkey(count)')
      .eq('id', id).eq('school_id', profile.school_id).single()
    if (error) {
      if (error.code === 'PGRST116') return c.json({ error: 'Programme not found', code: 'NOT_FOUND' }, 404)
      return c.json({ error: 'Could not load this class', code: 'CLASS_READ_FAILED' }, 500)
    }
    if (!programme) return c.json({ error: 'Programme not found', code: 'NOT_FOUND' }, 404)
    const subjects = await loadProgrammeSubjects(profile.school_id, id)
    const subjectIds = subjects.map(subject => subject.id)
    let assignments: any[] = []
    if (subjectIds.length > 0) {
      const result = await supabase.from('tutor_course_assignments').select('course_id, tutor_id')
        .eq('school_id', profile.school_id).in('course_id', subjectIds)
      if (result.error) throw result.error
      assignments = result.data || []
    }
    const visibleSubjects = profile.role === 'tutor'
      ? subjects.filter(subject => assignments.some(item => item.course_id === subject.id && item.tutor_id === profile.id))
      : subjects
    if (profile.role === 'tutor' && visibleSubjects.length === 0) {
      return c.json({ error: 'Class not found', code: 'NOT_FOUND' }, 404)
    }
    return c.json({ data: {
      ...programme,
      courses: visibleSubjects.map(subject => ({
        ...subject,
        tutor_ids: assignments.filter(item => item.course_id === subject.id).map(item => item.tutor_id),
      })),
      courses_count: visibleSubjects.length,
      enrolled_count: programme.enrolments?.[0]?.count || 0,
    } })
  } catch (error: any) {
    console.error('GET /programmes/:id error:', error?.name || 'unknown')
    return c.json({ error: 'Could not load this class', code: 'CLASS_READ_FAILED' }, 500)
  }
})

// Class workspace signals. “Class” is the product name for the existing
// programme model; every query remains scoped through the visible subjects.
programmesRouter.get('/:id/insights', enforceAdminOrTutor, async (c) => {
  try {
    const profile = c.get('user')
    const programmeId = c.req.param('id')
    const { data: programme, error: programmeError } = await supabase.from('programmes').select('id')
      .eq('id', programmeId).eq('school_id', profile.school_id).maybeSingle()
    if (programmeError) throw programmeError
    if (!programme) return c.json({ error: 'Class not found', code: 'NOT_FOUND' }, 404)

    const allSubjects = await loadProgrammeSubjects(profile.school_id, programmeId)
    let visibleSubjects = allSubjects
    if (profile.role === 'tutor') {
      const { data: assignments, error } = await supabase.from('tutor_course_assignments').select('course_id')
        .eq('school_id', profile.school_id).eq('tutor_id', profile.id)
      if (error) throw error
      const assigned = new Set((assignments || []).map(item => item.course_id))
      visibleSubjects = allSubjects.filter(subject => assigned.has(subject.id))
    }
    const requestedCourseId = c.req.query('course_id')
    if (requestedCourseId) visibleSubjects = visibleSubjects.filter(subject => subject.id === requestedCourseId)
    const courseIds = visibleSubjects.map(subject => subject.id)
    if (!courseIds.length) return c.json({ error: 'Class not found', code: 'NOT_FOUND' }, 404)

    // Learners reach a Subject by a direct, Sub-programme or (Admin view) Class enrolment (DEV-CLS-017).
    const subProgrammeIds = [...new Set(visibleSubjects.flatMap(subject => subject.sub_programme_id ? [subject.sub_programme_id] : []))]
    const enrolmentFilters = [`course_id.in.(${courseIds.join(',')})`]
    if (subProgrammeIds.length) enrolmentFilters.push(`sub_programme_id.in.(${subProgrammeIds.join(',')})`)
    if (profile.role !== 'tutor') enrolmentFilters.push(`programme_id.eq.${programmeId}`)
    const [{ data: subjectEnrolments, error: subjectEnrolmentError }, { data: courseMocks, error: courseMockError }, { data: programmeMocks, error: programmeMockError }, { data: sessions, error: sessionError }] = await Promise.all([
      supabase.from('enrolments').select('student_id').eq('school_id', profile.school_id).or(enrolmentFilters.join(',')),
      supabase.from('mock_exams').select('id, title, course_id').eq('school_id', profile.school_id).in('course_id', courseIds),
      profile.role === 'tutor'
        ? Promise.resolve({ data: [], error: null })
        : supabase.from('mock_exams').select('id, title, course_id').eq('school_id', profile.school_id).eq('programme_id', programmeId),
      // Only completed Sessions can have been attended, so they alone form the denominator (DEV-CLS-006).
      supabase.from('live_classes').select('id, course_id').eq('school_id', profile.school_id).in('course_id', courseIds).eq('status', 'completed'),
    ])
    if (subjectEnrolmentError || courseMockError || programmeMockError || sessionError) throw subjectEnrolmentError || courseMockError || programmeMockError || sessionError

    // Revoked or inactive Learners are excluded (DEV-ATD-006).
    const studentIds = await filterActiveLearnerIds(profile.school_id, (subjectEnrolments || []).map(item => item.student_id))
    const requestedLearnerId = c.req.query('learner_id')
    const scopedStudentIds = requestedLearnerId ? studentIds.filter(id => id === requestedLearnerId) : studentIds
    if (requestedLearnerId && !scopedStudentIds.length) return c.json({ error: 'Learner not found in this class', code: 'NOT_FOUND' }, 404)
    const mockIds = [...new Set([...(courseMocks || []), ...(programmeMocks || [])].map(item => item.id))]
    const sessionIds = (sessions || []).map(item => item.id)
    const [profilesResult, attemptsResult, attendanceResult] = await Promise.all([
      scopedStudentIds.length ? supabase.from('user_profiles').select('id, first_name, last_name').eq('school_id', profile.school_id).in('id', scopedStudentIds) : Promise.resolve({ data: [], error: null }),
      mockIds.length && scopedStudentIds.length ? supabase.from('mock_attempts').select('id, student_id, mock_exam_id, status, submitted_at, total_score, total_marks').eq('school_id', profile.school_id).in('mock_exam_id', mockIds).in('student_id', scopedStudentIds).not('student_id', 'is', null) : Promise.resolve({ data: [], error: null }),
      sessionIds.length && scopedStudentIds.length ? supabase.from('lesson_presence').select(STUDENT_STAY_COLUMNS).eq('school_id', profile.school_id).eq('role', 'student').in('lesson_id', sessionIds).in('person_id', scopedStudentIds) : Promise.resolve({ data: [], error: null }),
    ])
    if (profilesResult.error || attemptsResult.error || attendanceResult.error) throw profilesResult.error || attemptsResult.error || attendanceResult.error

    const attemptsByStudent = new Map<string, any[]>()
    for (const attempt of attemptsResult.data || []) if (attempt.student_id) attemptsByStudent.set(attempt.student_id, [...(attemptsByStudent.get(attempt.student_id) || []), attempt])
    const attendanceByStudent = new Map<string, any[]>()
    // Rows of a deleted student never count for a person who is enrolled again.
    for (const record of studentStays(attendanceResult.data as any).filter((row) => !row.student_anonymised_at)) attendanceByStudent.set(record.student_id, [...(attendanceByStudent.get(record.student_id) || []), record])
    const learners = (profilesResult.data || []).map((learner: any) => {
      const attempts = (attemptsByStudent.get(learner.id) || []).filter(item => item.status === 'fully_graded' || item.status === 'submitted' || item.status === 'timed_out')
        .sort((a, b) => +new Date(b.submitted_at || 0) - +new Date(a.submitted_at || 0))
      const latest = attempts[0]
      const latestResult = latest?.total_marks ? Math.round((Number(latest.total_score || 0) / Number(latest.total_marks)) * 100) : null
      const attended = new Set((attendanceByStudent.get(learner.id) || []).map(record => record.live_class_id)).size
      const attendanceRate = sessionIds.length ? Math.min(100, Math.round((attended / sessionIds.length) * 100)) : null
      const lastActivity = [latest?.submitted_at, ...(attendanceByStudent.get(learner.id) || []).map(record => record.joined_at)].filter(Boolean).sort().at(-1) || null
      const attention = latestResult !== null && latestResult < 50 ? 'Needs attention'
        : attendanceRate !== null && attendanceRate < 60 ? 'Needs attention'
        : latestResult === null && attended === 0 ? 'No signal yet' : 'On track'
      return { id: learner.id, name: `${learner.first_name || ''} ${learner.last_name || ''}`.trim() || 'Learner', latest_result: latestResult, attended, scheduled_sessions: sessionIds.length, attendance_rate: attendanceRate, last_activity: lastActivity, attention }
    })
    // Topic signals use only marked, versioned answers. Legacy questions and
    // unmarked theory answers are intentionally omitted rather than guessed.
    const attemptIds = (attemptsResult.data || []).map((attempt: any) => attempt.id).filter(Boolean)
    const { data: answers, error: answerError } = attemptIds.length
      ? await supabase.from('mock_answers').select('attempt_id, mock_version_question_id, is_correct, tutor_score')
        .eq('school_id', profile.school_id).in('attempt_id', attemptIds).not('mock_version_question_id', 'is', null)
      : { data: [], error: null }
    if (answerError) throw answerError

    const versionQuestionIds = [...new Set((answers || []).map((answer: any) => answer.mock_version_question_id).filter(Boolean))]
    const { data: versionQuestions, error: versionQuestionError } = versionQuestionIds.length
      ? await supabase.from('mock_version_questions').select('id, question_version_id, section_course_id, marks')
        .eq('school_id', profile.school_id).in('id', versionQuestionIds)
      : { data: [], error: null }
    if (versionQuestionError) throw versionQuestionError

    const questionVersionIds = [...new Set((versionQuestions || []).map((question: any) => question.question_version_id).filter(Boolean))]
    const { data: questionVersions, error: questionVersionError } = questionVersionIds.length
      ? await supabase.from('bank_question_versions').select('id, question_id').eq('school_id', profile.school_id).in('id', questionVersionIds)
      : { data: [], error: null }
    if (questionVersionError) throw questionVersionError

    const questionIds = [...new Set((questionVersions || []).map((version: any) => version.question_id).filter(Boolean))]
    const { data: bankQuestions, error: bankQuestionError } = questionIds.length
      ? await supabase.from('bank_questions').select('id, course_id, topic').eq('school_id', profile.school_id).in('id', questionIds)
      : { data: [], error: null }
    if (bankQuestionError) throw bankQuestionError

    const versionQuestionById = new Map((versionQuestions || []).map((item: any) => [item.id, item]))
    const questionVersionById = new Map((questionVersions || []).map((item: any) => [item.id, item]))
    const bankQuestionById = new Map((bankQuestions || []).map((item: any) => [item.id, item]))
    const topicTotals = new Map<string, { earned: number; available: number; questions: number }>()
    for (const answer of answers || []) {
      const versionQuestion = versionQuestionById.get(answer.mock_version_question_id)
      const questionVersion = versionQuestion && questionVersionById.get(versionQuestion.question_version_id)
      const question = questionVersion && bankQuestionById.get(questionVersion.question_id)
      if (!versionQuestion || !question || !question.topic || !courseIds.includes(question.course_id)) continue
      const marks = Number(versionQuestion.marks || 0)
      const earned = answer.is_correct === true ? marks : Number.isFinite(Number(answer.tutor_score)) ? Number(answer.tutor_score) : answer.is_correct === false ? 0 : null
      if (!marks || earned === null) continue
      const total = topicTotals.get(question.topic) || { earned: 0, available: 0, questions: 0 }
      total.earned += Math.max(0, Math.min(earned, marks))
      total.available += marks
      total.questions += 1
      topicTotals.set(question.topic, total)
    }
    const topics = [...topicTotals.entries()].map(([topic, total]) => {
      const score = Math.round((total.earned / total.available) * 100)
      return { topic, score, questions: total.questions, state: score >= 75 ? 'strong' : score >= 50 ? 'developing' : 'needs_attention' }
    }).sort((a, b) => a.score - b.score || a.topic.localeCompare(b.topic))

    const scored = learners.filter(item => item.latest_result !== null)
    const average = scored.length ? Math.round(scored.reduce((sum, item) => sum + Number(item.latest_result), 0) / scored.length) : null
    const attendance = learners.filter(item => item.attendance_rate !== null)
    const attendanceAverage = attendance.length ? Math.round(attendance.reduce((sum, item) => sum + Number(item.attendance_rate), 0) / attendance.length) : null
    const learner = requestedLearnerId ? learners[0] : null
    const completedAttempts = learner ? (attemptsByStudent.get(learner.id) || [])
      .filter(item => item.status === 'fully_graded' || item.status === 'submitted' || item.status === 'timed_out')
      .sort((a, b) => +new Date(b.submitted_at || 0) - +new Date(a.submitted_at || 0)) : []
    const mockById = new Map([...(courseMocks || []), ...(programmeMocks || [])].map((mock: any) => [mock.id, mock]))
    const scoreFor = (attempt: any) => attempt.total_marks ? Math.round((Number(attempt.total_score || 0) / Number(attempt.total_marks)) * 100) : null
    const latestScore = completedAttempts[0] ? scoreFor(completedAttempts[0]) : null
    const previousScore = completedAttempts[1] ? scoreFor(completedAttempts[1]) : null
    const trend = latestScore === null || previousScore === null ? 'no_signal' : latestScore >= previousScore + 5 ? 'up' : latestScore <= previousScore - 5 ? 'down' : 'steady'
    const weakestTopic = topics[0]
    const learnerDetail = learner ? {
      ...learner,
      previous_score: previousScore,
      trend,
      topics,
      assessments: completedAttempts.slice(0, 5).map((attempt: any) => ({
        id: attempt.id,
        title: mockById.get(attempt.mock_exam_id)?.title || 'Assessment',
        score: scoreFor(attempt),
        submitted_at: attempt.submitted_at || null,
      })),
      insight_summary: weakestTopic && weakestTopic.state === 'needs_attention'
        ? `${learner.name} has marked evidence of difficulty with ${weakestTopic.topic}: ${weakestTopic.score}% across ${weakestTopic.questions} ${weakestTopic.questions === 1 ? 'question' : 'questions'}.`
        : null,
      recommended_action: weakestTopic && weakestTopic.state === 'needs_attention'
        ? `Review ${weakestTopic.topic} in the next session, then use a short follow-up check to confirm understanding.`
        : learner.attendance_rate !== null && learner.attendance_rate < 60
          ? 'Reach out about missed sessions and agree the next catch-up step.'
          : null,
    } : null
    return c.json({ data: { learners, topics, learner_detail: learnerDetail, class_health: { average_assessment_score: average, attendance: attendanceAverage, needs_attention: learners.filter(item => item.attention === 'Needs attention').length } } })
  } catch (error: any) {
    console.error('GET /programmes/:id/insights error:', error?.name || 'unknown')
    return c.json({ error: 'Could not load class insights', code: 'CLASS_INSIGHTS_FAILED' }, 500)
  }
})

programmesRouter.patch('/:id', enforceAdmin, async (c) => {
  try {
    const profile = c.get('user')
    const body = await c.req.json()
    const updates: any = {}
    if (typeof body.name === 'string' && body.name.trim()) {
      updates.name = body.name.trim()
      updates.slug = slugify(body.name)
    }
    if (typeof body.description === 'string') updates.description = body.description.trim() || null
    if (body.price !== undefined && Number.isFinite(Number(body.price)) && Number(body.price) >= 0) {
      const price = Number(body.price)
      if (price > 0) {
        const payoutError = await requirePayoutAccount(c, profile.school_id)
        if (payoutError) return payoutError
      }
      updates.price = price
    }
    const { data, error } = await supabase.from('programmes').update(updates)
      .eq('id', c.req.param('id')).eq('school_id', profile.school_id).select().single()
    if (error) throw error
    if (!data) return c.json({ error: 'Programme not found', code: 'NOT_FOUND' }, 404)
    return c.json({ data, message: 'Programme updated successfully' })
  } catch (error: any) {
    console.error('[programmes] request failed', { code: error?.code, message: error?.message })
    return c.json({ error: 'Internal server error', code: 'INTERNAL_ERROR' }, 500)
  }
})

programmesRouter.post('/:id/publish', enforceAdmin, async (c) => {
  try {
    const profile = c.get('user')
    const id = c.req.param('id')
    const { data: programme, error: programmeError } = await supabase.from('programmes').select('id, price').eq('id', id).eq('school_id', profile.school_id).maybeSingle()
    if (programmeError) return c.json({ error: 'Could not load this class', code: 'CLASS_PUBLISH_LOOKUP_FAILED' }, 500)
    if (!programme) return c.json({ error: 'Programme not found', code: 'NOT_FOUND' }, 404)
    if (Number(programme.price) > 0) {
      const payoutError = await requirePayoutAccount(c, profile.school_id)
      if (payoutError) return payoutError
    }
    const subjects = await loadProgrammeSubjects(profile.school_id, id)
    if (subjects.length === 0) {
      return c.json({ error: 'A programme must have at least one subject before it can be published.', code: 'NO_SUBJECTS_IN_PROGRAMME', readiness: { subject_count: 0, missing_tutors: [] } }, 400)
    }
    const subjectIds = subjects.map(subject => subject.id)
    const { data: assignments, error: assignmentError } = await supabase.from('tutor_course_assignments')
      .select('course_id').eq('school_id', profile.school_id).in('course_id', subjectIds)
    if (assignmentError) throw assignmentError
    const assigned = new Set((assignments || []).map(item => item.course_id))
    const missingTutors = subjects.filter(subject => !assigned.has(subject.id)).map(subject => ({ id: subject.id, name: subject.name }))
    if (missingTutors.length > 0) {
      return c.json({ error: 'Assign at least one tutor to every subject before publishing.', code: 'SUBJECTS_NEED_TUTORS', readiness: { subject_count: subjects.length, missing_tutors: missingTutors } }, 400)
    }
    const { error: subjectError } = await supabase.from('courses').update({ is_published: true })
      .eq('school_id', profile.school_id).in('id', subjectIds)
    if (subjectError) throw subjectError
    const { data, error } = await supabase.from('programmes').update({ is_published: true })
      .eq('id', id).eq('school_id', profile.school_id).select().single()
    if (error) throw error
    return c.json({ message: 'Programme published', data })
  } catch (error: any) {
    console.error('POST /programmes/:id/publish error:', error?.name || 'unknown')
    return c.json({ error: 'Could not publish this class', code: 'CLASS_PUBLISH_FAILED' }, 500)
  }
})

programmesRouter.post('/:id/unpublish', enforceAdmin, async (c) => {
  try {
    const profile = c.get('user')
    const { data, error } = await supabase.from('programmes').update({ is_published: false })
      .eq('id', c.req.param('id')).eq('school_id', profile.school_id).select().single()
    if (error) throw error
    return c.json({ message: 'Programme unpublished', data })
  } catch (error: any) {
    console.error('[programmes] request failed', { code: error?.code, message: error?.message })
    return c.json({ error: 'Internal server error', code: 'INTERNAL_ERROR' }, 500)
  }
})

programmesRouter.delete('/:id', enforceAdmin, async (c) => {
  const profile = c.get('user')
  const id = c.req.param('id')
  if (!uuidSchema.safeParse(id).success) return c.json({ error: 'Class not found', code: 'NOT_FOUND' }, 404)
  // One transaction locks the Class tree and checks enrolments at Class,
  // Sub-programme and Subject level before deleting (DEV-CLS-009, DEV-CLS-018).
  const { data, error } = await supabase.rpc('delete_programme_checked', { p_school_id: profile.school_id, p_programme_id: id })
  if (error) {
    console.error('[programmes] delete failed:', error.code || 'unknown')
    return c.json({ error: 'Could not delete this class', code: 'CLASS_DELETE_FAILED' }, 500)
  }
  if (data === 'not_found') return c.json({ error: 'Class not found', code: 'NOT_FOUND' }, 404)
  if (data === 'has_enrolments') return c.json({ error: 'Cannot delete programme with active enrolments', code: 'ACTIVE_ENROLMENTS_EXIST' }, 409)
  if (data !== 'deleted') return c.json({ error: 'Could not delete this class', code: 'CLASS_DELETE_FAILED' }, 500)
  return c.json({ message: 'Programme deleted' })
})
