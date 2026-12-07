import { supabase } from '../lib/supabase'
import { freeSlots, type SlotSettings, type Window } from './slots'

const db = supabase as any

export const DEFAULT_SETTINGS = { timezone: 'Africa/Lagos', min_notice_minutes: 720, buffer_minutes: 0, horizon_days: 30, cancel_notice_hours: 24 } as const

export type BookingSettingsRow = { timezone: string; min_notice_minutes: number; buffer_minutes: number; horizon_days: number; cancel_notice_hours: number }

export async function loadBookingSettings(schoolId: string, tutorId: string): Promise<BookingSettingsRow> {
  const { data, error } = await db.from('booking_settings').select('timezone, min_notice_minutes, buffer_minutes, horizon_days, cancel_notice_hours')
    .eq('school_id', schoolId).eq('tutor_id', tutorId).maybeSingle()
  if (error) throw error
  return data ?? { ...DEFAULT_SETTINGS }
}

export async function loadWindows(schoolId: string, tutorId: string): Promise<Window[]> {
  const { data, error } = await db.from('tutor_availability').select('weekday, start_local, end_local')
    .eq('school_id', schoolId).eq('tutor_id', tutorId).order('weekday').order('start_local')
  if (error) throw error
  return ((data || []) as Array<{ weekday: number; start_local: string; end_local: string }>).map((row) => ({ weekday: row.weekday, start: row.start_local.slice(0, 5), end: row.end_local.slice(0, 5) }))
}

/** Free times for a tutor between two instants, as the payer would be offered them. */
export async function loadFreeSlots(input: { schoolId: string; tutorId: string; durationMinutes: number; from: Date; to: Date; now?: Date }) {
  const [settings, windows] = await Promise.all([loadBookingSettings(input.schoolId, input.tutorId), loadWindows(input.schoolId, input.tutorId)])
  const { data, error } = await db.from('live_classes').select('scheduled_at, duration_minutes')
    .eq('school_id', input.schoolId).eq('tutor_id', input.tutorId).in('status', ['scheduled', 'live'])
    .gte('scheduled_at', new Date(input.from.getTime() - 86_400_000).toISOString())
    .lte('scheduled_at', new Date(input.to.getTime() + 86_400_000).toISOString())
  if (error) throw error
  const lessons = ((data || []) as Array<{ scheduled_at: string; duration_minutes: number }>).map((row) => ({ startsAt: new Date(row.scheduled_at), durationMinutes: row.duration_minutes }))
  const slotSettings: SlotSettings = { timezone: settings.timezone, minNoticeMinutes: settings.min_notice_minutes, bufferMinutes: settings.buffer_minutes, horizonDays: settings.horizon_days }
  const slots = freeSlots({ now: input.now ?? new Date(), from: input.from, to: input.to, durationMinutes: input.durationMinutes, windows, lessons, settings: slotSettings })
  return { slots, settings, hasHours: windows.length > 0 }
}
