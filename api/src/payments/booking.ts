import { supabase } from '../lib/supabase'
import { freeSlots, type SlotSettings, type Window } from './slots'
import { calendlyAvailability } from '../calendly/availability'

const db = supabase as any

export const DEFAULT_SETTINGS = { timezone: 'Africa/Lagos', min_notice_minutes: 720, buffer_minutes: 0, horizon_days: 30, cancel_notice_hours: 24 } as const

export type BookingSettingsRow = { timezone: string; min_notice_minutes: number; buffer_minutes: number; horizon_days: number; cancel_notice_hours: number }

export async function loadBookingSettings(schoolId: string, tutorId: string): Promise<BookingSettingsRow> {
  const { data, error } = await db.from('booking_settings').select('timezone, min_notice_minutes, buffer_minutes, horizon_days, cancel_notice_hours')
    .eq('school_id', schoolId).eq('tutor_id', tutorId).maybeSingle()
  if (error) throw error
  if (data) return data
  // Nothing saved yet: the tutor's own zone from their profile, when they have chosen one.
  const profile = await db.from('user_profiles').select('timezone').eq('id', tutorId).maybeSingle()
  if (profile.error) throw profile.error
  const zone = profile.data?.timezone
  return { ...DEFAULT_SETTINGS, ...(zone && zone !== 'UTC' && zone !== 'Etc/UTC' ? { timezone: zone } : {}) }
}

/** Monday to Saturday, 9am to 6pm: what a tutor who has set nothing is open for. */
export const DEFAULT_HOURS: Window[] = [1, 2, 3, 4, 5, 6].map((weekday) => ({ weekday, start: '09:00', end: '18:00' }))

/** Fills in the default hours once, so a booking link is never empty. A tutor's own hours are left alone. */
export async function ensureDefaultHours(schoolId: string, tutorId: string) {
  // Saved settings with no hours means the tutor closed every day on purpose.
  const saved = await db.from('booking_settings').select('tutor_id').eq('school_id', schoolId).eq('tutor_id', tutorId).maybeSingle()
  if (saved.error) throw saved.error
  if (saved.data || (await loadWindows(schoolId, tutorId)).length > 0) return
  const settings = await loadBookingSettings(schoolId, tutorId)
  // The settings row goes in first: of two requests at once, only one gets to add the hours.
  const claimed = await db.from('booking_settings').insert({ school_id: schoolId, tutor_id: tutorId, ...settings, hours_are_default: true })
  if (claimed.error) {
    if (claimed.error.code === '23505') return
    throw claimed.error
  }
  const added = await db.from('tutor_availability').insert(DEFAULT_HOURS.map((window) => ({ school_id: schoolId, tutor_id: tutorId, weekday: window.weekday, start_local: window.start, end_local: window.end })))
  if (added.error) throw added.error
}

/** Whether a tutor's bookable hours are the filled-in ones or their own. Before any link, they would be the filled-in ones. */
export async function hoursSource(schoolId: string, tutorId: string): Promise<'default' | 'own'> {
  const { data, error } = await db.from('booking_settings').select('hours_are_default').eq('school_id', schoolId).eq('tutor_id', tutorId).maybeSingle()
  if (error) throw error
  return !data || data.hours_are_default ? 'default' : 'own'
}

export async function loadWindows(schoolId: string, tutorId: string): Promise<Window[]> {
  const { data, error } = await db.from('tutor_availability').select('weekday, start_local, end_local')
    .eq('school_id', schoolId).eq('tutor_id', tutorId).order('weekday').order('start_local')
  if (error) throw error
  return ((data || []) as Array<{ weekday: number; start_local: string; end_local: string }>).map((row) => ({ weekday: row.weekday, start: row.start_local.slice(0, 5), end: row.end_local.slice(0, 5) }))
}

/** Times someone is paying for right now. They count as taken until the hold runs out. */
async function loadHeldTimes(schoolId: string, tutorId: string, now: Date) {
  const offers = await db.from('payment_offers').select('id, duration_minutes').eq('school_id', schoolId).eq('tutor_id', tutorId).eq('booking', 'payer_picks')
  if (offers.error) throw offers.error
  const lengths = new Map(((offers.data || []) as Array<{ id: string; duration_minutes: number }>).map((offer) => [offer.id, offer.duration_minutes]))
  if (lengths.size === 0) return []
  const held = await db.from('payment_orders').select('offer_id, requested_start').eq('school_id', schoolId).in('offer_id', [...lengths.keys()])
    .eq('status', 'pending').gt('held_until', now.toISOString())
  if (held.error) throw held.error
  return ((held.data || []) as Array<{ offer_id: string; requested_start: string }>)
    .map((row) => ({ startsAt: new Date(row.requested_start), durationMinutes: lengths.get(row.offer_id) as number }))
}

/** Free times for a tutor between two instants, as the payer would be offered them. */
export async function loadFreeSlots(input: { schoolId: string; tutorId: string; durationMinutes: number; from: Date; to: Date; now?: Date }) {
  // First, because it brings Kanvise's copy of the hours up to date.
  const calendly = await calendlyAvailability(input.schoolId, input.tutorId, input.from, input.to)
  const [settings, saved] = await Promise.all([loadBookingSettings(input.schoolId, input.tutorId), loadWindows(input.schoolId, input.tutorId)])
  const windows = calendly?.windows ?? saved
  const { data, error } = await db.from('live_classes').select('scheduled_at, duration_minutes')
    .eq('school_id', input.schoolId).eq('tutor_id', input.tutorId).in('status', ['scheduled', 'live'])
    .gte('scheduled_at', new Date(input.from.getTime() - 86_400_000).toISOString())
    .lte('scheduled_at', new Date(input.to.getTime() + 86_400_000).toISOString())
  if (error) throw error
  const lessons = ((data || []) as Array<{ scheduled_at: string; duration_minutes: number }>).map((row) => ({ startsAt: new Date(row.scheduled_at), durationMinutes: row.duration_minutes }))
  lessons.push(...await loadHeldTimes(input.schoolId, input.tutorId, input.now ?? new Date()))
  const slotSettings: SlotSettings = { timezone: settings.timezone, minNoticeMinutes: settings.min_notice_minutes, bufferMinutes: settings.buffer_minutes, horizonDays: settings.horizon_days }
  if (calendly) lessons.push(...calendly.busy)
  const open = freeSlots({ now: input.now ?? new Date(), from: input.from, to: input.to, durationMinutes: input.durationMinutes, windows, lessons, settings: slotSettings })
  const slots = calendly ? open.filter((slot) => calendly.allows(slot, input.durationMinutes)) : open
  return { slots, settings, hasHours: windows.length > 0 }
}
