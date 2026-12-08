import { supabase } from '../lib/supabase'
import { busyTimes, defaultSchedule, type ScheduleRule } from './client'
import { calendlyConfigured } from './crypto'
import { loadConnection, validAccessToken, type Connection } from './connection'
import { wallClock, type Window } from '../payments/slots'

/*
 * When a tutor has connected Calendly, Calendly decides when they are free
 * (22 payments and booking, Calendly). Their weekly hours are copied into
 * Kanvise, so the database checks bookings against the same hours, and
 * Calendly's busy times are taken out of what is offered.
 */

const db = supabase as any
const WEEKDAYS = ['sunday', 'monday', 'tuesday', 'wednesday', 'thursday', 'friday', 'saturday']
const HOURS_TTL_MS = 5 * 60_000
const BUSY_TTL_MS = 60_000

type Hours = { timezone: string; windows: Window[]; dates: Map<string, Array<{ from: string; to: string }>> }
type Busy = Array<{ start: Date; end: Date }>
const hoursCache = new Map<string, { at: number; hours: Hours }>()
const busyCache = new Map<string, { at: number; busy: Busy }>()

export function clearCalendlyCache() {
  hoursCache.clear()
  busyCache.clear()
}

export function toHours(timezone: string, rules: ScheduleRule[]): Hours {
  const windows: Window[] = []
  const dates = new Map<string, Array<{ from: string; to: string }>>()
  for (const rule of rules) {
    if (rule.type === 'wday') {
      const weekday = WEEKDAYS.indexOf(rule.wday ?? '')
      if (weekday >= 0) for (const interval of rule.intervals || []) windows.push({ weekday, start: interval.from, end: interval.to })
    } else if (rule.type === 'date' && rule.date) {
      dates.set(rule.date, rule.intervals || [])
    }
  }
  windows.sort((a, b) => a.weekday - b.weekday || a.start.localeCompare(b.start))
  return { timezone, windows, dates }
}

/** Writes Calendly's weekly hours over Kanvise's, only when they differ. */
async function mirrorHours(schoolId: string, tutorId: string, hours: Hours) {
  const current = await db.from('tutor_availability').select('weekday, start_local, end_local').eq('school_id', schoolId).eq('tutor_id', tutorId).order('weekday').order('start_local')
  if (current.error) throw current.error
  const key = (rows: Window[]) => JSON.stringify(rows.map((row) => [row.weekday, row.start, row.end]))
  const stored = ((current.data || []) as Array<{ weekday: number; start_local: string; end_local: string }>).map((row) => ({ weekday: row.weekday, start: row.start_local.slice(0, 5), end: row.end_local.slice(0, 5) }))
  const settings = await db.from('booking_settings').select('timezone, hours_are_default').eq('school_id', schoolId).eq('tutor_id', tutorId).maybeSingle()
  if (settings.error) throw settings.error
  if (!settings.data || settings.data.timezone !== hours.timezone || settings.data.hours_are_default) {
    const saved = await db.from('booking_settings').upsert({ school_id: schoolId, tutor_id: tutorId, timezone: hours.timezone, hours_are_default: false, updated_at: new Date().toISOString() }, { onConflict: 'school_id,tutor_id' })
    if (saved.error) throw saved.error
  }
  if (key(stored) === key(hours.windows)) return
  const removed = await db.from('tutor_availability').delete().eq('school_id', schoolId).eq('tutor_id', tutorId)
  if (removed.error) throw removed.error
  if (hours.windows.length === 0) return
  const added = await db.from('tutor_availability').insert(hours.windows.map((window) => ({ school_id: schoolId, tutor_id: tutorId, weekday: window.weekday, start_local: window.start, end_local: window.end })))
  if (added.error) throw added.error
}

async function hoursFor(connection: Connection, token: string): Promise<Hours | null> {
  const key = `${connection.school_id}:${connection.tutor_id}`
  const cached = hoursCache.get(key)
  if (cached && Date.now() - cached.at < HOURS_TTL_MS) return cached.hours
  const schedule = await defaultSchedule(token, connection.calendly_user_uri)
  if (!schedule) return null
  const hours = toHours(schedule.timezone, schedule.rules)
  await mirrorHours(connection.school_id, connection.tutor_id, hours)
  hoursCache.set(key, { at: Date.now(), hours })
  return hours
}

const pad = (value: number) => String(value).padStart(2, '0')

/** A date Calendly has changed by hand only allows what it says for that day. */
function allowedOn(hours: Hours, start: Date, durationMinutes: number) {
  const wall = wallClock(start, hours.timezone)
  const intervals = hours.dates.get(`${wall.year}-${pad(wall.month)}-${pad(wall.day)}`)
  if (!intervals) return true
  const from = wall.hour * 60 + wall.minute
  const minutes = (value: string) => Number(value.slice(0, 2)) * 60 + Number(value.slice(3, 5))
  return intervals.some((interval) => from >= minutes(interval.from) && from + durationMinutes <= minutes(interval.to))
}

/**
 * Null when this tutor does not use Calendly (or has revoked access there), and
 * Kanvise's own hours apply. A Calendly that cannot be reached is an error:
 * offering times without it could double book.
 */
export async function calendlyAvailability(schoolId: string, tutorId: string, from: Date, to: Date) {
  if (!calendlyConfigured()) return null
  const connection = await loadConnection(schoolId, tutorId)
  if (!connection) return null
  const token = await validAccessToken(connection)
  if (!token) return null
  const hours = await hoursFor(connection, token)
  if (!hours) return null
  const day = (value: Date) => value.toISOString().slice(0, 13)
  const key = `${schoolId}:${tutorId}:${day(from)}:${day(to)}`
  let entry = busyCache.get(key)
  if (!entry || Date.now() - entry.at >= BUSY_TTL_MS) {
    entry = { at: Date.now(), busy: await busyTimes(token, connection.calendly_user_uri, from, to) }
    busyCache.set(key, entry)
  }
  return {
    timezone: hours.timezone,
    windows: hours.windows,
    busy: entry.busy.map((item) => ({ startsAt: item.start, durationMinutes: Math.round((item.end.getTime() - item.start.getTime()) / 60_000) })),
    allows: (start: Date, durationMinutes: number) => allowedOn(hours, start, durationMinutes),
  }
}

/** For a time chosen earlier: is it still free on the tutor's Calendly? True when they do not use it. */
export async function freeOnCalendly(schoolId: string, tutorId: string, start: Date, durationMinutes: number) {
  const end = new Date(start.getTime() + durationMinutes * 60_000)
  const found = await calendlyAvailability(schoolId, tutorId, start, end)
  if (!found) return true
  return found.allows(start, durationMinutes) && !found.busy.some((item) => item.startsAt < end && item.startsAt.getTime() + item.durationMinutes * 60_000 > start.getTime())
}
