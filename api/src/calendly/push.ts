import { supabase } from '../lib/supabase'
import { bookExactTime, CalendlyError, cancelEvent } from './client'
import { calendlyConfigured } from './crypto'
import { validAccessToken, type Connection } from './connection'

/*
 * Kanvise to Calendly. Every minute, each connected tutor's upcoming lessons are
 * compared with the Calendly bookings made for them: missing ones are booked,
 * and bookings whose lesson was cancelled or moved are cancelled. Comparing
 * catches every way a lesson can change without hooking each one.
 *
 * The invitee is always Kanvise's own address, so Calendly never emails the student.
 */

const db = supabase as any
const AHEAD_DAYS = 60
/** Attempts, not successes: each costs two requests, and Calendly allows 50 a minute. */
const PER_RUN = 10
const RETRY_MS = 60 * 60_000
/** Lessons (or whole tutors) that Calendly refused, left alone for an hour. */
const waiting = new Map<string, number>()
const isWaiting = (key: string) => (waiting.get(key) ?? 0) > Date.now()

export function clearCalendlyBackoff() {
  waiting.clear()
}

export const bookingsEmail = () => (process.env.CALENDLY_BOOKINGS_EMAIL || '').trim().toLowerCase()

type Lesson = { id: string; title: string; scheduled_at: string; duration_minutes: number; timezone: string | null }
type Block = { lesson_id: string; school_id: string; tutor_id: string; event_uri: string | null; starts_at: string; duration_minutes: number; source: string; created_at: string }

const sameTime = (lesson: Lesson, block: Block) => new Date(lesson.scheduled_at).getTime() === new Date(block.starts_at).getTime() && lesson.duration_minutes === block.duration_minutes

async function inviteeName(lesson: Lesson) {
  const roster = await db.from('lesson_students').select('student_id').eq('lesson_id', lesson.id).is('removed_at', null).limit(1)
  if (roster.error) throw roster.error
  const studentId = roster.data?.[0]?.student_id
  if (!studentId) return lesson.title
  const profile = await db.from('user_profiles').select('first_name, last_name').eq('id', studentId).maybeSingle()
  if (profile.error) throw profile.error
  const name = [profile.data?.first_name, profile.data?.last_name].filter(Boolean).join(' ')
  return name ? `${name}, ${lesson.title}` : lesson.title
}

async function syncTutor(connection: Connection) {
  const { school_id: schoolId, tutor_id: tutorId } = connection
  const now = new Date()
  const [lessonsResult, blocksResult] = await Promise.all([
    db.from('live_classes').select('id, title, scheduled_at, duration_minutes, timezone').eq('school_id', schoolId).eq('tutor_id', tutorId)
      .in('status', ['scheduled', 'live']).gt('scheduled_at', now.toISOString()).lt('scheduled_at', new Date(now.getTime() + AHEAD_DAYS * 86_400_000).toISOString()).order('scheduled_at'),
    db.from('calendly_blocks').select('*').eq('school_id', schoolId).eq('tutor_id', tutorId).gt('starts_at', now.toISOString()),
  ])
  if (lessonsResult.error) throw lessonsResult.error
  if (blocksResult.error) throw blocksResult.error
  const lessons = new Map(((lessonsResult.data || []) as Lesson[]).map((lesson) => [lesson.id, lesson]))
  const blocks = (blocksResult.data || []) as Block[]
  const token = await validAccessToken(connection)
  if (!token) return

  const covered = new Set<string>()
  for (const block of blocks) {
    const lesson = lessons.get(block.lesson_id)
    // A claim left behind by a run that stopped half way is dropped and made again.
    const abandoned = !block.event_uri && now.getTime() - new Date(block.created_at).getTime() > 10 * 60_000
    if (lesson && sameTime(lesson, block) && !abandoned) { covered.add(block.lesson_id); continue }
    if (!block.event_uri && !abandoned) { covered.add(block.lesson_id); continue }
    // The row goes first, so the webhook for this cancellation finds nothing and leaves the lesson alone.
    const removed = await db.from('calendly_blocks').delete().eq('lesson_id', block.lesson_id)
    if (removed.error) throw removed.error
    if (!block.event_uri) continue
    try {
      await cancelEvent(token, block.event_uri, lesson ? 'The lesson moved.' : 'The lesson was cancelled.')
    } catch (error) {
      await db.from('calendly_blocks').insert(block)
      throw error
    }
  }

  let tried = 0
  for (const lesson of lessons.values()) {
    if (tried >= PER_RUN) break
    if (covered.has(lesson.id) || isWaiting(lesson.id)) continue
    const start = new Date(lesson.scheduled_at)
    const claim = await db.from('calendly_blocks').insert({ lesson_id: lesson.id, school_id: schoolId, tutor_id: tutorId, event_uri: null, starts_at: start.toISOString(), duration_minutes: lesson.duration_minutes, source: 'kanvise', created_at: now.toISOString() })
    if (claim.error) {
      if (claim.error.code === '23505') continue
      throw claim.error
    }
    tried += 1
    try {
      const eventUri = await bookExactTime(token, {
        hostUri: connection.calendly_user_uri, title: lesson.title, start, durationMinutes: lesson.duration_minutes,
        inviteeName: await inviteeName(lesson), inviteeEmail: bookingsEmail(), timezone: lesson.timezone || 'Africa/Lagos',
      })
      const saved = await db.from('calendly_blocks').update({ event_uri: eventUri }).eq('lesson_id', lesson.id)
      if (saved.error) throw saved.error
    } catch (error) {
      await db.from('calendly_blocks').delete().eq('lesson_id', lesson.id)
      // The day's limit (Calendly's free plan allows 5) or a refusal: try again later, not every minute.
      const limited = error instanceof CalendlyError && error.status === 429
      waiting.set(limited ? `${schoolId}:${tutorId}` : lesson.id, Date.now() + RETRY_MS)
      console.error('[calendly-sync] could not block a lesson', { lessonId: lesson.id, status: error instanceof CalendlyError ? error.status : null })
      if (limited) break
    }
  }
}

export async function runCalendlySync() {
  if (!calendlyConfigured() || !bookingsEmail()) return
  const { data, error } = await db.from('calendly_connections').select('*')
  if (error) throw error
  for (const connection of (data || []) as Connection[]) {
    if (isWaiting(`${connection.school_id}:${connection.tutor_id}`)) continue
    try {
      await syncTutor(connection)
    } catch (failure) {
      console.error('[calendly-sync] failed', { tutor: connection.tutor_id, message: failure instanceof Error ? failure.message : 'unknown' })
    }
  }
}
