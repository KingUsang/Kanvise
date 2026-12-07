import { rememberZone } from '@/lib/time-zone'
import { getApiUrl } from '@/config/api'
import { apiRequest } from '@/lib/api-request'

export type AccountSettings = {
  default_lesson_minutes: number
  classroom_opens_minutes: number
  remind_students_24h: boolean
  end_lessons_automatically: boolean
  auto_end_minutes: number
  record_lessons: boolean
  students_can_watch_recordings: boolean
  keep_recordings_days: number
  name: string
  logo_url: string | null
  country: string | null
  currency: string | null
  timezone: string | null
}

export type TeachingAnswers = {
  audience: 'children_teens' | 'adults' | 'both'
  class_format: 'one_to_one' | 'small_groups' | 'both'
  subjects: string[]
}

export type AccountSettingsResponse = {
  account_type: 'independent' | 'centre'
  settings: AccountSettings
  teaching: TeachingAnswers
}

export type MyProfile = {
  id: string
  first_name: string
  last_name: string
  email: string | null
  bio: string | null
  display_name: string | null
  whatsapp_number: string | null
  timezone: string | null
  profile_photo_url: string | null
}

export type StudentChoice = { id: string; name: string; email: string | null }
export type DeletionPreview = { student: { id: string; name: string }; counts: Record<string, number> }

export type NotificationSettingRow = {
  key: string
  title: string
  email_label: string | null
  channels: Array<'push' | 'email'>
  note: string | null
  push: boolean | null
  email: boolean | null
}

export type NotificationSettings = { rows: NotificationSettingRow[] }

const json = { 'Content-Type': 'application/json' }
const SAVE_FAILED = "Couldn't save. Try again."

export async function fetchAccountSettings() {
  const body = await apiRequest<{ data: AccountSettingsResponse }>(`${getApiUrl()}/settings/account`, "We couldn't load your settings. Try again.", { cache: 'no-store' })
  return body.data
}

export async function saveAccountSettings(patch: Partial<AccountSettings>) {
  await apiRequest(`${getApiUrl()}/settings/account`, SAVE_FAILED, { method: 'PATCH', headers: json, body: JSON.stringify(patch) })
}

export async function saveTeaching(patch: Partial<TeachingAnswers>) {
  await apiRequest(`${getApiUrl()}/settings/teaching`, SAVE_FAILED, { method: 'PATCH', headers: json, body: JSON.stringify(patch) })
}

export async function fetchNotificationSettings() {
  const body = await apiRequest<{ data: NotificationSettings }>(`${getApiUrl()}/settings/notifications`, "We couldn't load your notification settings. Try again.", { cache: 'no-store' })
  return body.data
}

export async function saveNotificationSetting(rowKey: string, channel: 'push' | 'email', value: boolean) {
  await apiRequest(`${getApiUrl()}/settings/notifications`, SAVE_FAILED, {
    method: 'PATCH', headers: json, body: JSON.stringify({ row_key: rowKey, channel, value }),
  })
}

export async function fetchMyProfile() {
  const body = await apiRequest<{ user: MyProfile }>(`${getApiUrl()}/auth/me`, "We couldn't load your profile. Try again.", { cache: 'no-store' })
  return body.user
}

export async function saveMyProfile(patch: Partial<Pick<MyProfile, 'first_name' | 'last_name' | 'bio' | 'display_name' | 'whatsapp_number' | 'timezone'>>) {
  const body = await apiRequest<{ user: MyProfile }>(`${getApiUrl()}/auth/me`, SAVE_FAILED, { method: 'PATCH', headers: json, body: JSON.stringify(patch) })
  if ('timezone' in patch) rememberZone(body.user.timezone)
  return body.user
}

export async function requestEmailChange(input: { new_email: string; current_password: string }) {
  await apiRequest(`${getApiUrl()}/settings/email-change`, "We couldn't send the link. Try again.", { method: 'POST', headers: json, body: JSON.stringify(input) })
}

export async function searchStudentsForData(q: string) {
  const body = await apiRequest<{ data: { students: StudentChoice[] } }>(`${getApiUrl()}/settings/data/students?q=${encodeURIComponent(q)}`, "We couldn't search students. Try again.")
  return body.data.students
}

export async function fetchDeletionPreview(id: string) {
  const body = await apiRequest<{ data: DeletionPreview }>(`${getApiUrl()}/settings/data/students/${encodeURIComponent(id)}/preview`, "We couldn't load that student. Try again.")
  return body.data
}

export async function requestStudentDataExport(id: string) {
  await apiRequest(`${getApiUrl()}/settings/data/students/${encodeURIComponent(id)}/export`, "We couldn't request the export. Try again.", { method: 'POST', headers: json })
}

/** @deprecated Kept for existing Settings preview callers; exports are now queued. */
export const downloadStudentData = requestStudentDataExport

export async function downloadRequestedExport(exportId: string) {
  return apiRequest<{ data: { url: string } }>(`${getApiUrl()}/settings/data/exports/${encodeURIComponent(exportId)}`, "We couldn't open that export. Request a new one.")
}

export async function deleteStudentData(id: string, confirmName: string) {
  await apiRequest(`${getApiUrl()}/settings/data/students/${encodeURIComponent(id)}/delete`, "We couldn't delete the data. Nothing was deleted. Try again.", {
    method: 'POST', headers: json, body: JSON.stringify({ confirm_name: confirmName }),
  })
}
