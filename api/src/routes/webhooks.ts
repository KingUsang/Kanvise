import { Hono } from 'hono'
import { createHmac, timingSafeEqual } from 'node:crypto'
import { handleSupabaseEmailHook } from './supabase-email-hook'
import { supabase } from '../lib/supabase'
import { UUID_PATTERN } from '../lib/product-courses'
import { studentHasCourseAccess } from '../lib/student-course-access'
import { lessonIdOfRoom, verifyPlugNmeetWebhook } from '../plugnmeet/client'
import { createPresignedUpload, verifyPrivateUpload } from '../storage/r2'
import { enqueueKaviRecordingPipelineSafe } from '../kavi/jobs/recording-summary'
import { handleEmailDeliveryWebhook } from './email-delivery-webhook'
import { eventUuid, trackForProfile } from '../lib/analytics'
import { isModelLesson, isOneOffLesson, studentOnWork } from '../lib/one-off-lessons'

/**
 * Records the tutor's or an admin's time in the room. An admin's role is the choice they made for this lesson (Lead or
 * Watch, 07 CR-09); with no choice they lead. A retried delivery adds nothing (one open row per person).
 */
export async function recordStaffPresence(db: any, liveClass: { id: string; school_id: string; tutor_id: string }, personId: string, action: 'joined' | 'left') {
  let role: 'tutor' | 'admin_lead' | 'admin_watch' | null = null
  if (personId === liveClass.tutor_id) role = 'tutor'
  else {
    const { data: membership, error } = await db.from('account_memberships').select('role')
      .eq('school_id', liveClass.school_id).eq('person_id', personId).eq('status', 'active').eq('role', 'admin').limit(1).maybeSingle()
    if (error) throw error
    if (!membership) return null
    const { data: link, error: linkError } = await db.from('lesson_join_links').select('role')
      .eq('lesson_id', liveClass.id).eq('person_id', personId).in('role', ['admin_lead', 'admin_watch']).is('revoked_at', null)
      .order('created_at', { ascending: false }).limit(1).maybeSingle()
    if (linkError) throw linkError
    role = link?.role === 'admin_watch' ? 'admin_watch' : 'admin_lead'
  }
  const now = new Date().toISOString()
  if (action === 'joined') {
    const inserted = await db.from('lesson_presence').insert({ school_id: liveClass.school_id, lesson_id: liveClass.id, person_id: personId, role, joined_at: now })
    if (inserted.error && inserted.error.code !== '23505') throw inserted.error
  } else {
    const { error } = await db.from('lesson_presence').update({ left_at: now }).eq('lesson_id', liveClass.id).eq('person_id', personId).eq('role', role).is('left_at', null)
    if (error) throw error
  }
  return role
}

// Rooms are named `<lesson id>-gN`. Only a bare uuid can be compared with `id`, which is a uuid column; a
// suffixed name matches the current room alone.
const findByRoom = (roomId: string, columns: string) => {
  const query = (supabase as any).from('live_classes').select(columns)
  return (UUID_PATTERN.test(roomId)
    ? query.or(`provider_room_id.eq.${roomId},id.eq.${roomId}`)
    : query.eq('provider_room_id', roomId)
  ).maybeSingle()
}

// The lesson a room name belongs to, even after the lesson has moved to a newer room. Only for what must not be
// lost with the old room: its recording, and people leaving it.
const findByEarlierRoom = async (roomId: string, columns: string) => {
  const lessonId = lessonIdOfRoom(roomId)
  if (!UUID_PATTERN.test(lessonId)) return { data: null, error: null }
  return (supabase as any).from('live_classes').select(columns).eq('id', lessonId).maybeSingle()
}

// A person's identity in a room: their profile id, or `guest_<id>` for an open-link guest. The recorder is neither.
const GUEST_IDENTITY = /^guest_[0-9a-f-]{36}$/i
const isPersonIdentity = (identity: unknown) => typeof identity === 'string' && (UUID_PATTERN.test(identity) || GUEST_IDENTITY.test(identity))
const identityOf = (payload: any) => payload?.participant?.user_id || payload?.participant?.identity

/**
 * PlugNmeet's End meeting closes the room at once: everyone in it leaves and room_finished follows within a second
 * (staging, 12 Dec: people left at 10:14:39.7 to 10:14:40.5, room_finished at 10:14:40.8). A room that closes on its
 * own only does so after it has stood empty for a while (on 12 Dec a room left empty for 29 s was still open), so a
 * person leaving in the last few seconds before room_finished means someone closed the room from inside.
 */
export const CLOSED_FROM_ROOM_WINDOW_MS = 10_000

async function roomWasClosedFromInside(db: any, roomId: string, finishedAt: Date) {
  const { data, error } = await db.from('plugnmeet_webhook_inbox').select('payload')
    .eq('room_id', roomId).eq('event_name', 'participant_left')
    .gte('received_at', new Date(finishedAt.getTime() - CLOSED_FROM_ROOM_WINDOW_MS).toISOString())
    .lte('received_at', finishedAt.toISOString()).limit(50)
  if (error) throw error
  return (data || []).some((row: any) => isPersonIdentity(identityOf(row.payload)))
}

// Whether any person ever joined any room of the lesson. Rooms are named `<lesson id>-gN`.
async function anyoneEverJoined(db: any, lessonId: string) {
  const { data, error } = await db.from('plugnmeet_webhook_inbox').select('payload')
    .like('room_id', `${lessonId}%`).eq('event_name', 'participant_joined').limit(200)
  if (error) throw error
  return (data || []).some((row: any) => isPersonIdentity(identityOf(row.payload)))
}

export const webhooksRouter = new Hono()

function validRecorderSignature(body: string, supplied: string | null | undefined) {
  const secret = process.env.RECORDER_CALLBACK_SECRET || ''
  const expected = secret ? createHmac('sha256', secret).update(body).digest('hex') : ''
  return Boolean(secret && supplied && supplied.length === expected.length && timingSafeEqual(Buffer.from(supplied), Buffer.from(expected)))
}

webhooksRouter.post('/supabase/send-email', (c) => handleSupabaseEmailHook(c.req.raw))
webhooksRouter.post('/email-delivery', (c) => handleEmailDeliveryWebhook(c.req.raw))

// PlugNmeet sends one signed webhook stream for the enrolled-class provider.
// Persist first, then apply the small amount of synchronous state needed by
// the classroom UI. Provider retries must not duplicate side effects.
webhooksRouter.post('/plugnmeet', async (c) => {
  const contentType = c.req.header('Content-Type') || ''
  if (contentType && !contentType.toLowerCase().startsWith('application/webhook+json') && !contentType.toLowerCase().startsWith('application/json')) return c.text('Unsupported content type', 415)
  const body = await c.req.text()
  const signature = c.req.header('Authorization') || null
  if (!verifyPlugNmeetWebhook(body, signature)) return c.text('Invalid webhook signature', 401)

  let event: any
  try { event = JSON.parse(body) } catch { return c.text('Invalid JSON', 400) }
  const eventId = String(event.id || '')
  const eventName = String(event.event || '')
  const roomId = String(event.room?.room_id || event.room?.id || event.room_id || '') || null
  if (!eventId || !eventName) return c.text('OK', 200)
  console.info('live_class.plugnmeet_webhook_received', { event_id: eventId, event_name: eventName, room_id: roomId })

  const { data: inserted, error: inboxError } = await (supabase as any).from('plugnmeet_webhook_inbox').upsert({
    provider_event_id: eventId,
    event_name: eventName,
    room_id: roomId,
    payload: event,
  }, { onConflict: 'provider_event_id', ignoreDuplicates: true }).select('id, processed_at, attempts, received_at').maybeSingle()
  if (inboxError) {
    console.error('[webhook/plugnmeet] inbox insert failed:', inboxError)
    return c.text('Retry', 500)
  }
  // Retried delivery must re-run an event which was persisted but not fully
  // processed; otherwise a temporary database failure loses the event forever.
  const inbox = inserted || (await (supabase as any).from('plugnmeet_webhook_inbox')
    .select('id, processed_at, attempts, received_at').eq('provider_event_id', eventId).maybeSingle()).data
  if (inbox?.processed_at) return c.text('OK', 200)

  const db = supabase as any
  const check = <T extends { error?: any }>(result: T): T => {
    if (result.error) throw result.error
    return result
  }
  // The inbox row is only marked processed after every required effect has been
  // written. Ignored events get an explicit outcome instead of staying unfinished.
  const markProcessed = async (outcome: string) => {
    check(await db.from('plugnmeet_webhook_inbox')
      .update({ processed_at: new Date().toISOString(), attempts: (inbox?.attempts || 0) + 1, last_error: null, outcome }).eq('provider_event_id', eventId))
    return c.text('OK', 200)
  }

  try {
    if (!roomId) return await markProcessed('ignored_no_room')
    const participantIdentity = String(event.participant?.user_id || event.participant?.identity || '')
    const guestMatch = /^guest_([0-9a-f-]{36})$/i.exec(participantIdentity)
    // Only a person has attendance or presence. The recorder and other room bots have their own, non-id identities.
    const isPerson = UUID_PATTERN.test(participantIdentity)

    const columns = 'id, school_id, status, course_id, students_managed, tutor_id, classroom_provider, provider_room_id, started_at, lesson_started_at'
    let { data: liveClass } = check(await findByRoom(roomId, columns))
    // Anything else from an earlier room is stale and changes nothing.
    if (!liveClass && eventName === 'recording_proceeded') {
      liveClass = check(await findByEarlierRoom(roomId, columns)).data
    }
    if (!liveClass && eventName === 'participant_left' && (isPerson || guestMatch)) {
      const earlier = check(await findByEarlierRoom(roomId, columns)).data
      // Their time stays open if they have since joined the newer room, and closes when they leave that one.
      const rejoined = earlier?.provider_room_id ? check(await db.from('plugnmeet_webhook_inbox').select('id')
        .eq('room_id', earlier.provider_room_id).eq('event_name', 'participant_joined')
        .or(`payload->participant->>user_id.eq.${participantIdentity},payload->participant->>identity.eq.${participantIdentity}`)
        .limit(1).maybeSingle()).data : null
      if (!rejoined) liveClass = earlier
    }
    if (!liveClass || liveClass.classroom_provider !== 'plugnmeet') return await markProcessed('ignored_unknown_room')
    console.info('live_class.plugnmeet_webhook_matched', {
      event_id: eventId, event_name: eventName, room_id: roomId, class_id: liveClass.id, class_status: liveClass.status,
    })

    // A room is only genuinely live when PlugNmeet says the meeting started or
    // somebody joined it. Room creation alone merely makes it ready.
    if (eventName === 'room_started' || (eventName === 'participant_joined' && participantIdentity)) {
      const observedAt = new Date().toISOString()
      check(await db.from('live_classes').update({
        status: 'live', provider_room_status: 'active', provider_room_checked_at: observedAt,
        last_provider_event_at: observedAt, provider_error_at: null, provider_error_message: null,
      }).eq('id', liveClass.id).in('status', ['starting', 'ready', 'live']))
      // Preserve the first provider-confirmed start time through retries and
      // later participant joins; never overwrite it with a browser click.
      check(await db.from('live_classes').update({ started_at: observedAt })
        .eq('id', liveClass.id).is('started_at', null))
      if (!liveClass.started_at) {
        trackForProfile('lesson_started', liveClass.tutor_id, {
          account_id: liveClass.school_id, course_id: liveClass.course_id, lesson_id: liveClass.id, role: 'tutor',
        }, { uuid: eventUuid('lesson_started', liveClass.id) })
      }
    }
    if (eventName === 'participant_joined' && participantIdentity) {
      if (guestMatch && liveClass.course_id === null) {
        const guestId = guestMatch[1]
        const { data: guest } = check(await db.from('live_class_guests')
          .select('id').eq('id', guestId).eq('live_class_id', liveClass.id).eq('school_id', liveClass.school_id).is('revoked_at', null).maybeSingle())
        if (guest) {
          // One lightweight lead-engagement row per guest/class. On reconnect we
          // retain the original join time and clear left_at for the final leave.
          check(await db.from('guest_live_class_attendance').upsert({
            school_id: liveClass.school_id, live_class_id: liveClass.id, guest_id: guestId,
            joined_at: new Date().toISOString(),
          }, { onConflict: 'live_class_id,guest_id', ignoreDuplicates: true }))
          check(await db.from('guest_live_class_attendance').update({ left_at: null, duration_seconds: null })
            .eq('live_class_id', liveClass.id).eq('guest_id', guestId))
        }
      }
      // Canonical access: direct, Sub-programme and Programme enrolments of an active Learner (DEV-ATD-008).
      // A one-off lesson has no course: its learners are the students seated on it.
      const enrolled = !isPerson ? false
        : liveClass.course_id ? await studentHasCourseAccess(participantIdentity, liveClass.school_id, liveClass.course_id)
          : isOneOffLesson(liveClass) ? await studentOnWork(participantIdentity, liveClass.school_id, { course_id: null, lesson_id: liveClass.id })
            : false
      // A student's stay is in the one attendance record, lesson_presence, with role 'student'.
      if (enrolled) {
        // A retried delivery must not add a second open attendance row (DEV-WHK-002).
        const { data: openRecord } = check(await db.from('lesson_presence').select('id')
          .eq('lesson_id', liveClass.id).eq('person_id', participantIdentity).eq('role', 'student').is('left_at', null).limit(1).maybeSingle())
        if (!openRecord) {
          // A concurrent delivery may win the race; the partial unique index on open
          // rows (DEV-ATT-003) rejects the loser with 23505, which means "already open".
          const inserted = await db.from('lesson_presence').insert({ school_id: liveClass.school_id, lesson_id: liveClass.id, person_id: participantIdentity, role: 'student', joined_at: new Date().toISOString() })
          if (inserted.error && inserted.error.code !== '23505') throw inserted.error
        }
      }
    }
    if ((eventName === 'participant_joined' || eventName === 'participant_left') && isPerson) {
      // The tutor's and admins' time in the room is in the same record, with their own role (17).
      await recordStaffPresence(db, liveClass, participantIdentity, eventName === 'participant_joined' ? 'joined' : 'left')
    }
    if (eventName === 'participant_left' && (isPerson || guestMatch)) {
      const leftAt = new Date()
      if (guestMatch) {
        const { data: guestRecord } = check(await db.from('guest_live_class_attendance')
          .select('id, joined_at').eq('live_class_id', liveClass.id).eq('guest_id', guestMatch[1]).maybeSingle())
        if (guestRecord) check(await db.from('guest_live_class_attendance').update({
          left_at: leftAt.toISOString(), duration_seconds: Math.max(0, Math.round((leftAt.getTime() - new Date(guestRecord.joined_at).getTime()) / 1000)),
        }).eq('id', guestRecord.id))
      }
      // duration_seconds is worked out by the database from the two times.
      const { data: record } = check(await db.from('lesson_presence').select('id').eq('lesson_id', liveClass.id).eq('person_id', participantIdentity).eq('role', 'student').is('left_at', null).order('joined_at', { ascending: false }).limit(1).maybeSingle())
      if (record) check(await db.from('lesson_presence').update({ left_at: leftAt.toISOString() }).eq('id', record.id))
    }
    // End meeting pressed inside PlugNmeet closes the room of a started lesson. That ends the lesson, as Kanvise's own
    // End lesson would, instead of treating it as a lost connection and putting the lesson back to scheduled (item 8).
    // It ends as an automatic end, so the tutor can still restart it for 60 minutes if it was a mistake.
    if (eventName === 'room_finished' && ['ready', 'live'].includes(liveClass.status) && liveClass.lesson_started_at
        && liveClass.provider_room_id === roomId) {
      const finishedAt = inbox?.received_at ? new Date(inbox.received_at) : new Date()
      if (await roomWasClosedFromInside(db, roomId, finishedAt)) {
        const { error: endError } = await db.rpc('end_lesson', {
          p_school_id: liveClass.school_id, p_actor_id: null, p_lesson_id: liveClass.id, p_automatic: true,
        })
        if (endError) throw endError
        console.info('live_class.plugnmeet_room_closed_from_inside', { event_id: eventId, room_id: roomId, class_id: liveClass.id })
        liveClass = { ...liveClass, status: 'ending' }
      }
    }
    if (eventName === 'room_finished' && liveClass.status === 'ending') {
      const endedAt = new Date().toISOString()
      check(await db.from('live_classes').update({
        status: 'completed', provider_room_status: 'ended', provider_room_checked_at: endedAt,
        last_provider_event_at: endedAt, provider_error_at: null, provider_error_message: null,
      }).eq('id', liveClass.id).in('status', ['starting', 'ready', 'live', 'ending']))
      // Keep the first terminal provider observation when delivery is retried.
      check(await db.from('live_classes').update({ ended_at: endedAt })
        .eq('id', liveClass.id).is('ended_at', null))
      trackForProfile('lesson_ended', liveClass.tutor_id, {
        account_id: liveClass.school_id, course_id: liveClass.course_id, lesson_id: liveClass.id, ended_by: 'tutor',
        duration_minutes: liveClass.started_at ? Math.max(0, Math.round((Date.parse(endedAt) - Date.parse(liveClass.started_at)) / 60_000)) : null,
      }, { uuid: eventUuid('lesson_ended', liveClass.id) })
    }
    if (eventName === 'room_finished' && liveClass.status !== 'ending') {
      // PlugNmeet rooms are disposable. Network loss can leave an older room
      // empty and trigger its provider timeout; that must not end the durable
      // Kanvise class. Atomically prepare a new generation for the tutor.
      const { error: recoveryError } = await db.rpc('prepare_live_class_provider_recovery', {
        p_live_class_id: liveClass.id,
        p_provider_room_id: roomId,
      })
      if (recoveryError) {
        console.error('live_class.plugnmeet_webhook_recovery_failed', {
          event_id: eventId, room_id: roomId, class_id: liveClass.id, class_status: liveClass.status,
          error: recoveryError.message || String(recoveryError),
        })
        throw recoveryError
      }
      console.warn('live_class.plugnmeet_webhook_recovery_prepared', {
        event_id: eventId, room_id: roomId, class_id: liveClass.id, previous_status: liveClass.status,
      })
      // Start lesson was pressed but nobody ever got into a room, so the lesson never began. Forget that start, so
      // "Running" and the recordings list count from the real start once someone is in (item 9).
      if (liveClass.lesson_started_at && !(await anyoneEverJoined(db, liveClass.id))) {
        check(await db.from('live_classes').update({ lesson_started_at: null, lesson_started_by: null, started_at: null })
          .eq('id', liveClass.id).eq('status', 'scheduled').is('provider_room_id', null))
        console.info('live_class.plugnmeet_unused_start_cleared', { event_id: eventId, room_id: roomId, class_id: liveClass.id })
      }
    }
    if (eventName === 'room_finished') {
      const endedAt = new Date()
      const { data: openGuestRecords } = check(await db.from('guest_live_class_attendance')
        .select('id, joined_at').eq('live_class_id', liveClass.id).is('left_at', null))
      for (const record of openGuestRecords || []) {
        check(await db.from('guest_live_class_attendance').update({
          left_at: endedAt.toISOString(), duration_seconds: Math.max(0, Math.round((endedAt.getTime() - new Date(record.joined_at).getTime()) / 1000)),
        }).eq('id', record.id))
      }
    }
    if (eventName === 'recording_proceeded') {
      // PlugNmeet calls this field record_id. Keep the compatibility fallbacks
      // for older event payloads, but never overwrite an earlier segment.
      const recordingId = event.recording_info?.record_id || event.recording_info?.recording_id || event.recording_info?.id || null
      if (!recordingId) throw new Error('recording_proceeded did not include record_id')
      // ignoreDuplicates: the recorder's upload often lands first (staging: 0.2 s before this webhook). Updating the
      // row here set that uploaded segment back to pending, so the finalize job never found it.
      check(await db.from('live_class_recording_segments').upsert({
        live_class_id: liveClass.id, provider_recording_id: recordingId, status: 'pending', updated_at: new Date().toISOString(),
      }, { onConflict: 'provider_recording_id', ignoreDuplicates: true }))
      const { data: mergeJob } = check(await db.from('live_class_jobs')
        .select('id').eq('job_type', 'recording_finalize').eq('live_class_id', liveClass.id).eq('status', 'waiting').maybeSingle())
      if (mergeJob) {
        check(await db.from('live_class_recordings').upsert({
          live_class_id: liveClass.id, provider_recording_id: recordingId, status: 'pending', updated_at: new Date().toISOString(),
        }, { onConflict: 'live_class_id' }))
        // The recorder hook and webhook are independent asynchronous deliveries.
        // If R2 arrived first, promote the already-verified segment immediately.
        const { data: uploaded } = check(await db.from('live_class_recording_segments')
          .select('r2_file_key, content_type, file_size_bytes, checksum, ended_at').eq('provider_recording_id', recordingId).eq('status', 'uploaded').maybeSingle())
        if (uploaded?.r2_file_key) {
          const { data: readyRecording } = check(await db.from('live_class_recordings').update({
            r2_file_key: uploaded.r2_file_key, status: 'ready', content_type: uploaded.content_type,
            file_size_bytes: uploaded.file_size_bytes, checksum: uploaded.checksum, ended_at: uploaded.ended_at || new Date().toISOString(), updated_at: new Date().toISOString(),
          }).eq('live_class_id', liveClass.id).select('id, recording_version, delete_after').maybeSingle())
          if (isModelLesson(liveClass) && readyRecording?.id) {
            await enqueueKaviRecordingPipelineSafe({
              schoolId: liveClass.school_id,
              lessonId: liveClass.id,
              recordingId: String(readyRecording.id),
              recordingVersion: typeof readyRecording.recording_version === 'number' ? readyRecording.recording_version : 1,
              deleteAfter: typeof readyRecording.delete_after === 'string' ? readyRecording.delete_after : null,
            })
          }
        }
        // Complete the merge job last. Until then a replayed delivery still finds
        // it waiting and repeats the idempotent steps above.
        check(await db.from('live_class_jobs')
          .update({ status: 'complete', completed_at: new Date().toISOString() }).eq('id', mergeJob.id))
      }
    }
    if (eventName === 'room_finished') {
      check(await db.from('live_class_jobs').upsert({
        job_type: 'recording_finalize', live_class_id: liveClass.id, payload: {}, status: 'pending', available_at: new Date(Date.now() + 2 * 60_000).toISOString(),
      }, { onConflict: 'job_type,live_class_id' }))
    }
    return await markProcessed('processed')
  } catch (error: any) {
    // Leave processed_at empty so the provider's retry re-runs the event, and
    // record why for operators.
    console.error('live_class.plugnmeet_webhook_failed', { event_id: eventId, event_name: eventName, room_id: roomId, error: error?.message || String(error) })
    await db.from('plugnmeet_webhook_inbox')
      .update({ attempts: (inbox?.attempts || 0) + 1, last_error: String(error?.message || error).slice(0, 500) }).eq('provider_event_id', eventId)
      .then(undefined, () => undefined)
    return c.text('Retry', 500)
  }
})

// The recorder uploads a completed MP4 to R2 in its post_transcoding hook, then
// calls this endpoint. It has no browser/session authority: only a dedicated
// HMAC secret and a narrowly-scoped R2 key are accepted.
webhooksRouter.post('/plugnmeet-recording-upload/prepare', async (c) => {
  const body = await c.req.text()
  if (!validRecorderSignature(body, c.req.header('X-Kanvise-Recorder-Signature'))) return c.text('Invalid recorder signature', 401)
  let input: any
  try { input = JSON.parse(body) } catch { return c.text('Invalid JSON', 400) }
  const roomId = String(input.room_id || '')
  const recordingId = String(input.recording_id || '')
  const contentType = String(input.content_type || 'video/mp4')
  const fileSizeBytes = Number(input.file_size_bytes)
  if (!roomId || !recordingId || !Number.isInteger(fileSizeBytes) || fileSizeBytes <= 0) return c.text('Invalid recording upload payload', 400)
  const columns = 'id, school_id, classroom_provider'
  const liveClass = (await findByRoom(roomId, columns)).data || (await findByEarlierRoom(roomId, columns)).data
  if (!liveClass || liveClass.classroom_provider !== 'plugnmeet') return c.text('Unknown room', 404)
  const extension = contentType === 'video/webm' ? 'webm' : 'mp4'
  const upload = await createPresignedUpload({ schoolId: liveClass.school_id, entityType: 'live_class_recording', contextId: liveClass.id, fileName: `recording.${extension}`, contentType, fileSizeBytes })
  return c.json({ data: { r2_file_key: upload.fileKey, presigned_url: upload.presignedUrl, expires_in_seconds: upload.expiresInSeconds } })
})

webhooksRouter.post('/plugnmeet-recording-upload', async (c) => {
  const body = await c.req.text()
  if (!validRecorderSignature(body, c.req.header('X-Kanvise-Recorder-Signature'))) return c.text('Invalid recorder signature', 401)
  let input: any
  try { input = JSON.parse(body) } catch { return c.text('Invalid JSON', 400) }
  const roomId = String(input.room_id || '')
  const recordingId = String(input.recording_id || '')
  const fileKey = String(input.r2_file_key || '')
  const contentType = String(input.content_type || 'video/mp4')
  const fileSizeBytes = Number(input.file_size_bytes)
  if (!roomId || !recordingId || !fileKey || !Number.isInteger(fileSizeBytes) || fileSizeBytes <= 0) return c.text('Invalid recording upload payload', 400)
  const columns = 'id, school_id, course_id, students_managed, status, classroom_provider'
  const liveClass = (await findByRoom(roomId, columns)).data || (await findByEarlierRoom(roomId, columns)).data
  if (!liveClass || liveClass.classroom_provider !== 'plugnmeet') return c.text('Unknown room', 404)
  const verified = await verifyPrivateUpload({ fileKey, schoolId: liveClass.school_id, entityType: 'live_class_recording', contextId: liveClass.id, contentType, fileSizeBytes })
  const { error } = await (supabase as any).from('live_class_recording_segments').upsert({
    live_class_id: liveClass.id, provider_recording_id: recordingId, r2_file_key: fileKey, status: 'uploaded', content_type: contentType,
    file_size_bytes: fileSizeBytes, checksum: verified.checksum, ended_at: new Date().toISOString(), updated_at: new Date().toISOString(),
  }, { onConflict: 'provider_recording_id' })
  if (error) throw error
  const { data: finalRecording } = await (supabase as any).from('live_class_recordings')
    .select('id, recording_version, delete_after').eq('live_class_id', liveClass.id).eq('provider_recording_id', recordingId).maybeSingle()
  if (finalRecording) {
    const { error: finalError } = await (supabase as any).from('live_class_recordings').update({
      r2_file_key: fileKey, status: 'ready', content_type: contentType, file_size_bytes: fileSizeBytes,
      checksum: verified.checksum, ended_at: new Date().toISOString(), updated_at: new Date().toISOString(),
    }).eq('id', finalRecording.id)
    if (finalError) throw finalError
    // Every lesson (on a course, or a one-off) gets the recording pipeline; old live classes do not.
    if (isModelLesson(liveClass)) {
      await enqueueKaviRecordingPipelineSafe({
        schoolId: liveClass.school_id,
        lessonId: liveClass.id,
        recordingId: String(finalRecording.id),
        recordingVersion: typeof finalRecording.recording_version === 'number' ? finalRecording.recording_version : 1,
        deleteAfter: typeof finalRecording.delete_after === 'string' ? finalRecording.delete_after : null,
      })
    }
  }
  if (liveClass.status === 'completed' && !finalRecording) {
    const { data: finalizeJob } = await (supabase as any).from('live_class_jobs')
      .select('status').eq('job_type', 'recording_finalize').eq('live_class_id', liveClass.id).maybeSingle()
    if (finalizeJob?.status !== 'waiting') {
      const { error: jobError } = await (supabase as any).from('live_class_jobs').upsert({
        job_type: 'recording_finalize', live_class_id: liveClass.id, payload: {}, status: 'pending', available_at: new Date().toISOString(),
      }, { onConflict: 'job_type,live_class_id' })
      if (jobError) throw jobError
    }
  }
  return c.text('OK', 200)
})
