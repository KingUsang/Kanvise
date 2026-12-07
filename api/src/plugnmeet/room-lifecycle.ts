import { supabase } from '../lib/supabase'
import { plugNmeet } from './client'
import { eventUuid, trackForProfile } from '../lib/analytics'

// A starting claim younger than this has not had time to create its room.
const STARTING_CLAIM_GRACE_MS = 60_000

// How long after a started lesson should have finished, with no room, before it counts as ended.
const CLOSED_LESSON_GRACE_MS = 60 * 60_000
// A lesson just reset or restarted gets time to be opened again.
const REOPEN_GRACE_MS = 15 * 60_000

/**
 * A started lesson whose room closed goes back to `scheduled` so it can be reopened.
 * If nobody does, nothing else would ever finish it, so complete it here and the
 * tutor can write the summary.
 */
async function completeAbandonedLessons(now: Date, limit: number) {
  const { data: lessons, error } = await (supabase as any).from('live_classes')
    .select('id, school_id, tutor_id, course_id, scheduled_at, duration_minutes, started_at, lesson_started_at, provider_room_checked_at')
    .eq('classroom_provider', 'plugnmeet')
    .eq('status', 'scheduled')
    .not('lesson_started_at', 'is', null)
    .order('scheduled_at', { ascending: true })
    .limit(limit)
  if (error) throw error

  let completed = 0
  for (const lesson of lessons || []) {
    const length = Number(lesson.duration_minutes || 240) * 60_000
    const due = Math.max(Date.parse(lesson.scheduled_at), Date.parse(lesson.lesson_started_at)) + length + CLOSED_LESSON_GRACE_MS
    const closedAt = lesson.provider_room_checked_at ? Date.parse(lesson.provider_room_checked_at) : null
    if (now.getTime() < due || (closedAt !== null && now.getTime() - closedAt < REOPEN_GRACE_MS)) continue
    const endedAt = new Date(closedAt ?? now.getTime()).toISOString()
    const { error: updateError } = await (supabase as any).from('live_classes')
      .update({ status: 'completed', ended_at: endedAt }).eq('id', lesson.id).eq('status', 'scheduled')
    if (updateError) throw updateError
    trackForProfile('lesson_ended', lesson.tutor_id, {
      account_id: lesson.school_id, course_id: lesson.course_id, lesson_id: lesson.id, ended_by: 'system',
      duration_minutes: lesson.started_at ? Math.max(0, Math.round((Date.parse(endedAt) - Date.parse(lesson.started_at)) / 60_000)) : null,
    }, { uuid: eventUuid('lesson_ended', lesson.id) })
    completed += 1
  }
  return completed
}

// Webhooks are the immediate source of truth. This bounded sweep protects the
// Kanvise state machine when a provider delivery is delayed or unavailable.
export async function reconcileInactivePlugNmeetClasses(now = new Date(), limit = 100) {
  const { data: classes, error } = await (supabase as any).from('live_classes')
    .select('id, school_id, tutor_id, course_id, started_at, provider_room_id, status, scheduled_at, duration_minutes, start_requested_at')
    .eq('classroom_provider', 'plugnmeet')
    .in('status', ['starting', 'ready', 'live', 'ending'])
    .order('scheduled_at', { ascending: true })
    .limit(limit)
  if (error) throw error

  let completed = 0
  let reset = 0
  let interrupted = 0
  let endRetried = 0
  let checked = 0
  for (const liveClass of classes || []) {
    const roomId = String(liveClass.provider_room_id || liveClass.id)
    if (liveClass.status === 'starting' && liveClass.start_requested_at
      && now.getTime() - Date.parse(liveClass.start_requested_at) < STARTING_CLAIM_GRACE_MS) continue
    try {
      checked += 1
      const active = await plugNmeet.isRoomActive(roomId)
      console.info('live_class.plugnmeet_reconciliation_checked', {
        class_id: liveClass.id,
        room_id: roomId,
        class_status: liveClass.status,
        provider_active: active,
      })
      const endDeadline = new Date(new Date(liveClass.scheduled_at).getTime() + (Number(liveClass.duration_minutes || 240) + 60) * 60_000)
      if (active && liveClass.status === 'ending' && now >= endDeadline) {
        // The provider kept accepting end requests but never closed the room.
        // Stop retrying and surface the class as interrupted.
        const { error: interruptError } = await (supabase as any).from('live_classes').update({
          status: 'interrupted', provider_room_status: 'unavailable', provider_room_checked_at: now.toISOString(),
          provider_error_at: now.toISOString(), provider_error_message: 'Provider room stayed active after end requests',
        }).eq('id', liveClass.id).eq('status', 'ending')
        if (interruptError) throw interruptError
        interrupted += 1
        continue
      }
      if (active && liveClass.status === 'ending') {
        // The end request did not reach the provider (or its webhook was lost).
        // Retry it here until the room closes or the class deadline passes; the
        // class is only completed once the provider confirms the room is gone
        // (DEV-LVC-005).
        await plugNmeet.endRoom(roomId)
        await (supabase as any).from('live_classes').update({ provider_room_checked_at: now.toISOString() })
          .eq('id', liveClass.id).eq('status', 'ending')
        endRetried += 1
        continue
      }
      if (active) {
        // `isRoomActive` proves the provider room exists, not that a tutor or
        // learner joined. Only webhooks promote ready -> live.
        const { error: monitorError } = await (supabase as any).from('live_classes').update({
          provider_room_status: liveClass.status === 'starting' || liveClass.status === 'ready' ? 'ready' : 'active',
          provider_room_checked_at: now.toISOString(), provider_error_at: null, provider_error_message: null,
          ...(liveClass.status === 'starting' ? { status: 'ready', room_ready_at: now.toISOString() } : {}),
        }).eq('id', liveClass.id).eq('status', liveClass.status)
        if (monitorError) throw monitorError
        continue
      }
      if (liveClass.status === 'starting' || liveClass.status === 'ready') {
        // Nobody entered before PlugNmeet's empty timeout. The scheduled class
        // can safely be started again with the same Kanvise class ID.
        const { error: resetError } = await (supabase as any).rpc('prepare_live_class_provider_recovery', {
          p_live_class_id: liveClass.id, p_provider_room_id: roomId,
        })
        if (resetError) throw resetError
        console.warn('live_class.plugnmeet_recovery_prepared', {
          class_id: liveClass.id, room_id: roomId, previous_status: liveClass.status, reason: 'provider_room_inactive',
        })
        reset += 1
        continue
      }
      const deadline = new Date(new Date(liveClass.scheduled_at).getTime() + (Number(liveClass.duration_minutes || 240) + 60) * 60_000)
      if (liveClass.status === 'ending' || now >= deadline) {
        const { error: updateError } = await (supabase as any).from('live_classes')
          .update({ status: 'completed', ended_at: now.toISOString(), provider_room_status: 'ended', provider_room_checked_at: now.toISOString() })
          .eq('id', liveClass.id).eq('status', liveClass.status)
        if (updateError) throw updateError
        trackForProfile('lesson_ended', liveClass.tutor_id, {
          account_id: liveClass.school_id, course_id: liveClass.course_id, lesson_id: liveClass.id,
          ended_by: liveClass.status === 'ending' ? 'tutor' : 'system',
          duration_minutes: liveClass.started_at ? Math.max(0, Math.round((now.getTime() - Date.parse(liveClass.started_at)) / 60_000)) : null,
        }, { uuid: eventUuid('lesson_ended', liveClass.id) })
        completed += 1
      } else {
        const { error: recoveryError } = await (supabase as any).rpc('prepare_live_class_provider_recovery', {
          p_live_class_id: liveClass.id, p_provider_room_id: roomId,
        })
        if (recoveryError) throw recoveryError
        console.warn('live_class.plugnmeet_recovery_prepared', {
          class_id: liveClass.id, room_id: roomId, previous_status: liveClass.status, reason: 'provider_room_inactive',
        })
        reset += 1
      }
    } catch (error) {
      // A temporary outage must never immediately end a potentially active
      // class. But a 15-minute class cannot truthfully remain "live" for days:
      // once its maximum window plus a generous hour has elapsed, surface it as
      // interrupted and let the VM idle safely.
      const deadline = new Date(new Date(liveClass.scheduled_at).getTime() + (Number(liveClass.duration_minutes || 240) + 60) * 60_000)
      const terminal = now >= deadline && (liveClass.status === 'live' || liveClass.status === 'ending')
      const { error: unavailableError } = await (supabase as any).from('live_classes').update({
        ...(terminal ? { status: 'interrupted' } : {}),
        provider_room_status: 'unavailable', provider_room_checked_at: now.toISOString(),
        provider_error_at: now.toISOString(),
        provider_error_message: error instanceof Error ? error.message.slice(0, 500) : 'Provider state could not be checked',
      }).eq('id', liveClass.id).eq('status', liveClass.status)
      if (unavailableError) console.error('live_class.plugnmeet_monitor_write_failed', { class_id: liveClass.id, error: unavailableError })
      if (terminal) interrupted += 1
      console.warn('live_class.plugnmeet_reconciliation_failed', {
        class_id: liveClass.id,
        room_id: roomId,
        class_status: liveClass.status,
        marked_interrupted: terminal,
        error: error instanceof Error ? error.message : String(error),
      })
    }
  }
  completed += await completeAbandonedLessons(now, limit)
  return { name: 'plugnmeet_room_lifecycle', checked, completed, reset, interrupted, endRetried }
}
