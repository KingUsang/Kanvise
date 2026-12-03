import { isTimezone } from '../lib/account-settings'
import { normalisePhone, PHONE_PATTERN, STUDENT_MESSAGES } from '../lib/student-directory'

export function validateStudentProfileUpdate(body: Record<string, unknown>) {
  const errors: string[] = []
  const updates: Record<string, string | null> = {}
  for (const field of ['first_name', 'last_name'] as const) {
    if (body[field] !== undefined) {
      const value = typeof body[field] === 'string' ? body[field].trim() : ''
      if (!value || value.length > 80) errors.push(`${field.replace('_', ' ')} must be between 1 and 80 characters`)
      else updates[field] = value
    }
  }
  if (body.bio !== undefined) {
    const value = typeof body.bio === 'string' ? body.bio.trim() : ''
    if (value.length > 500) errors.push('Bio cannot exceed 500 characters')
    else updates.bio = value || null
  }
  // Same rules as the roster: spaces, dashes and brackets are dropped, a country
  // code is required, and an empty value clears the number.
  if (body.phone !== undefined) {
    const typed = typeof body.phone === 'string' ? body.phone.trim().slice(0, 32) : null
    const value = typed === null ? null : normalisePhone(typed)
    if (value === null || (value && !PHONE_PATTERN.test(value))) errors.push(STUDENT_MESSAGES.phone)
    else updates.phone = value || null
  }
  if (body.timezone !== undefined) {
    const value = typeof body.timezone === 'string' ? body.timezone.trim() : ''
    if (value && !isTimezone(value)) errors.push('Choose a timezone from the list')
    else updates.timezone = value || null
  }
  return { errors, updates }
}
