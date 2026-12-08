import { supabase } from '../lib/supabase'
import { ensureStudentRecord } from '../payments/confirm-order'
import { cancelEvent, getEvent } from './client'
import { validAccessToken, type Connection } from './connection'
import { bookingsEmail } from './push'
import { clearCalendlyCache } from './availability'
import { wallClock } from '../payments/slots'

/*
 * Calendly to Kanvise. A booking made on the tutor's own Calendly becomes a
 * lesson; cancelling any synced booking there cancels the lesson and tells the
 * students, as cancelling it in Kanvise would. Moving a Kanvise lesson there
 * moves it here.
 */

const db = supabase as any

async function blockFor(eventUri: string) {
  const found = await db.from('calendly_blocks').select('*').eq('event_uri', eventUri).maybeSingle()
  if (found.error) throw found.error
  return found.data
}

const pad = (value: number) => String(value).padStart(2, '0')

/**
 * Calendly reports a move as a cancel and a new booking, in either order. For a
 * lesson Kanvise booked there, the lesson itself moves. Null when the old booking
 * is not one of those, and the caller treats it as a cancel and a new booking.
 */
export async function moveFromCalendly(connection: Connection, oldEventUri: string, newEventUri: string): Promise<string | null> {
  const block = await blockFor(oldEventUri)
  if (block?.source !== 'kanvise') return null
  const token = await validAccessToken(connection)
  if (!token) return 'token_expired'
  const event = await getEvent(token, newEventUri)
  if (event.status !== 'active') return 'event_not_active'
  const duration = Math.round((new Date(event.endTime).getTime() - new Date(event.startTime).getTime()) / 60_000)
  const lesson = await db.from('live_classes').select('timezone').eq('id', block.lesson_id).maybeSingle()
  if (lesson.error) throw lesson.error
  const school = await db.from('schools').select('timezone').eq('id', block.school_id).maybeSingle()
  if (school.error) throw school.error
  const wall = wallClock(new Date(event.startTime), lesson.data?.timezone || school.data?.timezone || 'Africa/Lagos')
  const moved = await db.rpc('reschedule_lessons_with_lifecycle_outbox', {
    p_school_id: block.school_id, p_actor_id: block.tutor_id, p_lesson_id: block.lesson_id,
    p_local_start: `${wall.year}-${pad(wall.month)}-${pad(wall.day)}T${pad(wall.hour)}:${pad(wall.minute)}:00`, p_duration_minutes: duration, p_scope: 'this',
  })
  if (moved.error) {
    // The lesson cannot move: drop the new booking, and the next sync books the old time again.
    console.error('[calendly] could not move a lesson', { lessonId: block.lesson_id, message: moved.error.message })
    const removed = await db.from('calendly_blocks').delete().eq('lesson_id', block.lesson_id)
    if (removed.error) throw removed.error
    await cancelEvent(token, newEventUri, 'This lesson could not be moved. Move it in Kanvise.')
    return 'move_refused'
  }
  const saved = await db.from('calendly_blocks').update({ event_uri: newEventUri, starts_at: new Date(event.startTime).toISOString(), duration_minutes: duration }).eq('lesson_id', block.lesson_id)
  if (saved.error) throw saved.error
  clearCalendlyCache()
  return 'moved'
}

export async function cancelFromCalendly(eventUri: string, rescheduled = false): Promise<string> {
  const block = await blockFor(eventUri)
  // Not synced, or cancelled by Kanvise itself (which removes the row first).
  if (!block) return 'unknown_event'
  // The other half of the move (moveFromCalendly) carries the new time.
  if (rescheduled && block.source === 'kanvise') return 'moving'
  const lesson = await db.from('live_classes').select('status').eq('id', block.lesson_id).maybeSingle()
  if (lesson.error) throw lesson.error
  if (lesson.data?.status === 'scheduled') {
    const cancelled = await db.rpc('cancel_lessons_with_exception_outbox', {
      p_school_id: block.school_id, p_actor_id: block.tutor_id, p_lesson_id: block.lesson_id, p_scope: 'this', p_reason: 'Cancelled in Calendly', p_let_students_know: true,
    })
    if (cancelled.error) throw cancelled.error
  }
  const removed = await db.from('calendly_blocks').delete().eq('lesson_id', block.lesson_id)
  if (removed.error) throw removed.error
  clearCalendlyCache()
  return 'cancelled'
}

export async function bookFromCalendly(connection: Connection, input: { eventUri: string; email: string; name: string; title: string }): Promise<string> {
  // Kanvise's own bookings come back through the webhook too.
  if (bookingsEmail() && input.email === bookingsEmail()) return 'own_booking'
  const known = await db.from('calendly_blocks').select('lesson_id').eq('event_uri', input.eventUri).maybeSingle()
  if (known.error) throw known.error
  if (known.data) return 'already_booked'
  const token = await validAccessToken(connection)
  if (!token) return 'token_expired'
  // The time comes from Calendly itself, not from the message.
  const event = await getEvent(token, input.eventUri)
  if (event.status !== 'active') return 'event_not_active'
  const duration = Math.round((new Date(event.endTime).getTime() - new Date(event.startTime).getTime()) / 60_000)
  if (duration < 15 || duration > 240) return 'unsupported_length'
  const student = await ensureStudentRecord({ schoolId: connection.school_id, invitedBy: connection.tutor_id, name: input.name || input.email, email: input.email, phone: null }, db)
  const booked = await db.rpc('book_calendly_lesson', {
    p_school_id: connection.school_id, p_tutor_id: connection.tutor_id, p_student_id: 'studentId' in student ? student.studentId : null,
    p_title: input.title, p_start: event.startTime, p_duration: duration, p_event_uri: input.eventUri,
  })
  if (booked.error) {
    if (String(booked.error.message || '').includes('TOO_SOON')) return 'in_the_past'
    throw booked.error
  }
  clearCalendlyCache()
  return 'booked'
}
