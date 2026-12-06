import { supabase } from './supabase'
import { tutorCanManageCourse } from './course-management-access'
import { COURSE_COLUMNS, rethrow, UUID_PATTERN, type CourseRow } from './product-courses'
import type { AccountContext, TenantUser } from '../types'

/*
 * Which product course a caller may reach (04 Permissions, standard 03). The
 * course routes and the course plan routes share this one rule.
 *
 * An admin reaches every course of the account. An agency tutor, and an admin
 * working in the tutor view, reach only the courses they are assigned to and
 * never the sample. Anything else answers as if the course did not exist.
 */

const db = supabase as any

export async function loadProductCourse(accountId: string, id: string): Promise<CourseRow | null> {
  if (!UUID_PATTERN.test(id)) return null
  return rethrow(await db.from('courses').select(COURSE_COLUMNS)
    .eq('school_id', accountId).eq('id', id).eq('kind', 'course').maybeSingle()) as CourseRow | null
}

/** The course, or null when the caller may not reach it. Throws when the database cannot answer. */
export async function reachProductCourse(c: any, id: string): Promise<CourseRow | null> {
  const account = c.get('account') as AccountContext
  const course = await loadProductCourse(account.id, id)
  if (!course) return null
  if (account.role !== 'admin') {
    if (course.is_sample) return null
    const user = c.get('user') as TenantUser
    const access = await tutorCanManageCourse({ ...user, school_id: account.id, role: 'tutor' }, id)
    if (access.error) throw access.error
    if (!access.allowed) return null
  }
  return course
}

/**
 * Like reachProductCourse, but also accepts the hidden course of a one-off lesson.
 * Lesson routes use this; course pages keep reachProductCourse so a one-off
 * lesson's course can never be opened, edited or listed as a course.
 */
export async function reachLessonCourse(c: any, id: string): Promise<CourseRow | null> {
  const account = c.get('account') as AccountContext
  if (!UUID_PATTERN.test(id)) return null
  const course = rethrow(await db.from('courses').select(COURSE_COLUMNS)
    .eq('school_id', account.id).eq('id', id).in('kind', ['course', 'lesson_only']).maybeSingle()) as CourseRow | null
  if (!course) return null
  if (account.role !== 'admin') {
    if (course.is_sample) return null
    const user = c.get('user') as TenantUser
    const access = await tutorCanManageCourse({ ...user, school_id: account.id, role: 'tutor' }, id)
    if (access.error) throw access.error
    if (!access.allowed) return null
  }
  return course
}
