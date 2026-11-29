import { Hono } from 'hono'
import { z } from 'zod'
import { createHash, randomBytes } from 'node:crypto'
import { supabase } from '../lib/supabase'
import {
  jwtVerificationMiddleware,
  profileResolutionMiddleware,
  accountContextMiddleware,
  requireRole,
} from '../middleware/auth'
import { accountUserProjection } from '../middleware/account-projection'
import type { TenantVariables } from '../types'
import { createPresignedDownload, privateObjectExists } from '../storage/r2'
import { loadStudentCourseIds } from '../lib/student-course-access'
import { classroomAccessError, resolveClassroomAccess } from '../lib/classroom-access'
import { ensurePlugNmeetReady, isPlugNmeetHealthy } from '../plugnmeet/classroom-lifecycle'
import { createPlugNmeetRoom, getPlugNmeetClientConfig, providerForClass, persistProvider } from '../plugnmeet/provider'
import { publishClassRecap } from '../jobs/live-class-recording'
import { reconcileRecorderFleet, recorderFleetReadiness, recordingAdmission } from '../recording/recorder-fleet'
import { classShareUrl, encryptClassLinkToken } from '../lib/class-links'
import { parseOffsetPagination } from '../lib/api-contract'
import { recordingLifecycle, recordingLifecycleFailure } from '../lib/recording-lifecycle'
import { LIVE_CLASS_STATUSES, cancelReasonSchema, createIssueCode, createLiveClassSchema, updateIssueCode, updateLiveClassSchema, weekdayOf } from '../lib/live-class-schedule'

export const liveClassesRouter = new Hono<{ Variables: TenantVariables }>()

const isoFilter = z.string().max(64).refine((value) => Number.isFinite(Date.parse(value)), 'Invalid date').transform((value) => new Date(value).toISOString())
const listQuerySchema = z.object({
  course_id: z.string().trim().min(1).max(64).optional(),
  status: z.enum(LIVE_CLASS_STATUSES).optional(),
  from: isoFilter.optional(),
  to: isoFilter.optional(),
}).refine((q) => !q.from || !q.to || q.from <= q.to)

function statusActionMessage(status: string, action: 'update' | 'cancel') {
  if (status === 'starting') return `This live class is being prepared and cannot be ${action === 'update' ? 'edited' : 'cancelled'}.`
  if (status === 'ready') return `This live classroom is ready for its tutor and cannot be ${action === 'update' ? 'edited' : 'cancelled'}. End it from the live classroom instead.`
  if (status === 'live') return `This live class has already started and cannot be ${action === 'update' ? 'edited' : 'cancelled'}.${action === 'cancel' ? ' End it from the live classroom instead.' : ''}`
  if (status === 'ending') return `This live class is ending and cannot be ${action === 'update' ? 'edited' : 'cancelled'}.`
  if (status === 'completed') return `This live class has already ended and cannot be ${action === 'update' ? 'edited' : 'cancelled'}.`
  if (status === 'interrupted') return `This live class could not be verified after it was started and cannot be ${action === 'update' ? 'edited' : 'cancelled'}.`
  if (status === 'cancelled') return `This live class has already been cancelled and cannot be ${action === 'update' ? 'edited' : 'cancelled'}.`
  return `This live class is not in a state where it can be ${action === 'update' ? 'edited' : 'cancelled'}. Refresh the page to see its latest status.`
}

// Keep legacy dashboard clients safe while the API holds the more precise
// provider lifecycle internally. A prepared room is not advertised as live;
// an interrupted/ending room is never offered as joinable.
function presentationStatus(status: string) {
  if (status === 'starting' || status === 'ready') return 'scheduled'
  if (status === 'ending' || status === 'interrupted') return 'completed'
  return status
}

// ── Helpers ────────────────────────────────────────────────────────────────

async function getParticipantDisplayName(user: { id: string; first_name?: string; last_name?: string; kanvise_user_id?: string }, fallback: string) {
  const fromClaims = `${user.first_name || ''} ${user.last_name || ''}`.trim()
  if (fromClaims) return fromClaims

  // Auth claims intentionally contain only trusted authorisation data. Names
  // belong to the canonical profile, so resolve them for the classroom label.
  const { data } = await supabase.from('user_profiles')
    .select('first_name, last_name')
    .eq('id', user.id)
    .maybeSingle()
  const fromProfile = `${data?.first_name || ''} ${data?.last_name || ''}`.trim()
  return fromProfile || user.kanvise_user_id || fallback
}

async function requireClassroom(c: any, level: 'view' | 'host' | 'takeover' = 'view', hideStudentCourse = false) {
  try {
    const result = await resolveClassroomAccess(c.req.param('id'), c.get('user'), level)
    if ('reason' in result) {
      // Keep the existing single-class discovery behaviour for students: an
      // unenrolled student cannot learn that a class exists by guessing its
      // ID. Presentation/join routes intentionally return NOT_ENROLLED so the
      // browser can explain an action the user has already attempted.
      const failure = classroomAccessError(hideStudentCourse && result.reason === 'not_enrolled' ? 'missing' : result.reason)
      return { response: c.json({ error: failure.error, code: failure.code }, failure.status) }
    }
    return result
  } catch (error) {
    console.error('[live-classes] class access check failed:', error)
    return { response: c.json({ error: 'We could not confirm your access to this live class. Please try again.', code: 'CLASS_ACCESS_FAILED' }, 500) }
  }
}

// A 'starting' claim older than this with no provider confirmation is treated as
// a crashed start attempt that the assigned host may resume (DEV-LVC-003).
export const STARTING_CLAIM_STALE_MS = 60_000

/** 'unknown' when the provider cannot be asked, so callers never assume absence. */
async function providerRoomState(roomId: string): Promise<'active' | 'absent' | 'unknown'> {
  try {
    const { plugNmeet } = await import('../plugnmeet/client')
    return (await plugNmeet.isRoomActive(roomId)) ? 'active' : 'absent'
  } catch {
    return 'unknown'
  }
}

/**
 * Create the room under its deterministic name. A retry after a crash may find
 * the room already created; that is success, not a second room (DEV-LVC-003).
 */
async function createRoomIdempotent(input: Parameters<typeof createPlugNmeetRoom>[0]) {
  try {
    return await createPlugNmeetRoom(input)
  } catch (error) {
    if (await providerRoomState(input.roomId) === 'active') return { provider: 'plugnmeet' as const, providerRoomId: input.roomId }
    throw error
  }
}

/** Additive response flag; absent when recording was admitted. */
function recordingFlag(admission: Awaited<ReturnType<typeof recordingAdmission>>) {
  return admission.admitted ? {} : { recording_available: false, recording_code: admission.code, recording_message: admission.message }
}

function wakeRecorderWithoutBlockingClassroom() {
  void reconcileRecorderFleet(new Date(), { force: true }).catch((error) => {
    console.warn('[recording] recorder wake-up did not block classroom entry:', error)
  })
}

// ── Apply auth middleware to all routes ────────────────────────────────────

liveClassesRouter.use(
  '/*',
  jwtVerificationMiddleware,
  profileResolutionMiddleware,
  accountContextMiddleware, accountUserProjection,
  // Only the supported audiences may read or act on Sessions (DEV-LVC-033).
  requireRole('admin', 'tutor', 'student'),
)

// ── GET /live-classes/:id/readiness/stream — SSE readiness feed ───────────
// The browser opens one long-lived fetch connection. Hono streams Server-Sent
// Events down as the classroom transitions through boot phases. This replaces
// the fragile 4-second client polling loop. Using raw fetch (not EventSource)
// on the client keeps the Authorization header available.
liveClassesRouter.get('/:id/readiness/stream', async (c) => {
  const isStarting = c.req.query('intent') === 'start'
  const access = await requireClassroom(c, isStarting ? 'host' : 'view')
  if ('response' in access) return access.response

  const encode = (payload: Record<string, unknown>) =>
    new TextEncoder().encode(`data: ${JSON.stringify(payload)}\n\n`)

  let closed = false
  const stream = new ReadableStream({
    async start(controller) {
      const close = () => {
        closed = true
        try { controller.close() } catch { /* already closed */ }
      }
      const emit = (payload: Record<string, unknown>) => {
        if (closed) return false
        try {
          controller.enqueue(encode(payload))
          return true
        } catch {
          // A client can navigate away while an infrastructure poll is in
          // flight. Treat that as cancellation, never as an API crash.
          closed = true
          return false
        }
      }

      try {
        wakeRecorderWithoutBlockingClassroom()
        const worker = await ensurePlugNmeetReady()
        if (worker.state === 'unavailable') {
          emit({ phase: 'unavailable', message: worker.message })
          return close()
        }
        if (worker.state === 'preparing') emit({ phase: 'classroom_waking' })

        // There is no guessed duration or artificial timeout. Each event is a
        // real infrastructure condition, and the stream stays open until the
        // user leaves or the classroom can be opened.
        const poll = async () => {
          try {
            if (closed) return
            if (!await isPlugNmeetHealthy()) {
              if (emit({ phase: 'classroom_waking' })) setTimeout(poll, 3_000)
              return
            }
            if (!emit({ phase: 'classroom_healthy' })) return
            // Room-specific recording rows are produced asynchronously by
            // PlugNMeet after the room lifecycle begins. They cannot be a
            // prerequisite for issuing the token that lets participants in.
            emit({ phase: 'room_ready' })
            return close()
          } catch (error) {
            console.error('[live-classes] readiness poll failed:', error)
            if (emit({ phase: 'unavailable', message: 'The classroom is not available right now. Please try again in a moment.' })) close()
          }
        }
        void poll()
      } catch (error) {
        console.error('[live-classes] readiness/stream failed:', error)
        if (emit({ phase: 'unavailable', message: 'The classroom is not available right now. Please try again in a moment.' })) close()
      }
    },
    cancel() { closed = true },
  })

  return new Response(stream, {
    headers: {
      'Content-Type': 'text/event-stream',
      'Cache-Control': 'no-cache, no-transform',
      'Connection': 'keep-alive',
      'X-Accel-Buffering': 'no', // Prevents Nginx/Caddy from buffering SSE
    },
  })
})

// ── GET /live-classes/:id/readiness — Check classroom readiness ───────────
// This is intentionally side-effect free from the class perspective: it may
// wake/check the PlugNmeet classroom, but it does not create a room or issue a
// participant token. The browser can safely call it after refresh/reconnect.
liveClassesRouter.get('/:id/readiness', async (c) => {
  const access = await requireClassroom(c, c.req.query('intent') === 'start' ? 'host' : 'view')
  if ('response' in access) return access.response
  const liveClass = access.liveClass as any
  try {
    wakeRecorderWithoutBlockingClassroom()
    const worker = await ensurePlugNmeetReady()
    if (worker.state === 'preparing') return c.json({ data: { state: 'starting' } })
    if (worker.state !== 'ready') return c.json({ data: { state: 'unavailable', message: worker.message || 'The classroom is not available right now. Please try again in a moment.' } }, 503)
    return c.json({ data: { state: 'ready', class_status: liveClass.status } })
  } catch (error) {
    console.error('[live-classes] readiness check failed:', error)
    return c.json({ data: { state: 'unavailable', message: 'The classroom is not available right now. Please try again in a moment.' } }, 503)
  }
})

// ── POST /live-classes — Schedule a class (Admin, Tutor) ───────────────────

// The Tutor of any Class, including a shared (anyone_with_link) one, must hold an
// active Tutor or Admin membership in this account (DEV-LVC-001).
async function resolveHostMembership(schoolId: string, tutorId: string): Promise<'ok' | 'invalid' | 'error'> {
  const { data, error } = await (supabase as any).from('account_memberships')
    .select('id').eq('school_id', schoolId).eq('person_id', tutorId).eq('status', 'active').in('role', ['tutor', 'admin']).limit(1).maybeSingle()
  if (error) return 'error'
  return data ? 'ok' : 'invalid'
}

function hostMembershipFailure(c: any, result: 'invalid' | 'error') {
  return result === 'error'
    ? c.json({ error: 'Could not verify the Tutor right now. Please try again.', code: 'SERVICE_UNAVAILABLE' }, 503)
    : c.json({ error: 'Choose an active Tutor from this account', code: 'INVALID_TUTOR' }, 400)
}

// Lessons belong to a course the account can still teach (I2). The new Lessons
// pages already refuse archived and sample courses; the retired routes must too.
function courseBlockedResponse(c: any, course: { status?: string | null; is_sample?: boolean | null } | null) {
  if (course?.is_sample) return c.json({ error: 'This is a sample course. Create your own course to schedule lessons.', code: 'SAMPLE_COURSE' }, 409)
  if (course?.status === 'archived') return c.json({ error: 'Restore this course before you schedule lessons.', code: 'COURSE_ARCHIVED' }, 409)
  return null
}

const LESSON_PAGES_MESSAGE = 'Change or cancel this lesson from the Lessons page.'
const COURSE_REQUIRED_MESSAGE = 'Choose a course for this lesson.'

liveClassesRouter.post('/', requireRole('admin', 'tutor'), async (c) => {
  const user = c.get('user')
  const rawBody = await c.req.json().catch(() => null)
  if (!rawBody || typeof rawBody !== 'object' || Array.isArray(rawBody)) {
    return c.json({ error: 'Invalid request body', code: 'VALIDATION_ERROR' }, 400)
  }
  const parsed = createLiveClassSchema.safeParse(rawBody)
  if (!parsed.success) {
    const code = createIssueCode(parsed.error, rawBody as Record<string, unknown>)
    const message = code === 'MISSING_FIELDS' ? 'Missing required fields'
      : code === 'SCHEDULED_IN_PAST' ? 'Cannot schedule a live class in the past'
        : code === 'INVALID_DURATION' ? 'Duration must be between 15 and 240 minutes'
          : 'Invalid schedule details'
    return c.json({ error: message, code }, 400)
  }
  const body = parsed.data
  const { course_id, title, scheduled_at, duration_minutes } = body
  // A tutor can only create a class for themselves. Resolve that server-side
  // so the UI never needs to collect or trust a tutor selection for them.
  const tutor_id = user.role === 'tutor' ? user.id : body.tutor_id || ''
  const accessMode = body.access_mode
  const isRecurring = body.recurrence === 'weekly'

  if (!course_id || !tutor_id) {
    return c.json({ error: 'Missing required fields', code: 'MISSING_FIELDS' }, 400)
  }
  // No "anyone with link" lessons: every lesson has a course and its own students.
  if (accessMode !== 'enrolled_learners') {
    return c.json({ error: COURSE_REQUIRED_MESSAGE, code: 'COURSE_REQUIRED' }, 400)
  }

  const hostMembership = await resolveHostMembership(user.school_id, tutor_id)
  if (hostMembership !== 'ok') return hostMembershipFailure(c, hostMembership)

  const { data: assignment, error: assignmentError } = await supabase
    .from('tutor_course_assignments')
    .select('course_id')
    .eq('tutor_id', tutor_id)
    .eq('course_id', course_id)
    .eq('school_id', user.school_id)
    .maybeSingle()

  if (assignmentError || !assignment) {
    return c.json({ error: 'Tutor is not assigned to this course or course does not exist', code: 'INVALID_TUTOR_OR_COURSE' }, 403)
  }

  const { data: courseRow, error: courseRowError } = await (supabase as any).from('courses')
    .select('id, status, is_sample').eq('id', course_id).eq('school_id', user.school_id).maybeSingle()
  if (courseRowError || !courseRow) {
    return c.json({ error: 'Tutor is not assigned to this course or course does not exist', code: 'INVALID_TUTOR_OR_COURSE' }, 403)
  }
  const blocked = courseBlockedResponse(c, courseRow)
  if (blocked) return blocked

  if (isRecurring) {
    const timezone = body.timezone as string
    const days = body.recurrence_days ? [...new Set(body.recurrence_days)] : [weekdayOf(body.starts_on as string)]
    const { data: seriesId, error: recurringError } = await supabase.rpc('create_recurring_live_class_series' as any, {
      p_school_id: user.school_id,
      p_actor_id: user.id,
      p_course_id: course_id,
      p_tutor_id: tutor_id,
      p_title: title,
      p_starts_on: body.starts_on,
      p_start_time: body.start_time,
      p_timezone: timezone,
      p_duration_minutes: duration_minutes,
      p_weekdays: days,
    } as any)
    if (recurringError) {
      console.error('[live-classes] recurring insert error:', recurringError)
      return c.json({ error: recurringError.message || 'Failed to schedule recurring class', code: 'RECURRING_CLASS_FAILED' }, 400)
    }
    return c.json({ data: { series_id: seriesId, recurrence: 'weekly', weekdays: days } }, 201)
  }


  const shareToken = randomBytes(9).toString('base64url').slice(0, 12)
  const classroomProvider = providerForClass({ accessMode, schoolId: user.school_id })
  const { data, error } = await (supabase.from('live_classes') as any)
    .insert({
      school_id: user.school_id,
      course_id,
      tutor_id,
      title,
      scheduled_at,
      duration_minutes,
      status: 'scheduled',
      created_by: user.id,
      access_mode: accessMode,
      classroom_provider: classroomProvider,
      share_token_hash: shareToken ? createHash('sha256').update(shareToken).digest('hex') : null,
      share_token_encrypted: null,
    })
    .select()
    .single()

  if (error) {
    if (error.code === '23P01') return c.json({ error: 'This tutor already has a class at that time', code: 'TUTOR_TIME_CONFLICT' }, 409)
    console.error('[live-classes] insert error:', error)
    return c.json({ error: 'Failed to schedule live class' }, 500)
  }

  return c.json({ data: { ...data, share_token: shareToken } }, 201)
})

// ── POST /live-classes/start-now — Create and start in one workflow ───────

liveClassesRouter.post('/start-now', requireRole('admin', 'tutor'), async (c) => {
  const user = c.get('user')
  const body = await c.req.json()
  const courseId = String(body.course_id || '')
  const tutorId = String(body.tutor_id || user.id)
  const accessMode = body.access_mode === 'anyone_with_link' ? 'anyone_with_link' : 'enrolled_learners'
  const durationMinutes = body.duration_minutes === undefined ? 60 : Number(body.duration_minutes)

  if (accessMode !== 'enrolled_learners' || !courseId) {
    return c.json({ error: 'Choose what you are teaching', code: 'COURSE_REQUIRED' }, 400)
  }
  if (!Number.isInteger(durationMinutes) || durationMinutes < 15 || durationMinutes > 240) {
    return c.json({ error: 'Duration must be between 15 and 240 minutes', code: 'INVALID_DURATION' }, 400)
  }
  if (user.role === 'tutor' && tutorId !== user.id) {
    return c.json({ error: 'Tutors can only start their own classes', code: 'FORBIDDEN' }, 403)
  }

  const hostMembership = await resolveHostMembership(user.school_id, tutorId)
  if (hostMembership !== 'ok') return hostMembershipFailure(c, hostMembership)

  const [{ data: assignment, error: assignmentError }, { data: course, error: courseError }] = accessMode === 'enrolled_learners' ? await Promise.all([
    supabase.from('tutor_course_assignments')
      .select('course_id')
      .eq('tutor_id', tutorId)
      .eq('course_id', courseId)
      .eq('school_id', user.school_id)
      .maybeSingle(),
    (supabase as any).from('courses')
      .select('id, name, status, is_sample')
      .eq('id', courseId)
      .eq('school_id', user.school_id)
      .maybeSingle(),
  ]) : [{ data: null, error: null }, { data: null, error: null }]

  if (accessMode === 'enrolled_learners' && (assignmentError || courseError || !assignment || !course)) {
    return c.json({ error: 'Choose a subject assigned to this tutor', code: 'INVALID_TUTOR_OR_COURSE' }, 403)
  }
  const blockedCourse = courseBlockedResponse(c, course as any)
  if (blockedCourse) return blockedCourse

  const title = String(body.title || '').trim().slice(0, 160) || (course ? `${course.name} live class` : 'Live class')
  const shareToken = randomBytes(9).toString('base64url').slice(0, 12)
  const startedAt = new Date().toISOString()
  const classroomProvider = providerForClass({ accessMode, schoolId: user.school_id })
  const { data: insertedClass, error: insertError } = await (supabase.from('live_classes') as any)
    .insert({
      school_id: user.school_id,
      course_id: courseId,
      tutor_id: tutorId,
      title,
      scheduled_at: startedAt,
      duration_minutes: durationMinutes,
      status: 'scheduled',
      created_by: user.id,
      access_mode: accessMode,
      share_token_hash: shareToken ? createHash('sha256').update(shareToken).digest('hex') : null,
      share_token_encrypted: null,
      classroom_provider: classroomProvider,
    })
    .select('id, title, course_id, tutor_id, duration_minutes, access_mode')
    .single()

  if (insertError || !insertedClass) {
    return c.json({ error: 'Could not prepare the class', code: 'CLASS_CREATE_FAILED' }, 500)
  }

  let providerRoomCreated = false
  const initialRoomId = `${insertedClass.id}-g1`
  try {
    wakeRecorderWithoutBlockingClassroom()
    const worker = await ensurePlugNmeetReady()
    if (worker.state === 'preparing') {
      return c.json({ data: { ...insertedClass, state: 'preparing', class_title: insertedClass.title, course_name: course?.name || null, share_token: shareToken, share_url: `${(process.env.FRONTEND_URL || '').replace(/\/$/, '')}/class/${insertedClass.id}`, is_host: insertedClass.tutor_id === user.id } }, 202)
    }
    if (worker.state !== 'ready') throw new Error(worker.message || 'PLUGNMEET_UNAVAILABLE')
    // Persist the room-name intent before the provider call so a crash after the
    // provider succeeds leaves a row the room reconciler can promote or reset.
    const { data: intentClaimed, error: intentError } = await (supabase as any).from('live_classes')
      .update({ status: 'starting', provider_room_id: initialRoomId, classroom_provider: 'plugnmeet', start_requested_at: startedAt, updated_at: startedAt })
      .eq('id', insertedClass.id).eq('school_id', user.school_id).eq('status', 'scheduled').select('id').maybeSingle()
    if (intentError || !intentClaimed) throw intentError || new Error('CLASS_INTENT_NOT_PERSISTED')
    let room
    const admission = await recordingAdmission(insertedClass.id)
    try {
      room = await createRoomIdempotent({ roomId: initialRoomId, title: insertedClass.title, schoolId: user.school_id, courseId: insertedClass.course_id, accessMode, recordingAllowed: admission.admitted })
    } catch (providerError) {
      // The call may have succeeded before failing. Only a confirmed absence lets
      // the placeholder be removed; an unknown answer keeps the row.
      providerRoomCreated = await providerRoomState(initialRoomId) !== 'absent'
      throw providerError
    }
    providerRoomCreated = true
    await persistProvider({ classId: insertedClass.id, provider: 'plugnmeet', providerRoomId: room.providerRoomId, schoolId: user.school_id })
    const { data: promoted, error: startUpdateError } = await (supabase as any).from('live_classes').update({ status: 'live', started_at: startedAt, provider_room_status: 'ready', provider_room_checked_at: startedAt }).eq('id', insertedClass.id).eq('school_id', user.school_id).in('status', ['starting', 'ready']).select('id').maybeSingle()
    if (startUpdateError) throw startUpdateError
    // A zero-row update means the claim was reset underneath us; do not report a live class.
    if (!promoted) throw new Error('Class start claim was lost before the class could be promoted to live')
    const isHost = insertedClass.tutor_id === user.id
    const startNowFlag = recordingFlag(admission)
    const config = await getPlugNmeetClientConfig({ roomId: initialRoomId, userId: user.id, name: await getParticipantDisplayName(user, isHost ? 'Tutor' : 'Administrator'), isHost, isModerator: isHost || user.role === 'admin', schoolId: user.school_id, accessMode })
    return c.json({ data: { ...insertedClass, ...startNowFlag, status: 'live', started_at: startedAt, class_title: insertedClass.title, course_name: course?.name || null, share_token: shareToken, share_url: `${(process.env.FRONTEND_URL || '').replace(/\/$/, '')}/class/${insertedClass.id}`, ...config } }, 201)
  } catch (error) {
    console.error('[live-classes] plugnmeet start-now failed:', error)
    if (providerRoomCreated) {
      // The provider room exists, so deleting the only Class row would orphan it
      // (DEV-LVC-003). Keep the row as 'starting' with its room id; the room
      // reconciler promotes it when the room is active or resets it when not.
      const { error: keepError } = await (supabase as any).from('live_classes')
        .update({ status: 'starting', provider_room_id: initialRoomId, classroom_provider: 'plugnmeet', start_requested_at: startedAt, updated_at: new Date().toISOString() })
        .eq('id', insertedClass.id).eq('school_id', user.school_id).in('status', ['scheduled', 'starting'])
      if (keepError) console.error('[live-classes] could not preserve class after provider room creation', { classId: insertedClass.id, error: keepError })
      return c.json({ error: 'The classroom was created but could not be opened. Try starting the class again from your schedule.', code: 'CLASS_START_FAILED', data: { id: insertedClass.id } }, 500)
    }
    await supabase.from('live_classes')
      .delete()
      .eq('id', insertedClass.id)
      .eq('school_id', user.school_id)
    return c.json({ error: 'Could not start the live class. Nothing was scheduled.', code: 'CLASS_START_FAILED' }, 500)
  }
})

// ── GET /live-classes — List classes (role-filtered) ───────────────────────

liveClassesRouter.get('/', async (c) => {
  const user = c.get('user')
  const parsedFilters = listQuerySchema.safeParse({
    course_id: c.req.query('course_id') || undefined,
    status: c.req.query('status') || undefined,
    from: c.req.query('from') || undefined,
    to: c.req.query('to') || undefined,
  })
  if (!parsedFilters.success) return c.json({ error: 'Invalid live class filters', code: 'VALIDATION_ERROR' }, 400)
  const { course_id, status, from, to } = parsedFilters.data
  const pagination = parseOffsetPagination(c.req.query('page'), c.req.query('page_size') ?? '100')
  if (!pagination) return c.json({ error: 'Invalid pagination parameters', code: 'INVALID_PAGINATION' }, 400)

  let query = supabase
    .from('live_classes')
    .select('id, title, scheduled_at, duration_minutes, status, started_at, ended_at, course_id, tutor_id, timetable_slot_id, access_mode, share_token_encrypted, classroom_provider, provider_room_status, provider_room_checked_at, course:courses!live_classes_course_id_fkey(id, name), tutor:user_profiles!live_classes_tutor_id_fkey(id, first_name, last_name), series:class_timetable_slots!live_classes_timetable_slot_id_fkey(id, source, recurrence_group_id, timezone), recording:live_class_recordings(status), recap:live_class_recaps(status)')
    .eq('school_id', user.school_id)
    .order('scheduled_at', { ascending: true })
    .order('id', { ascending: true })

  if (user.role === 'tutor') {
    query = query.eq('tutor_id', user.id)
  }

  if (user.role === 'student') {
    let courseIds: string[]
    try {
      courseIds = await loadStudentCourseIds(user.id, user.school_id!)
    } catch {
      return c.json({ error: 'Failed to resolve class access', code: 'CLASS_ACCESS_FAILED' }, 500)
    }
    if (!courseIds.length) return c.json({ data: [], pagination: { page: pagination.page, page_size: pagination.pageSize, has_more: false } })
    if (course_id && !courseIds.includes(course_id)) {
      return c.json({ error: 'Not enrolled in this course', code: 'NOT_ENROLLED' }, 403)
    }
    query = query.in('course_id', courseIds)
  }

  if (course_id) query = query.eq('course_id', course_id)
  if (status) query = query.eq('status', status)
  if (from) query = query.gte('scheduled_at', from)
  if (to) query = query.lte('scheduled_at', to)
  // One extra row tells us whether another page exists.
  query = query.range(pagination.offset, pagination.offset + pagination.pageSize)

  const { data: fetched, error } = await query
  const hasMore = (fetched || []).length > pagination.pageSize
  const data = (fetched || []).slice(0, pagination.pageSize)

  if (error) {
    console.error('[live-classes] list error:', error)
    return c.json({ error: 'We could not load live classes. Please try again.' }, 500)
  }

  const enriched = (data || []).map((item: any) => ({
    ...item,
    // A stale database row must not become a false "Live now" badge. A
    // PlugNmeet room becomes verified when it is created or joins report in.
    status: item.classroom_provider === 'plugnmeet' && item.status === 'live'
      && !['active'].includes(item.provider_room_status) ? 'scheduled' : presentationStatus(item.status),
    // DEV-TZ-001: the governing IANA timezone of a recurring series; null for
    // one-off Sessions, whose instant carries no timezone context.
    timezone: (Array.isArray(item.series) ? item.series[0]?.timezone : item.series?.timezone) ?? null,
    recording_status: Array.isArray(item.recording) ? item.recording[0]?.status || null : item.recording?.status || null,
    recap_status: Array.isArray(item.recap) ? item.recap[0]?.status || null : item.recap?.status || null,
    share_url: ['tutor', 'admin'].includes(user.role) ? classShareUrl(item) : null,
    share_token_encrypted: undefined,
    recording: undefined,
    recap: undefined,
  }))
  return c.json({ data: enriched, pagination: { page: pagination.page, page_size: pagination.pageSize, has_more: hasMore } })
})

// ── DELETE /live-classes/series/:seriesId — End a direct weekly series ───

liveClassesRouter.delete('/series/:seriesId', requireRole('admin', 'tutor'), async (c) => {
  const user = c.get('user')
  const { data, error } = await supabase.rpc('cancel_recurring_live_class' as any, {
    p_slot_id: c.req.param('seriesId'),
    p_school_id: user.school_id,
    p_actor_id: user.id,
  } as any)
  if (error) return c.json({ error: 'Could not end recurring class', code: 'RECURRING_CLASS_CANCEL_FAILED' }, 400)
  return c.json({ message: 'Recurring class ended', removed_classes: data })
})

// ── GET /live-classes/:id — Get single class ───────────────────────────────

liveClassesRouter.get('/:id', async (c) => {
  const access = await requireClassroom(c, 'view', true)
  if ('response' in access) return access.response
  const user = c.get('user')
  return c.json({ data: {
    ...access.liveClass,
    status: presentationStatus(access.liveClass.status),
    share_url: ['tutor', 'admin'].includes(user.role) ? classShareUrl(access.liveClass as any) : null,
    share_token_encrypted: undefined,
  } })
})

// ── PATCH /live-classes/:id — Update a scheduled class (Admin, Tutor) ──────

liveClassesRouter.patch('/:id', requireRole('admin', 'tutor'), async (c) => {
  const user = c.get('user')
  const access = await requireClassroom(c)
  if ('response' in access) return access.response
  const { liveClass: existing } = access
  const { id } = c.req.param()
  const rawBody = await c.req.json().catch(() => null)
  const parsedBody = updateLiveClassSchema.safeParse(rawBody)
  if (!parsedBody.success) {
    return c.json({ error: 'Invalid class update', code: updateIssueCode(parsedBody.error) }, 400)
  }

  if (existing.status !== 'scheduled') {
    return c.json({ error: statusActionMessage(existing.status, 'update'), code: 'CLASS_NOT_EDITABLE' }, 409)
  }

  if (user.role === 'tutor' && existing.tutor_id !== user.id) {
    return c.json({ error: 'You can only update classes assigned to you', code: 'NOT_CLASS_TUTOR' }, 403)
  }

  // I4: a lesson with a course is changed through the Lessons pages (reschedule_lessons),
  // which write cancelled_at, the activity list and the lesson's own students notice.
  if (existing.course_id) return c.json({ error: LESSON_PAGES_MESSAGE, code: 'USE_LESSONS_PAGE' }, 409)

  const { title, scheduled_at, duration_minutes } = parsedBody.data
  const isRescheduled = scheduled_at !== undefined && scheduled_at !== new Date(String(existing.scheduled_at)).toISOString()
  // The status predicate makes the write conditional on the state that was
  // validated above; a concurrent start or cancel yields zero rows (DEV-LVC-032).
  const { data, error } = await supabase
    .from('live_classes')
    .update({
      ...(title !== undefined ? { title } : {}),
      ...(scheduled_at !== undefined ? { scheduled_at } : {}),
      ...(duration_minutes !== undefined ? { duration_minutes } : {}),
      ...(isRescheduled ? { notification_sent: false } : {}),
      updated_at: new Date().toISOString(),
    })
    .eq('id', id)
    .eq('school_id', user.school_id)
    .eq('status', 'scheduled')
    .select()
    .maybeSingle()

  if (error) {
    if (error.code === '23P01') return c.json({ error: 'This tutor already has a class at that time', code: 'TUTOR_TIME_CONFLICT' }, 409)
    return c.json({ error: 'Failed to update class' }, 500)
  }
  if (!data) return c.json({ error: 'This live class changed while you were editing it. Refresh to see its latest status.', code: 'CLASS_STATE_CHANGED' }, 409)

  return c.json({ data })
})

// ── DELETE /live-classes/:id — Cancel a scheduled class (Admin) ──────────

liveClassesRouter.delete('/:id', requireRole('admin', 'tutor'), async (c) => {
  const user = c.get('user')
  const { id } = c.req.param()
  const rawReason = c.req.query('reason')
  const parsedReason = rawReason === undefined || rawReason === '' ? { success: true as const, data: undefined } : cancelReasonSchema.safeParse(rawReason)
  if (!parsedReason.success) return c.json({ error: 'Cancellation reason must be 1 to 500 characters', code: 'VALIDATION_ERROR' }, 400)
  const reason = parsedReason.data
  const access = await requireClassroom(c)
  if ('response' in access) return access.response
  const liveClass = access.liveClass as any
  if (liveClass.status !== 'scheduled') {
    return c.json({ error: statusActionMessage(liveClass.status, 'cancel'), code: 'CLASS_NOT_CANCELLABLE' }, 409)
  }
  if (user.role === 'tutor' && liveClass.tutor_id !== user.id) {
    return c.json({ error: 'You can only cancel classes assigned to you', code: 'NOT_CLASS_TUTOR' }, 403)
  }
  if (liveClass.course_id) return c.json({ error: LESSON_PAGES_MESSAGE, code: 'USE_LESSONS_PAGE' }, 409)

  // The status change and the notification intent commit in one transaction
  // (DEV-LVC-004). Delivery runs later as a durable job, so a delivery failure
  // can no longer fail or undo the cancellation.
  const { data: cancelledRows, error } = await (supabase as any).rpc('cancel_live_class_with_outbox', {
    p_class_id: id, p_school_id: user.school_id, p_school_name: (liveClass.school as any)?.name || null, p_reason: reason ?? null,
  })
  const data = Array.isArray(cancelledRows) ? cancelledRows[0] : cancelledRows

  if (error) return c.json({ error: 'Failed to cancel class' }, 500)
  if (!data) return c.json({ error: 'This live class changed before it could be cancelled. Refresh to see its latest status.', code: 'CLASS_STATE_CHANGED' }, 409)

  const notification = data.course_id ? { queued: true } : null

  return c.json({ message: 'Live class cancelled', data, notification })
})

// ── POST /live-classes/:id/start — Tutor starts a class ───────────────────

// ── POST /live-classes/:id/enter — role-safe classroom entry ─────────────
// The canonical classroom URL never carries a role or `start=true` hint. The
// server resolves the action from the durable class and authenticated profile.
liveClassesRouter.post('/:id/enter', async (c) => {
  const user = c.get('user')
  const wantsAdminTakeover = c.req.query('takeover') === '1'
  if (wantsAdminTakeover && user.role !== 'admin') {
    return c.json({ error: 'Only an administrator can take over this class', code: 'ADMIN_REQUIRED' }, 403)
  }
  const access = await requireClassroom(c, wantsAdminTakeover ? 'takeover' : 'view')
  if ('response' in access) return access.response
  const liveClass = access.liveClass as any

  if (liveClass.status === 'completed' || liveClass.status === 'interrupted') {
    return c.json({ error: 'This live class has ended.', code: 'CLASS_ENDED', data: { state: 'completed' } }, 410)
  }
  if (liveClass.status === 'cancelled') {
    return c.json({ error: 'This live class was cancelled.', code: 'CLASS_CANCELLED', data: { state: 'cancelled' } }, 410)
  }
  if (liveClass.status === 'ending') {
    return c.json({ error: 'This live class is ending.', code: 'CLASS_ENDING', data: { state: 'completed' } }, 409)
  }

  if (access.isHost) {
    return c.redirect(`/live-classes/${liveClass.id}/start`, 307)
  }
  if (liveClass.status === 'live') {
    return c.redirect(`/live-classes/${liveClass.id}/join`, 307)
  }
  return c.json({
    error: liveClass.status === 'starting' || liveClass.status === 'ready'
      ? 'Your tutor is opening the classroom.'
      : 'Your tutor has not started this live class yet.',
    code: 'WAITING_FOR_HOST',
    data: { state: 'waiting_for_host', retry_after_ms: 4_000, can_takeover: user.role === 'admin' },
  }, 409)
})

liveClassesRouter.get('/:id/recording-readiness', requireRole('tutor', 'admin'), async (c) => {
  const access = await requireClassroom(c, 'host')
  if ('response' in access) return access.response
  try {
    return c.json({ data: await recorderFleetReadiness() })
  } catch (error) {
    console.warn('[recording] readiness lookup failed:', error)
    return c.json({ data: { state: 'unavailable', message: 'Recording is unavailable. You can continue the class.' } })
  }
})

// TODO(auth): Remove 'admin' role bypass after MVP testing is complete
liveClassesRouter.post('/:id/start', requireRole('tutor', 'admin'), async (c) => {
  const user = c.get('user')
  const { id } = c.req.param()
  // An administrator may use the same ?start=true navigation after creating
  // a class for another tutor. Once it is live they enter as an observer, not
  // as a moderator. Starting a still-scheduled class remains tutor-only.
  const access = await requireClassroom(c, user.role === 'admin' ? 'takeover' : 'host')
  if ('response' in access) return access.response
  const liveClass = access.liveClass as any
  const classroomProvider = providerForClass({ accessMode: liveClass.access_mode, schoolId: user.school_id, persisted: liveClass.classroom_provider })

  if (classroomProvider === 'plugnmeet') {
    if (liveClass.status === 'live' || liveClass.status === 'ready') {
      console.info('live_class.reentry_requested', {
        class_id: liveClass.id,
        room_id: liveClass.provider_room_id || liveClass.id,
        class_status: liveClass.status,
        provider_room_status: liveClass.provider_room_status,
        provider_room_checked_at: liveClass.provider_room_checked_at,
        actor_id: user.id,
        actor_role: user.role,
        entry_route: 'start',
      })
      wakeRecorderWithoutBlockingClassroom()
      const worker = await ensurePlugNmeetReady()
      if (worker.state === 'preparing') return c.json({ data: { id, state: 'preparing', class_title: liveClass.title, course_name: (liveClass.courses as any)?.name || null, is_host: access.isHost } }, 202)
      if (worker.state !== 'ready') return c.json({ error: worker.message || 'The classroom is taking a little longer to open. Please try again in a moment.', code: 'PLUGNMEET_UNAVAILABLE' }, 503)
      try {
        const config = await getPlugNmeetClientConfig({ roomId: liveClass.provider_room_id || liveClass.id, userId: user.id, name: await getParticipantDisplayName(user, access.isHost ? 'Tutor' : 'Administrator'), isHost: access.isHost, isModerator: access.isHost || user.role === 'admin', schoolId: user.school_id, accessMode: liveClass.access_mode })
        return c.json({ data: { ...config, class_title: liveClass.title, course_name: (liveClass.courses as any)?.name || null, share_url: access.isHost ? classShareUrl(liveClass) : null } })
      } catch (error) {
        console.error('[live-classes] plugnmeet resume failed:', error)
        return c.json({ error: 'The classroom is taking a little longer to open. Please try again in a moment.', code: 'PLUGNMEET_UNAVAILABLE' }, 503)
      }
    }
    const staleClaimAt = liveClass.status === 'starting' && access.isHost && liveClass.provider_room_id && liveClass.start_requested_at
      && Date.now() - Date.parse(liveClass.start_requested_at) > STARTING_CLAIM_STALE_MS
      ? String(liveClass.start_requested_at) : null
    if (liveClass.status === 'starting' && !staleClaimAt) return c.json({ data: { id, state: 'preparing', class_title: liveClass.title, course_name: (liveClass.courses as any)?.name || null, is_host: access.isHost } }, 202)
    if (liveClass.status !== 'scheduled' && !staleClaimAt) return c.json({ error: 'This live class is not available to start. Refresh the page to see its latest status.', code: 'CLASS_NOT_SCHEDULED' }, 409)
    if (!access.isHost) return c.json({ error: 'Only the assigned tutor can start this class', code: 'NOT_CLASS_TUTOR' }, 403)
    try {
      wakeRecorderWithoutBlockingClassroom()
      const worker = await ensurePlugNmeetReady()
      if (worker.state === 'preparing') return c.json({ data: { id, state: 'preparing', class_title: liveClass.title, course_name: (liveClass.courses as any)?.name || null, is_host: true } }, 202)
      if (worker.state !== 'ready') return c.json({ error: worker.message || 'The classroom is taking a little longer to open. Please try again in a moment.', code: 'PLUGNMEET_UNAVAILABLE' }, 503)
      // Claim the start before touching the provider. Only one request can
      // win this compare-and-set, so refreshes/double-clicks cannot create a
      // second provider session for the same scheduled class.
      const startRequestedAt = new Date().toISOString()
      // The claim also records the deterministic room name as the intent. If this
      // process dies after the provider call, the room reconciler and a later
      // retry both find the same name instead of orphaning a room.
      const roomId = liveClass.provider_room_id || `${liveClass.id}-g${Number(liveClass.provider_generation || 1)}`
      let claim = (supabase as any).from('live_classes').update({
        status: 'starting', classroom_provider: 'plugnmeet', provider_room_id: roomId, start_requested_at: startRequestedAt, provider_error_at: null, provider_error_message: null, updated_at: startRequestedAt,
      }).eq('id', liveClass.id).eq('school_id', user.school_id)
      // A resumed claim is compare-and-set on the stale timestamp so only one retry wins.
      claim = staleClaimAt ? claim.eq('status', 'starting').eq('start_requested_at', staleClaimAt) : claim.eq('status', 'scheduled')
      const { data: claimed, error: claimError } = await claim.select('id').maybeSingle()
      if (claimError) throw claimError
      if (!claimed) return c.json({ data: { id, state: 'preparing', class_title: liveClass.title, course_name: (liveClass.courses as any)?.name || null, is_host: true } }, 202)
      const admission = await recordingAdmission(liveClass.id)
      await createRoomIdempotent({ roomId, title: liveClass.title, schoolId: user.school_id, courseId: liveClass.course_id, accessMode: liveClass.access_mode, recordingAllowed: admission.admitted })
      const readyAt = new Date().toISOString()
      const { data: updated, error } = await (supabase as any).from('live_classes').update({ status: 'ready', classroom_provider: 'plugnmeet', provider_room_id: roomId, room_ready_at: readyAt, provider_room_status: 'ready', provider_room_checked_at: readyAt, updated_at: readyAt }).eq('id', liveClass.id).eq('school_id', user.school_id).eq('status', 'starting').select('id, title, course_id, tutor_id, duration_minutes, status, scheduled_at, started_at, classroom_provider, provider_room_id, provider_room_status, provider_room_checked_at').single()
      if (error || !updated) throw error || new Error('CLASS_UPDATE_FAILED')
      const config = await getPlugNmeetClientConfig({ roomId, userId: user.id, name: await getParticipantDisplayName(user, 'Tutor'), isHost: true, schoolId: user.school_id, accessMode: liveClass.access_mode })
      return c.json({ data: { ...updated, ...config, ...recordingFlag(admission), class_title: updated.title, course_name: (liveClass.courses as any)?.name || null, share_url: classShareUrl(liveClass) } })
    } catch (error) {
      console.error('[live-classes] plugnmeet start failed:', error)
      return c.json({ error: 'We could not get your classroom ready just now. Please try again in a moment.', code: 'CLASS_START_FAILED' }, 503)
    }
  }

})

// ── POST /live-classes/:id/join — Participant joins a class ───────────────

liveClassesRouter.post('/:id/join', requireRole('tutor', 'student', 'admin'), async (c) => {
  const user = c.get('user')
  const access = await requireClassroom(c)
  if ('response' in access) return access.response
  const liveClass = access.liveClass as any

  // Shared classes are joined through their opaque link. A Learner who only
  // knows the Session UUID must also present the active share token (DEV-LVC-027).
  if (liveClass.access_mode === 'anyone_with_link' && user.role === 'student') {
    const body = await c.req.json().catch(() => ({})) as { share_token?: unknown }
    const presented = typeof body?.share_token === 'string' ? body.share_token : ''
    const expected = typeof liveClass.share_token_hash === 'string' ? liveClass.share_token_hash : ''
    const matches = Boolean(presented && expected) && createHash('sha256').update(presented).digest('hex') === expected
    if (!matches || liveClass.share_link_revoked_at) {
      return c.json({ error: 'Use the shared class link to join this class', code: 'SHARE_TOKEN_REQUIRED' }, 403)
    }
  }

  if (providerForClass({ accessMode: liveClass.access_mode, schoolId: user.school_id, persisted: liveClass.classroom_provider }) === 'plugnmeet') {
    if (liveClass.status !== 'live') return c.json({ error: 'Your tutor has not started this live class yet. Please check back shortly.', code: 'CLASS_NOT_LIVE' }, 409)
    console.info('live_class.reentry_requested', {
      class_id: liveClass.id,
      room_id: liveClass.provider_room_id || liveClass.id,
      class_status: liveClass.status,
      provider_room_status: liveClass.provider_room_status,
      provider_room_checked_at: liveClass.provider_room_checked_at,
      actor_id: user.id,
      actor_role: user.role,
      entry_route: 'join',
    })
    wakeRecorderWithoutBlockingClassroom()
    const worker = await ensurePlugNmeetReady()
    if (worker.state === 'preparing') return c.json({ data: { id: liveClass.id, state: 'preparing', class_title: liveClass.title, course_name: (liveClass.courses as any)?.name || null, is_host: access.isHost } }, 202)
    if (worker.state !== 'ready') return c.json({ error: worker.message || 'The classroom is taking a little longer to open. Please try again in a moment.', code: 'PLUGNMEET_UNAVAILABLE' }, 503)
    try {
      const config = await getPlugNmeetClientConfig({ roomId: liveClass.provider_room_id || liveClass.id, userId: user.id, name: await getParticipantDisplayName(user, access.isHost ? 'Tutor' : user.role === 'admin' ? 'Administrator' : 'Participant'), isHost: access.isHost, isModerator: access.isHost || user.role === 'admin', schoolId: user.school_id, accessMode: liveClass.access_mode })
      return c.json({ data: { ...config, class_title: liveClass.title, course_name: (liveClass.courses as any)?.name || null, share_url: access.isHost ? classShareUrl(liveClass) : null } })
    } catch (error) {
      console.error('[live-classes] plugnmeet join failed:', error)
      return c.json({ error: 'The classroom is taking a little longer to open. Please try again in a moment.', code: 'PLUGNMEET_UNAVAILABLE' }, 503)
    }
  }

})

liveClassesRouter.get('/:id/recording', async (c) => {
  const user = c.get('user')
  const access = await requireClassroom(c, 'view', true)
  if ('response' in access) return access.response
  const sharedClass = access.liveClass.access_mode === 'anyone_with_link'
  if (access.liveClass.classroom_provider !== 'plugnmeet' || (sharedClass && !access.isHost && user.role !== 'admin')) {
    return c.json({ error: 'Recording is not available for this class', code: 'RECORDING_UNAVAILABLE' }, 404)
  }
  const { data: rows, error } = await (supabase as any).from('live_class_recordings').select('id, status, provider_recording_id, r2_file_key, content_type, file_size_bytes, started_at, ended_at').eq('live_class_id', access.liveClass.id).order('created_at', { ascending: false }).limit(10)
  if (error) return c.json({ error: 'Could not load recording', code: 'RECORDING_UNAVAILABLE' }, 500)
  const lifecycle = recordingLifecycle(rows)
  const data = lifecycle.ready
  if (!data) {
    const failure = recordingLifecycleFailure(lifecycle.status)
    return c.json({ error: failure.error, code: failure.code, recording_status: lifecycle.status }, failure.status)
  }
  let playbackUrl: string | null = null
  if (data.r2_file_key) {
    try {
      if (!await privateObjectExists(data.r2_file_key, String(access.liveClass.school_id))) {
        console.warn('[recording] ready recording object is missing', { recording_id: data.id, live_class_id: access.liveClass.id, file_key: data.r2_file_key })
        return c.json({ error: 'The recording file is no longer available.', code: 'RECORDING_NOT_AVAILABLE' }, 404)
      }
      const download = c.req.query('download') === '1'
      const safeTitle = String(access.liveClass.title || 'kanvise-class-recording')
        .replace(/[^a-z0-9_-]+/gi, '-').replace(/^-+|-+$/g, '').slice(0, 100) || 'kanvise-class-recording'
      playbackUrl = await createPresignedDownload(data.r2_file_key, String(access.liveClass.school_id), 600,
        download ? { responseContentDisposition: `attachment; filename="${safeTitle}.mp4"` } : undefined)
    } catch (downloadError) { console.warn('[recording] signed playback URL unavailable:', downloadError) }
  }
  return c.json({ data: { ...data, playback_url: playbackUrl, playback_expires_at: playbackUrl ? new Date(Date.now() + 600_000).toISOString() : null, access: 'class_members_tutor_admin', disposition: c.req.query('download') === '1' ? 'attachment' : 'inline' } })
})

liveClassesRouter.post('/:id/recording-share-link', requireRole('tutor', 'admin'), async (c) => {
  const user = c.get('user')
  const access = await requireClassroom(c, 'host')
  if ('response' in access) return access.response
  const { data: recording } = await (supabase as any).from('live_class_recordings')
    .select('id').eq('live_class_id', access.liveClass.id).eq('status', 'ready').maybeSingle()
  if (!recording) return c.json({ error: 'The recording is not ready to share', code: 'RECORDING_NOT_READY' }, 409)
  const token = randomBytes(32).toString('base64url')
  const now = new Date().toISOString()
  const { error: revokeError } = await (supabase as any).from('live_class_recording_share_links').update({ revoked_at: now })
    .eq('live_class_id', access.liveClass.id).is('revoked_at', null)
  if (revokeError) return c.json({ error: 'Could not create the recording link', code: 'RECORDING_LINK_FAILED' }, 500)
  const { error } = await (supabase as any).from('live_class_recording_share_links').insert({
    school_id: user.school_id, live_class_id: access.liveClass.id,
    token_hash: createHash('sha256').update(token).digest('hex'),
  })
  if (error) return c.json({ error: 'Could not create the recording link', code: 'RECORDING_LINK_FAILED' }, 500)
  return c.json({ data: { url: `${(process.env.FRONTEND_URL || '').replace(/\/$/, '')}/recording/${token}` } }, 201)
})

liveClassesRouter.delete('/:id/recording-share-link', requireRole('tutor', 'admin'), async (c) => {
  const access = await requireClassroom(c, 'host')
  if ('response' in access) return access.response
  const { error } = await (supabase as any).from('live_class_recording_share_links')
    .update({ revoked_at: new Date().toISOString() }).eq('live_class_id', access.liveClass.id).is('revoked_at', null)
  if (error) return c.json({ error: 'Could not revoke the recording link', code: 'RECORDING_LINK_FAILED' }, 500)
  return c.json({ message: 'Recording link revoked' })
})

liveClassesRouter.get('/:id/recap', async (c) => {
  const access = await requireClassroom(c, 'view', true)
  if ('response' in access) return access.response
  if (access.liveClass.classroom_provider !== 'plugnmeet' || !access.liveClass.course_id || access.liveClass.access_mode === 'anyone_with_link') {
    return c.json({ error: 'Class summary is not available for this class', code: 'RECAP_UNAVAILABLE' }, 404)
  }
  const { data, error } = await (supabase as any).from('live_class_recaps')
    .select(access.isHost ? 'id, live_class_id, draft_body, published_body, status, published_at, updated_at' : 'id, live_class_id, published_body, status, published_at, updated_at')
    .eq('live_class_id', access.liveClass.id)
    .or(access.isHost ? 'status.eq.draft,status.eq.published' : 'status.eq.published')
    .maybeSingle()
  if (error) return c.json({ error: 'Could not load live class summary', code: 'RECAP_UNAVAILABLE' }, 500)
  if (!data) return c.json({ error: 'Class summary is not ready', code: 'RECAP_NOT_READY' }, 404)
  return c.json({ data })
})

liveClassesRouter.patch('/:id/recap', requireRole('tutor', 'admin'), async (c) => {
  const user = c.get('user')
  const access = await requireClassroom(c, 'host')
  if ('response' in access) return access.response
  const body = await c.req.json().catch(() => ({}))
  const draft = typeof body.body === 'string' ? body.body.trim().slice(0, 20_000) : ''
  if (!draft) return c.json({ error: 'Summary body is required', code: 'MISSING_FIELDS' }, 400)
  const { data, error } = await (supabase as any).from('live_class_recaps').upsert({ live_class_id: access.liveClass.id, school_id: user.school_id, course_id: access.liveClass.course_id, tutor_id: access.liveClass.tutor_id, draft_body: draft, status: 'draft', updated_at: new Date().toISOString() }, { onConflict: 'live_class_id' }).select('id, live_class_id, draft_body, status, updated_at').single()
  if (error) return c.json({ error: 'Could not save summary draft', code: 'RECAP_SAVE_FAILED' }, 500)
  return c.json({ data })
})

liveClassesRouter.post('/:id/recap/publish', requireRole('tutor', 'admin'), async (c) => {
  const user = c.get('user')
  const access = await requireClassroom(c, 'host')
  if ('response' in access) return access.response
  const body = await c.req.json().catch(() => ({}))
  const recapBody = typeof body.body === 'string' ? body.body : ''
  try {
    const data = await publishClassRecap({ classId: access.liveClass.id, tutorId: access.liveClass.tutor_id, body: recapBody })
    return c.json({ data })
  } catch (error) {
    console.error('[recap] publish failed:', error)
    if (error instanceof Error && error.message === 'Summary body is required') return c.json({ error: 'Summary body is required', code: 'VALIDATION_ERROR' }, 400)
    return c.json({ error: 'Could not publish class summary', code: 'RECAP_PUBLISH_FAILED' }, 500)
  }
})

// ── POST /live-classes/:id/end — Tutor ends a class ──────────────────────

liveClassesRouter.post('/:id/end', requireRole('tutor', 'admin'), async (c) => {
  const user = c.get('user')
  const access = await requireClassroom(c, 'host')
  if ('response' in access) return access.response
  const liveClass = access.liveClass as any

  if (liveClass.status === 'ending') return c.json({ message: 'Ending this live class. We are waiting for the classroom to confirm it has closed.', pending: true }, 202)
  if (!['ready', 'live'].includes(liveClass.status)) return c.json({ error: 'This live class has already ended or is not ready to end yet.', code: 'CLASS_NOT_LIVE' }, 409)
  const endingAt = new Date().toISOString()
  const { error } = await (supabase as any).from('live_classes').update({ status: 'ending', provider_room_checked_at: endingAt, updated_at: endingAt }).eq('id', liveClass.id).eq('school_id', user.school_id).eq('status', liveClass.status)
  if (error) return c.json({ error: 'We could not send the request to end this live class. Please try again.', code: 'CLASS_END_UPDATE_FAILED' }, 500)
  try {
    const { plugNmeet } = await import('../plugnmeet/client')
    await plugNmeet.endRoom(liveClass.provider_room_id || liveClass.id)
  } catch (error) {
    console.warn('[live-classes] plugnmeet room end warning:', error)
    return c.json({ message: 'We are retrying the request to end this live class.', pending: true }, 202)
  }
  return c.json({ message: 'Ending this live class. It will be marked ended once the classroom confirms closure.', pending: true }, 202)
})

// ── POST /live-classes/:id/regenerate-link — invalidate a leaked class link ─

liveClassesRouter.post('/:id/regenerate-link', requireRole('tutor', 'admin'), async (c) => {
  const user = c.get('user')
  const access = await requireClassroom(c, 'host')
  if ('response' in access) return access.response
  const liveClass = access.liveClass as any
  if (liveClass.access_mode !== 'anyone_with_link') return c.json({ error: 'Only shared classes have a link to regenerate', code: 'NOT_SHARED_CLASS' }, 400)
  const shareToken = randomBytes(9).toString('base64url').slice(0, 12)
  const now = new Date().toISOString()
  // Revoke existing guest sessions first and only reveal the new secret after the
  // rotation commits, so a partial failure never leaves old guests admitted
  // beside a replaced link (DEV-LVC-006).
  const { error: revokeError } = await (supabase as any).from('live_class_guests').update({ revoked_at: now })
    .eq('live_class_id', liveClass.id).is('revoked_at', null)
  if (revokeError) return c.json({ error: 'Could not create a new class link', code: 'LINK_REGENERATE_FAILED' }, 500)
  const { error } = await (supabase.from('live_classes') as any).update({
    share_token_hash: createHash('sha256').update(shareToken).digest('hex'),
    share_token_encrypted: encryptClassLinkToken(shareToken), share_link_revoked_at: null,
  }).eq('id', liveClass.id).eq('school_id', user.school_id)
  if (error) return c.json({ error: 'Could not create a new class link', code: 'LINK_REGENERATE_FAILED' }, 500)
  return c.json({ data: { share_token: shareToken } })
})
