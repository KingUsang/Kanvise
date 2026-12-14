import type { MembershipRole } from '../types'

/*
 * Who may set up something that adds students to an account by itself: a booking
 * link (free or paid) or a Calendly connection, where whoever books becomes a
 * student. Emmanuel chose admins only on 14 Dec 2026. An independent tutor is the
 * admin of their own account, so this only holds back agency tutors.
 *
 * To let tutors do it too, add 'tutor' here. The dashboard reads the same answer
 * from /dashboard/capabilities (can_add_students), so the web follows on its own.
 * Scheduling a one-off lesson is checked separately, in the database
 * (schedule_one_off_lesson), and would need a migration to change.
 *
 * The role is the view the request acts in, like every other role check: an
 * admin working in the Tutor view switches to the Admin view first.
 */
export const ROLES_THAT_ADD_STUDENTS: readonly MembershipRole[] = ['admin']

export function canAddStudents(role: MembershipRole | string | null | undefined): boolean {
  return ROLES_THAT_ADD_STUDENTS.includes(role as MembershipRole)
}

/** The refusal for someone who may not: an admin in the Tutor view is told how to go on. */
export function addStudentsRefusal(membershipRole: MembershipRole | string | null | undefined, what: string) {
  return canAddStudents(membershipRole)
    ? { error: `Switch to the Admin view to ${what}.`, code: 'SWITCH_TO_ADMIN' as const }
    : { error: `Ask an admin to ${what}.`, code: 'FORBIDDEN' as const }
}
