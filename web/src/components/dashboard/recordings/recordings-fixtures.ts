import type { AttendanceRow } from '@/lib/classroom-api'
import type { LessonRecordingDetail, RecordingFilterChoices, RecordingFilters, RecordingItem, RecordingList, RecordingState } from '@/lib/recordings-api'
import { emptyRecordingFilters } from '@/lib/recordings-api'

/** A day in 2037 keeps the screenshots and the tests fixed. Lagos is UTC+1, so 15:00Z is 4:00 PM. */
const at = (day: number, hour: number, minute = 0) => new Date(Date.UTC(2037, 2, day, hour, minute)).toISOString()

export const READY: RecordingState = { kind: 'ready', recording_id: 'r-1', version: 1, duration_seconds: 3480, delete_after: at(30, 12) }

export function fixtureItem(over: Partial<RecordingItem> = {}): RecordingItem {
  return {
    lesson_id: 'l-1', title: 'Quadratic equations', scheduled_at: at(2, 15), timezone: 'Africa/Lagos', course_id: 'c-1', course_name: 'Algebra 1 Small Group',
    tutor_id: 't-1', tutor_name: 'Priya Shah', started_at: at(2, 15, 0), ended_at: at(2, 15, 58), length_seconds: 3480, state: READY, people: { kind: 'all_joined', count: 2 },
    ...over,
  }
}

export function fixtureList(items: RecordingItem[], over: Partial<RecordingList> = {}): RecordingList {
  return { items, page: 1, page_size: 25, total: items.length, viewer: { can_delete: true, can_filter_tutor: true }, ...over }
}

export const CHOICES: RecordingFilterChoices = {
  courses: [{ id: 'c-1', name: 'Algebra 1 Small Group' }, { id: 'c-2', name: 'Physics Foundations' }],
  students: [{ id: 's-1', name: 'Alex Thompson' }, { id: 's-2', name: 'Casey Davis' }],
  tutors: [{ id: 't-1', name: 'Priya Shah' }, { id: 't-2', name: 'Sam Lee' }],
}

export const filters = (over: Partial<RecordingFilters> = {}): RecordingFilters => ({ ...emptyRecordingFilters, ...over })

const row = (over: Partial<AttendanceRow>): AttendanceRow => ({
  person_id: 'p', name: 'Person', role: 'student', deleted: false, status: 'attended', first_joined_at: at(2, 15, 2), last_left_at: at(2, 15, 58), seconds_connected: 3360, late: false, left_early: false, rejoin_count: 0, ...over,
})

export const ROWS: AttendanceRow[] = [
  row({ person_id: 't-1', name: 'Priya Shah', role: 'tutor', first_joined_at: at(2, 14, 58), seconds_connected: 3720 }),
  row({ person_id: 'a-1', name: 'Chidi Okafor', role: 'admin_lead', first_joined_at: at(2, 15, 5), seconds_connected: 3000 }),
  row({ person_id: 'a-2', name: 'Ngozi Eze', role: 'admin_watch', first_joined_at: at(2, 15, 20), seconds_connected: 1200 }),
  row({ person_id: 's-1', name: 'Alex Thompson', status: 'late', late: true, first_joined_at: at(2, 15, 14), seconds_connected: 2640, rejoin_count: 2 }),
  row({ person_id: 's-2', name: 'Casey Davis', status: 'left_early', left_early: true, last_left_at: at(2, 15, 40), seconds_connected: 2280 }),
  row({ person_id: 's-3', name: 'Dana Lee', status: 'missed', first_joined_at: null, last_left_at: null, seconds_connected: 0 }),
  row({ person_id: null, name: null, deleted: true, seconds_connected: 1800 }),
]

export function fixtureDetail(over: Partial<LessonRecordingDetail> = {}): LessonRecordingDetail {
  return {
    lesson_id: 'l-1', state: READY, started_at: at(2, 15, 0), ended_at: at(2, 15, 58), keep_days: 90, missing_students: [], rows: ROWS,
    viewer: { can_delete: true, can_consent_links: true, can_change_recording_setting: true }, ...over,
  }
}
