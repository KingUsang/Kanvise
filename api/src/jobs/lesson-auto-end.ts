import { supabase } from '../lib/supabase'
import { deleteExpiredRecordings } from '../lib/lesson-recordings'

/*
 * End lessons automatically (12 CFG-L, 07 CR-06): when everyone has left a started lesson and the account's wait
 * (5, 10, 15 or 30 minutes) has passed, Kanvise ends it. Nobody pressed End, so the tutor can restart it for 60 minutes.
 * The room closing (webhook or reconciler) then completes the lesson.
 */

const db = supabase as any

export type AutoEndDependencies = {
  db: any
  endRoom: (roomId: string) => Promise<unknown>
  logger: Pick<Console, 'info' | 'error'>
}

const defaults: AutoEndDependencies = {
  db,
  endRoom: async (roomId) => (await import('../plugnmeet/client')).plugNmeet.endRoom(roomId),
  logger: console,
}

export async function runLessonAutoEnd(now = new Date(), dependencies: AutoEndDependencies = defaults) {
  const { db: client } = dependencies
  const { data: lessons, error } = await client.from('live_classes')
    .select('id, school_id, tutor_id, provider_room_id').eq('status', 'live').not('lesson_started_at', 'is', null).limit(200)
  if (error) throw error
  let ended = 0
  let failures = 0
  for (const lesson of lessons || []) {
    try {
      const { data: school } = await client.from('schools').select('end_lessons_automatically, auto_end_minutes').eq('id', lesson.school_id).maybeSingle()
      if (!school || school.end_lessons_automatically === false) continue
      const waitMinutes = Number(school.auto_end_minutes) || 10
      const [students, staff] = await Promise.all([
        client.from('attendance_records').select('joined_at, left_at').eq('live_class_id', lesson.id),
        client.from('lesson_presence').select('person_id, joined_at, left_at').eq('lesson_id', lesson.id),
      ])
      if (students.error) throw students.error
      if (staff.error) throw staff.error
      // No row for the tutor means the join webhook was missed (or they joined before presence was recorded), so nobody can say
      // they have left. Leave the lesson running; the room closing completes it.
      if (!(staff.data || []).some((row: { person_id: string }) => row.person_id === lesson.tutor_id)) continue
      const sessions = [...(students.data || []), ...(staff.data || [])] as Array<{ joined_at: string; left_at: string | null }>
      if (sessions.length === 0 || sessions.some((row) => row.left_at === null)) continue
      const lastLeft = Math.max(...sessions.map((row) => Date.parse(row.left_at as string)))
      if (now.getTime() - lastLeft < waitMinutes * 60_000) continue
      const result = await client.rpc('end_lesson', { p_school_id: lesson.school_id, p_actor_id: lesson.tutor_id, p_lesson_id: lesson.id, p_automatic: true })
      if (result.error) throw result.error
      await dependencies.endRoom(lesson.provider_room_id || lesson.id).catch((roomError: unknown) => dependencies.logger.error('job.lesson_auto_end.room_end_failed', { lessonId: lesson.id, error: roomError }))
      ended += 1
    } catch (failure) {
      failures += 1
      dependencies.logger.error('job.lesson_auto_end.item_failed', { lessonId: lesson.id, error: failure })
    }
  }
  return { ended, failures }
}

export async function runRecordingRetention(now = new Date()) {
  return deleteExpiredRecordings(now)
}
