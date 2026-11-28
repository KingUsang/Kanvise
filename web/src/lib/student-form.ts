import type { StudentFormValues } from '@/lib/students-api'

/** Wording from 06 STU-03 Validation. */
export const STUDENT_FORM_MESSAGES = {
  name: 'Add a first or last name.',
  email: "That email doesn't look right.",
  phone: "That phone number doesn't look right. Include the country code.",
} as const

export type StudentFormErrors = { name?: string; email?: string; phone?: string }

const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/
const PHONE = /^\+[1-9]\d{6,14}$/

export function emptyStudentForm(overrides: Partial<StudentFormValues> = {}): StudentFormValues {
  // Consent starts unticked: ticking it is the tutor saying consent was given (STU-03).
  return { first_name: '', last_name: '', email: '', phone: '', timezone: '', course_id: '', recording_consent: false, ...overrides }
}

export function validateStudentForm(values: Pick<StudentFormValues, 'first_name' | 'last_name' | 'email' | 'phone'>): StudentFormErrors {
  const errors: StudentFormErrors = {}
  if (!values.first_name.trim() && !values.last_name.trim()) errors.name = STUDENT_FORM_MESSAGES.name
  const email = values.email.trim()
  if (email && !EMAIL.test(email)) errors.email = STUDENT_FORM_MESSAGES.email
  const phone = values.phone.trim().replace(/[\s().-]/g, '')
  // A bare country code the person has not added to yet counts as no phone.
  if (phone && !isBareDialCode(phone) && !PHONE.test(phone)) errors.phone = STUDENT_FORM_MESSAGES.phone
  return errors
}

/** Only the pre-filled country code, no number yet. A real number has at least 7 digits. */
function isBareDialCode(phone: string) {
  return /^\+\d{0,4}$/.test(phone)
}

/** The phone to send: nothing when only the pre-filled country code is there. */
export function phoneToSend(phone: string) {
  const trimmed = phone.trim().replace(/[\s().-]/g, '')
  return isBareDialCode(trimmed) ? '' : phone.trim()
}

/** The invite line under the buttons (STU-03), or null when no email is given. */
export function inviteLine(values: Pick<StudentFormValues, 'first_name' | 'last_name' | 'email'>) {
  if (!values.email.trim() || validateStudentForm({ ...values, phone: '' }).email) return null
  const who = values.first_name.trim() || values.last_name.trim() || 'them'
  return `We'll email ${who} an invite to set a password and sign in. Lesson emails reach them once they accept.`
}
