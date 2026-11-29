/**
 * Pure rules for the Students pages (06): the status a student shows, the
 * validation wording of the Add student dialog (STU-03) and the import check
 * (STU-04). Nothing here talks to the database.
 */

export type StudentStatus = 'joined' | 'invited' | 'no_email'

export const STUDENT_STATUSES: readonly StudentStatus[] = ['joined', 'invited', 'no_email']

/** Joined (green tick), Invited (amber) or No email (grey) for a profile. */
export function studentStatus(person: { email: string | null; onboarding_status: string | null }): StudentStatus {
  if (person.onboarding_status === 'active') return 'joined'
  return person.email ? 'invited' : 'no_email'
}

const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/
// A country code, then 6 to 14 more digits (E.164 allows 15 in total).
export const PHONE_PATTERN = /^\+[1-9]\d{6,14}$/

export const STUDENT_MESSAGES = {
  name: 'Add a first or last name.',
  email: "That email doesn't look right.",
  phone: "That phone number doesn't look right. Include the country code.",
  duplicate: 'Already a student',
} as const

export type StudentInput = {
  first_name: string
  last_name: string
  email: string | null
  phone: string | null
  timezone: string | null
  recording_consent: boolean
}

function clean(value: unknown, max: number) {
  if (value === null || value === undefined) return ''
  return String(value).trim().slice(0, max)
}

/** Strips spaces, dashes and brackets so "+234 801 234 5678" and "+2348012345678" compare equal. */
export function normalisePhone(value: string) {
  return value.replace(/[\s().-]/g, '')
}

function truthy(value: unknown) {
  if (typeof value === 'boolean') return value
  return ['yes', 'y', 'true', '1'].includes(String(value ?? '').trim().toLowerCase())
}

export function normaliseStudentInput(raw: Record<string, unknown>): StudentInput {
  const email = clean(raw.email, 254).toLowerCase()
  const phone = clean(raw.phone, 32)
  const timezone = clean(raw.timezone, 64)
  return {
    first_name: clean(raw.first_name, 100),
    last_name: clean(raw.last_name, 100),
    email: email || null,
    phone: phone ? normalisePhone(phone) : null,
    timezone: timezone || null,
    recording_consent: truthy(raw.recording_consent),
  }
}

export function isValidTimezone(value: string) {
  try {
    new Intl.DateTimeFormat('en-GB', { timeZone: value })
    return true
  } catch {
    return false
  }
}

/** Problems with one student, in the wording the dialog shows. Empty when fine. */
export function studentProblems(input: StudentInput) {
  const problems: Array<{ field: 'name' | 'email' | 'phone' | 'timezone'; message: string }> = []
  if (!input.first_name && !input.last_name) problems.push({ field: 'name', message: STUDENT_MESSAGES.name })
  if (input.email && !EMAIL_PATTERN.test(input.email)) problems.push({ field: 'email', message: STUDENT_MESSAGES.email })
  if (input.phone && !PHONE_PATTERN.test(input.phone)) problems.push({ field: 'phone', message: STUDENT_MESSAGES.phone })
  if (input.timezone && !isValidTimezone(input.timezone)) problems.push({ field: 'timezone', message: 'Choose a timezone from the list.' })
  return problems
}

export function fullName(person: { first_name: string | null; last_name: string | null }) {
  return `${person.first_name || ''} ${person.last_name || ''}`.trim()
}

/** Key for "same full name with no email" (STU-03 duplicate rule). */
export function nameKey(person: { first_name: string | null; last_name: string | null }) {
  return fullName(person).toLowerCase().replace(/\s+/g, ' ')
}

/** A student already in the account, by email or (without email) by full name. */
export function buildDuplicateIndex(people: Array<{ id: string; first_name: string | null; last_name: string | null; email: string | null }>) {
  const byEmail = new Map<string, string>()
  const byName = new Map<string, string>()
  for (const person of people) {
    if (person.email) byEmail.set(person.email.toLowerCase(), person.id)
    else byName.set(nameKey(person), person.id)
  }
  return {
    find(input: Pick<StudentInput, 'first_name' | 'last_name' | 'email'>) {
      if (input.email) return byEmail.get(input.email) ?? null
      return byName.get(nameKey(input)) ?? null
    },
    add(id: string, input: Pick<StudentInput, 'first_name' | 'last_name' | 'email'>) {
      if (input.email) byEmail.set(input.email, id)
      else byName.set(nameKey(input), id)
    },
  }
}
