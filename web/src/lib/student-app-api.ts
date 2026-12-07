import { rememberZone } from '@/lib/time-zone'
import { getApiUrl } from '@/config/api'
import { apiRequest } from '@/lib/api-request'
import type { StudentSettings } from '@/lib/student-settings'

const json = { 'Content-Type': 'application/json' }
const SAVE_FAILED = "Couldn't save. Try again."

export type StudentNotification = { id: string; type: string; title: string; body: string; is_read: boolean; created_at: string; related_entity_type?: string | null; related_entity_id?: string | null }
export type StudentNotificationList = { items: StudentNotification[]; unread_count: number }
export type NotificationSwitches = { push: boolean; email_reminders: boolean }
export type StudentTutor = { id: string; school_id: string; name: string }

export const studentQueryKeys = {
  settings: (accountId: string | null) => ['student-me', accountId, 'settings'] as const,
  switches: (accountId: string | null) => ['student-me', accountId, 'switches'] as const,
  tutors: (accountId: string | null) => ['student-me', accountId, 'tutors'] as const,
  notifications: (accountId: string | null) => ['student-notifications', accountId] as const,
}

export async function fetchStudentNotifications() {
  const body = await apiRequest<{ data: StudentNotificationList }>(`${getApiUrl()}/students/me/notifications`, "We couldn't load your notifications. Try again.", { cache: 'no-store' })
  return body.data
}

export async function markStudentNotificationsRead() {
  await apiRequest(`${getApiUrl()}/students/me/notifications/read`, SAVE_FAILED, { method: 'POST' })
}

export async function fetchStudentSettings() {
  const body = await apiRequest<{ data: StudentSettings }>(`${getApiUrl()}/students/me/settings`, "We couldn't load your details. Try again.", { cache: 'no-store' })
  return body.data
}

export async function saveStudentProfile(patch: { first_name?: string; last_name?: string; phone?: string; timezone?: string }) {
  const body = await apiRequest<{ data: StudentSettings['profile'] }>(`${getApiUrl()}/students/me/settings`, SAVE_FAILED, { method: 'PATCH', headers: json, body: JSON.stringify(patch) })
  if ('timezone' in patch) rememberZone(patch.timezone)
  return body.data
}

export async function fetchNotificationSwitches() {
  const body = await apiRequest<{ data: NotificationSwitches }>(`${getApiUrl()}/students/me/notification-settings`, "We couldn't load your notification settings. Try again.", { cache: 'no-store' })
  return body.data
}

export async function saveNotificationSwitches(patch: Partial<NotificationSwitches>) {
  await apiRequest(`${getApiUrl()}/students/me/notification-settings`, SAVE_FAILED, { method: 'PATCH', headers: json, body: JSON.stringify(patch) })
}

/** The tutors or agencies this student belongs to (09 SA-10 Your tutors). */
export async function fetchStudentTutors(): Promise<StudentTutor[]> {
  const body = await apiRequest<{ data: Array<{ id: string; school_id: string; school: { name: string } | Array<{ name: string }> | null }> }>(`${getApiUrl()}/students/me/centres?limit=100`, "We couldn't load your tutors. Try again.", { cache: 'no-store' })
  return body.data.map((row) => {
    const school = Array.isArray(row.school) ? row.school[0] : row.school
    return { id: row.id, school_id: row.school_id, name: school?.name || 'Your tutor' }
  })
}

const TUTOR_FILTER_KEY = 'kanvise-student-tutor-filter'

/** The tutor the student chose in Me. Null means All tutors. A browser preference, not an account switch (D-05). */
export function readTutorFilter(): string | null {
  try { return window.localStorage.getItem(TUTOR_FILTER_KEY) || null } catch { return null }
}

export function writeTutorFilter(schoolId: string | null) {
  try {
    if (schoolId) window.localStorage.setItem(TUTOR_FILTER_KEY, schoolId)
    else window.localStorage.removeItem(TUTOR_FILTER_KEY)
    window.dispatchEvent(new Event(TUTOR_FILTER_EVENT))
  } catch {
    // Storage can be unavailable in private browsing; the filter then lasts only for this view.
  }
}

export const TUTOR_FILTER_EVENT = 'kanvise-student-tutor-filter'
