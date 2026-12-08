import { supabase } from '../lib/supabase'
import { busyTimes, CalendlyError, defaultSchedule, updateSchedule, type ScheduleRule } from './client'
import { calendlyConfigured } from './crypto'
import { loadConnection, validAccessToken, type Connection } from './connection'
import { wallClock, type Window } from '../payments/slots'

/*
 * When a tutor has connected Calendly, Calendly decides when they are free
 * (22 payments and booking, Calendly). Saving hours in Kanvise writes them there,
 * and their weekly hours are copied back into
 * Kanvise, so the database checks bookings against the same hours, and
 * Calendly's busy times are taken out of what is offered.
 */

const db = supabase as any
const WEEKDAYS = ['sunday', 'monday', 'tuesday', 'wednesday', 'thursday', 'friday', 'saturday']
const HOURS_TTL_MS = 5 * 60_000
const BUSY_TTL_MS = 60_000
/** How long an earlier answer is still shown while Calendly says "slow down" or is unreachable. */
const STALE_MS = 15 * 60_000
const RETRY_AFTER_FAILURE_MS = 10_000

type Hours = { timezone: string; windows: Window[]; dates: Map<string, Array<{ from: string; to: string }>> }
type Busy = Array<{ start: Date; end: Date }>
type Entry<T> = { good?: { at: number; value: T }; failed?: { at: number; error: unknown }; pending?: Promise<T> }
const hoursCache = new Map<string, Entry<Hours | null>>()
const busyCache = new Map<string, Entry<Busy>>()

const passing = (error: unknown) => error instanceof CalendlyError && (error.status === 0 || error.status === 429 || error.status >= 500)

/*
 * Calendly allows few requests a minute, and a shared link can bring many
 * visitors at once. So everyone asking for the same thing waits on one request,
 * a failure is not asked again straight away, and a passing failure falls back
 * to a recent answer.
 */
function remembered<T>(cache: Map<string, Entry<T>>, key: string, ttlMs: number, load: () => Promise<T>): Promise<T> {
  const now = Date.now()
  let entry = cache.get(key)
  if (!entry) {
    // Keys carry the hour asked about, so old ones are cleared out as new ones arrive.
    for (const [old, item] of cache) if (!item.pending && now - (item.good?.at ?? item.failed?.at ?? 0) > STALE_MS) cache.delete(old)
    cache.set(key, entry = {})
  }
  const found = entry
  if (found.good && now - found.good.at < ttlMs) return Promise.resolve(found.good.value)
  if (found.pending) return found.pending
  const earlier = (error: unknown) => {
    if (passing(error) && found.good && Date.now() - found.good.at < STALE_MS) return found.good.value
    throw error
  }
  if (found.failed && now - found.failed.at < RETRY_AFTER_FAILURE_MS) return new Promise<T>((resolve) => resolve(earlier(found.failed!.error)))
  found.pending = load()
    .then((value) => {
      found.good = { at: Date.now(), value }
      found.failed = undefined
      return value
    }, (error: unknown) => {
      found.failed = { at: Date.now(), error }
      return earlier(error)
    })
    .finally(() => { found.pending = undefined })
  return found.pending
}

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

function hoursFor(connection: Connection, token: string): Promise<Hours | null> {
  return remembered(hoursCache, `${connection.school_id}:${connection.tutor_id}`, HOURS_TTL_MS, async () => {
    const schedule = await defaultSchedule(token, connection.calendly_user_uri)
    if (!schedule) return null
    const hours = toHours(schedule.timezone, schedule.rules)
    await mirrorHours(connection.school_id, connection.tutor_id, hours)
    return hours
  })
}

const pad = (value: number) => String(value).padStart(2, '0')
const dateIn = (zone: string, at: Date) => { const wall = wallClock(at, zone); return `${wall.year}-${pad(wall.month)}-${pad(wall.day)}` }

async function connected(schoolId: string, tutorId: string) {
  if (!calendlyConfigured()) return null
  const connection = await loadConnection(schoolId, tutorId)
  if (!connection) return null
  const token = await validAccessToken(connection)
  return token ? { connection, token } : null
}

/** Copies the tutor's Calendly hours as they are now into Kanvise. False when they do not use Calendly. */
export async function refreshHours(schoolId: string, tutorId: string) {
  const found = await connected(schoolId, tutorId)
  if (!found) return false
  const kept = hoursCache.get(`${schoolId}:${tutorId}`)?.good
  if (kept) kept.at = Math.min(kept.at, Date.now() - HOURS_TTL_MS)
  return Boolean(await hoursFor(found.connection, found.token))
}

const sorted = (windows: Window[]) => [...windows].sort((a, b) => a.weekday - b.weekday || a.start.localeCompare(b.start))

/** Writes hours saved in Kanvise to Calendly. Dates the tutor changed by hand there are kept. */
export async function saveHoursToCalendly(schoolId: string, tutorId: string, timezone: string, windows: Window[]) {
  const found = await connected(schoolId, tutorId)
  if (!found) return
  const schedule = await defaultSchedule(found.token, found.connection.calendly_user_uri)
  if (!schedule) return
  const today = dateIn(timezone, new Date())
  await updateSchedule(found.token, schedule.uri, {
    timezone,
    rules: [
      ...WEEKDAYS.map((wday, weekday) => ({ type: 'wday', wday, intervals: sorted(windows).filter((window) => window.weekday === weekday).map((window) => ({ from: window.start, to: window.end })) })),
      ...schedule.rules.filter((rule) => rule.type === 'date' && rule.date && rule.date >= today),
    ],
  })
  hoursCache.delete(`${schoolId}:${tutorId}`)
}

/** A date Calendly has changed by hand only allows what it says for that day. */
function allowedOn(hours: Hours, start: Date, durationMinutes: number) {
  const intervals = hours.dates.get(dateIn(hours.timezone, start))
  if (!intervals) return true
  const wall = wallClock(start, hours.timezone)
  const from = wall.hour * 60 + wall.minute
  const minutes = (value: string) => Number(value.slice(0, 2)) * 60 + Number(value.slice(3, 5))
  return intervals.some((interval) => from >= minutes(interval.from) && from + durationMinutes <= minutes(interval.to))
}

/**
 * Null when this tutor does not use Calendly (or has revoked access there), and
 * Kanvise's own hours apply. A Calendly that cannot be reached, with no recent
 * answer to fall back on, is an error: offering times without it could double book.
 */
export async function calendlyAvailability(schoolId: string, tutorId: string, from: Date, to: Date) {
  const found = await connected(schoolId, tutorId)
  if (!found) return null
  const { connection, token } = found
  const hours = await hoursFor(connection, token)
  if (!hours) return null
  const day = (value: Date) => value.toISOString().slice(0, 13)
  const key = `${schoolId}:${tutorId}:${day(from)}:${day(to)}`
  const busy = await remembered(busyCache, key, BUSY_TTL_MS, () => busyTimes(token, connection.calendly_user_uri, from, to))
  return {
    timezone: hours.timezone,
    windows: hours.windows,
    busy: busy.map((item) => ({ startsAt: item.start, durationMinutes: Math.round((item.end.getTime() - item.start.getTime()) / 60_000) })),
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
