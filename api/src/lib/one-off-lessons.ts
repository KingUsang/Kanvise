import { supabase } from './supabase'
import type { TenantUser } from '../types'
import { tutorCanManageCourse } from './course-management-access'
import { hasActiveLearnerMembership, listCourseLearnerIds, studentHasCourseAccess } from './student-course-access'

const db = supabase as any

/**
 * A one-off lesson is a lesson with no course that lists its own students (live_classes.course_id IS NULL AND
 * students_managed). Its tutor is live_classes.tutor_id and its students are its active lesson_students rows. An
 * old live class has no course and no student list, and is not one.
 */
export function isOneOffLesson(lesson: { course_id?: string | null; students_managed?: boolean | null } | null | undefined) {
  return Boolean(lesson && !lesson.course_id && lesson.students_managed)
}

/** True for a lesson on the lessons model: a course lesson, or a one-off. False for an old live class. */
export function isModelLesson(lesson: { course_id?: string | null; students_managed?: boolean | null } | null | undefined) {
  return Boolean(lesson && (lesson.course_id || lesson.students_managed))
}

export type OneOffLesson = { id: string; tutor_id: string | null; title: string; scheduled_at: string }

/** The one-off lesson with this id in the account, or null. A database failure is thrown. */
export async function loadOneOffLesson(schoolId: string, lessonId: string): Promise<OneOffLesson | null> {
  const { data, error } = await db.from('live_classes').select('id, tutor_id, title, scheduled_at, course_id, students_managed')
    .eq('school_id', schoolId).eq('id', lessonId).maybeSingle()
  if (error) throw error
  return isOneOffLesson(data) ? { id: data.id, tutor_id: data.tutor_id, title: data.title, scheduled_at: data.scheduled_at } : null
}

/** Whether the user runs this one-off lesson: an admin of the account, or the tutor teaching it. */
export async function canManageOneOffLesson(user: Pick<TenantUser, 'id' | 'role' | 'school_id'>, lessonId: string): Promise<boolean> {
  if (user.role !== 'admin' && user.role !== 'tutor') return false
  const lesson = await loadOneOffLesson(user.school_id, lessonId)
  if (!lesson) return false
  return user.role === 'admin' || lesson.tutor_id === user.id
}

/** The students in a one-off lesson now. */
export async function oneOffLearnerIds(schoolId: string, lessonId: string): Promise<string[]> {
  const { data, error } = await db.from('lesson_students').select('student_id')
    .eq('school_id', schoolId).eq('lesson_id', lessonId).is('removed_at', null)
  if (error) throw error
  return [...new Set(((data || []) as Array<{ student_id: string }>).map((row) => row.student_id))]
}

export async function studentOnOneOffLesson(studentId: string, schoolId: string, lessonId: string): Promise<boolean> {
  return (await oneOffLearnerIds(schoolId, lessonId)).includes(studentId)
}

/** The one-off lessons a tutor teaches in the account. */
export async function oneOffLessonIdsForTutor(schoolId: string, tutorId: string): Promise<string[]> {
  const { data, error } = await db.from('live_classes').select('id')
    .eq('school_id', schoolId).eq('tutor_id', tutorId).is('course_id', null).eq('students_managed', true)
  if (error) throw error
  return ((data || []) as Array<{ id: string }>).map((row) => row.id)
}

/** The one-off lessons a student is in. */
export async function oneOffLessonIdsForStudent(schoolId: string, studentId: string): Promise<string[]> {
  const { data: seats, error } = await db.from('lesson_students').select('lesson_id')
    .eq('school_id', schoolId).eq('student_id', studentId).is('removed_at', null)
  if (error) throw error
  const ids = [...new Set(((seats || []) as Array<{ lesson_id: string }>).map((row) => row.lesson_id))]
  if (!ids.length) return []
  const { data, error: lessonError } = await db.from('live_classes').select('id')
    .eq('school_id', schoolId).in('id', ids).is('course_id', null).eq('students_managed', true)
  if (lessonError) throw lessonError
  return ((data || []) as Array<{ id: string }>).map((row) => row.id)
}

/** Work (homework or a quiz) belongs to a course, or to a one-off lesson when it has no course. */
export type WorkOwner = { course_id: string | null; lesson_id: string | null }

export function oneOffLessonOf(work: WorkOwner): string | null {
  return work.course_id ? null : work.lesson_id
}

/** Whether the user runs this work: through its course, or as admin or tutor of its one-off lesson. */
export async function canManageWork(user: Pick<TenantUser, 'id' | 'role' | 'school_id'>, work: WorkOwner): Promise<boolean> {
  if (user.role !== 'admin' && user.role !== 'tutor') return false
  if (work.course_id) return (await tutorCanManageCourse(user as TenantUser, work.course_id)).allowed
  const lessonId = oneOffLessonOf(work)
  return lessonId ? canManageOneOffLesson(user, lessonId).catch(() => false) : false
}

/** The students the work is for: the course's, or the people in its one-off lesson. */
export async function workLearnerIds(schoolId: string, work: WorkOwner): Promise<string[]> {
  if (work.course_id) return listCourseLearnerIds(schoolId, work.course_id)
  const lessonId = oneOffLessonOf(work)
  return lessonId ? oneOffLearnerIds(schoolId, lessonId) : []
}

/** Whether a student may see the work: on its course, or an active student in its one-off lesson. */
export async function studentOnWork(studentId: string, schoolId: string, work: WorkOwner): Promise<boolean> {
  if (work.course_id) return studentHasCourseAccess(studentId, schoolId, work.course_id)
  const lessonId = oneOffLessonOf(work)
  if (!lessonId) return false
  return (await hasActiveLearnerMembership(studentId, schoolId)) && studentOnOneOffLesson(studentId, schoolId, lessonId)
}

/** PostgREST filter for work on these courses or on these one-off lessons (which have no course). Null when neither. */
export function workOwnerFilter(courseIds: string[], oneOffLessonIds: string[]): string | null {
  const owners = [
    ...(courseIds.length ? [`course_id.in.(${courseIds.join(',')})`] : []),
    ...(oneOffLessonIds.length ? [`and(course_id.is.null,lesson_id.in.(${oneOffLessonIds.join(',')}))`] : []),
  ]
  return owners.length ? owners.join(',') : null
}

/**
 * PostgREST filter (for .or()) for lessons on the lessons model: course lessons and one-off lessons. Old live
 * classes (no course, no student list) are left out. Before one-off lessons lost their hidden courses this was
 * .not('course_id', 'is', null).
 */
export const MODEL_LESSON_FILTER = 'course_id.not.is.null,students_managed.is.true'
