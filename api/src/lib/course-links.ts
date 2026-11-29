import { supabase } from './supabase'
import { chunks, rethrow, UUID_PATTERN } from './product-courses'

/*
 * How the Students pages put people on product courses and read the links
 * back (06, 04 CRS-03). Kept apart from the roster routes so the roster file
 * only changes at its call sites.
 *
 * A link is one of:
 *   - an enrolment with course_id: the student is on the course;
 *   - a pending_student_enrolments row with course_id: the student has to
 *     accept an invitation first.
 * Links to programmes (the older model) are still read by the roster itself
 * and are never created here.
 */

const db = supabase as any

export type CourseLink = { id: string; name: string; colour?: string }

// The id goes into a PostgREST or() filter, so it must be a UUID and nothing else.
function assertUuid(value: string) {
  if (!UUID_PATTERN.test(value)) throw new Error('Not a UUID')
}

/** The name of an active product course of the account (not the sample), or null. */
export async function productCourseName(accountId: string, courseId: string | null): Promise<string | null> {
  if (!courseId || !UUID_PATTERN.test(courseId)) return null
  const row = rethrow(await db.from('courses').select('id, name')
    .eq('school_id', accountId).eq('id', courseId).eq('kind', 'course').eq('is_sample', false).eq('status', 'active')
    .maybeSingle()) as CourseLink | null
  return row?.name ?? null
}

/**
 * The product courses among `ids` (active, not the sample), in the order given.
 * Anything else (a programme, an older subject, another account's course) is left out.
 */
export async function productCoursesById(accountId: string, ids: string[]): Promise<CourseLink[]> {
  const found = new Map<string, CourseLink>()
  for (const part of chunks(ids.filter((id) => UUID_PATTERN.test(id)))) {
    for (const row of (rethrow(await db.from('courses').select('id, name')
      .eq('school_id', accountId).eq('kind', 'course').eq('is_sample', false).eq('status', 'active').in('id', part)) as CourseLink[] | null) || []) {
      found.set(row.id, { id: row.id, name: row.name })
    }
  }
  return ids.map((id) => found.get(id)).filter((course): course is CourseLink => Boolean(course))
}

export type AttachResult = { enrolled: number; pending: number; already: number; skipped: number }

/**
 * Puts students on a course in one database call. The database decides who is
 * enrolled at once and who waits for an invitation to be accepted, and skips
 * anyone who does not belong to the account. Safe to repeat.
 */
export async function attachStudentsToCourse(accountId: string, actorId: string, courseId: string, studentIds: string[]): Promise<AttachResult> {
  const total: AttachResult = { enrolled: 0, pending: 0, already: 0, skipped: 0 }
  for (const part of chunks(studentIds, 500)) {
    const { data, error } = await db.rpc('attach_students_to_course', {
      p_school_id: accountId,
      p_invited_by: actorId,
      p_course_id: courseId,
      p_student_ids: part,
    })
    if (error) throw error
    total.enrolled += Number(data?.enrolled || 0)
    total.pending += Number(data?.pending || 0)
    total.already += Number(data?.already || 0)
    total.skipped += Number(data?.skipped || 0)
  }
  return total
}

/** Takes a student off a course (or a programme id, the older link), enrolled or waiting. */
export async function detachStudentFromCourse(accountId: string, studentId: string, courseId: string) {
  assertUuid(courseId)
  const removed = await db.from('enrolments').delete()
    .eq('school_id', accountId).eq('student_id', studentId).or(`programme_id.eq.${courseId},course_id.eq.${courseId}`)
  if (removed.error) throw removed.error
  const pending = await db.from('pending_student_enrolments').delete()
    .eq('school_id', accountId).eq('student_profile_id', studentId).or(`programme_id.eq.${courseId},course_id.eq.${courseId}`)
  if (pending.error) throw pending.error
}

/** The product courses students are waiting on (not yet accepted), by student. */
export async function loadWaitingCourseLinks(accountId: string, studentIds: string[]) {
  const links = new Map<string, CourseLink[]>()
  for (const part of chunks(studentIds)) {
    const rows = rethrow(await db.from('pending_student_enrolments')
      .select('student_profile_id, course:courses!pending_student_enrolments_school_course_fkey(id, name, colour)')
      .eq('school_id', accountId).not('course_id', 'is', null).in('student_profile_id', part)) as Array<{
        student_profile_id: string
        course: CourseLink | CourseLink[] | null
      }> | null
    for (const row of rows || []) {
      const course = Array.isArray(row.course) ? row.course[0] : row.course
      if (!course) continue
      links.set(row.student_profile_id, [...(links.get(row.student_profile_id) || []), { id: course.id, name: course.name, ...(course.colour ? { colour: course.colour } : {}) }])
    }
  }
  return links
}

/**
 * Students on a course or programme id for the Students page filter: enrolled
 * on it, or (for a product course) waiting on it.
 */
export async function studentIdsOnCourse(accountId: string, courseId: string) {
  assertUuid(courseId)
  const enrolled = (rethrow(await db.from('enrolments').select('student_id')
    .eq('school_id', accountId).or(`programme_id.eq.${courseId},course_id.eq.${courseId}`)) as Array<{ student_id: string }> | null) || []
  const waiting = (rethrow(await db.from('pending_student_enrolments').select('student_profile_id')
    .eq('school_id', accountId).eq('course_id', courseId)) as Array<{ student_profile_id: string }> | null) || []
  return new Set([...enrolled.map((row) => row.student_id), ...waiting.map((row) => row.student_profile_id)])
}
