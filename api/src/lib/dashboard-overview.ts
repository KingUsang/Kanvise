// Pure helpers for GET /dashboard/overview (03-dashboard DB-03, DB-04).

/** 12 CFG-L default (10-build-status "Classroom opens"): used until the account chooses another. */
export const DEFAULT_CLASSROOM_OPENS_MINUTES = 15

export type LessonDisplayStatus =
  | 'planned'
  | 'starting-soon'
  | 'live'
  | 'complete'
  | 'awaiting-summary'
  | 'missed'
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
  /** What the lesson's recap row says: Complete (summary done or No summary needed), Missed, or none yet. Unknown reads as Complete. */
  recap: 'complete' | 'missed' | 'none' = 'complete',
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
      return recap === 'none' ? 'awaiting-summary' : recap === 'missed' ? 'missed' : 'complete'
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
 *
 * `waiting` is the people who already have a Kanvise sign-in and have to
 * accept this account's invitation before they are students here. The Students
 * list shows them as Invited, so they count the same as a student who was
 * added here. `invited_at` is the date of the invitation that was sent, or
 * null for a held record that was never emailed, like a student added with
 * invitations off.
 */
export function summariseUnjoinedStudents(
  students: Array<{ id: string; email: string | null; onboarding_status: string | null }>,
  invitations: Array<{ student_profile_id: string | null; created_at: string }>,
  waiting: Array<{ student_profile_id: string; invited_at: string | null }> = [],
): UnjoinedStudents {
  const unjoined = students.filter((student) => Boolean(student.email) && student.onboarding_status !== 'active')
  const ids = new Set(unjoined.map((student) => student.id))
  const latest = new Map<string, string>()
  for (const invitation of invitations) {
    if (!invitation.student_profile_id || !ids.has(invitation.student_profile_id)) continue
    const known = latest.get(invitation.student_profile_id)
    if (!known || invitation.created_at > known) latest.set(invitation.student_profile_id, invitation.created_at)
  }
  // A person already counted above is not counted twice.
  const extra = waiting.filter((person) => !ids.has(person.student_profile_id))
  const dates = [...latest.values(), ...extra.flatMap((person) => (person.invited_at ? [person.invited_at] : []))].sort()
  return { count: unjoined.length + extra.length, oldest_invited_at: dates[0] ?? null }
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

export type NotHeldSummary = {
  count: number
  /** The most recent lesson that did not start, for "Not held · Algebra 1 Small Group, Tue 4:00 PM". */
  latest: { id: string; title: string; course_name: string | null; scheduled_at: string } | null
}

/**
 * DB-05 "Lessons that didn't start" (agency admins). A scheduled lesson whose
 * end has passed was never held. `lessons` are scheduled lessons only, newest
 * or oldest first; the most recent start is the one named.
 */
export function summariseNotHeld(
  lessons: Array<{ id: string; title: string; course_name: string | null; scheduled_at: string; duration_minutes: number }>,
  now: Date,
): NotHeldSummary {
  const missed = lessons.filter((lesson) => new Date(lesson.scheduled_at).getTime() + lesson.duration_minutes * 60_000 <= now.getTime())
  const latest = [...missed].sort((a, b) => b.scheduled_at.localeCompare(a.scheduled_at))[0]
  return {
    count: missed.length,
    latest: latest ? { id: latest.id, title: latest.title, course_name: latest.course_name, scheduled_at: latest.scheduled_at } : null,
  }
}

/**
 * DB-05 "Lessons without a tutor". A lesson to come whose tutor no longer
 * teaches its course: the tutor's access ended, or they left the course. The
 * answer lists the courses, so Choose a tutor can open them.
 */
export function lessonsWithoutTutor(
  lessons: Array<{ course_id: string | null; tutor_id: string }>,
  teaching: Set<string>,
  courseNames: Map<string, string>,
): { count: number; courses: Array<{ id: string; name: string; lessons: number }> } {
  const byCourse = new Map<string, number>()
  let count = 0
  for (const lesson of lessons) {
    if (!lesson.course_id || teaching.has(`${lesson.course_id}:${lesson.tutor_id}`)) continue
    count += 1
    byCourse.set(lesson.course_id, (byCourse.get(lesson.course_id) || 0) + 1)
  }
  return {
    count,
    courses: [...byCourse.entries()]
      .map(([id, lessonCount]) => ({ id, name: courseNames.get(id) ?? '', lessons: lessonCount }))
      .sort((a, b) => a.name.localeCompare(b.name) || a.id.localeCompare(b.id)),
  }
}

/**
 * DB-06 "Next lesson has no topic": the Next topic to offer for a lesson. Of
 * the topics marked Next for the lesson's students, the one first in the
 * order the tutor set (lowest position), then the one most students have.
 */
export function pickNextTopic(
  statuses: Array<{ topic_id: string; student_id: string; status: string; next_position: number | null }>,
  studentIds: Set<string>,
  titles: Map<string, string>,
): { id: string; title: string } | null {
  const next = new Map<string, { position: number; students: number }>()
  for (const row of statuses) {
    if (row.status !== 'next' || !studentIds.has(row.student_id) || !titles.has(row.topic_id)) continue
    const known = next.get(row.topic_id) || { position: Number.MAX_SAFE_INTEGER, students: 0 }
    known.position = Math.min(known.position, row.next_position ?? Number.MAX_SAFE_INTEGER - 1)
    known.students += 1
    next.set(row.topic_id, known)
  }
  const best = [...next.entries()].sort((a, b) => a[1].position - b[1].position || b[1].students - a[1].students || a[0].localeCompare(b[0]))[0]
  return best ? { id: best[0], title: titles.get(best[0]) as string } : null
}

/**
 * DB-06 "Nothing booked next week": a course taught by the person that had a
 * lesson in the last two weeks and has none in the week ahead. Cancelled
 * lessons count for neither.
 */
export function coursesNothingNextWeek(
  lessons: Array<{ course_id: string | null; status: string; scheduled_at: string }>,
  courseIds: string[],
  now: Date,
  nextWeek: { start: Date; end: Date },
): string[] {
  const twoWeeksAgo = now.getTime() - 14 * 86_400_000
  return courseIds.filter((courseId) => {
    const own = lessons.filter((lesson) => lesson.course_id === courseId && lesson.status !== 'cancelled')
    const recent = own.some((lesson) => {
      const at = new Date(lesson.scheduled_at).getTime()
      return at >= twoWeeksAgo && at <= now.getTime()
    })
    const booked = own.some((lesson) => {
      const at = new Date(lesson.scheduled_at).getTime()
      return at >= nextWeek.start.getTime() && at <= nextWeek.end.getTime()
    })
    return recent && !booked
  })
}
