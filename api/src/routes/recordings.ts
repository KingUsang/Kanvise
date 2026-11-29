import { Hono } from 'hono'
import { supabase } from '../lib/supabase'
import { accountContextMiddleware, jwtVerificationMiddleware, profileResolutionMiddleware, requireMembershipRole } from '../middleware/auth'
import { UUID_PATTERN } from '../lib/product-courses'
import { deleteRecording, loadRecording, loadRecordings, playbackFor } from '../lib/lesson-recordings'
import { lessonAttendance, loadClassroomLesson, loadLessonStudentIds, firstNames, CLASSROOM_LESSON_COLUMNS, type ClassroomLesson } from '../lib/lesson-classroom'
import { missingConsentLine } from '../lib/attendance-rules'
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

// GET /recordings?page=1: ended lessons newest first (REC-01), with the recording, the people line and why not recorded.
recordingsRouter.get('/', staff, async (c) => {
  try {
    const account = accountOf(c)
    const page = Math.max(1, Number(new URL(c.req.url).searchParams.get('page')) || 1)
    let query = db.from('live_classes').select(CLASSROOM_LESSON_COLUMNS, { count: 'exact' })
      .eq('school_id', account.id).in('status', ['completed', 'interrupted']).not('course_id', 'is', null)
      .order('scheduled_at', { ascending: false }).range((page - 1) * PAGE_SIZE, page * PAGE_SIZE - 1)
    if (account.role !== 'admin') query = query.eq('tutor_id', userOf(c).id)
    const { data, error, count } = await query
    if (error) throw error
    const lessons = (data || []) as ClassroomLesson[]
    const recordings = await loadRecordings(lessons.map((lesson) => lesson.id))
    const items = []
    for (const lesson of lessons) {
      const own = recordings.filter((row) => row.live_class_id === lesson.id)
      const ready = own.find((row) => row.status === 'ready') ?? null
      const names = await firstNames(lesson.recording_missing_student_ids || [])
      const missing = (lesson.recording_missing_student_ids || []).map((id) => names.get(id) || 'A student')
      const attendance = await lessonAttendance(lesson)
      items.push({
        lesson_id: lesson.id, title: lesson.title, scheduled_at: lesson.scheduled_at, timezone: lesson.timezone,
        recording: ready ? { id: ready.id, version: ready.version, duration_seconds: ready.duration_seconds, delete_after: ready.delete_after } : null,
        processing: !ready && own.some((row) => row.status !== 'failed'),
        not_recorded: ready || own.length ? null : notRecordedReason(lesson.recording_decision, missing),
        people: attendance.people,
      })
    }
    return c.json({ data: { items, page, page_size: PAGE_SIZE, total: count ?? items.length } })
  } catch (error) {
    return failed(c, error, 'load recordings')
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
    const play = await playbackFor(recording, account.id, new URL(c.req.url).searchParams.get('download') === '1')
    if (!play) return c.json({ error: 'This recording is not available.', code: 'RECORDING_NOT_AVAILABLE' }, 404)
    return c.json({ data: { url: play.url, expires_at: play.expires_at, version: recording.version, duration_seconds: recording.duration_seconds } })
  } catch (error) {
    return failed(c, error, 'open this recording')
  }
})

// DELETE /recordings/:id: the lesson's tutor or an admin (REC-04). The file is removed; the lesson stays.
recordingsRouter.delete('/:id', staff, async (c) => {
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
