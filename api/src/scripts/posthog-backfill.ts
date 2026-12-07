import 'dotenv/config'
import { PostHog } from 'posthog-node'
import { supabase } from '../lib/supabase'
import { eventUuid, sharedProperties } from '../lib/analytics'

/**
 * One-off import of history into PostHog, so charts start with the people and
 * lessons Kanvise already has. Sends `signed_up` and `lesson_ended` with their
 * original dates and `backfilled: true`.
 *
 * Safe to run again: `lesson_ended` uses the same uuid the live job uses, so a
 * lesson is stored once however it arrived. `signed_up` uses its own stable uuid.
 *
 * Dry run by default: prints counts and sends nothing. Add `--apply` to send.
 * Needs POSTHOG_KEY and POSTHOG_ENVIRONMENT (set to the environment whose
 * database you are reading, `production` for real history) plus the usual
 * Supabase variables. Nothing here reads names, emails, notes or messages.
 *
 *   npm run posthog:backfill            (dry run)
 *   npm run posthog:backfill -- --apply
 */
const apply = process.argv.includes('--apply')
const PAGE = 1000
const db = supabase as any

async function* pages<T>(table: string, columns: string, filter: (query: any) => any): AsyncGenerator<T[]> {
  for (let from = 0; ; from += PAGE) {
    const { data, error } = await filter(db.from(table).select(columns).order('id', { ascending: true }).range(from, from + PAGE - 1))
    if (error) throw error
    if (!data?.length) return
    yield data as T[]
    if (data.length < PAGE) return
  }
}

type Profile = { id: string; role: string | null; created_at: string; supabase_auth_id: string | null }
type Lesson = { id: string; tutor_id: string | null; school_id: string | null; course_id: string | null; started_at: string | null; ended_at: string | null }

async function main() {
  const key = process.env.POSTHOG_KEY?.trim()
  if (apply && !key) throw new Error('POSTHOG_KEY is not set')
  if (apply && !process.env.POSTHOG_ENVIRONMENT?.trim()) throw new Error('Set POSTHOG_ENVIRONMENT (for example production) so imported history is not mixed with another environment')
  const client = apply && key
    ? new PostHog(key, { host: process.env.POSTHOG_HOST?.trim() || 'https://eu.i.posthog.com', flushAt: 200, flushInterval: 0 })
    : null
  const shared = sharedProperties()

  const authIds = new Map<string, string>()
  let signUps = 0
  let skippedNoAuth = 0
  for await (const rows of pages<Profile>('user_profiles', 'id, role, created_at, supabase_auth_id', (q) => q)) {
    for (const profile of rows) {
      if (!profile.supabase_auth_id) { skippedNoAuth += 1; continue }
      authIds.set(profile.id, profile.supabase_auth_id)
      signUps += 1
      client?.capture({
        distinctId: profile.supabase_auth_id,
        event: 'signed_up',
        uuid: eventUuid('signed_up', profile.id),
        timestamp: new Date(profile.created_at),
        properties: { ...shared, role: profile.role, flow: 'backfill', backfilled: true },
      })
    }
  }

  let lessons = 0
  let skippedNoTutor = 0
  for await (const rows of pages<Lesson>('live_classes', 'id, tutor_id, school_id, course_id, started_at, ended_at', (q) => q.eq('status', 'completed').not('ended_at', 'is', null))) {
    for (const lesson of rows) {
      const authId = lesson.tutor_id ? authIds.get(lesson.tutor_id) : null
      if (!authId) { skippedNoTutor += 1; continue }
      lessons += 1
      const minutes = lesson.started_at && lesson.ended_at ? Math.max(0, Math.round((Date.parse(lesson.ended_at) - Date.parse(lesson.started_at)) / 60_000)) : null
      client?.capture({
        distinctId: authId,
        event: 'lesson_ended',
        uuid: eventUuid('lesson_ended', lesson.id),
        timestamp: new Date(lesson.ended_at as string),
        properties: { ...shared, account_id: lesson.school_id, course_id: lesson.course_id, lesson_id: lesson.id, ended_by: 'system', duration_minutes: minutes, backfilled: true },
      })
    }
  }

  await client?.shutdown(30_000)
  console.info(JSON.stringify({ mode: apply ? 'applied' : 'dry_run', environment: shared.environment, signed_up: signUps, lesson_ended: lessons, skipped_profiles_without_auth_id: skippedNoAuth, skipped_lessons_without_known_tutor: skippedNoTutor }))
}

main().catch((error) => {
  console.error('posthog backfill failed:', error?.message ?? error)
  process.exit(1)
})
