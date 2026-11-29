import { getApiUrl } from '@/config/api'
import { apiRequest } from '@/lib/api-request'
import type { CourseResourceFile, CourseResourceItem } from '@/lib/resources-api'
import { toast } from '@/lib/toast'

/*
 * The student's side of courses (09 SA-07, SA-08). A student sees Taught,
 * Knows it and Next; the API never sends Needs work, so there is no such
 * status in these types.
 */

export type StudentTopicStatus = 'none' | 'next' | 'taught' | 'knows_it'
export type StudentCourseTutor = { id: string; first_name: string; last_name: string }
export type StudentCourseAccount = { id: string; name: string }
export type StudentCourseCard = {
  id: string
  name: string
  subject: string | null
  colour: string | null
  account: StudentCourseAccount
  tutors: StudentCourseTutor[]
  progress: { covered: number; total: number } | null
  next_topic: string | null
}
export type StudentPlanTopic = { id: string; title: string; status: StudentTopicStatus }
export type StudentPlanModule = { id: string; title: string; description: string | null; topics: StudentPlanTopic[] }
export type StudentCoursePage = {
  course: Omit<StudentCourseCard, 'progress' | 'next_topic'>
  plan: { covered: number; total: number; next_topic: string | null; modules: StudentPlanModule[] } | null
  resources: CourseResourceItem[]
}

export const studentCourseKeys = {
  list: ['student-courses'] as const,
  detail: (id: string) => ['student-courses', id] as const,
}

const base = () => `${getApiUrl()}/students/me/courses`

export async function fetchStudentCourses() {
  return (await apiRequest<{ data: { items: StudentCourseCard[] } }>(base(), "We couldn't load your courses.", { cache: 'no-store' })).data.items
}

export async function fetchStudentCourse(id: string) {
  return (await apiRequest<{ data: StudentCoursePage }>(`${base()}/${encodeURIComponent(id)}`, "We couldn't load this course.", { cache: 'no-store' })).data
}

/** Opens a signed link to a shared file. The window opens first so the browser does not block it. */
export async function openStudentFile(courseId: string, file: Pick<CourseResourceFile, 'id'>, asDownload = false) {
  const popup = asDownload ? null : window.open('about:blank', '_blank')
  try {
    const body = await apiRequest<{ data: { download_url: string } }>(
      `${base()}/${encodeURIComponent(courseId)}/files/${encodeURIComponent(file.id)}/download${asDownload ? '?download=1' : ''}`,
      "We couldn't open the file. Try again.",
    )
    if (popup) { popup.opener = null; popup.location.href = body.data.download_url } else window.location.assign(body.data.download_url)
  } catch (error) {
    popup?.close()
    toast.info(error instanceof Error ? error.message : "We couldn't open the file. Try again.")
  }
}

export const NO_COURSES_TITLE = 'No courses yet'
export const ALL_TUTORS = 'All tutors'

export const progressLine = (progress: { covered: number; total: number }) =>
  `${progress.covered} of ${progress.total} ${progress.total === 1 ? 'topic' : 'topics'} covered`

export const tutorNames = (tutors: Array<{ first_name: string; last_name: string }>) =>
  tutors.map((tutor) => [tutor.first_name, tutor.last_name].filter(Boolean).join(' ')).filter(Boolean).join(', ')

/** First names, for lines such as "Michael hasn't shared any files yet." */
export function tutorFirstName(tutors: StudentCourseTutor[], fallback = 'Your tutor') {
  return tutors[0]?.first_name?.trim() || fallback
}

/** Courses under one tutor or agency each, in the order given. */
export function groupByAccount(courses: StudentCourseCard[]) {
  const groups: Array<{ account: StudentCourseAccount; courses: StudentCourseCard[] }> = []
  for (const course of courses) {
    const group = groups.find((item) => item.account.id === course.account.id)
    if (group) group.courses.push(course)
    else groups.push({ account: course.account, courses: [course] })
  }
  return groups
}

/** The courses to show for the chosen tutor. A choice that no course matches is ignored, so a stale choice never hides everything. */
export function filterByTutor(courses: StudentCourseCard[], schoolId: string | null) {
  if (!schoolId || !courses.some((course) => course.account.id === schoolId)) return courses
  return courses.filter((course) => course.account.id === schoolId)
}
