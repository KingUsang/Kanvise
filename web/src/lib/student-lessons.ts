import type { StudentSummary } from '@/lib/lesson-summary-api'
import { getApiUrl } from '@/config/api'
import { apiRequest } from '@/lib/api-request'
import type { LessonStatus } from '@/lib/lessons-api'
import { formatClock, lessonRangeText, viewerZone, wallParts, zoneCity } from '@/lib/lessons-format'

/*
 * The student's side of lessons (09 SA-04, SA-05). The API sends a student
 * only their own lessons: no other students, no notes, no join data, no
 * summary. These types carry nothing more, so a screen cannot show it.
 */

export type StudentLessonTutor = { id: string; first_name: string; last_name: string }

export type StudentLesson = {
  id: string
  title: string
  scheduled_at: string
  ends_at: string
  duration_minutes: number
  timezone: string
  status: LessonStatus
  starting_soon: boolean
  topic: { id: string; title: string } | null
  course: { id: string; name: string; subject: string | null; colour: string | null } | null
  tutor: StudentLessonTutor | null
  account: { id: string; name: string }
}

/** `summary` is the completed summary this student may read (09 SA-05), or null. It never holds lesson notes. */
export type StudentLessonDetail = StudentLesson & { cancelled_at: string | null; cancel_reason: string | null; summary?: StudentSummary | null }

export type StudentLessonTab = 'upcoming' | 'past'
export type StudentLessonList = {
  rows: StudentLesson[]
  page: number
  pageCount: number
  total: number
  counts: { upcoming: number; past: number }
}

export const studentLessonKeys = {
  all: ['student-lessons'] as const,
  list: (tab: StudentLessonTab, page: number) => ['student-lessons', 'list', tab, page] as const,
  next: ['student-lessons', 'next'] as const,
  detail: (id: string) => ['student-lessons', 'detail', id] as const,
}

const base = () => `${getApiUrl()}/students/me/lessons`

export async function fetchStudentLessons(tab: StudentLessonTab, page: number): Promise<StudentLessonList> {
  const body = await apiRequest<{ data: StudentLesson[]; pagination: { page: number; page_count: number; total: number }; counts: { upcoming: number; past: number } }>(
    `${base()}?tab=${tab}&page=${page}`, "We couldn't load your lessons.", { cache: 'no-store' },
  )
  return { rows: body.data, page: body.pagination.page, pageCount: body.pagination.page_count, total: body.pagination.total, counts: body.counts }
}

export async function fetchStudentLesson(id: string) {
  return (await apiRequest<{ data: StudentLessonDetail }>(`${base()}/${encodeURIComponent(id)}`, "We couldn't load this lesson.", { cache: 'no-store' })).data
}

export const tutorFullName = (tutor: { first_name: string; last_name: string } | null) =>
  tutor ? [tutor.first_name, tutor.last_name].filter(Boolean).join(' ') : ''

/** "Michael", or the fallback when the lesson has no tutor. */
export const tutorFirst = (tutor: { first_name: string } | null, fallback = 'Your tutor') => tutor?.first_name?.trim() || fallback

export const NO_LESSONS_TITLE = 'No lessons yet.'
export const NO_UPCOMING_TITLE = 'No lessons coming up.'
export const NO_PAST_TITLE = 'No past lessons yet.'
export const OFFLINE_LESSONS = "You're offline. Connect to see your lessons."
export const OFFLINE_LESSON = "You're offline. Connect to see this lesson."

export function emptyLessonsBody(tutor: string) {
  return `When ${tutor} books a lesson, it'll show up here.`
}

/** What a past lesson shows a student (09 SA-04). Summaries come later, so a taught lesson is Done. */
export function pastLabel(lesson: Pick<StudentLesson, 'status'>) {
  switch (lesson.status) {
    case 'cancelled': return 'Cancelled'
    case 'not_held': return "Didn't go ahead"
    case 'missed': return 'Missed'
    default: return 'Done'
  }
}

/** The word on an upcoming lesson, or null for an ordinary planned one. */
export function upcomingLabel(lesson: Pick<StudentLesson, 'status' | 'starting_soon'>) {
  if (lesson.status === 'live') return 'Live'
  if (lesson.status === 'planned' && lesson.starting_soon) return 'Starting soon'
  return null
}

const dayKey = (instant: string, zone: string) => wallParts(instant, zone).date

/** "Today", "Tomorrow", else "Mon 1 Dec", in the student's zone. */
export function dayHeading(instant: string, now: Date, zone: string = viewerZone()) {
  const key = dayKey(instant, zone)
  const today = wallParts(now, zone).date
  if (key === today) return 'Today'
  const tomorrow = wallParts(new Date(now.getTime() + 24 * 3_600_000), zone).date
  if (key === tomorrow) return 'Tomorrow'
  return new Intl.DateTimeFormat('en-GB', { timeZone: zone, weekday: 'short', day: 'numeric', month: 'short' }).format(new Date(instant)).replace(',', '')
}

/** Rows grouped by the student's day, in the order given. */
export function groupByDay(rows: StudentLesson[], now: Date, zone: string = viewerZone()) {
  const groups: Array<{ key: string; heading: string; rows: StudentLesson[] }> = []
  for (const row of rows) {
    const key = dayKey(row.scheduled_at, zone)
    const group = groups.find((item) => item.key === key)
    if (group) group.rows.push(row)
    else groups.push({ key, heading: dayHeading(row.scheduled_at, now, zone), rows: [row] })
  }
  return groups
}

/** "4:00 to 5:00 PM" in the student's zone. */
export const studentTimeRange = (lesson: Pick<StudentLesson, 'scheduled_at' | 'ends_at'>, zone: string = viewerZone()) =>
  lessonRangeText(lesson.scheduled_at, lesson.ends_at, zone)

/** "Today · 4:00 to 5:00 PM" for the Next lesson card. */
export const nextLessonWhen = (lesson: StudentLesson, now: Date, zone: string = viewerZone()) =>
  `${dayHeading(lesson.scheduled_at, now, zone)} · ${studentTimeRange(lesson, zone)}`

/** "3:00 PM Michael's time" when the lesson's zone shows a different time from the student's, else null (SA-05). */
export function tutorTimeLine(lesson: Pick<StudentLesson, 'scheduled_at' | 'timezone' | 'tutor'>, zone: string = viewerZone()) {
  if (!zone || zone === lesson.timezone) return null
  const mine = wallParts(lesson.scheduled_at, zone)
  const theirs = wallParts(lesson.scheduled_at, lesson.timezone)
  if (mine.date === theirs.date && mine.time === theirs.time) return null
  return `${formatClock(lesson.scheduled_at, lesson.timezone)} ${tutorFirst(lesson.tutor, zoneCity(lesson.timezone))}'s time`
}

/** "Tuesday 1 December 2026" in the student's zone. */
export function longDay(instant: string, zone: string = viewerZone()) {
  return new Intl.DateTimeFormat('en-GB', { timeZone: zone, weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' }).format(new Date(instant)).replace(',', '')
}
