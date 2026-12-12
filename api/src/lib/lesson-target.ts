import { supabase } from './supabase'

const db = supabase as any

/**
 * Homework and quizzes set from a lesson name that lesson. It must be in the same account and on the same course
 * (a one-off lesson's course is its hidden one), so work set for one lesson never lands on another course's
 * students. Returns false for an unknown lesson or one on another course; a database failure is thrown.
 */
export async function lessonIsOnCourse(schoolId: string, lessonId: string, courseId: string): Promise<boolean> {
  const { data, error } = await db.from('live_classes').select('id, course_id')
    .eq('school_id', schoolId).eq('id', lessonId).maybeSingle()
  if (error) throw error
  return Boolean(data && data.course_id === courseId)
}
