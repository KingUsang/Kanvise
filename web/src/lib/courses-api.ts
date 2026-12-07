import { getApiUrl } from '@/config/api'
import { apiRequest, ApiRequestError } from '@/lib/api-request'

/*
 * Courses (04). The staff pages talk to /course-hub; the older /courses
 * routes (subjects) are not used here.
 */

export type CourseStatusFilter = 'all' | 'active' | 'trial' | 'archived'
export type CourseSort = 'course' | '-course'

export type CoursePerson = { id: string; first_name: string; last_name: string }
export type CourseStudent = CoursePerson & {
  has_email: boolean
  /** `invite_not_accepted`: added, but has not joined yet (04 CRS-03). */
  state: 'enrolled' | 'invite_not_accepted'
  /** The sample course's students are made up. They are marked Demo and never linked. */
  is_demo?: true
}
export type CourseTutor = CoursePerson & { is_demo?: true }

export type CourseFields = {
  id: string
  name: string
  subject: string | null
  level: string | null
  colour: string | null
  description: string | null
  is_trial: boolean
  is_sample: boolean
  status: 'active' | 'archived'
  archived_at: string | null
  created_at: string
}

/** One row of the Courses list (CRS-01). `plan` and `next_lesson` stay null until the plan API and lessons exist. */
export type CourseListRow = CourseFields & {
  tutors: CourseTutor[]
  students: CourseStudent[]
  student_count: number
  plan: { covered: number; total: number } | null
  plan_status?: 'none' | 'draft' | 'active' | 'archived'
  next_lesson: { scheduled_at: string } | null
}

export type CourseList = {
  rows: CourseListRow[]
  total: number
  page: number
  pageCount: number
  hasCourses: boolean
  subjects: string[]
  /** The account's sample course, when an admin has one. */
  sampleCourseId: string | null
}

export type CourseFilters = {
  q: string
  student_id: string
  tutor_id: string
  subject: string
  status: CourseStatusFilter
  sort: CourseSort | ''
  page: number
}

export const emptyCourseFilters: CourseFilters = { q: '', student_id: '', tutor_id: '', subject: '', status: 'all', sort: '', page: 1 }

export type CoursePermissions = {
  can_edit: boolean
  can_manage_students: boolean
  can_manage_tutors: boolean
  can_archive: boolean
  can_restore: boolean
  can_delete: boolean
}

export type CourseDetail = CourseFields & {
  students: CourseStudent[]
  tutors: CourseTutor[]
  counts: { students: number; tutors: number }
  /** `none` until a plan is started; `draft` and `archived` read-only; `archived` follows the course. */
  plan_status?: 'none' | 'draft' | 'active' | 'archived'
  /** Null with no plan or a Draft. An Active plan with no topics has an outline with topics 0. `average` is true when `covered` is the mean of several students (a group). */
  plan_outline: { modules: number; topics: number; objectives: number; covered: number; students?: number; average?: boolean } | null
  future_lessons: number
  /** The next lesson still to come, with the zone it was set in. Null when there is none. */
  next_lesson?: { id: string; title: string; scheduled_at: string; timezone: string | null } | null
  has_taught_lessons: boolean
  permissions: CoursePermissions
}

export type NewCourseInput = {
  name: string
  subject: string
  level?: string | null
  description?: string | null
  colour?: string
  is_trial: boolean
  student_ids: string[]
  tutor_ids: string[]
  /** A paid course may start with no students; the payers become the students. */
  paid?: boolean
  seat_limit?: number | null
}

export type EditCourseInput = {
  name: string
  subject: string
  description: string | null
  colour: string
  /** Only `false` is sent, for a trial turned into a full course. */
  is_trial?: false
}

export const courseQueryKeys = {
  all: (accountId: string | null | undefined) => ['courses', accountId ?? null] as const,
  list: (accountId: string | null | undefined, filters: CourseFilters) => ['courses', accountId ?? null, 'list', filters] as const,
  detail: (accountId: string | null | undefined, id: string) => ['courses', accountId ?? null, 'detail', id] as const,
  sample: (accountId: string | null | undefined) => ['courses', accountId ?? null, 'sample'] as const,
}

const base = () => `${getApiUrl()}/course-hub`
const json = (method: string, body?: unknown): RequestInit => ({
  method,
  headers: { 'Content-Type': 'application/json' },
  body: body === undefined ? undefined : JSON.stringify(body),
})
const send = <T,>(path: string, fallback: string, init?: RequestInit) => apiRequest<T>(`${base()}${path}`, fallback, init)
const enc = encodeURIComponent

function queryString(filters: Partial<CourseFilters>) {
  const params = new URLSearchParams()
  if (filters.q) params.set('q', filters.q)
  if (filters.student_id) params.set('student_id', filters.student_id)
  if (filters.tutor_id) params.set('tutor_id', filters.tutor_id)
  if (filters.subject) params.set('subject', filters.subject)
  if (filters.status && filters.status !== 'all') params.set('status', filters.status)
  if (filters.sort) params.set('sort', filters.sort)
  if (filters.page && filters.page > 1) params.set('page', String(filters.page))
  const text = params.toString()
  return text ? `?${text}` : ''
}

export async function fetchCourses(filters: Partial<CourseFilters> = {}): Promise<CourseList> {
  const body = await send<{
    data: CourseListRow[]
    pagination: { total: number; page: number; page_count: number }
    has_courses: boolean
    subjects: string[]
    sample_course_id: string | null
  }>(queryString(filters), "We couldn't load your courses.")
  return {
    rows: body.data,
    total: body.pagination.total,
    page: body.pagination.page,
    pageCount: body.pagination.page_count,
    hasCourses: body.has_courses,
    subjects: body.subjects || [],
    sampleCourseId: body.sample_course_id ?? null,
  }
}

export type CourseOption = { id: string; name: string; subject: string | null; colour: string | null; is_trial: boolean; tutors: CourseTutor[] }

/** Active courses for pickers, with their colour and subject (the wizard picks a colour nobody uses). */
export async function fetchCourseOptionList() {
  return (await send<{ data: CourseOption[] }>('/options', "We couldn't load your courses.")).data
}

export async function fetchCourse(id: string) {
  return (await send<{ data: CourseDetail }>(`/${enc(id)}`, "We couldn't load this course.")).data
}

/** The wizard's last step. The course, its tutors and its students are saved together or not at all. */
export async function createCourse(input: NewCourseInput) {
  return (await send<{ data: { id: string; name: string; enrolled: number; pending: number } }>('', "We couldn't create the course. Nothing was saved. Try again.", json('POST', input))).data
}

export async function editCourse(id: string, input: EditCourseInput) {
  return (await send<{ data: CourseDetail }>(`/${enc(id)}`, "We couldn't save these changes. Try again.", json('PATCH', input))).data
}

/** `cancelLessons` is Cancel them and archive: the lessons still to come are cancelled first and their students told. */
export async function archiveCourse(id: string, options: { cancelLessons?: boolean } = {}) {
  return (await send<{ data: CourseDetail }>(`/${enc(id)}/archive`, "We couldn't archive this course. Try again.", json('POST', options.cancelLessons ? { cancel_lessons: true } : undefined))).data
}

export async function restoreCourse(id: string) {
  return (await send<{ data: CourseDetail }>(`/${enc(id)}/restore`, "We couldn't restore this course. Try again.", json('POST'))).data
}

export async function deleteCourse(id: string) {
  await send(`/${enc(id)}`, "We couldn't delete this course. Try again.", json('DELETE'))
}

export async function addCourseStudents(id: string, studentIds: string[]) {
  return (await send<{ data: CourseDetail }>(`/${enc(id)}/students`, "We couldn't add these students. Try again.", json('POST', { student_ids: studentIds }))).data
}

export async function removeCourseStudent(id: string, studentId: string) {
  return (await send<{ data: CourseDetail }>(`/${enc(id)}/students/${enc(studentId)}`, "We couldn't remove this student. Try again.", json('DELETE'))).data
}

export async function addCourseTutors(id: string, tutorIds: string[]) {
  return (await send<{ data: CourseDetail }>(`/${enc(id)}/tutors`, "We couldn't add these tutors. Try again.", json('POST', { tutor_ids: tutorIds }))).data
}

export async function removeCourseTutor(id: string, tutorId: string) {
  return (await send<{ data: CourseDetail }>(`/${enc(id)}/tutors/${enc(tutorId)}`, "We couldn't remove this tutor. Try again.", json('DELETE'))).data
}

/** The account's sample course for an admin, or null when there is none (never made, or deleted). */
export async function fetchSampleCourse(): Promise<{ id: string; name: string } | null> {
  const body = await send<{ data: { id: string; name: string } | null }>('/sample', "We couldn't load the sample course.")
  return body.data ? { id: body.data.id, name: body.data.name } : null
}

/** "Delete sample data": the sample course never comes back (03 DB-02). */
export async function deleteSampleCourse() {
  await send('/sample', "We couldn't delete the sample data. Try again.", json('DELETE'))
}

/** The 409 from Archive when lessons are still to come (4b adds Cancel them). */
export function futureLessonsOf(error: unknown): number | null {
  if (!(error instanceof ApiRequestError) || error.code !== 'FUTURE_LESSONS') return null
  const count = (error.details as { count?: number } | undefined)?.count
  return typeof count === 'number' ? count : null
}

export const personName = (person: { first_name: string; last_name: string }) => `${person.first_name} ${person.last_name}`.trim() || 'Student'
