// Types and wording helpers for the dashboard frame (03-dashboard DB-01 to DB-04).

export type LessonDisplayStatus = 'planned' | 'starting-soon' | 'live' | 'complete' | 'awaiting-summary' | 'missed' | 'not-held' | 'cancelled'

export type OverviewLesson = {
  id: string
  title: string
  scheduled_at: string
  duration_minutes: number
  status: LessonDisplayStatus
  course_id: string | null
  course_name: string | null
  student_count: number | null
  tutor_id: string
  tutor_name: string | null
}

export type DashboardSuggestion =
  | {
    kind: 'needs_work_twice'
    lesson_id: string
    lesson_title: string
    scheduled_at: string
    course_id: string
    course_name: string
    topic: { id: string; title: string }
    student: { id: string; first_name: string }
    evidence: Array<{ lesson_id: string; scheduled_at: string }>
  }
  | { kind: 'next_lesson_no_topic'; lesson_id: string; lesson_title: string; scheduled_at: string; course_id: string; course_name: string; topic: { id: string; title: string } }
  | { kind: 'nothing_booked_next_week'; course_id: string; course_name: string }

export type SummariesToWrite = { count: number; lesson_id: string | null }
export type SummariesOverdue = { count: number; tutors: Array<{ id: string; name: string; count: number }> }

export type LinksToSend = {
  count: number
  students: Array<{ first_name: string; lessons: number }>
  lesson_id: string
}

export type DashboardOverview = {
  view: 'independent' | 'agency_tutor' | 'agency_admin'
  teaches: boolean
  scope: 'all' | 'own'
  timezone: string
  classroom_opens_minutes: number
  has_any_lesson: boolean
  /** DB-05 rows that exist so far. Null for people who see none (agency tutors). */
  needs_attention?: {
    students_not_joined: { count: number; oldest_invited_at: string | null }
    /** Agency admins only (DB-05). */
    tutors_not_joined?: { count: number; oldest_invited_at: string | null }
    /** Agency admins only: scheduled lessons from the last 30 days whose time passed. */
    lessons_not_started?: { count: number; latest: { id: string; title: string; course_name: string | null; scheduled_at: string } | null }
    /** Agency admins only, and only when there is something. */
    lessons_without_tutor?: { count: number; courses: Array<{ id: string; name: string; lessons: number }> }
  } | null
  /** DB-05 Links to send: students without an email with a lesson in the next 7 days, whose link nobody has copied or sent. Null when none. */
  links_to_send?: LinksToSend | null
  /** DB-05 Lesson summaries to write, for everyone who teaches. Null for people who do not teach. Count 0 shows the quiet row. */
  summaries_to_write?: SummariesToWrite | null
  /** DB-05 Summaries overdue, by tutor. Agency admins only. */
  summaries_overdue?: SummariesOverdue | null
  /** DB-08 Live now: lessons running in the account. Agency admins only; null for everyone else. */
  live_count?: number | null
  /** DB-06 cards for the courses this person teaches. At most three. */
  suggestions?: DashboardSuggestion[]
  /** DB-02 Welcome banner: an invited tutor or admin's first visit. Null when none. */
  welcome?: 'tutor' | 'admin' | null
  today: OverviewLesson[]
  next_lesson: OverviewLesson | null
  week: {
    offset: number
    today_index: number
    days: Array<{ date: string; lesson_count: number }>
    lessons: Array<OverviewLesson & { day_index: number }>
  }
}

export function greetingFor(hour: number) {
  if (hour < 12) return 'Good morning'
  if (hour < 18) return 'Good afternoon'
  return 'Good evening'
}

export function localHour(at: Date, timeZone: string) {
  const hour = new Intl.DateTimeFormat('en-GB', { hour: 'numeric', hourCycle: 'h23', timeZone }).format(at)
  return Number(hour)
}

/** "Friday, 27 November 2026" */
export function formatDateLine(at: Date, timeZone: string) {
  return new Intl.DateTimeFormat('en-GB', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric', timeZone }).format(at)
}

/** "3:00 PM" */
export function formatTime(iso: string | Date, timeZone: string) {
  return new Intl.DateTimeFormat('en-US', { hour: 'numeric', minute: '2-digit', hour12: true, timeZone }).format(new Date(iso))
}

export function lessonEnd(lesson: Pick<OverviewLesson, 'scheduled_at' | 'duration_minutes'>) {
  return new Date(new Date(lesson.scheduled_at).getTime() + lesson.duration_minutes * 60_000)
}

/** "Monday, 10:00 AM" for the next-lesson line. */
export function formatNextLesson(iso: string, timeZone: string) {
  const day = new Intl.DateTimeFormat('en-GB', { weekday: 'long', timeZone }).format(new Date(iso))
  return `${day}, ${formatTime(iso, timeZone)}`
}

/** A calendar date key (YYYY-MM-DD) read as that day, whatever the viewer's zone. */
function dayDate(date: string) {
  return new Date(`${date}T12:00:00Z`)
}

export function weekdayName(date: string, style: 'long' | 'short' = 'long') {
  return new Intl.DateTimeFormat('en-GB', { weekday: style, timeZone: 'UTC' }).format(dayDate(date))
}

export function dayOfMonth(date: string) {
  return new Intl.DateTimeFormat('en-GB', { day: 'numeric', timeZone: 'UTC' }).format(dayDate(date))
}

/** "23 to 29 November" for the week arrows. */
export function weekRangeLabel(firstDate: string, lastDate: string) {
  const month = (date: string) => new Intl.DateTimeFormat('en-GB', { month: 'long', timeZone: 'UTC' }).format(dayDate(date))
  const first = dayOfMonth(firstDate)
  const last = dayOfMonth(lastDate)
  return month(firstDate) === month(lastDate)
    ? `${first} to ${last} ${month(lastDate)}`
    : `${first} ${month(firstDate)} to ${last} ${month(lastDate)}`
}

export function pluralLessons(count: number) {
  return `${count} ${count === 1 ? 'lesson' : 'lessons'}`
}

export function pluralStudents(count: number) {
  return `${count} ${count === 1 ? 'student' : 'students'}`
}

/** DB-05 first line: "1 student hasn't joined yet", or "0 students not joined yet" when quiet. */
export function studentsNotJoinedLabel(count: number) {
  if (count === 0) return '0 students not joined yet'
  return count === 1 ? "1 student hasn't joined yet" : `${count} students haven't joined yet`
}

/** DB-05 second line: "Invited 3 days ago", or "all caught up" at zero. */
export function studentsNotJoinedDetail(count: number, oldestInvitedAt: string | null, now: Date) {
  if (count === 0) return 'all caught up'
  if (!oldestInvitedAt) return 'Not invited to Kanvise yet'
  const days = Math.max(0, Math.floor((now.getTime() - new Date(oldestInvitedAt).getTime()) / 86_400_000))
  const when = days === 0 ? 'today' : days === 1 ? 'yesterday' : `${days} days ago`
  return count === 1 ? `Invited ${when}` : `The longest wait was invited ${when}`
}


/** DB-05 first line for tutors: "1 tutor hasn't joined yet", or "0 tutors not joined yet" when quiet. */
export function tutorsNotJoinedLabel(count: number) {
  if (count === 0) return '0 tutors not joined yet'
  return count === 1 ? "1 tutor hasn't joined yet" : `${count} tutors haven't joined yet`
}

/** DB-05 second line for tutors: "Invited 6 days ago", or "all caught up" at zero. */
export function tutorsNotJoinedDetail(count: number, oldestInvitedAt: string | null, now: Date) {
  return studentsNotJoinedDetail(count, oldestInvitedAt, now)
}

/** DB-05 "1 lesson didn't start" */
export function lessonsNotStartedLabel(count: number) {
  return count === 1 ? "1 lesson didn't start" : `${count} lessons didn't start`
}

/** DB-05 second line: "Not held · Algebra 1 Small Group, Tue 4:00 PM" */
export function lessonsNotStartedDetail(latest: { course_name: string | null; title: string; scheduled_at: string }, timeZone: string) {
  const day = new Intl.DateTimeFormat('en-GB', { weekday: 'short', timeZone }).format(new Date(latest.scheduled_at))
  return `Not held · ${latest.course_name ?? latest.title}, ${day} ${formatTime(latest.scheduled_at, timeZone)}`
}

/** DB-05 "2 lessons without a tutor" */
export function lessonsWithoutTutorLabel(count: number) {
  return count === 1 ? '1 lesson without a tutor' : `${count} lessons without a tutor`
}

/** DB-05 second line: the courses, then what to do. */
export function lessonsWithoutTutorDetail(courses: Array<{ name: string }>) {
  const names = courses.slice(0, 2).map((course) => course.name).filter(Boolean).join(', ')
  const more = courses.length > 2 ? ` and ${courses.length - 2} more` : ''
  return `${names ? `${names}${more}. ` : ''}Choose who teaches them.`
}

/** DB-06 card text, for example "Monday's lesson has no topic yet. Use the next topic in the plan, Quadratic graphs?" */
export function suggestionText(suggestion: DashboardSuggestion, timeZone: string) {
  if (suggestion.kind === 'nothing_booked_next_week') return `${suggestion.course_name} has nothing booked next week. Schedule a lesson?`
  const day = new Intl.DateTimeFormat('en-GB', { weekday: 'long', timeZone }).format(new Date(suggestion.scheduled_at))
  if (suggestion.kind === 'needs_work_twice') return `${suggestion.topic.title} has been Needs work for ${suggestion.student.first_name} in the last two lessons. Make it the topic of ${day}'s lesson?`
  return `${day}'s lesson has no topic yet. Use the next topic in the plan, ${suggestion.topic.title}?`
}

/** DB-06 evidence link: "From the summaries of 20 and 24 Nov", oldest first. */
export function suggestionEvidence(suggestion: Extract<DashboardSuggestion, { kind: 'needs_work_twice' }>, timeZone: string) {
  const days = [...suggestion.evidence].sort((a, b) => a.scheduled_at.localeCompare(b.scheduled_at)).map((item) => ({
    day: new Intl.DateTimeFormat('en-GB', { day: 'numeric', timeZone }).format(new Date(item.scheduled_at)),
    month: new Intl.DateTimeFormat('en-GB', { month: 'short', timeZone }).format(new Date(item.scheduled_at)),
  }))
  if (days.length === 0) return 'From the summaries'
  if (days.length === 1) return `From the summary of ${days[0].day} ${days[0].month}`
  const last = days[days.length - 1]
  return days[0].month === last.month ? `From the summaries of ${days[0].day} and ${last.day} ${last.month}` : `From the summaries of ${days[0].day} ${days[0].month} and ${last.day} ${last.month}`
}

/** DB-05 "2 lesson summaries to write" */
export const summariesToWriteLabel = (count: number) => (count === 1 ? '1 lesson summary to write' : `${count} lesson summaries to write`)
export const summariesToWriteDetail = (count: number) => (count === 0 ? 'all caught up' : 'From lessons that have ended')

/** DB-05 "3 lesson summaries overdue", with "Michael Chen 2 · Priya Shah 1" under it. */
export const summariesOverdueLabel = (count: number) => (count === 1 ? '1 lesson summary overdue' : `${count} lesson summaries overdue`)
export const summariesOverdueDetail = (overdue: SummariesOverdue) => (overdue.count === 0 ? 'all caught up' : overdue.tutors.map((tutor) => `${tutor.name} ${tutor.count}`).join(' · '))

/** DB-05 "2 join links to send" */
export function linksToSendLabel(count: number) {
  return count === 1 ? '1 join link to send' : `${count} join links to send`
}

/** DB-05 second line: "Alex has no email. Send Alex's links for this week's 2 lessons." */
export function linksToSendDetail(links: LinksToSend) {
  if (links.students.length === 1) {
    const [only] = links.students
    return `${only.first_name} has no email. Send ${only.first_name}'s ${only.lessons === 1 ? 'link for this week\'s lesson' : `links for this week's ${only.lessons} lessons`}.`
  }
  return `${links.students.length} students have no email. Send their links for this week's lessons.`
}

/** Join button: shown on every lesson that has not ended (03 DB-03). Planned is quieter than Starting soon and Live. */
export function canJoinLesson(status: LessonDisplayStatus) {
  return status === 'planned' || status === 'starting-soon' || status === 'live'
}

/** "Live now ›" or "Live now (2) ›" (03 DB-08). */
export function liveNowLabel(count: number | null | undefined) {
  return count && count > 0 ? `Live now (${count})` : 'Live now'
}
