/*
 * Wording and small helpers for the student's invitation (09 SA-01). The Kavi
 * welcome is a fixed script, not an AI call.
 */

export type StudentInviteMetadata = { first_name?: string; last_name?: string; invited_by_name?: string; programme_name?: string }

const GENERIC_INVITERS = new Set(['your agency administrator', 'a school administrator', 'your admin'])

/** "Michael" from "Michael Chen"; "your tutor" when the invitation has no real name. */
export function inviterFirstName(metadata?: StudentInviteMetadata | null): string {
  const full = (metadata?.invited_by_name || '').trim()
  if (!full || GENERIC_INVITERS.has(full.toLowerCase())) return 'your tutor'
  return full.split(/\s+/)[0]
}

export function studentInvitationTitle(tutor: string) {
  return `${tutor === 'your tutor' ? 'Your tutor' : tutor} has invited you to Kanvise.`
}

export function studentInvitationLine(tutor: string) {
  return `You'll see your lessons, homework and what ${tutor} says after each lesson.`
}

/** Expired link, as in 09 SA-01. */
export function studentExpiredMessage(tutor: string) {
  return `This invitation has expired. Ask ${tutor} to send a new one.`
}

export const STUDENT_SIGN_IN_PROMPT = 'Already use Kanvise?'
export const STUDENT_SIGN_IN_LINK = 'Sign in instead.'

/** The one-screen welcome after Create account. */
export function studentWelcomeLine(firstName: string, tutor: string) {
  const name = firstName.trim()
  return `${name ? `Hi ${name}` : 'Hi'}, I'm Kavi. This is where your lessons with ${tutor} live.`
}

/** The names on the form: everything but the last word is the first name. */
export function splitFullName(fullName: string) {
  const parts = fullName.trim().split(/\s+/).filter(Boolean)
  return { firstName: parts.slice(0, -1).join(' '), lastName: parts.length > 1 ? parts[parts.length - 1] : '' }
}
