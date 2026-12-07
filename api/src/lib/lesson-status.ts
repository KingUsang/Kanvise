/*
 * The one place that works out a lesson's status for people (05 "Lesson
 * statuses", DM-06). The database stores the technical values the classroom,
 * webhooks and jobs use (scheduled, starting, ready, live, ending, completed,
 * interrupted, cancelled). The words people see are derived when a lesson is
 * read. Moving to stored values belongs to the classroom step (design D1).
 *
 * `starting_soon` is a flag on Planned, so the Upcoming tab matches the spec
 * (Planned, Starting soon and Live) and the chip can say Starting soon.
 * Missed comes from a lesson the tutor marked missed when nobody came (08 SM-06).
 */

export const LESSON_STATUSES = ['planned', 'live', 'not_held', 'awaiting_summary', 'missed', 'complete', 'cancelled'] as const
export type LessonStatus = (typeof LESSON_STATUSES)[number]

export const DEFAULT_CLASSROOM_OPENS_MINUTES = 15

export type LessonTimes = { status: string; scheduled_at: string; duration_minutes: number; lesson_started_at?: string | null }

export function lessonEndsAt(lesson: { scheduled_at: string; duration_minutes: number }) {
  return new Date(new Date(lesson.scheduled_at).getTime() + lesson.duration_minutes * 60_000)
}

export function lessonStatusOf(
  lesson: LessonTimes,
  now: Date,
  opensMinutes: number = DEFAULT_CLASSROOM_OPENS_MINUTES,
  hasPublishedRecap = false,
  markedMissed = false,
): { status: LessonStatus; starting_soon: boolean } {
  switch (lesson.status) {
    case 'cancelled':
      return { status: 'cancelled', starting_soon: false }
    case 'starting':
    case 'ready':
    case 'live':
    case 'ending':
      return { status: 'live', starting_soon: false }
    case 'completed':
    case 'interrupted':
      if (markedMissed) return { status: 'missed', starting_soon: false }
      return { status: hasPublishedRecap ? 'complete' : 'awaiting_summary', starting_soon: false }
  }
  // Started, then the room closed and was reset for re-entry: still running. The room check completes it later.
  if (lesson.lesson_started_at) return { status: 'live', starting_soon: false }
  const start = new Date(lesson.scheduled_at).getTime()
  const end = lessonEndsAt(lesson).getTime()
  if (now.getTime() >= end) return { status: 'not_held', starting_soon: false }
  return { status: 'planned', starting_soon: now.getTime() >= start - opensMinutes * 60_000 }
}

/** The Upcoming tab (05 LL-01): Planned, Starting soon and Live. */
export const isUpcoming = (status: LessonStatus) => status === 'planned' || status === 'live'

/** A lesson that can still be changed: not cancelled, not taught. A Not held lesson can be moved. */
export const isEditable = (lesson: { status: string }) => lesson.status === 'scheduled'
