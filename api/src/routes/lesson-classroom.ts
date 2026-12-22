import { Hono } from 'hono'
import { isModelLesson } from '../lib/one-off-lessons'
import { z } from 'zod'
import { supabase } from '../lib/supabase'
import { accountContextMiddleware, jwtVerificationMiddleware, profileResolutionMiddleware, requireMembershipRole } from '../middleware/auth'
import { UUID_PATTERN } from '../lib/product-courses'
import { claimConnection, ensureLessonLink, joinByOpenLink, lessonLinkState, lessonOpenLink, openLinkState, releaseConnection, replaceLessonLink, touchConnection, type LinkRole } from '../lib/lesson-links'
import { lessonShareMessage, whatsAppUrl, lessonWords } from '../lib/join-links'
import { clientAddress, createIpRateLimiter } from '../lib/ip-rate-limit'
import {
  adminModeFor,
  adminsInRoom,
  classroomFailure,
  decideRecording,
  CLASSROOM_LESSON_COLUMNS,
  currentRecordingAllowed,
  currentRecordingLine,
  firstNames,
  lessonAttendance,
  loadClassroomLesson,
  loadLessonStudentIds,
  loadWaitingStudents,
  staffState,
  studentState,
  type ClassroomLesson,
} from '../lib/lesson-classroom'
import { concernAdmins, sendConcern } from '../lib/lesson-concern'
import { notifyLessonRemind, notifyLessonStarted, notifyStudentWaiting } from '../notifications/triggers'
import { enqueueLessonException, type LessonMessageKind } from '../notifications/lesson-exceptions'
import { ensurePlugNmeetReady } from '../plugnmeet/classroom-lifecycle'
import { createTestRoom, getPlugNmeetClientConfig } from '../plugnmeet/provider'
import {
  handleLessonRestartForKaviSafe,
  handleLessonSummaryFinalizedForKaviSafe,
} from '../kavi/jobs/maintenance'
import type { AccountContext, TenantUser, TenantVariables } from '../types'
import { saveTourState } from '../lib/onboarding-tour'
import { analyticsIdForProfile, trackForProfile } from '../lib/analytics'
import { browserTimezoneField, saveBrowserTimezone } from '../lib/person-timezone'

/*
 * The classroom around a lesson (07, 08 SM-07, 17). Two routers:
 *   /lesson-classroom        staff (tutor of the lesson, any admin): state, links, start, end, restart, No summary needed,
 *                            attendance, the admin's Lead or Watch choice (CR-09)
 *   /public/lesson-links     the personal link a person opens (no sign-in): what to show, waiting, one device at a time,
 *                            and the room token once the lesson has started
 * A lesson the person may not reach answers 404 as if it did not exist. Commands are database functions that check who
 * may do what again, so this layer only maps them to answers.
 */

export const lessonClassroomRouter = new Hono<{ Variables: TenantVariables }>()
export const publicLessonLinksRouter = new Hono()

lessonClassroomRouter.use('*', jwtVerificationMiddleware, profileResolutionMiddleware, accountContextMiddleware)

const staff = requireMembershipRole('admin', 'tutor')
const db = supabase as any
const accountOf = (c: any) => c.get('account') as AccountContext
const userOf = (c: any) => c.get('user') as TenantUser
const notFound = (c: any) => c.json({ error: 'Lesson not found', code: 'LESSON_NOT_FOUND' }, 404)

function failed(c: any, error: unknown, what: string) {
  console.error(`[lesson-classroom] ${what} failed`, { message: error instanceof Error ? error.message : (error as any)?.message || 'unknown', code: (error as any)?.code })
  return c.json({ error: `We couldn't ${what}. Try again.`, code: 'CLASSROOM_UNAVAILABLE' }, 503)
}

const answer = (c: any, error: unknown, what: string) => classroomFailure(c, error) ?? failed(c, error, what)

async function reach(c: any): Promise<{ lesson: ClassroomLesson } | { error: Response }> {
  const id = c.req.param('id') as string
  if (!UUID_PATTERN.test(id)) return { error: notFound(c) as Response }
  const account = accountOf(c)
  const lesson = await loadClassroomLesson(account.id, id)
  if (!lesson || (account.role !== 'admin' && lesson.tutor_id !== userOf(c).id)) return { error: notFound(c) as Response }
  return { lesson }
}

const adminMode = adminModeFor

const watching = (c: any) => c.json({ error: 'You are watching this lesson. Choose Lead to start or end it.', code: 'WATCH_ONLY' }, 403)
const tutorMessageSchema = z.object({ kind: z.enum(['running_late', 'starting_now', 'cant_make_it']) }).strict()
const studentMessageSchema = z.object({ kind: z.enum(['running_late', 'cant_make_it', 'need_another_time']) }).strict()

/**
 * The recording decision for a lesson whose room may already exist. The room's recording switch is fixed when it is
 * created, so once a room exists the stored decision is what the room does and is left alone (the page and the students
 * keep seeing the truth). If consent has been withdrawn since, the room could still record: it is closed and the lesson
 * goes back to "not opened" so the next entry opens it with recording off, and the caller answers RECORDING_CHANGED.
 */
async function settleRecording(lesson: ClassroomLesson) {
  if (!lesson.provider_room_id) return { reopen: false as const, recording: await decideRecording(lesson.school_id, lesson.id) }
  const roomMayRecord = lesson.recording_decision !== 'consent_missing' && lesson.recording_decision !== 'recording_off'
  if (roomMayRecord && isModelLesson(lesson) && !(await currentRecordingAllowed(lesson.school_id, lesson.id))) {
    const { plugNmeet } = await import('../plugnmeet/client')
    await plugNmeet.endRoom(lesson.provider_room_id)
    const { data: reset, error } = await db.from('live_classes').update({
      status: 'scheduled', provider_room_id: null, provider_generation: Number(lesson.provider_generation || 1) + 1, room_ready_at: null,
      provider_room_status: 'unknown', start_requested_at: null, updated_at: new Date().toISOString(),
    }).eq('id', lesson.id).eq('school_id', lesson.school_id).in('status', ['starting', 'ready', 'live']).select('id').maybeSingle()
    if (error) throw error
    if (!reset) throw new Error('RECORDING_RESET_LOST')
    await decideRecording(lesson.school_id, lesson.id)
    return { reopen: true as const }
  }
  return { reopen: false as const, recording: { ...(await currentRecordingLine(lesson)), recordingAllowed: lesson.recording_decision === 'recorded' } }
}

const recordingChanged = (c: any) => c.json({ error: "A student's recording consent changed, so the classroom was closed. Open it again to continue; this lesson will not be recorded.", code: 'RECORDING_CHANGED' }, 409)

// GET /lesson-classroom/:id/state: pre-entry (CR-01), including the recording line and who is waiting.
lessonClassroomRouter.get('/:id/state', staff, async (c) => {
  try {
    const found = await reach(c)
    if ('error' in found) return found.error
    const { lesson } = found
    // Entry decides the recording for this lesson (consent rule), so the line is current when the tutor sees it.
    // Once a room exists the stored decision describes it and is not rewritten (see settleRecording).
    if (!lesson.lesson_started_at && ['scheduled', 'ready'].includes(lesson.status) && !lesson.provider_room_id) {
      const decided = await decideRecording(lesson.school_id, lesson.id)
      lesson.recording_decision = decided.decision
    }
    const fresh = (await loadClassroomLesson(lesson.school_id, lesson.id)) as ClassroomLesson
    const mode = accountOf(c).role === 'admin' && lesson.tutor_id !== userOf(c).id ? await adminMode(lesson.id, userOf(c).id) : null
    return c.json({ data: { ...(await staffState(fresh)), admin_mode: mode, lesson_started_at: fresh.lesson_started_at, lesson_ended_at: fresh.ended_at, viewer: lesson.tutor_id === userOf(c).id ? 'tutor' : 'admin', concern_to_admins: (await concernAdmins(lesson.school_id, [userOf(c).id])).length > 0 } })
  } catch (error) {
    return failed(c, error, 'load the classroom')
  }
})

// GET /lesson-classroom/:id/student-state: what a signed-in student sees before and after the room (CR-02, CR-08).
lessonClassroomRouter.get('/:id/student-state', requireMembershipRole('learner'), async (c) => {
  try {
    const id = c.req.param('id') as string
    if (!UUID_PATTERN.test(id)) return notFound(c)
    const account = accountOf(c)
    const lesson = await loadClassroomLesson(account.id, id)
    if (!lesson || !(await loadLessonStudentIds(lesson)).includes(userOf(c).id)) return notFound(c)
    const names = await firstNames([userOf(c).id, lesson.tutor_id])
    return c.json({ data: {
      first_name: names.get(userOf(c).id) ?? null, tutor_first_name: names.get(lesson.tutor_id) ?? null, title: lesson.title, scheduled_at: lesson.scheduled_at,
      timezone: lesson.timezone, recording: lesson.recording_decision === 'recorded', concern_to_admins: (await concernAdmins(lesson.school_id, [lesson.tutor_id])).length > 0,
      role: 'student', admins: await adminsInRoom(lesson.id), ...(await studentState(lesson)),
    } })
  } catch (error) {
    return failed(c, error, 'load the lesson')
  }
})

// GET /lesson-classroom/:id/links: each student's link, with Copy, WhatsApp and Email (05 LP-05, 07 CR-03).
lessonClassroomRouter.get('/:id/links', staff, async (c) => {
  try {
    const found = await reach(c)
    if ('error' in found) return found.error
    const { lesson } = found
    const studentIds = await loadLessonStudentIds(lesson)
    const { data: people, error } = await db.from('user_profiles').select('id, first_name, last_name, email, phone').in('id', studentIds.length ? studentIds : ['00000000-0000-0000-0000-000000000000'])
    if (error) throw error
    const words = lessonWords(lesson.scheduled_at, lesson.timezone || 'UTC')
    const items: Array<{ student_id: string; name: string; url: string; message: string; whatsapp_url: string | null; email_url: string | null }> = []
    for (const person of (people || []) as Array<{ id: string; first_name: string | null; last_name: string | null; email: string | null; phone: string | null }>) {
      const link = await ensureLessonLink({ schoolId: lesson.school_id, actorId: userOf(c).id, lessonId: lesson.id, personId: person.id, role: 'student' })
      const firstName = person.first_name || 'there'
      const message = lessonShareMessage({ firstName, weekday: words.weekday, time: words.time, link: link.url })
      items.push({
        student_id: person.id, name: `${person.first_name || ''} ${person.last_name || ''}`.trim(), url: link.url, message,
        whatsapp_url: whatsAppUrl({ phone: person.phone, firstName, weekday: words.weekday, time: words.time, link: link.url }),
        email_url: person.email
          ? `mailto:${person.email}?subject=${encodeURIComponent(`Your lesson on ${words.weekday} at ${words.time}`)}&body=${encodeURIComponent(`Hi ${firstName}, here's your link for ${words.weekday}'s lesson at ${words.time}: ${link.url}`)}`
          : null,
      })
    }
    // A link opened on a second device shows the tutor a notice until they press Get a new link (05 LP-05, 07 CR-05).
    const { data: opened, error: openedError } = await db.from('lesson_join_links').select('person_id, other_device_opened_at, shared_at').eq('lesson_id', lesson.id).eq('role', 'student').is('revoked_at', null)
    if (openedError) throw openedError
    const rows = (opened || []) as Array<{ person_id: string; other_device_opened_at: string | null; shared_at: string | null }>
    const elsewhere = new Map(rows.map((row) => [row.person_id, row.other_device_opened_at]))
    const shared = new Map(rows.map((row) => [row.person_id, row.shared_at]))
    return c.json({ data: { items: items.map((item) => ({ ...item, other_device_opened_at: elsewhere.get(item.student_id) ?? null, shared_at: shared.get(item.student_id) ?? null })) } })
  } catch (error) {
    return answer(c, error, 'load the links')
  }
})

// POST /lesson-classroom/:id/links/:studentId/new: Get a new link. The old one stops working at once.
lessonClassroomRouter.post('/:id/links/:studentId/new', staff, async (c) => {
  const studentId = c.req.param('studentId') as string
  if (!UUID_PATTERN.test(studentId)) return notFound(c)
  try {
    const found = await reach(c)
    if ('error' in found) return found.error
    const link = await replaceLessonLink({ schoolId: found.lesson.school_id, actorId: userOf(c).id, lessonId: found.lesson.id, personId: studentId, role: 'student' })
    return c.json({ data: { student_id: studentId, url: link.url } })
  } catch (error) {
    return answer(c, error, 'make a new link')
  }
})

// POST /lesson-classroom/:id/links/:studentId/shared: Copy, WhatsApp or Email was pressed on this link (03 DB-05 Links to send).
lessonClassroomRouter.post('/:id/links/:studentId/shared', staff, async (c) => {
  const studentId = c.req.param('studentId') as string
  if (!UUID_PATTERN.test(studentId)) return notFound(c)
  try {
    const found = await reach(c)
    if ('error' in found) return found.error
    const { error } = await db.from('lesson_join_links').update({ shared_at: new Date().toISOString() })
      .eq('school_id', found.lesson.school_id).eq('lesson_id', found.lesson.id).eq('person_id', studentId).eq('role', 'student').is('revoked_at', null)
    if (error) throw error
    return c.json({ data: { student_id: studentId, shared: true } })
  } catch (error) {
    return answer(c, error, 'save that')
  }
})

// GET /lesson-classroom/:id/open-link: the one link of a free one-off lesson with nobody on it, made the first time.
// `url` is null for every other lesson. POST makes a new one and stops the old.
async function openLinkFor(c: any, replace: boolean) {
  try {
    const found = await reach(c)
    if ('error' in found) return found.error
    return c.json({ data: await lessonOpenLink({ schoolId: found.lesson.school_id, actorId: userOf(c).id, lessonId: found.lesson.id, replace }) })
  } catch (error) {
    return answer(c, error, 'load the lesson link')
  }
}
lessonClassroomRouter.get('/:id/open-link', staff, (c) => openLinkFor(c, false))
lessonClassroomRouter.post('/:id/open-link', staff, (c) => openLinkFor(c, true))

// CR-10, the Check your classroom step: a private room for the person alone. Nothing is written about a lesson:
// no lesson row, no attendance, no recording, no notification. The only thing kept is the date the account owner
// first opened it, which ticks the setup row (02 SET-01).
lessonClassroomRouter.post('/test-room', staff, async (c) => {
  const user = userOf(c)
  const account = accountOf(c)
  try {
    const worker = await ensurePlugNmeetReady()
    if (worker.state !== 'ready') return c.json({ error: worker.message || 'The classroom is taking a little longer to open. Try again in a moment.', code: 'PLUGNMEET_UNAVAILABLE' }, 503)
    const roomId = `check-${user.id}-${Date.now().toString(36)}`
    await createTestRoom({ roomId, schoolId: account.id })
    const names = await firstNames([user.id])
    const config = await getPlugNmeetClientConfig({ roomId, userId: user.id, name: names.get(user.id) || 'Tutor', isHost: true, isModerator: true, schoolId: account.id })
    // Best effort: a failure here must not stop the person using the room.
    // The room is available to staff, but the setup checkpoint belongs to the
    // account owner. An invited/secondary admin must not mutate the owner's
    // onboarding state merely by opening their own device-check room.
    // The tour's "Check your classroom" is per person (23), so everyone's visit is kept.
    const tourError = await saveTourState(account, user.id, { classroom_checked_at: new Date().toISOString() })
    if (tourError) console.error('[lesson-classroom] tour tick failed', { code: (tourError as any).code })
    if (account.role === 'admin' && await isAccountOwner(account.id, user.id)) {
      const { error } = await db.from('account_onboarding_answers').update({ classroom_checked_at: new Date().toISOString() }).eq('school_id', account.id).is('classroom_checked_at', null)
      if (error) console.error('[lesson-classroom] test room tick failed', { code: error.code })
    }
    return c.json({ data: { ...config, class_title: 'Classroom check' } })
  } catch (error) {
    return failed(c, error, 'open the test classroom')
  }
})

async function isAccountOwner(schoolId: string, personId: string) {
  const { data, error } = await db.from('account_memberships')
    .select('person_id')
    .eq('school_id', schoolId)
    .eq('role', 'admin')
    .eq('status', 'active')
    .order('joined_at', { ascending: true })
    .order('person_id', { ascending: true })
    .limit(1)
    .maybeSingle()
  return !error && data?.person_id === personId
}

// GET /lesson-classroom/live: the lessons running now with who has joined each (03 DB-09). Admins only.
lessonClassroomRouter.get('/live', requireMembershipRole('admin'), async (c) => {
  try {
    const account = accountOf(c)
    const { data, error } = await db.from('live_classes').select(`${CLASSROOM_LESSON_COLUMNS}, courses!live_classes_course_id_fkey(name)`)
      .eq('school_id', account.id).in('status', ['live', 'ending']).order('lesson_started_at', { ascending: true, nullsFirst: false }).limit(50)
    if (error) throw error
    const lessons = (data || []) as Array<ClassroomLesson & { courses: { name: string } | null }>
    const tutorNames = await firstNames([...new Set(lessons.map((lesson) => lesson.tutor_id))])
    const items = []
    for (const lesson of lessons) {
      const attendance = await lessonAttendance(lesson)
      items.push({
        lesson_id: lesson.id, title: lesson.title, course_id: lesson.course_id, course_name: lesson.courses?.name ?? null,
        tutor_name: tutorNames.get(lesson.tutor_id) ?? null, scheduled_at: lesson.scheduled_at, timezone: lesson.timezone,
        started_at: lesson.lesson_started_at ?? lesson.started_at,
        people: attendance.rows.filter((row) => row.role !== 'admin_watch' && row.role !== 'admin_lead').map((row) => ({
          name: row.name, role: row.role, deleted: row.deleted, joined: row.first_joined_at !== null,
        })),
      })
    }
    return c.json({ data: { items, updated_at: new Date().toISOString() } })
  } catch (error) {
    return failed(c, error, 'load live lessons')
  }
})

const adminModeSchema = z.object({ mode: z.enum(['lead', 'watch']) }).strict()

// POST /lesson-classroom/:id/admin-mode: an admin who does not teach the lesson chooses Lead or Watch (07 CR-09).
lessonClassroomRouter.post('/:id/admin-mode', requireMembershipRole('admin'), async (c) => {
  const parsed = adminModeSchema.safeParse(await c.req.json().catch(() => null))
  if (!parsed.success) return c.json({ error: 'Choose Lead or Watch.', code: 'VALIDATION_ERROR', details: { field: 'mode' } }, 400)
  try {
    const found = await reach(c)
    if ('error' in found) return found.error
    const { lesson } = found
    if (lesson.tutor_id === userOf(c).id) return c.json({ error: 'You teach this lesson.', code: 'NOT_ALLOWED' }, 403)
    const role: LinkRole = parsed.data.mode === 'watch' ? 'admin_watch' : 'admin_lead'
    const other = role === 'admin_watch' ? 'admin_lead' : 'admin_watch'
    const { error: revokeError } = await db.from('lesson_join_links').update({ revoked_at: new Date().toISOString() }).eq('lesson_id', lesson.id).eq('person_id', userOf(c).id).eq('role', other).is('revoked_at', null)
    if (revokeError) throw revokeError
    await ensureLessonLink({ schoolId: lesson.school_id, actorId: userOf(c).id, lessonId: lesson.id, personId: userOf(c).id, role })
    return c.json({ data: { mode: parsed.data.mode } })
  } catch (error) {
    return answer(c, error, 'save your choice')
  }
})

// GET /lesson-classroom/:id/last-lesson: the previous lesson's summary on this course (07 CR-03 Last lesson).
// Reads the completed summary's What went well and What to work on (08). Lesson notes are never part of it.
lessonClassroomRouter.get('/:id/last-lesson', staff, async (c) => {
  try {
    const found = await reach(c)
    if ('error' in found) return found.error
    const { lesson } = found
    if (!lesson.course_id) return c.json({ data: { lesson: null, summary: null } })
    const { data: earlier, error } = await db.from('live_classes').select('id, title, scheduled_at, timezone').eq('school_id', lesson.school_id).eq('course_id', lesson.course_id)
      .eq('status', 'completed').lt('scheduled_at', lesson.scheduled_at).order('scheduled_at', { ascending: false }).limit(5)
    if (error) throw error
    const rows = (earlier || []) as Array<{ id: string; title: string; scheduled_at: string; timezone: string | null }>
    if (rows.length === 0) return c.json({ data: { lesson: null, summary: null } })
    const { data: summaries, error: summaryError } = await db.from('lesson_summaries').select('lesson_id, went_well, work_on').in('lesson_id', rows.map((row) => row.id)).eq('status', 'complete')
    if (summaryError) throw summaryError
    const text = new Map<string, string>()
    for (const row of (summaries || []) as Array<{ lesson_id: string; went_well: string; work_on: string }>) {
      const parts = [row.went_well.trim() ? `What went well: ${row.went_well.trim()}` : '', row.work_on.trim() ? `What to work on: ${row.work_on.trim()}` : ''].filter(Boolean)
      if (parts.length) text.set(row.lesson_id, parts.join('\n\n'))
    }
    const withSummary = rows.find((row) => text.has(row.id)) ?? rows[0]
    return c.json({ data: { lesson: withSummary, summary: text.has(withSummary.id) ? { text: text.get(withSummary.id) } : null } })
  } catch (error) {
    return failed(c, error, 'load the last lesson')
  }
})

const ticksSchema = z.object({ objective_ids: z.array(z.string().regex(UUID_PATTERN)).max(100) }).strict()

// GET /lesson-classroom/:id/objective-ticks and PUT: the objectives ticked in the classroom (CR-03), kept so the
// summary starts from them (08 SM-01 "Ticked in the lesson"). The tutor's browser also keeps its own copy.
lessonClassroomRouter.get('/:id/objective-ticks', staff, async (c) => {
  try {
    const found = await reach(c)
    if ('error' in found) return found.error
    const { data, error } = await db.from('lesson_objective_ticks').select('objective_id').eq('school_id', found.lesson.school_id).eq('lesson_id', found.lesson.id)
    if (error) throw error
    return c.json({ data: { objective_ids: (data || []).map((row: { objective_id: string }) => row.objective_id) } })
  } catch (error) {
    return failed(c, error, 'load the ticked objectives')
  }
})

lessonClassroomRouter.put('/:id/objective-ticks', staff, async (c) => {
  const parsed = ticksSchema.safeParse(await c.req.json().catch(() => null))
  if (!parsed.success) return c.json({ error: 'Check the objectives and try again.', code: 'VALIDATION_ERROR', details: { field: 'objective_ids' } }, 400)
  try {
    const found = await reach(c)
    if ('error' in found) return found.error
    const { lesson } = found
    if (accountOf(c).role === 'admin' && lesson.tutor_id !== userOf(c).id && await adminMode(lesson.id, userOf(c).id) === 'watch') return watching(c)
    const { data, error } = await db.rpc('save_objective_ticks', { p_school_id: lesson.school_id, p_actor_id: userOf(c).id, p_lesson_id: lesson.id, p_objective_ids: parsed.data.objective_ids })
    if (error) return answer(c, error, 'save the ticked objectives')
    return c.json({ data: { count: data } })
  } catch (error) {
    return answer(c, error, 'save the ticked objectives')
  }
})

const concernSchema = z.object({ what_happened: z.string().trim().min(1).max(2000), send_to: z.enum(['admins', 'support']) }).strict()
const recentConcerns = new Map<string, number>()
const CONCERN_GAP_MS = 20_000

export const resetConcernLimitForTests = () => recentConcerns.clear()

function concernRateLimited(key: string) {
  const now = Date.now()
  if ((recentConcerns.get(key) ?? 0) > now - CONCERN_GAP_MS) return true
  recentConcerns.set(key, now)
  if (recentConcerns.size > 500) for (const [name, at] of recentConcerns) if (at < now - CONCERN_GAP_MS) recentConcerns.delete(name)
  return false
}

// POST /lesson-classroom/:id/concern: Report a concern (CR-13) by a tutor, an admin or a student on the lesson.
lessonClassroomRouter.post('/:id/concern', requireMembershipRole('admin', 'tutor', 'learner'), async (c) => {
  const parsed = concernSchema.safeParse(await c.req.json().catch(() => null))
  if (!parsed.success) return c.json({ error: 'Tell us what happened, in 2,000 characters or fewer.', code: 'VALIDATION_ERROR', details: { field: 'what_happened' } }, 400)
  try {
    const id = c.req.param('id') as string
    if (!UUID_PATTERN.test(id)) return notFound(c)
    const account = accountOf(c)
    const lesson = await loadClassroomLesson(account.id, id)
    if (!lesson) return notFound(c)
    const student = account.role === 'learner'
    if (student ? !(await loadLessonStudentIds(lesson)).includes(userOf(c).id) : account.role !== 'admin' && lesson.tutor_id !== userOf(c).id) return notFound(c)
    if (concernRateLimited(`${userOf(c).id}:${id}`)) return c.json({ error: 'Please wait a moment before sending another.', code: 'RATE_LIMITED' }, 429)
    const sent = await sendConcern({ lesson, reporter: { id: userOf(c).id, role: student ? 'student' : account.role === 'admin' ? 'admin' : 'tutor' }, text: parsed.data.what_happened, sendTo: parsed.data.send_to, reportId: `${id}:${userOf(c).id}:${Date.now()}` })
    return c.json({ data: sent }, 201)
  } catch (error) {
    return failed(c, error, 'send your concern')
  }
})

// POST /lesson-classroom/:id/start: Start lesson (CR-01). Students who are not in yet get NTF-209 once.
lessonClassroomRouter.post('/:id/start', staff, async (c) => {
  try {
    const found = await reach(c)
    if ('error' in found) return found.error
    const { lesson } = found
    if (accountOf(c).role === 'admin' && lesson.tutor_id !== userOf(c).id && await adminMode(lesson.id, userOf(c).id) === 'watch') return watching(c)
    // A lesson that has already started is never reset by a repeated Start: the room and its stored decision stay as they are.
    const settled = lesson.lesson_started_at
      ? { reopen: false as const, recording: { ...(await currentRecordingLine(lesson)), recordingAllowed: lesson.recording_decision === 'recorded' } }
      : await settleRecording(lesson)
    if (settled.reopen) return recordingChanged(c)
    const { recording } = settled
    const { data, error } = await db.rpc('start_lesson', { p_school_id: lesson.school_id, p_actor_id: userOf(c).id, p_lesson_id: lesson.id })
    if (error) return answer(c, error, 'start the lesson')
    if (data.first_start) {
      // Best effort: a failed alert never undoes the start.
      void alertStudentsStarted(lesson).catch((alertError) => console.error('[lesson-classroom] started alert failed', alertError))
    }
    return c.json({ data: { started_at: data.started_at, first_start: data.first_start, recording } })
  } catch (error) {
    return answer(c, error, 'start the lesson')
  }
})

/** NTF-209: the students who are not in the room and not on the waiting screen, once per student per lesson. */
async function alertStudentsStarted(lesson: ClassroomLesson) {
  const [studentIds, waiting, present] = await Promise.all([
    loadLessonStudentIds(lesson),
    loadWaitingStudents(lesson.id),
    db.from('lesson_presence').select('person_id').eq('lesson_id', lesson.id).eq('role', 'student').is('left_at', null),
  ])
  const skip = new Set([...waiting.map((row) => row.student_id), ...((present.data || []) as Array<{ person_id: string }>).map((row) => row.person_id)])
  const recipients = studentIds.filter((id) => !skip.has(id))
  if (recipients.length === 0) return
  const names = await firstNames([lesson.tutor_id])
  // Each student's own link opens the room without an account. A link that can't be made leaves that student the classroom address.
  const joinLinks: Record<string, string> = {}
  for (const studentId of recipients) {
    try {
      joinLinks[studentId] = (await ensureLessonLink({ schoolId: lesson.school_id, actorId: lesson.tutor_id, lessonId: lesson.id, personId: studentId, role: 'student' })).url
    } catch (error) {
      console.error('[lesson-classroom] join link failed', { lessonId: lesson.id, message: error instanceof Error ? error.message : 'unknown' })
    }
  }
  await notifyLessonStarted({
    id: lesson.id, schoolId: lesson.school_id, studentIds: recipients, tutorFirstName: names.get(lesson.tutor_id) || 'Your tutor',
    lessonTitle: lesson.title, startsAt: lesson.scheduled_at, joinLinks,
  })
}

// POST /lesson-classroom/:id/remind/:studentId: Remind a student who is not here yet (NTF-210).
lessonClassroomRouter.post('/:id/remind/:studentId', staff, async (c) => {
  const studentId = c.req.param('studentId') as string
  if (!UUID_PATTERN.test(studentId)) return notFound(c)
  try {
    const found = await reach(c)
    if ('error' in found) return found.error
    const { lesson } = found
    if (accountOf(c).role === 'admin' && lesson.tutor_id !== userOf(c).id && await adminMode(lesson.id, userOf(c).id) === 'watch') return watching(c)
    if (!lesson.lesson_started_at || !['live', 'ready', 'starting'].includes(lesson.status)) return c.json({ error: 'Start the lesson first.', code: 'LESSON_NOT_RUNNING' }, 409)
    if (!(await loadLessonStudentIds(lesson)).includes(studentId)) return c.json({ error: 'That person is not on this lesson.', code: 'LINK_PERSON_NOT_ON_LESSON' }, 400)
    const { data: here, error } = await db.from('lesson_presence').select('person_id').eq('lesson_id', lesson.id).eq('person_id', studentId).eq('role', 'student').is('left_at', null).limit(1)
    if (error) throw error
    if ((here || []).length > 0) return c.json({ error: 'They are already in the lesson.', code: 'ALREADY_HERE' }, 409)
    const names = await firstNames([lesson.tutor_id])
    await notifyLessonRemind({ id: lesson.id, schoolId: lesson.school_id, studentId, tutorFirstName: names.get(lesson.tutor_id) || 'Your tutor' })
    return c.json({ data: { reminded_at: new Date().toISOString() } })
  } catch (error) {
    return failed(c, error, 'send the reminder')
  }
})

// POST /lesson-classroom/:id/message/:studentId: the Tutor's NTF-215 chip.
lessonClassroomRouter.post('/:id/message/:studentId', staff, async (c) => {
  const studentId = c.req.param('studentId') as string
  const parsed = tutorMessageSchema.safeParse(await c.req.json().catch(() => null))
  if (!UUID_PATTERN.test(studentId) || !parsed.success) return notFound(c)
  try {
    const found = await reach(c)
    if ('error' in found) return found.error
    const { lesson } = found
    if (accountOf(c).role !== 'tutor' || lesson.tutor_id !== userOf(c).id) return notFound(c)
    if (lesson.status === 'cancelled' || !(await loadLessonStudentIds(lesson)).includes(studentId)) return notFound(c)
    await enqueueLessonException({ kind: 'tutor_message', schoolId: lesson.school_id, lessonId: lesson.id, studentId, messageKind: parsed.data.kind as LessonMessageKind })
    return c.json({ data: { queued: true } }, 202)
  } catch (error) {
    return failed(c, error, 'send the lesson message')
  }
})

// POST /lesson-classroom/:id/end: End lesson. The room closing completes it (webhook or reconciler).
lessonClassroomRouter.post('/:id/end', staff, async (c) => {
  try {
    const found = await reach(c)
    if ('error' in found) return found.error
    const { lesson } = found
    if (accountOf(c).role === 'admin' && lesson.tutor_id !== userOf(c).id && await adminMode(lesson.id, userOf(c).id) === 'watch') return watching(c)
    const { error } = await db.rpc('end_lesson', { p_school_id: lesson.school_id, p_actor_id: userOf(c).id, p_lesson_id: lesson.id, p_automatic: false })
    if (error) return answer(c, error, 'end the lesson')
    try {
      const { plugNmeet } = await import('../plugnmeet/client')
      const fresh = await loadClassroomLesson(lesson.school_id, lesson.id)
      const { data: room } = await db.from('live_classes').select('provider_room_id').eq('id', lesson.id).maybeSingle()
      await plugNmeet.endRoom(room?.provider_room_id || fresh?.id || lesson.id)
    } catch (roomError) {
      // The reconciler keeps asking the provider to close the room until it does.
      console.warn('[lesson-classroom] room end will be retried:', roomError)
    }
    return c.json({ data: { ending: true } }, 202)
  } catch (error) {
    return answer(c, error, 'end the lesson')
  }
})

// POST /lesson-classroom/:id/restart: after an automatic end, for 60 minutes (CR-06). The tutor then enters as usual.
lessonClassroomRouter.post('/:id/restart', staff, async (c) => {
  try {
    const found = await reach(c)
    if ('error' in found) return found.error
    const { lesson } = found
    if (accountOf(c).role === 'admin' && lesson.tutor_id !== userOf(c).id && await adminMode(lesson.id, userOf(c).id) === 'watch') return watching(c)
    const { data, error } = await db.rpc('restart_lesson', { p_school_id: lesson.school_id, p_actor_id: userOf(c).id, p_lesson_id: lesson.id })
    if (error) return answer(c, error, 'restart the lesson')
    await handleLessonRestartForKaviSafe({ schoolId: lesson.school_id, lessonId: lesson.id })
    const recording = await decideRecording(lesson.school_id, lesson.id)
    return c.json({ data: { ...data, recording } })
  } catch (error) {
    return answer(c, error, 'restart the lesson')
  }
})

const noSummarySchema = z.object({
  reason: z.enum(['trial', 'cut_short', 'covered', 'other']).nullable().optional(),
  note: z.string().trim().max(200).nullable().optional(),
}).strict()

// POST /lesson-classroom/:id/no-summary-needed: SM-07. The lesson counts as Complete with no summary.
lessonClassroomRouter.post('/:id/no-summary-needed', staff, async (c) => {
  const parsed = noSummarySchema.safeParse(await c.req.json().catch(() => ({})))
  if (!parsed.success) return c.json({ error: 'Choose a reason from the list.', code: 'INVALID_REASON', details: { field: 'reason' } }, 400)
  try {
    const found = await reach(c)
    if ('error' in found) return found.error
    const { data, error } = await db.rpc('close_lesson_without_summary', {
      p_school_id: found.lesson.school_id, p_actor_id: userOf(c).id, p_lesson_id: found.lesson.id,
      p_reason: parsed.data.reason ?? null, p_note: parsed.data.note ?? null,
    })
    if (error) return answer(c, error, 'close this lesson')
    await handleLessonSummaryFinalizedForKaviSafe({
      schoolId: found.lesson.school_id,
      lessonId: found.lesson.id,
    })
    return c.json({ data })
  } catch (error) {
    return answer(c, error, 'close this lesson')
  }
})

// POST /lesson-classroom/:id/no-summary-needed/undo: Undo on "Lesson closed." for 5 minutes (SM-07).
lessonClassroomRouter.post('/:id/no-summary-needed/undo', staff, async (c) => {
  try {
    const found = await reach(c)
    if ('error' in found) return found.error
    const { data, error } = await db.rpc('undo_close_lesson_without_summary', { p_school_id: found.lesson.school_id, p_actor_id: userOf(c).id, p_lesson_id: found.lesson.id })
    if (error) return answer(c, error, 'undo that')
    return c.json({ data })
  } catch (error) {
    return answer(c, error, 'undo that')
  }
})

// GET /lesson-classroom/:id/attendance (17).
lessonClassroomRouter.get('/:id/attendance', staff, async (c) => {
  try {
    const found = await reach(c)
    if ('error' in found) return found.error
    return c.json({ data: await lessonAttendance(found.lesson) })
  } catch (error) {
    return failed(c, error, 'load attendance')
  }
})

// ---------------------------------------------------------------------------
// The personal link a person opens (no sign-in)
// ---------------------------------------------------------------------------

const LINK_MESSAGES: Record<string, string> = {
  unknown: "This link doesn't work. Ask your tutor for a new one.",
  replaced: 'This link was replaced. Ask your tutor for the new one.',
  cancelled: 'This lesson was cancelled.',
  removed: "You're not on this lesson. Ask your tutor if this looks wrong.",
  expired: 'This link has expired. Ask your tutor for a new one.',
  paid: 'This lesson is paid for. Ask your tutor for your own link.',
  not_open: "This link doesn't work. Ask your tutor for a new one.",
  full: 'This lesson is full. Ask your tutor.',
  consent_needed: 'This lesson is recorded. Tick the box to agree before you join.',
}

function linkProblem(c: any, reason: string) {
  return c.json({ error: LINK_MESSAGES[reason] ?? LINK_MESSAGES.unknown, code: `LINK_${reason.toUpperCase()}` }, reason === 'unknown' ? 404 : 410) as Response
}

async function openLink(c: any) {
  const token = c.req.param('token') as string
  const state = await lessonLinkState(token)
  if (!state.valid || !state.lesson_id || !state.school_id || !state.person_id || !state.link_id) {
    const reason = state.reason || 'unknown'
    return { response: linkProblem(c, reason) }
  }
  const lesson = await loadClassroomLesson(state.school_id, state.lesson_id)
  if (!lesson) return { response: c.json({ error: LINK_MESSAGES.unknown, code: 'LINK_UNKNOWN' }, 404) as Response }
  return { state, lesson }
}

const nameSchema = z.object({ name: z.string().trim().min(1).max(120), consent: z.boolean().optional() }).strict()
const joinLimiter = createIpRateLimiter({ limit: 40, windowMs: 10 * 60_000 })

// POST /public/lesson-links/:token/join: a name typed on a lesson's shared link. Answers with the person's own link.
publicLessonLinksRouter.post('/:token/join', async (c) => {
  const parsed = nameSchema.safeParse(await c.req.json().catch(() => null))
  if (!parsed.success) return c.json({ error: 'Type your name to join.', code: 'VALIDATION_ERROR' }, 400)
  if (joinLimiter.hit(clientAddress(c)) !== null) return c.json({ error: 'Too many tries. Wait a few minutes.', code: 'RATE_LIMITED' }, 429)
  try {
    const [firstName, ...rest] = parsed.data.name.split(/\s+/)
    const joined = await joinByOpenLink(c.req.param('token') as string, firstName, rest.join(' '), parsed.data.consent === true)
    if (!joined.ok) return linkProblem(c, joined.reason)
    return c.json({ data: { token: joined.token } }, 201)
  } catch (error) {
    return failed(c, error, 'join the lesson')
  }
})

/** A shared link has no person yet: the page asks for a name. Null when the token is not a shared link either. */
async function nameNeeded(c: any) {
  const token = c.req.param('token') as string
  if ((await lessonLinkState(token)).reason !== 'unknown') return null
  const state = await openLinkState(token)
  if (state.reason === 'unknown') return null
  if (!state.valid || !state.lesson_id || !state.school_id) return linkProblem(c, state.reason || 'unknown')
  const lesson = await loadClassroomLesson(state.school_id, state.lesson_id)
  if (!lesson) return linkProblem(c, 'unknown')
  const names = await firstNames([lesson.tutor_id])
  return c.json({ data: { state: 'name_needed', role: 'student', recording: Boolean(state.record), concern_to_admins: false, first_name: null, tutor_first_name: names.get(lesson.tutor_id) ?? null, title: lesson.title, scheduled_at: lesson.scheduled_at, timezone: lesson.timezone } })
}

// GET /public/lesson-links/:token: what the page shows before the room (SA-02, CR-02).
publicLessonLinksRouter.get('/:token', async (c) => {
  try {
    const shared = await nameNeeded(c)
    if (shared) return shared
    const opened = await openLink(c)
    if ('response' in opened) return opened.response
    const { state, lesson } = opened
    const names = await firstNames([state.person_id as string, lesson.tutor_id])
    const base = { recording: lesson.recording_decision === 'recorded', concern_to_admins: (await concernAdmins(lesson.school_id, [lesson.tutor_id])).length > 0, first_name: names.get(state.person_id as string) ?? null, tutor_first_name: names.get(lesson.tutor_id) ?? null, title: lesson.title, scheduled_at: lesson.scheduled_at, timezone: lesson.timezone }
    if (state.role !== 'student') return c.json({ data: { ...base, role: state.role, state: 'sign_in' } })
    // The page identifies the visitor in analytics with this id, so a link student is no longer anonymous (item 11).
    const analyticsId = await analyticsIdForProfile(state.person_id as string)
    return c.json({ data: { ...base, role: 'student', analytics_id: analyticsId, admins: await adminsInRoom(lesson.id), ...(await studentState(lesson)) } })
  } catch (error) {
    return failed(c, error, 'open this link')
  }
})

// POST /public/lesson-links/:token/waiting: the waiting screen's heartbeat (CR-02). The first one alerts the tutor (NTF-211).
publicLessonLinksRouter.post('/:token/waiting', async (c) => {
  try {
    const timezone = browserTimezoneField.safeParse(((await c.req.json().catch(() => null)) as any)?.timezone)
    const opened = await openLink(c)
    if ('response' in opened) return opened.response
    const { state, lesson } = opened
    if (state.role !== 'student') return c.json({ error: 'Only students wait.', code: 'NOT_ALLOWED' }, 403)
    if (timezone.success) await saveBrowserTimezone(state.person_id, timezone.data)
    const current = await studentState(lesson)
    if (current.state !== 'waiting' && current.state !== 'go_in') return c.json({ data: current })
    if (current.state === 'waiting') {
      const now = new Date().toISOString()
      const { error } = await db.from('lesson_waiting').upsert({ school_id: lesson.school_id, lesson_id: lesson.id, student_id: state.person_id, last_seen_at: now }, { onConflict: 'lesson_id,student_id' })
      if (error) throw error
      if (Date.now() >= Date.parse(lesson.scheduled_at)) void alertTutorWaiting(lesson, state.person_id as string).catch((alertError) => console.error('[lesson-classroom] waiting alert failed', alertError))
    }
    return c.json({ data: current })
  } catch (error) {
    return failed(c, error, 'check the lesson')
  }
})

/** NTF-211: once per lesson. The ledger (in-app row and push key per tutor and lesson) stops a second one. */
export async function alertTutorWaiting(lesson: ClassroomLesson, studentId: string) {
  if (lesson.lesson_started_at) return
  const names = await firstNames([studentId])
  const { time } = lessonWords(lesson.scheduled_at, lesson.timezone || 'UTC')
  await notifyStudentWaiting({ id: lesson.id, schoolId: lesson.school_id, tutorId: lesson.tutor_id, studentFirstName: names.get(studentId) || 'A student', time })
}

// POST /public/lesson-links/:token/concern: Report a concern from a student's personal link (CR-13). Admins of the agency, or support.
publicLessonLinksRouter.post('/:token/concern', async (c) => {
  const parsed = concernSchema.safeParse(await c.req.json().catch(() => null))
  if (!parsed.success) return c.json({ error: 'Tell us what happened, in 2,000 characters or fewer.', code: 'VALIDATION_ERROR', details: { field: 'what_happened' } }, 400)
  try {
    const opened = await openLink(c)
    if ('response' in opened) return opened.response
    const { state, lesson } = opened
    if (state.role !== 'student') return c.json({ error: 'Sign in to send a concern.', code: 'SIGN_IN_REQUIRED' }, 403)
    if (concernRateLimited(`${state.person_id}:${lesson.id}`)) return c.json({ error: 'Please wait a moment before sending another.', code: 'RATE_LIMITED' }, 429)
    const sent = await sendConcern({ lesson, reporter: { id: state.person_id as string, role: 'student' }, text: parsed.data.what_happened, sendTo: parsed.data.send_to, reportId: `${lesson.id}:${state.person_id}:${Date.now()}` })
    return c.json({ data: sent }, 201)
  } catch (error) {
    return failed(c, error, 'send your concern')
  }
})

// POST /public/lesson-links/:token/message: the Student's NTF-216 chip.
publicLessonLinksRouter.post('/:token/message', async (c) => {
  const parsed = studentMessageSchema.safeParse(await c.req.json().catch(() => null))
  if (!parsed.success) return c.json({ error: 'Choose a lesson message.', code: 'VALIDATION_ERROR' }, 400)
  try {
    const opened = await openLink(c)
    if ('response' in opened) return opened.response
    const { state, lesson } = opened
    if (state.role !== 'student') return c.json({ error: 'Sign in to send a lesson message.', code: 'SIGN_IN_REQUIRED' }, 403)
    if (!(await loadLessonStudentIds(lesson)).includes(state.person_id as string)) return c.json({ error: 'Lesson not found', code: 'LESSON_NOT_FOUND' }, 404)
    await enqueueLessonException({ kind: 'student_message', schoolId: lesson.school_id, lessonId: lesson.id, studentId: state.person_id as string, messageKind: parsed.data.kind as LessonMessageKind })
    return c.json({ data: { queued: true } }, 202)
  } catch (error) {
    return failed(c, error, 'send the lesson message')
  }
})

const connectSchema = z.object({ connection_id: z.string().uuid(), replace: z.boolean().optional(), timezone: browserTimezoneField }).strict()

// POST /public/lesson-links/:token/connect: one device at a time (CR-05), then the room token once the lesson has started.
publicLessonLinksRouter.post('/:token/connect', async (c) => {
  const parsed = connectSchema.safeParse(await c.req.json().catch(() => null))
  if (!parsed.success) return c.json({ error: 'Something went wrong. Open your link again.', code: 'VALIDATION_ERROR' }, 400)
  try {
    const opened = await openLink(c)
    if ('response' in opened) return opened.response
    const { state, lesson } = opened
    if (state.role !== 'student') return c.json({ error: 'Sign in to join this lesson.', code: 'SIGN_IN_REQUIRED' }, 403)
    await saveBrowserTimezone(state.person_id, parsed.data.timezone)
    const current = await studentState(lesson)
    if (current.state !== 'go_in') return c.json({ data: current }, 409)
    const claim = await claimConnection(state.link_id as string, parsed.data.connection_id, Boolean(parsed.data.replace))
    if (!claim.claimed) {
      const { data: tutorPresence, error: presenceError } = await db.from('lesson_presence').select('id').eq('lesson_id', lesson.id).eq('person_id', lesson.tutor_id).eq('role', 'tutor').is('left_at', null).limit(1)
      if (presenceError) throw presenceError
      if (tutorPresence?.length) {
        await enqueueLessonException({ kind: 'link_opened_elsewhere', schoolId: lesson.school_id, lessonId: lesson.id, studentId: state.person_id as string })
        // The queue payload re-reads the current Tutor presence before delivery.
      }
      return c.json({ data: { state: 'open_elsewhere' } }, 409)
    }
    const worker = await ensurePlugNmeetReady()
    if (worker.state !== 'ready') {
      trackForProfile('classroom_join_failed', userOf(c).id, { account_id: lesson.school_id ?? null, lesson_id: lesson.id, reason: 'worker_not_ready', role: userOf(c).role })
      return c.json({ error: worker.message || 'The classroom is taking a little longer to open. Try again in a moment.', code: 'PLUGNMEET_UNAVAILABLE' }, 503)
    }
    const { data: room } = await db.from('live_classes').select('provider_room_id, access_mode').eq('id', lesson.id).maybeSingle()
    const names = await firstNames([state.person_id as string])
    const config = await getPlugNmeetClientConfig({
      roomId: room?.provider_room_id || lesson.id, userId: state.person_id as string, name: names.get(state.person_id as string) || 'Student',
      isHost: false, isModerator: false, schoolId: lesson.school_id, accessMode: room?.access_mode,
    })
    trackForProfile('lesson_joined', state.person_id as string, { account_id: lesson.school_id ?? null, course_id: lesson.course_id ?? null, lesson_id: lesson.id, role: 'student' })
    return c.json({ data: { ...config, class_title: lesson.title, recording: lesson.recording_decision === 'recorded', took_over: claim.held } })
  } catch (error) {
    return failed(c, error, 'join the lesson')
  }
})

// POST /public/lesson-links/:token/keepalive: the open room says it is still there, so the hold lasts the whole lesson.
// `held` false means another device took over; the page may then stop.
publicLessonLinksRouter.post('/:token/keepalive', async (c) => {
  const parsed = z.object({ connection_id: z.string().uuid() }).strict().safeParse(await c.req.json().catch(() => null))
  if (!parsed.success) return c.json({ error: 'Something went wrong.', code: 'VALIDATION_ERROR' }, 400)
  try {
    const opened = await openLink(c)
    if ('response' in opened) return opened.response
    return c.json({ data: { held: await touchConnection(opened.state.link_id as string, parsed.data.connection_id) } })
  } catch (error) {
    return failed(c, error, 'keep your place in the lesson')
  }
})

// POST /public/lesson-links/:token/disconnect: the device leaves, so the next one is not held out.
publicLessonLinksRouter.post('/:token/disconnect', async (c) => {
  const parsed = z.object({ connection_id: z.string().uuid() }).strict().safeParse(await c.req.json().catch(() => null))
  if (!parsed.success) return c.json({ error: 'Something went wrong.', code: 'VALIDATION_ERROR' }, 400)
  try {
    const opened = await openLink(c)
    if ('response' in opened) return opened.response
    await releaseConnection(opened.state.link_id as string, parsed.data.connection_id)
    return c.json({ data: { released: true } })
  } catch (error) {
    return failed(c, error, 'leave the lesson')
  }
})
