import { randomBytes } from 'node:crypto'
import { supabase } from './supabase'
import { loadWaitingInvitations } from './waiting-students'

/*
 * Product courses (04 courses, 20 DM-03): the `courses` rows with
 * kind = 'course'. Subjects (kind = 'subject') are the older model and never
 * appear here. Shared by the course routes, the Students page, Add tutor and
 * search so each reads courses, their students and their tutors the same way.
 */

const db = supabase as any

export const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i
export const COURSE_COLUMNS = 'id, name, subject, level, colour, description, is_trial, status, is_sample, archived_at, created_at, created_by'

export type CourseRow = {
  id: string
  name: string
  subject: string | null
  level: string | null
  colour: string | null
  description: string | null
  is_trial: boolean
  status: 'active' | 'archived'
  is_sample: boolean
  archived_at: string | null
  created_at: string
  created_by: string
}

export type PersonCard = { id: string; first_name: string; last_name: string; has_email: boolean }
export type StudentOnCourse = PersonCard & { state: 'enrolled' | 'invite_not_accepted' }

export function rethrow<T>(result: { data: T | null; error: unknown }) {
  if (result.error) throw result.error
  return result.data
}

export function chunks<T>(items: T[], size = 100) {
  const out: T[][] = []
  for (let index = 0; index < items.length; index += size) out.push(items.slice(index, index + size))
  return out
}

export function personName(row: { first_name?: string | null; last_name?: string | null }) {
  return [row.first_name, row.last_name].map((part) => (part || '').trim()).filter(Boolean).join(' ')
}

/** `<name as a slug>-<6 hex characters>`. Never shown; unique per account, so the caller retries on a clash. */
export function newCourseSlug(name: string) {
  const base = name.toLowerCase().normalize('NFKD').replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 40).replace(/-+$/g, '')
  return `${base || 'course'}-${randomBytes(3).toString('hex')}`
}

/**
 * The students of this account among `ids`, as the account may see them. A
 * student of the account, or a person with an active learner membership here,
 * is read from their profile. A person who has not accepted this account's
 * invitation yet is shown only from what this account typed into the
 * invitation (their profile is never read for its data). Anyone else is not
 * returned, so an id from another account is simply unknown.
 */
export async function loadStudentCards(accountId: string, ids: string[]): Promise<Map<string, PersonCard>> {
  const cards = new Map<string, PersonCard>()
  const wanted = [...new Set(ids)]
  if (!wanted.length) return cards

  const known = new Map<string, { school_id: string | null; role: string }>()
  for (const part of chunks(wanted)) {
    for (const row of (rethrow(await db.from('user_profiles').select('id, school_id, role').eq('is_active', true).in('id', part)) as Array<{ id: string; school_id: string | null; role: string }> | null) || []) {
      known.set(row.id, { school_id: row.school_id, role: row.role })
    }
  }
  const members = new Set<string>()
  for (const part of chunks([...known.keys()])) {
    for (const row of (rethrow(await db.from('account_memberships').select('person_id')
      .eq('school_id', accountId).eq('role', 'learner').eq('status', 'active').in('person_id', part)) as Array<{ person_id: string }> | null) || []) members.add(row.person_id)
  }
  const readable = [...known.entries()]
    .filter(([id, row]) => members.has(id) || (row.school_id === accountId && row.role === 'student'))
    .map(([id]) => id)
  for (const part of chunks(readable)) {
    for (const row of (rethrow(await db.from('user_profiles').select('id, first_name, last_name, email').in('id', part)) as Array<{ id: string; first_name: string | null; last_name: string | null; email: string | null }> | null) || []) {
      cards.set(row.id, { id: row.id, first_name: row.first_name || '', last_name: row.last_name || '', has_email: Boolean(row.email) })
    }
  }
  const waiting = [...known.keys()].filter((id) => !cards.has(id))
  if (waiting.length) {
    for (const row of await loadWaitingInvitations(accountId, waiting, new Set())) {
      cards.set(row.student_profile_id, {
        id: row.student_profile_id,
        first_name: String(row.metadata?.first_name || ''),
        last_name: String(row.metadata?.last_name || ''),
        has_email: Boolean(row.email),
      })
    }
  }
  return cards
}

/** Tutors and admins of the account among `ids`, read from their profile. */
export async function loadTutorCards(accountId: string, ids: string[]): Promise<Map<string, PersonCard>> {
  const cards = new Map<string, PersonCard>()
  const wanted = [...new Set(ids)]
  for (const part of chunks(wanted)) {
    for (const row of (rethrow(await db.from('user_profiles').select('id, first_name, last_name, email').in('id', part)) as Array<{ id: string; first_name: string | null; last_name: string | null; email: string | null }> | null) || []) {
      cards.set(row.id, { id: row.id, first_name: row.first_name || '', last_name: row.last_name || '', has_email: Boolean(row.email) })
    }
  }
  return cards
}

/** Students (enrolled, or waiting to accept) and tutors of the given courses. */
export async function loadCoursePeople(accountId: string, courseIds: string[]) {
  const students = new Map<string, StudentOnCourse[]>()
  const tutors = new Map<string, PersonCard[]>()
  if (!courseIds.length) return { students, tutors }

  const enrolled: Array<{ student_id: string; course_id: string }> = []
  const waiting: Array<{ student_profile_id: string; course_id: string }> = []
  const assigned: Array<{ tutor_id: string; course_id: string }> = []
  for (const part of chunks(courseIds)) {
    enrolled.push(...((rethrow(await db.from('enrolments').select('student_id, course_id')
      .eq('school_id', accountId).in('course_id', part)) as typeof enrolled | null) || []))
    waiting.push(...((rethrow(await db.from('pending_student_enrolments').select('student_profile_id, course_id')
      .eq('school_id', accountId).in('course_id', part)) as typeof waiting | null) || []))
    assigned.push(...((rethrow(await db.from('tutor_course_assignments').select('tutor_id, course_id')
      .eq('school_id', accountId).in('course_id', part)) as typeof assigned | null) || []))
  }
  const studentCards = await loadStudentCards(accountId, [...enrolled.map((row) => row.student_id), ...waiting.map((row) => row.student_profile_id)])
  const tutorCards = await loadTutorCards(accountId, assigned.map((row) => row.tutor_id))

  const push = (courseId: string, card: PersonCard | undefined, state: StudentOnCourse['state']) => {
    if (!card) return
    const list = students.get(courseId) || []
    if (!list.some((item) => item.id === card.id)) list.push({ ...card, state })
    students.set(courseId, list)
  }
  for (const row of enrolled) push(row.course_id, studentCards.get(row.student_id), 'enrolled')
  for (const row of waiting) push(row.course_id, studentCards.get(row.student_profile_id), 'invite_not_accepted')
  for (const list of students.values()) list.sort((a, b) => personName(a).localeCompare(personName(b)) || a.id.localeCompare(b.id))

  for (const row of assigned) {
    const card = tutorCards.get(row.tutor_id)
    if (!card) continue
    tutors.set(row.course_id, [...(tutors.get(row.course_id) || []), card])
  }
  for (const list of tutors.values()) list.sort((a, b) => personName(a).localeCompare(personName(b)) || a.id.localeCompare(b.id))
  return { students, tutors }
}

/** Ids of the product courses a person is assigned to teach in this account. */
export async function taughtCourseIds(accountId: string, personId: string) {
  const rows = (rethrow(await db.from('tutor_course_assignments').select('course_id')
    .eq('school_id', accountId).eq('tutor_id', personId)) as Array<{ course_id: string }> | null) || []
  return [...new Set(rows.map((row) => row.course_id))]
}
