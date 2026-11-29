import { getApiUrl } from '@/config/api'
import { apiRequest } from '@/lib/api-request'
import type { AttendanceRow } from '@/lib/classroom-api'

/*
 * Recordings and attendance (17). Staff read /recordings; a student reads their own lesson at /recordings/mine/:id.
 * Times come as instants plus the lesson's own zone.
 */

export type RecordingState =
  | { kind: 'running' }
  | { kind: 'ready'; recording_id: string; version: number; duration_seconds: number | null; delete_after: string | null }
  | { kind: 'processing' }
  | { kind: 'not_recorded_consent'; missing_names: string[] }
  | { kind: 'not_recorded_off' }
  | { kind: 'not_recorded' }
  | { kind: 'failed' }
  | { kind: 'deleted'; deleted_at: string | null; reason: string | null; deleted_by_name: string | null }

export type PeopleLine = { kind: 'all_joined'; count: number } | { kind: 'students_missed'; count: number } | { kind: 'tutor_didnt_join' }

export type RecordingItem = {
  lesson_id: string
  title: string
  scheduled_at: string
  timezone: string | null
  course_id: string | null
  course_name: string | null
  tutor_id: string
  tutor_name: string | null
  started_at: string | null
  ended_at: string | null
  length_seconds: number | null
  state: RecordingState
  people: PeopleLine
}

export type RecordingList = {
  items: RecordingItem[]
  page: number
  page_size: number
  total: number
  viewer: { can_delete: boolean; can_filter_tutor: boolean }
}

export type RecordingFilters = { course_id: string; student_id: string; tutor_id: string; from: string; to: string; sort: 'newest' | 'oldest'; page: number }
export const emptyRecordingFilters: RecordingFilters = { course_id: '', student_id: '', tutor_id: '', from: '', to: '', sort: 'newest', page: 1 }

export type RecordingFilterChoices = {
  courses: Array<{ id: string; name: string }>
  students: Array<{ id: string; name: string }>
  tutors: Array<{ id: string; name: string }>
}

export type LessonRecordingDetail = {
  lesson_id: string
  state: RecordingState
  started_at: string | null
  ended_at: string | null
  keep_days: number
  missing_students: Array<{ id: string | null; name: string }>
  rows: AttendanceRow[]
  viewer: { can_delete: boolean; can_consent_links: boolean; can_change_recording_setting: boolean }
}

export type MyLessonRecording = {
  recording: { id: string; duration_seconds: number | null } | null
  processing: boolean
  attendance: { joined: boolean; joined_at: string | null; seconds: number } | null
  timezone: string | null
}

export const recordingQueryKeys = {
  all: (accountId: string | null | undefined) => ['recordings', accountId ?? null] as const,
  list: (accountId: string | null | undefined, filters: RecordingFilters) => ['recordings', accountId ?? null, 'list', filters] as const,
  choices: (accountId: string | null | undefined) => ['recordings', accountId ?? null, 'choices'] as const,
  lesson: (accountId: string | null | undefined, lessonId: string) => ['recordings', accountId ?? null, 'lesson', lessonId] as const,
  mine: (accountId: string | null | undefined, lessonId: string) => ['recordings', accountId ?? null, 'mine', lessonId] as const,
}

const base = () => `${getApiUrl()}/recordings`
const enc = encodeURIComponent
const call = <T,>(path: string, fallback: string, init?: RequestInit) => apiRequest<{ data: T }>(`${base()}${path}`, fallback, init).then((body) => body.data)

export function recordingQuery(filters: RecordingFilters) {
  const params = new URLSearchParams()
  for (const key of ['course_id', 'student_id', 'tutor_id', 'from', 'to'] as const) if (filters[key]) params.set(key, filters[key])
  if (filters.sort === 'oldest') params.set('sort', 'oldest')
  if (filters.page > 1) params.set('page', String(filters.page))
  const text = params.toString()
  return text ? `?${text}` : ''
}

export const fetchRecordings = (filters: RecordingFilters) => call<RecordingList>(`/${recordingQuery(filters)}`, "We couldn't load recordings.")
export const fetchRecordingChoices = () => call<RecordingFilterChoices>('/filters', "We couldn't load the filters.")
export const fetchLessonRecording = (lessonId: string) => call<LessonRecordingDetail>(`/lessons/${enc(lessonId)}`, "We couldn't load who came.")
export const fetchMyLessonRecording = (lessonId: string) => call<MyLessonRecording>(`/mine/${enc(lessonId)}`, "We couldn't load this lesson's recording.")
export const fetchRecordingPlayback = (recordingId: string) => call<{ url: string; expires_at: string; duration_seconds: number | null }>(`/${enc(recordingId)}/play`, "This recording couldn't play. Try again.")
export const deleteRecordingFile = (recordingId: string) => call<{ deleted: boolean }>(`/${enc(recordingId)}`, "We couldn't delete the recording. Try again.", { method: 'DELETE' })
