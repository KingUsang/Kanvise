// Pure helpers for GET /dashboard/overview (03-dashboard DB-03, DB-04).

/** 12 CFG-L default (10-build-status "Classroom opens"): used until the account chooses another. */
export const DEFAULT_CLASSROOM_OPENS_MINUTES = 15

export type LessonDisplayStatus =
  | 'planned'
  | 'starting-soon'
  | 'live'
  | 'complete'
  | 'not-held'
  | 'cancelled'

type LessonTiming = { status: string; scheduled_at: string; duration_minutes: number }

/**
 * Maps a stored lesson state to the chip words of DB-03. The classroom opens
 * for students `opensMinutes` before the start; that moment turns Planned into
 * Starting soon. A scheduled lesson whose end has passed was never held.
 */
export function lessonDisplayStatus(
  lesson: LessonTiming,
  now: Date,
  opensMinutes = DEFAULT_CLASSROOM_OPENS_MINUTES,
): LessonDisplayStatus {
  switch (lesson.status) {
    case 'cancelled':
      return 'cancelled'
    case 'live':
    case 'ending':
      return 'live'
    case 'starting':
    case 'ready':
      return 'starting-soon'
    case 'completed':
    case 'interrupted':
      return 'complete'
  }
  const start = new Date(lesson.scheduled_at).getTime()
  const end = start + lesson.duration_minutes * 60_000
  if (now.getTime() >= end) return 'not-held'
  return now.getTime() >= start - opensMinutes * 60_000 ? 'starting-soon' : 'planned'
}

export type UnjoinedStudents = {
  /** Students with an email who have not accepted their invitation. */
  count: number
  /** When the longest-waiting of them was last invited, or null if never. */
  oldest_invited_at: string | null
}

/**
 * DB-05 "Students not joined yet". A student with no email can never join, so
 * only those with an email count. `invitations` holds every invitation row
 * for those students, newest first or not: the latest per student counts, and
 * the oldest of those latest dates is the one shown ("Invited 3 days ago").
 */
export function summariseUnjoinedStudents(
  students: Array<{ id: string; email: string | null; onboarding_status: string | null }>,
  invitations: Array<{ student_profile_id: string | null; created_at: string }>,
): UnjoinedStudents {
  const waiting = students.filter((student) => Boolean(student.email) && student.onboarding_status !== 'active')
  const ids = new Set(waiting.map((student) => student.id))
  const latest = new Map<string, string>()
  for (const invitation of invitations) {
    if (!invitation.student_profile_id || !ids.has(invitation.student_profile_id)) continue
    const known = latest.get(invitation.student_profile_id)
    if (!known || invitation.created_at > known) latest.set(invitation.student_profile_id, invitation.created_at)
  }
  const dates = [...latest.values()].sort()
  return { count: waiting.length, oldest_invited_at: dates[0] ?? null }
}


/**
 * DB-05 "Tutors not joined yet" (agency admins): the latest invitation to each
 * address, counted while it is open or has run out and the person has not
 * declined (a declined invitation shows on the Tutors list as Invite declined).
 * The date is the oldest of those, for "Invited 6 days ago".
 */
export function summariseUnjoinedTutors(
  invitations: Array<{ email?: string | null; status?: string | null; expires_at?: string | null; created_at: string }>,
): UnjoinedStudents {
  const latest = new Map<string, { status: string; created_at: string }>()
  for (const invitation of invitations) {
    if (!invitation.email || !invitation.status) continue
    const key = invitation.email.toLowerCase()
    const known = latest.get(key)
    if (!known || invitation.created_at > known.created_at) latest.set(key, { status: invitation.status, created_at: invitation.created_at })
  }
  const waiting = [...latest.values()].filter((invitation) => invitation.status === 'pending' || invitation.status === 'expired')
  const dates = waiting.map((invitation) => invitation.created_at).sort()
  return { count: waiting.length, oldest_invited_at: dates[0] ?? null }
}
