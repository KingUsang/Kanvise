import type { StudentListRow, StudentStatus } from '@/lib/students-api'

export function studentName(student: { first_name: string; last_name: string }) {
  return `${student.first_name} ${student.last_name}`.trim() || 'Student'
}

export function studentStatusLabel(status: StudentStatus) {
  return status === 'joined' ? 'Joined' : status === 'invited' ? 'Invited' : 'No email'
}

/** "3 days ago", "today", "yesterday" for the amber Invited chip. */
export function daysAgo(iso: string | null, now = new Date()) {
  if (!iso) return null
  const days = Math.floor((now.getTime() - new Date(iso).getTime()) / 86_400_000)
  if (!Number.isFinite(days) || days < 0) return null
  if (days === 0) return 'today'
  return days === 1 ? 'yesterday' : `${days} days ago`
}

/** "Mon 10:00 AM" in the viewer's timezone. */
export function formatNextLesson(iso: string | null, timeZone?: string) {
  if (!iso) return 'None scheduled'
  const date = new Date(iso)
  const day = new Intl.DateTimeFormat('en-GB', { weekday: 'short', timeZone }).format(date)
  const time = new Intl.DateTimeFormat('en-US', { hour: 'numeric', minute: '2-digit', timeZone }).format(date)
  return `${day} ${time}`
}

/** "Lagos · 3:12 PM" for the facts strip. */
export function localTimeIn(timeZone: string | null, now = new Date()) {
  if (!timeZone) return null
  try {
    const city = (timeZone.split('/').pop() || timeZone).replace(/_/g, ' ')
    const time = new Intl.DateTimeFormat('en-US', { hour: 'numeric', minute: '2-digit', timeZone }).format(now)
    return `${city} · ${time}`
  } catch {
    return null
  }
}

export function formatShortDate(iso: string) {
  return new Intl.DateTimeFormat('en-GB', { day: 'numeric', month: 'short' }).format(new Date(iso))
}

export function courseSummary(courses: StudentListRow['courses']) {
  return { shown: courses.slice(0, 2), more: Math.max(0, courses.length - 2) }
}

/** Dial code to pre-fill the phone field from the tutor's timezone (STU-03). Unknown zones get a bare "+". */
const DIAL_CODES: Record<string, string> = {
  Lagos: '+234', Accra: '+233', Nairobi: '+254', Johannesburg: '+27', Cairo: '+20', London: '+44', Dublin: '+353',
  Paris: '+33', Berlin: '+49', Madrid: '+34', New_York: '+1', Chicago: '+1', Denver: '+1', Los_Angeles: '+1', Toronto: '+1',
  Dubai: '+971', Kolkata: '+91', Karachi: '+92', Singapore: '+65', Sydney: '+61',
}
export function dialCodeFor(timeZone: string | null) {
  const city = timeZone?.split('/').pop() || ''
  return DIAL_CODES[city] ?? '+'
}

export function browserTimezone() {
  try {
    return Intl.DateTimeFormat().resolvedOptions().timeZone || ''
  } catch {
    return ''
  }
}

export function allTimezones(): string[] {
  const supported = (Intl as unknown as { supportedValuesOf?: (key: string) => string[] }).supportedValuesOf
  try {
    return supported ? supported('timeZone') : []
  } catch {
    return []
  }
}
