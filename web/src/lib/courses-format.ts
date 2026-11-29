import type { CourseDetail, CourseListRow, CourseStudent } from '@/lib/courses-api'
import { personName } from '@/lib/courses-api'

/** "Alex Thompson", "Alex Thompson and Casey Davis", "3 students". Empty when there is nobody. */
export function studentsLabel(students: Array<{ first_name: string; last_name: string }>, count = students.length) {
  if (count === 0) return 'No students'
  if (count === 1 && students[0]) return personName(students[0])
  return `${count} students`
}

/** "12 of 32 topics covered", or "No plan yet" (04 CRS-01). */
export function planProgressText(plan: CourseListRow['plan']) {
  if (!plan) return 'No plan yet'
  return `${plan.covered} of ${plan.total} ${plan.total === 1 ? 'topic' : 'topics'} covered`
}

/** The avatars shown on a row (up to 4) and how many more there are. */
export function studentAvatars(row: Pick<CourseListRow, 'students' | 'student_count'>) {
  const shown = row.students.slice(0, 4)
  return { shown, more: Math.max(0, row.student_count - shown.length) }
}

/** The Tutor column and the facts strip: one name, or "Name +2". */
export function tutorsLabel(tutors: Array<{ first_name: string; last_name: string }>) {
  if (tutors.length === 0) return 'No tutor'
  const first = personName(tutors[0])
  return tutors.length === 1 ? first : `${first} +${tutors.length - 1}`
}

/** The one Students-card status line: only Invite not accepted until the starting check ships (04 CRS-03). */
export function studentStatusLine(student: Pick<CourseStudent, 'state' | 'is_demo'>) {
  return student.state === 'invite_not_accepted' ? 'Invite not accepted' : null
}

/**
 * Whether a person on the Students card may be opened. Agency tutors cannot
 * open someone who has not accepted yet (tutors see students by enrolment,
 * 06), and the sample's made-up students have no page.
 */
export function canOpenStudent(student: Pick<CourseStudent, 'state' | 'is_demo'>, viewerIsAdmin: boolean) {
  if (student.is_demo) return false
  return student.state === 'enrolled' || viewerIsAdmin
}

/** "Mathematics · High School", or just the subject (CRS-04 title). */
export function subjectLevel(course: Pick<CourseDetail, 'subject' | 'level'>) {
  return [course.subject, course.level].filter(Boolean).join(' · ')
}

/** The name shown for a trial left empty in the wizard (CW-1). */
export function trialName(student: { first_name: string; last_name: string } | undefined) {
  return student ? `Trial: ${personName(student)}`.slice(0, 80).trim() : 'Trial'
}
