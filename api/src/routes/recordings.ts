import { Hono } from 'hono'
import { supabase } from '../lib/supabase'
import { accountContextMiddleware, jwtVerificationMiddleware, profileResolutionMiddleware, requireMembershipRole } from '../middleware/auth'
import { UUID_PATTERN } from '../lib/product-courses'
import { deleteRecording, loadRecording, loadRecordings, loadRecordingsIncludingDeleted, playbackFor } from '../lib/lesson-recordings'
import { lessonAttendance, loadClassroomLesson, loadLessonStudentIds, firstNames, CLASSROOM_LESSON_COLUMNS, type ClassroomLesson } from '../lib/lesson-classroom'
import { missingConsentLine } from '../lib/attendance-rules'
import { MODEL_LESSON_FILTER } from '../lib/one-off-lessons'
import type { AccountContext, TenantUser, TenantVariables } from '../types'

/*
 * Recordings (17). Staff see the recordings of lessons they may reach: an admin every lesson of the account, a tutor
 * their own. A student plays only a recording of a lesson they were on, and only when the account lets students watch
 * (12 CFG-L) and this student is allowed to (06 STU-05). A lesson that was not recorded is listed with the reason.
 */

export const recordingsRouter = new Hono<{ Variables: TenantVariables }>()
recordingsRouter.use('*', jwtVerificationMiddleware, profileResolutionMiddleware, accountContextMiddleware)

const db = supabase as any
const staff = requireMembershipRole('admin', 'tutor')
const accountOf = (c: any) => c.get('account') as AccountContext
const userOf = (c: any) => c.get('user') as TenantUser
const PAGE_SIZE = 25

function failed(c: any, error: unknown, what: string) {
  console.error(`[recordings] ${what} failed`, { message: error instanceof Error ? error.message : (error as any)?.message || 'unknown', code: (error as any)?.code })
  return c.json({ error: `We couldn't ${what}. Try again.`, code: 'RECORDINGS_UNAVAILABLE' }, 503)
}

export function notRecordedReason(decision: string | null, missingNames: string[]): string {
  if (decision === 'recording_off') return 'Recording was off.'
  if (decision === 'consent_missing') return `Not recorded: ${missingConsentLine(missingNames) ?? 'nobody has consented yet.'}`
  return 'Not recorded.'
}

export type RecordingState =
  | { kind: 'running' }
  | { kind: 'ready'; recording_id: string; version: number; duration_seconds: number | null; delete_after: string | null }
  | { kind: 'processing' }
  | { kind: 'not_recorded_consent'; missing_names: string[] }
  | { kind: 'not_recorded_off' }
  | { kind: 'not_recorded' }
  | { kind: 'failed' }
  | { kind: 'deleted'; deleted_at: string | null; reason: string | null; deleted_by_name: string | null }

type Row = { id: string; live_class_id: string; status: string; version: number; duration_seconds: number | null; delete_after: string | null; deleted_at: string | null; deleted_by?: string | null; deleted_reason?: string | null }

/** One state per lesson, in the order of 17 REC-01: ready, processing, failed, deleted, then why it was not recorded. */
export function recordingStateFor(lesson: Pick<ClassroomLesson, 'status' | 'recording_decision'>, rows: Row[], missingNames: string[], deletedByName: string | null): RecordingState {
  if (['live', 'ending', 'starting', 'ready'].includes(lesson.status)) return { kind: 'running' }
  const ready = rows.find((row) => row.status === 'ready' && !row.deleted_at)
  if (ready) return { kind: 'ready', recording_id: ready.id, version: ready.version, duration_seconds: ready.duration_seconds, delete_after: ready.delete_after }
  if (rows.some((row) => !row.deleted_at && row.status !== 'failed')) return { kind: 'processing' }
  if (rows.some((row) => !row.deleted_at && row.status === 'failed')) return { kind: 'failed' }
  const deleted = rows.find((row) => row.deleted_at)
  if (deleted) return { kind: 'deleted', deleted_at: deleted.deleted_at, reason: deleted.deleted_reason ?? null, deleted_by_name: deletedByName }
  if (lesson.recording_decision === 'recording_off') return { kind: 'not_recorded_off' }
  if (lesson.recording_decision === 'consent_missing') return { kind: 'not_recorded_consent', missing_names: missingNames }
  return { kind: 'not_recorded' }
}

const DATE_PATTERN = /^\d{4}-\d{2}-\d{2}$/

async function keepDays(schoolId: string): Promise<number> {
  const { data } = await db.from('schools').select('keep_recordings_days').eq('id', schoolId).maybeSingle()
  return Number(data?.keep_recordings_days) || 90
}

// GET /recordings?page=1&course_id=&student_id=&tutor_id=&from=&to=&sort=newest|oldest: lessons that ran (REC-01, REC-03).
recordingsRouter.get('/', staff, async (c) => {
  try {
    const account = accountOf(c)
    const params = new URL(c.req.url).searchParams
    const page = Math.max(1, Number(params.get('page')) || 1)
    const courseId = params.get('course_id')
    const studentId = params.get('student_id')
    const tutorId = params.get('tutor_id')
    const from = params.get('from')
    const to = params.get('to')
    for (const [value, what] of [[courseId, 'course'], [studentId, 'student'], [tutorId, 'tutor']] as const) {
      if (value && !UUID_PATTERN.test(value)) return c.json({ error: `That ${what} filter isn't valid.`, code: 'VALIDATION_ERROR' }, 400)
    }
    if ((from && !DATE_PATTERN.test(from)) || (to && !DATE_PATTERN.test(to))) return c.json({ error: "That date isn't valid.", code: 'VALIDATION_ERROR' }, 400)
    if (from && to && to < from) return c.json({ error: 'Pick a date after the start date.', code: 'VALIDATION_ERROR' }, 400)
    const oldest = params.get('sort') === 'oldest'

    let studentLessonIds: string[] | null = null
    if (studentId) {
      const [{ data: managed }, { data: enrolled }] = await Promise.all([
        db.from('lesson_students').select('lesson_id').eq('student_id', studentId).is('removed_at', null),
        db.from('enrolments').select('course_id').eq('school_id', account.id).eq('student_id', studentId),
      ])
      const found: string[] = (managed || []).map((row: { lesson_id: string }) => row.lesson_id)
      studentLessonIds = found
      const courses = (enrolled || []).map((row: { course_id: string }) => row.course_id)
      if (courses.length) {
        const { data: viaCourse } = await db.from('live_classes').select('id').eq('school_id', account.id).eq('students_managed', false).in('course_id', courses)
        found.push(...(viaCourse || []).map((row: { id: string }) => row.id))
      }
    }

    let query = db.from('live_classes').select(`${CLASSROOM_LESSON_COLUMNS}, courses!live_classes_course_id_fkey(name)`, { count: 'exact' })
      .eq('school_id', account.id).in('status', ['live', 'ending', 'completed', 'interrupted']).or(MODEL_LESSON_FILTER)
      .order('scheduled_at', { ascending: oldest }).range((page - 1) * PAGE_SIZE, page * PAGE_SIZE - 1)
    if (account.role !== 'admin') query = query.eq('tutor_id', userOf(c).id)
    else if (tutorId) query = query.eq('tutor_id', tutorId)
    if (courseId) query = query.eq('course_id', courseId)
    if (from) query = query.gte('scheduled_at', `${from}T00:00:00Z`)
    if (to) query = query.lte('scheduled_at', `${to}T23:59:59Z`)
    const ids = studentLessonIds as string[] | null
    if (ids) query = query.in('id', ids.length ? ids : ['00000000-0000-0000-0000-000000000000'])
    const { data, error, count } = await query
    if (error) throw error
    const lessons = (data || []) as Array<ClassroomLesson & { courses: { name: string } | null }>
    const recordings = await loadRecordingsIncludingDeleted(lessons.map((lesson) => lesson.id))
    const people = await firstNames([...new Set([...lessons.map((lesson) => lesson.tutor_id), ...recordings.map((row) => row.deleted_by).filter(Boolean) as string[]])])
    const items = []
    for (const lesson of lessons) {
      const own = recordings.filter((row) => row.live_class_id === lesson.id)
      const names = await firstNames(lesson.recording_missing_student_ids || [])
      const missing = (lesson.recording_missing_student_ids || []).map((id) => names.get(id) || 'A student')
      const attendance = await lessonAttendance(lesson)
      const deletedBy = own.find((row) => row.deleted_at)?.deleted_by ?? null
      const state = recordingStateFor(lesson, own, missing, deletedBy ? (people.get(deletedBy) ?? null) : null)
      const started = lesson.lesson_started_at ?? lesson.started_at
      items.push({
        lesson_id: lesson.id, title: lesson.title, scheduled_at: lesson.scheduled_at, timezone: lesson.timezone,
        course_id: lesson.course_id, course_name: lesson.courses?.name ?? null, tutor_id: lesson.tutor_id, tutor_name: people.get(lesson.tutor_id) ?? null,
        started_at: started, ended_at: lesson.ended_at,
        length_seconds: started && lesson.ended_at ? Math.max(0, Math.round((Date.parse(lesson.ended_at) - Date.parse(started)) / 1000)) : null,
        state,
        // Kept for the first version of this list.
        recording: state.kind === 'ready' ? { id: state.recording_id, version: state.version, duration_seconds: state.duration_seconds, delete_after: state.delete_after } : null,
        processing: state.kind === 'processing',
        not_recorded: state.kind === 'not_recorded_consent' ? notRecordedReason('consent_missing', state.missing_names)
          : state.kind === 'not_recorded_off' ? notRecordedReason('recording_off', []) : state.kind === 'not_recorded' ? 'Not recorded.' : null,
        people: attendance.people,
      })
    }
    return c.json({ data: { items, page, page_size: PAGE_SIZE, total: count ?? items.length, viewer: { can_delete: account.role === 'admin', can_filter_tutor: account.role === 'admin' } } })
  } catch (error) {
    return failed(c, error, 'load recordings')
  }
})

// GET /recordings/filters: the names for the Filter menu (REC-03): courses, students and, for admins, tutors.
recordingsRouter.get('/filters', staff, async (c) => {
  try {
    const account = accountOf(c)
    const own = account.role !== 'admin'
    let lessons = db.from('live_classes').select('id, course_id, tutor_id').eq('school_id', account.id).in('status', ['live', 'ending', 'completed', 'interrupted']).or(MODEL_LESSON_FILTER).limit(2000)
    if (own) lessons = lessons.eq('tutor_id', userOf(c).id)
    const { data: ran, error } = await lessons
    if (error) throw error
    const courseIds = [...new Set((ran || []).flatMap((row: { course_id: string | null }) => row.course_id ? [row.course_id] : []))] as string[]
    // One-off lessons have no course: their students are the people in them.
    const oneOffIds = (ran || []).flatMap((row: { id: string; course_id: string | null }) => row.course_id ? [] : [row.id]) as string[]
    const tutorIds = [...new Set((ran || []).map((row: { tutor_id: string }) => row.tutor_id))] as string[]
    const none = ['00000000-0000-0000-0000-000000000000']
    const [{ data: courses }, { data: enrolments }, { data: seats }] = await Promise.all([
      db.from('courses').select('id, name').eq('school_id', account.id).in('id', courseIds.length ? courseIds : none).order('name'),
      db.from('enrolments').select('student_id').eq('school_id', account.id).in('course_id', courseIds.length ? courseIds : none),
      oneOffIds.length
        ? db.from('lesson_students').select('student_id').eq('school_id', account.id).in('lesson_id', oneOffIds)
        : Promise.resolve({ data: [] }),
    ])
    const studentIds = [...new Set([...(enrolments || []), ...(seats || [])].map((row: { student_id: string }) => row.student_id))] as string[]
    const [{ data: students }, { data: tutors }] = await Promise.all([
      db.from('user_profiles').select('id, first_name, last_name').in('id', studentIds.length ? studentIds : none),
      account.role === 'admin' ? db.from('user_profiles').select('id, first_name, last_name').in('id', tutorIds.length ? tutorIds : none) : Promise.resolve({ data: [] }),
    ])
    const person = (row: { id: string; first_name: string | null; last_name: string | null }) => ({ id: row.id, name: `${row.first_name || ''} ${row.last_name || ''}`.trim() || 'Unnamed' })
    const byName = (a: { name: string }, b: { name: string }) => a.name.localeCompare(b.name)
    return c.json({ data: {
      courses: (courses || []).map((row: { id: string; name: string }) => ({ id: row.id, name: row.name })),
      students: (students || []).map(person).sort(byName),
      tutors: (tutors || []).map(person).sort(byName),
    } })
  } catch (error) {
    return failed(c, error, 'load the filters')
  }
})

// GET /recordings/lessons/:lessonId: attendance and the recording line for one lesson (REC-02, 05 LP-02 Session tab).
recordingsRouter.get('/lessons/:lessonId', staff, async (c) => {
  try {
    const lessonId = c.req.param('lessonId') as string
    const account = accountOf(c)
    if (!UUID_PATTERN.test(lessonId)) return c.json({ error: 'Lesson not found', code: 'LESSON_NOT_FOUND' }, 404)
    const lesson = await loadClassroomLesson(account.id, lessonId)
    if (!lesson || (account.role !== 'admin' && lesson.tutor_id !== userOf(c).id)) return c.json({ error: 'Lesson not found', code: 'LESSON_NOT_FOUND' }, 404)
    const [attendance, own, names] = await Promise.all([
      lessonAttendance(lesson),
      loadRecordingsIncludingDeleted([lesson.id]),
      firstNames(lesson.recording_missing_student_ids || []),
    ])
    const missing = (lesson.recording_missing_student_ids || []).map((id) => names.get(id) || 'A student')
    const deletedBy = own.find((row) => row.deleted_at)?.deleted_by ?? null
    const deletedName = deletedBy ? ((await firstNames([deletedBy])).get(deletedBy) ?? null) : null
    const state = recordingStateFor(lesson, own, missing, deletedName)
    return c.json({ data: {
      lesson_id: lesson.id,
      state,
      started_at: lesson.lesson_started_at ?? lesson.started_at,
      ended_at: lesson.ended_at,
      keep_days: await keepDays(account.id),
      missing_students: (lesson.recording_missing_student_ids || []).map((id, index) => ({ id: account.role === 'admin' ? id : null, name: missing[index] })),
      rows: attendance.rows,
      viewer: { can_delete: account.role === 'admin', can_consent_links: account.role === 'admin', can_change_recording_setting: account.role === 'admin' },
    } })
  } catch (error) {
    return failed(c, error, 'load attendance')
  }
})

// GET /recordings/mine/:lessonId: what a student sees on their own lesson page (REC-08). Never other students.
recordingsRouter.get('/mine/:lessonId', requireMembershipRole('learner'), async (c) => {
  try {
    const lessonId = c.req.param('lessonId') as string
    const account = accountOf(c)
    const none = c.json({ error: 'Lesson not found', code: 'LESSON_NOT_FOUND' }, 404)
    if (!UUID_PATTERN.test(lessonId)) return none
    const lesson = await loadClassroomLesson(account.id, lessonId)
    if (!lesson || !(await loadLessonStudentIds(lesson)).includes(userOf(c).id)) return none
    const [{ data: school }, { data: details }, rows] = await Promise.all([
      db.from('schools').select('students_can_watch_recordings').eq('id', account.id).maybeSingle(),
      db.from('student_details').select('can_watch_recordings').eq('school_id', account.id).eq('student_id', userOf(c).id).maybeSingle(),
      loadRecordings([lesson.id]),
    ])
    const allowed = school?.students_can_watch_recordings !== false && details?.can_watch_recordings !== false
    const ready = rows.find((row) => row.status === 'ready')
    const processing = rows.some((row) => row.status !== 'ready' && row.status !== 'failed')
    const ended = ['completed', 'interrupted'].includes(lesson.status)
    const mine = ended ? (await lessonAttendance(lesson)).rows.find((row) => row.role === 'student' && row.person_id === userOf(c).id) : null
    return c.json({ data: {
      recording: allowed && ready ? { id: ready.id, duration_seconds: ready.duration_seconds } : null,
      processing: allowed && !ready && processing,
      // Not recorded, not allowed and deleted all read the same to a student: no names and no reasons.
      attendance: mine ? { joined: mine.first_joined_at !== null, joined_at: mine.first_joined_at, seconds: mine.seconds_connected } : null,
      timezone: lesson.timezone,
    } })
  } catch (error) {
    return failed(c, error, 'load this lesson')
  }
})

async function reachRecording(c: any) {
  const id = c.req.param('id') as string
  if (!UUID_PATTERN.test(id)) return { response: c.json({ error: 'Recording not found', code: 'RECORDING_NOT_FOUND' }, 404) as Response }
  const recording = await loadRecording(id)
  const account = accountOf(c)
  const lesson = recording && recording.school_id === account.id ? await loadClassroomLesson(account.id, recording.live_class_id) : null
  if (!recording || !lesson || recording.deleted_at) return { response: c.json({ error: 'Recording not found', code: 'RECORDING_NOT_FOUND' }, 404) as Response }
  return { recording, lesson }
}

// GET /recordings/:id/play: a short-lived link (REC-03). Students only when the account and the student allow it.
recordingsRouter.get('/:id/play', async (c) => {
  try {
    const found = await reachRecording(c)
    if ('response' in found) return found.response
    const { recording, lesson } = found
    const account = accountOf(c)
    if (account.role === 'tutor' && lesson.tutor_id !== userOf(c).id) return c.json({ error: 'Recording not found', code: 'RECORDING_NOT_FOUND' }, 404)
    if (account.role === 'learner') {
      const onLesson = (await loadLessonStudentIds(lesson)).includes(userOf(c).id)
      if (!onLesson) return c.json({ error: 'Recording not found', code: 'RECORDING_NOT_FOUND' }, 404)
      const [{ data: school }, { data: details }] = await Promise.all([
        db.from('schools').select('students_can_watch_recordings').eq('id', account.id).maybeSingle(),
        db.from('student_details').select('can_watch_recordings').eq('school_id', account.id).eq('student_id', userOf(c).id).maybeSingle(),
      ])
      if (school?.students_can_watch_recordings === false || details?.can_watch_recordings === false) {
        return c.json({ error: "Your tutor hasn't shared this recording with you.", code: 'RECORDING_NOT_SHARED' }, 403)
      }
    }
    // REC-08 lets a student watch, not keep a copy: download is for staff only, a student's request plays inline.
    const play = await playbackFor(recording, account.id, account.role !== 'learner' && new URL(c.req.url).searchParams.get('download') === '1')
    if (!play) return c.json({ error: 'This recording is not available.', code: 'RECORDING_NOT_AVAILABLE' }, 404)
    return c.json({ data: { url: play.url, expires_at: play.expires_at, version: recording.version, duration_seconds: recording.duration_seconds } })
  } catch (error) {
    return failed(c, error, 'open this recording')
  }
})

// DELETE /recordings/:id: an admin (independent tutors are admins of their own account; agency tutors cannot, REC-06). The file is removed; the lesson stays.
recordingsRouter.delete('/:id', requireMembershipRole('admin'), async (c) => {
  try {
    const found = await reachRecording(c)
    if ('response' in found) return found.response
    const account = accountOf(c)
    if (account.role === 'tutor' && found.lesson.tutor_id !== userOf(c).id) return c.json({ error: 'Recording not found', code: 'RECORDING_NOT_FOUND' }, 404)
    await deleteRecording(found.recording, account.id, 'manual', userOf(c).id)
    return c.json({ data: { deleted: true } })
  } catch (error) {
    return failed(c, error, 'delete this recording')
  }
})
