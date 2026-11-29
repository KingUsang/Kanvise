/** The person's role in a tutoring account, in words ("learner" is the membership term for a student). */
export function accountRoleWord(role: string) {
  if (role === 'admin') return 'Admin'
  if (role === 'tutor') return 'Tutor'
  return 'Student'
}
