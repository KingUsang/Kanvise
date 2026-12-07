import { getApiUrl } from '@/config/api'
import { apiRequest } from '@/lib/api-request'
import { viewerZone } from '@/lib/time-zone'

/*
 * Lessons (05). The staff pages talk to /lesson-hub. Times come as an instant
 * (`scheduled_at`) plus the lesson's own time zone; the screens show wall
 * time in that zone and send wall time back (`starts_at_local`).
 */

export type LessonStatus = 'planned' | 'live' | 'not_held' | 'awaiting_summary' | 'missed' | 'complete' | 'cancelled'
export type LessonTab = 'all' | 'upcoming' | 'awaiting_summary' | 'not_held' | 'missed' | 'complete' | 'cancelled'
export type LessonSort = 'date' | '-date' | 'lesson' | '-lesson' | 'students' | '-students' | 'status' | '-status'

export type LessonPerson = { id: string; first_name: string; last_name: string }

export type LessonRow = {
  id: string
  title: string
  scheduled_at: string
  ends_at: string
  duration_minutes: number
  timezone: string
  status: LessonStatus
  starting_soon: boolean
  cancelled_at: string | null
  /** kind is 'lesson_only' for a one-off lesson: show "One lesson" and no course link. */
  course: { id: string; name: string; subject: string | null; colour: string | null; kind?: string } | null
  tutor: LessonPerson | null
  students: { count: number; items: LessonPerson[] }
  topic: { id: string; title: string } | null
  series_id: string | null
  occurrence_date: string | null
}

export type LessonCounts = Record<LessonTab, number>

export type LessonList = {
  rows: LessonRow[]
  total: number
  page: number
  pageCount: number
  counts: LessonCounts
  hasLessons: boolean
  hasCourses: boolean
  truncated: boolean
}

export type LessonFilters = {
  tab: LessonTab
  q: string
  student_id: string
  course_id: string
  tutor_id: string
  from: string
  to: string
  sort: LessonSort | ''
  page: number
}

export const emptyLessonFilters: LessonFilters = { tab: 'all', q: '', student_id: '', course_id: '', tutor_id: '', from: '', to: '', sort: '', page: 1 }

export type LessonActivityEvent = {
  id: string
  event: string
  at: string
  actor: LessonPerson | null
  details: { from?: string | null; to?: string | null; timezone?: string | null; reason?: string | null; added?: number; removed?: number }
}

export type LessonPermissions = {
  can_reschedule: boolean
  can_cancel: boolean
  can_edit_students: boolean
  can_change_tutor: boolean
  can_undo: boolean
}

export type LessonDetail = Omit<LessonRow, 'students'> & {
  students: { count: number; items: Array<LessonPerson & { has_email: boolean; timezone: string | null }> }
  objectives: Array<{ id: string; text: string }>
  notes: { body: string; updated_at: string | null; updated_by: LessonPerson | null }
  activity: LessonActivityEvent[]
  series: { id: string; position: number; total: number; following: number } | null
  permissions: LessonPermissions
  before_homework: Array<{ id: string; title: string; deadline_at: string; status: 'open' | 'past_due' | 'closed' }>
}

export type RepeatInput = { weekdays: number[]; every_weeks: number; after?: number; until?: string }

export type NewLessonInput = {
  course_id: string
  tutor_id?: string
  title: string
  plan_topic_id?: string | null
  student_ids: string[]
  timezone: string
  starts_at_local: string
  duration_minutes: number
  repeat?: RepeatInput | null
}

export type OneOffLessonInput = {
  tutor_id?: string
  title: string
  student_ids: string[]
  /** A paid lesson can be made before anyone has paid; the payer becomes the student. */
  allow_empty?: boolean
  /** Record a lesson joined by its shared link. */
  record?: boolean
  timezone: string
  starts_at_local: string
  duration_minutes: number
}

export type LessonOptionStudent = LessonPerson & { state: 'enrolled' | 'invite_not_accepted'; timezone?: string | null }

export type LessonOptionCourse = {
  id: string
  name: string
  subject: string | null
  colour: string | null
  is_trial: boolean
  tutors: LessonPerson[]
  students: LessonOptionStudent[]
}

export type LessonPlanOptions = {
  course_id: string
  status: 'none' | 'draft' | 'active' | 'archived'
  topics: Array<{ id: string; title: string; module_title: string }>
  next: Array<{ topic_id: string; title: string; student_ids: string[] }>
}

export type LessonOptions = {
  courses: LessonOptionCourse[]
  defaults: { timezone: string; duration_minutes: number; tutor_id: string; independent: boolean; record_lessons?: boolean }
  plan: LessonPlanOptions | null
}

export type LessonClash = {
  kind: 'tutor' | 'student'
  for_start: string
  scheduled_at: string
  ends_at: string
  lesson_id: string | null
  title: string | null
  course_name: string | null
  tutor: LessonPerson | null
  student: LessonPerson | null
}

export type ClashInput = {
  course_id: string
  tutor_id?: string
  student_ids: string[]
  exclude_lesson_id?: string
  /** A move of an existing lesson: starts_at_local is its new start, and 'following' checks every later lesson the move changes. */
  reschedule?: { lesson_id: string; scope: 'this' | 'following' }
  timezone: string
  starts_at_local: string
  duration_minutes: number
  repeat?: RepeatInput | null
}

export const lessonQueryKeys = {
  all: (accountId: string | null | undefined) => ['lessons', accountId ?? null] as const,
  list: (accountId: string | null | undefined, filters: LessonFilters) => ['lessons', accountId ?? null, 'list', filters] as const,
  detail: (accountId: string | null | undefined, id: string) => ['lessons', accountId ?? null, 'detail', id] as const,
  options: (accountId: string | null | undefined, courseId = '') => ['lessons', accountId ?? null, 'options', courseId] as const,
  calendar: (accountId: string | null | undefined, from: string, to: string, day: string, filters = '') => ['lessons', accountId ?? null, 'calendar', from, to, day, filters] as const,
}

const base = () => `${getApiUrl()}/lesson-hub`
const json = (method: string, body?: unknown): RequestInit => ({
  method,
  headers: { 'Content-Type': 'application/json' },
  body: body === undefined ? undefined : JSON.stringify(body),
})
const send = <T,>(path: string, fallback: string, init?: RequestInit) => apiRequest<T>(`${base()}${path}`, fallback, init)
const enc = encodeURIComponent

function queryString(filters: Partial<LessonFilters>) {
  const params = new URLSearchParams()
  if (filters.tab && filters.tab !== 'all') params.set('tab', filters.tab)
  if (filters.q) params.set('q', filters.q)
  if (filters.student_id) params.set('student_id', filters.student_id)
  if (filters.course_id) params.set('course_id', filters.course_id)
  if (filters.tutor_id) params.set('tutor_id', filters.tutor_id)
  if (filters.from) params.set('from', filters.from)
  if (filters.to) params.set('to', filters.to)
  if (filters.sort) params.set('sort', filters.sort)
  if (filters.page && filters.page > 1) params.set('page', String(filters.page))
  if (filters.from || filters.to) {
    const zone = viewerZone()
    if (zone) params.set('tz', zone)
  }
  const text = params.toString()
  return text ? `?${text}` : ''
}

export async function fetchLessons(filters: Partial<LessonFilters> = {}): Promise<LessonList> {
  const body = await send<{
    data: LessonRow[]
    pagination: { total: number; page: number; page_count: number }
    counts: LessonCounts
    has_lessons: boolean
    has_courses: boolean
    truncated: boolean
  }>(queryString(filters), "We couldn't load your lessons.")
  return {
    rows: body.data,
    total: body.pagination.total,
    page: body.pagination.page,
    pageCount: body.pagination.page_count,
    counts: body.counts,
    hasLessons: body.has_lessons,
    hasCourses: body.has_courses,
    truncated: Boolean(body.truncated),
  }
}

/** Courses, tutors, students and defaults for the New lesson wizard and the list filters. `courseId` adds that course's plan topics. */
export async function fetchLessonOptions(courseId = ''): Promise<LessonOptions> {
  const suffix = courseId ? `?course_id=${enc(courseId)}` : ''
  return (await send<{ data: LessonOptions }>(`/options${suffix}`, "We couldn't load your courses.")).data
}

export async function fetchLesson(id: string) {
  return (await send<{ data: LessonDetail }>(`/${enc(id)}`, "We couldn't load this lesson.")).data
}

export async function checkLessonClashes(input: ClashInput) {
  return (await send<{ data: { occurrences: number; clashes: LessonClash[] } }>('/clashes', "We couldn't check for clashes.", json('POST', input))).data
}

export const SCHEDULE_FAILED = "We couldn't schedule the lesson. Nothing was saved. Try again."

export async function scheduleLessons(input: NewLessonInput) {
  return (await send<{ data: { lesson_ids: string[]; first_lesson_id: string | null; count: number; series_id: string | null } }>('', SCHEDULE_FAILED, json('POST', input))).data
}

/** One lesson with no visible course (22 payments and booking). */
export async function scheduleOneOffLesson(input: OneOffLessonInput) {
  return (await send<{ data: { lesson_ids: string[]; first_lesson_id: string | null; course_id: string | null; count: number } }>('/one-off', SCHEDULE_FAILED, json('POST', input))).data
}

export async function rescheduleLesson(id: string, input: { starts_at_local: string; duration_minutes?: number; scope: 'this' | 'following' }) {
  return (await send<{ data: { lesson_ids: string[]; lesson: LessonDetail | null; skipped?: number; series_id?: string | null; series_split?: boolean } }>(`/${enc(id)}/reschedule`, "We couldn't move the lesson. Nothing was changed. Try again.", json('POST', input))).data
}

export async function cancelLesson(id: string, input: { scope: 'this' | 'following'; reason?: string | null }) {
  return (await send<{ data: { lesson_ids: string[]; cancelled_at: string | null; undo_seconds: number; skipped?: number } }>(`/${enc(id)}/cancel`, "We couldn't cancel the lesson. Nothing was changed. Try again.", json('POST', input))).data
}

export async function restoreLessons(lessonIds: string[]) {
  return (await send<{ data: { lesson_ids: string[] } }>('/restore', "We couldn't undo the cancel. Try again.", json('POST', { lesson_ids: lessonIds }))).data
}

export async function saveLessonNotes(id: string, body: string) {
  return (await send<{ data: { updated_at: string } }>(`/${enc(id)}/notes`, "We couldn't save the note.", json('PUT', { body }))).data
}

export type LessonPlanContent = { objectives: string[]; timed_structure: Array<{ title: string; minutes: number; details: string }>; activities: string[]; check_for_understanding: string[] }
export type SavedLessonPlan = { plan: LessonPlanContent; source: 'kavi' | 'manual'; kavi_draft_id: string | null; edited: boolean; updated_at: string }

/** The lesson plan (05 LP-01), or null when there is none. Staff only. */
export async function getLessonPlan(id: string) {
  return (await send<{ data: SavedLessonPlan | null }>(`/${enc(id)}/plan`, "We couldn't load the lesson plan.")).data
}

export async function saveLessonPlan(id: string, input: { plan: LessonPlanContent; source: 'kavi' | 'manual'; kavi_draft_id?: string | null; edited: boolean }) {
  return (await send<{ data: { updated_at: string } }>(`/${enc(id)}/plan`, "We couldn't save the lesson plan. Try again.", json('PUT', input))).data
}

export async function clearLessonPlan(id: string) {
  return (await send<{ data: { cleared: true } }>(`/${enc(id)}/plan`, "We couldn't clear the lesson plan. Try again.", { method: 'DELETE' })).data
}

export async function setLessonTopic(id: string, input: { title?: string; plan_topic_id?: string | null }) {
  return (await send<{ data: LessonDetail }>(`/${enc(id)}`, "We couldn't save these changes. Try again.", json('PATCH', input))).data
}

export async function setLessonStudents(id: string, studentIds: string[]) {
  return (await send<{ data: LessonDetail }>(`/${enc(id)}/students`, "We couldn't save the students. Try again.", json('PUT', { student_ids: studentIds }))).data
}

export async function setLessonTutor(id: string, tutorId: string) {
  return (await send<{ data: LessonDetail }>(`/${enc(id)}/tutor`, "We couldn't change the tutor. Try again.", json('PUT', { tutor_id: tutorId }))).data
}

/** Hands lessons to another tutor of their course, for example when a tutor leaves it (admins only). */
export async function changeLessonsTutor(lessonIds: string[], tutorId: string) {
  return (await send<{ data: { lesson_ids: string[] } }>('/change-tutor', "We couldn't change the tutor. Try again.", json('POST', { lesson_ids: lessonIds, tutor_id: tutorId }))).data
}

export const lessonPersonName = (person: { first_name: string; last_name: string }) => `${person.first_name} ${person.last_name}`.trim() || 'Student'

export type CalendarLesson = LessonRow & { day: string }

/** One month grid of lessons (CAL-01): counts per day, every lesson in the range, and the chosen day with its students. */
export type CalendarData = {
  timezone: string
  lessons: CalendarLesson[]
  days: Record<string, number>
  selectedDay: { date: string; lessons: CalendarLesson[] } | null
  truncated: boolean
}

export async function fetchCalendar(input: { from: string; to: string; day?: string; tz?: string; course_id?: string; tutor_id?: string; student_id?: string }): Promise<CalendarData> {
  const params = new URLSearchParams({ from: input.from, to: input.to })
  if (input.day) params.set('day', input.day)
  if (input.course_id) params.set('course_id', input.course_id)
  if (input.tutor_id) params.set('tutor_id', input.tutor_id)
  if (input.student_id) params.set('student_id', input.student_id)
  const zone = input.tz || viewerZone()
  if (zone) params.set('tz', zone)
  const body = await send<{ data: { timezone: string; lessons: CalendarLesson[]; days: Record<string, number>; selected_day: CalendarData['selectedDay']; truncated: boolean } }>(
    `/calendar?${params.toString()}`, "We couldn't load your lessons.",
  )
  const { data } = body
  return { timezone: data.timezone, lessons: data.lessons, days: data.days, selectedDay: data.selected_day, truncated: Boolean(data.truncated) }
}
