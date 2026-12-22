import type { LessonStatus as ChipStatus } from '@/components/ui/status-chip'
import type { LessonRow, LessonStatus, LessonTab, RepeatInput } from '@/lib/lessons-api'
import { viewerZone } from '@/lib/time-zone'

export { viewerZone }

/*
 * How lessons read on screen (05 LL-01, LP-01, Timezones and series): wall
 * time in the lesson's own zone, both zones when the viewer is elsewhere.
 */

const NARROW_SPACE = /[\u202f\u00a0]/g

export function isValidZone(zone: string) {
  try {
    new Intl.DateTimeFormat('en-US', { timeZone: zone })
    return true
  } catch {
    return false
  }
}

/** Wall-clock date (YYYY-MM-DD) and time (HH:mm) of an instant in a zone. */
export function wallParts(instant: Date | string, zone: string) {
  const parts = new Intl.DateTimeFormat('en-GB', {
    timeZone: zone, year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', hourCycle: 'h23',
  }).formatToParts(typeof instant === 'string' ? new Date(instant) : instant)
  const pick = (type: string) => parts.find((part) => part.type === type)?.value ?? '00'
  const hour = pick('hour') === '24' ? '00' : pick('hour')
  return { date: `${pick('year')}-${pick('month')}-${pick('day')}`, time: `${hour}:${pick('minute')}` }
}

/** `2026-12-01T10:00`, the shape the API takes for a lesson time. */
export function wallLocal(instant: Date | string, zone: string) {
  const { date, time } = wallParts(instant, zone)
  return `${date}T${time}`
}

/** Whole minutes from one wall string (`2037-03-02T23:00`) to another. Wall times are read as if they were UTC, so only the clock and the date count. */
export function wallMinutesBetween(from: string, to: string) {
  const parse = (value: string) => Date.parse(`${value.slice(0, 16)}:00Z`)
  return Math.round((parse(to) - parse(from)) / 60_000)
}

/** Real minutes from one wall time to another in a zone. On the night the clocks change this differs from the wall difference: in London, 00:00 to 03:00 on the last Sunday of March is 120 minutes. */
const WALL_PREFIX = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}/

function isValidWall(local: string) {
  if (!WALL_PREFIX.test(local)) return false
  return Number.isFinite(Date.parse(`${local.slice(0, 16)}:00Z`))
}

export function minutesBetweenWall(from: string, to: string, zone: string) {
  if (!isValidWall(from) || !isValidWall(to)) return 0
  return Math.round((instantFromWall(to, zone).getTime() - instantFromWall(from, zone).getTime()) / 60_000)
}

/** The wall time `minutes` of real time after `local` in a zone: 00:00 plus 120 minutes is 03:00 on the night London's clocks go forward. */
export function wallAfter(local: string, minutes: number, zone: string) {
  if (!isValidWall(local)) return ''
  return wallLocal(new Date(instantFromWall(local, zone).getTime() + minutes * 60_000), zone)
}

/** The clock time a wall time really gets in a zone, when the clocks skip it (01:30 on the night London goes forward becomes 02:30), or null when it exists. */
export function skippedTimeResolved(local: string, zone: string) {
  if (!isValidWall(local)) return null
  const instant = instantFromWall(local, zone)
  return wallLocal(instant, zone) === local.slice(0, 16) ? null : formatClock(instant.toISOString(), zone)
}

/** A wall string moved forward by minutes, across midnight and month ends: `addWallMinutes('2037-03-02T23:00', 120)` is `2037-03-03T01:00`. */
export function addWallMinutes(local: string, minutes: number) {
  if (!isValidWall(local)) return ''
  const moved = new Date(Date.parse(`${local.slice(0, 16)}:00Z`) + minutes * 60_000)
  return moved.toISOString().slice(0, 16)
}

/** The instant that shows `local` on the wall clock of `zone`. Zones whose clocks skip an hour land just after the gap. */
export function instantFromWall(local: string, zone: string) {
  const asUtc = Date.parse(`${local.slice(0, 16)}:00Z`)
  let guess = asUtc
  for (let pass = 0; pass < 2; pass += 1) {
    const shown = wallLocal(new Date(guess), zone)
    guess += asUtc - Date.parse(`${shown}:00Z`)
  }
  return new Date(guess)
}

/** Minutes the wall clock of `zone` is ahead of UTC at an instant. */
export function zoneOffsetMinutes(instant: Date, zone: string) {
  return Math.round((Date.parse(`${wallLocal(instant, zone)}:00Z`) - Math.floor(instant.getTime() / 60_000) * 60_000) / 60_000)
}

/** "27 Nov 2026" */
export function formatDay(instant: string, zone: string) {
  return new Intl.DateTimeFormat('en-GB', { timeZone: zone, day: 'numeric', month: 'short', year: 'numeric' }).format(new Date(instant))
}

/** "Fri 27 Nov" */
export function formatShortDay(instant: string, zone: string) {
  return new Intl.DateTimeFormat('en-GB', { timeZone: zone, weekday: 'short', day: 'numeric', month: 'short' }).format(new Date(instant)).replace(',', '')
}

/** "2:00 AM" */
export function formatClock(instant: string, zone: string) {
  return new Intl.DateTimeFormat('en-US', { timeZone: zone, hour: 'numeric', minute: '2-digit' }).format(new Date(instant)).replace(NARROW_SPACE, ' ')
}

/** "Mon 1 Dec, 10:00 AM" */
export function formatMoment(instant: string, zone: string) {
  return `${formatShortDay(instant, zone)}, ${formatClock(instant, zone)}`
}

/** "1 hour", "45 minutes", "1 hour 30 minutes" */
export function durationLabel(minutes: number) {
  const hours = Math.floor(minutes / 60)
  const rest = minutes % 60
  const parts = [hours ? `${hours} ${hours === 1 ? 'hour' : 'hours'}` : '', rest ? `${rest} ${rest === 1 ? 'minute' : 'minutes'}` : ''].filter(Boolean)
  return parts.join(' ') || '0 minutes'
}

/** "Lagos" from Africa/Lagos. */
export function zoneCity(zone: string) {
  const last = zone.split('/').pop() ?? zone
  return last.replace(/_/g, ' ')
}

/** "Lagos time" */
export function zoneLabel(zone: string) {
  return `${zoneCity(zone)} time`
}

/** "WAT" or "GMT+1": the short name the browser has for the zone at that moment. */
export function zoneAbbreviation(zone: string, at: Date = new Date()) {
  try {
    return new Intl.DateTimeFormat('en-US', { timeZone: zone, timeZoneName: 'short' }).formatToParts(at).find((part) => part.type === 'timeZoneName')?.value ?? ''
  } catch {
    return ''
  }
}

/** A lesson's start in the viewer's browser time, with no zone label: "3:00 PM". */
export function lessonClockText(instant: string, _zone?: string, viewer: string = viewerZone()) {
  return formatClock(instant, viewer)
}

/** "3:00 to 4:00 PM" in the viewer's browser time, for the lesson page facts strip. */
export function lessonTimeFact(lesson: Pick<LessonRow, 'scheduled_at' | 'ends_at'> & { timezone?: string }, viewer: string = viewerZone()) {
  return lessonRangeText(lesson.scheduled_at, lesson.ends_at, viewer)
}

/** True when a lesson ends on a later calendar day than it starts, in the given zone. */
export function crossesMidnight(startIso: string, endIso: string, zone: string) {
  return wallParts(startIso, zone).date !== wallParts(endIso, zone).date
}

/** "2:00 AM · 1 hour" under the date in the list. A lesson that crosses midnight reads "Mon 11:00 PM to Tue 1:00 AM · 2 hours". */
export function lessonTimeAndLength(lesson: Pick<LessonRow, 'scheduled_at' | 'ends_at' | 'duration_minutes'> & { timezone?: string }, zone: string = viewerZone()) {
  const when = crossesMidnight(lesson.scheduled_at, lesson.ends_at, zone)
    ? lessonRangeText(lesson.scheduled_at, lesson.ends_at, zone)
    : formatClock(lesson.scheduled_at, zone)
  return `${when} · ${durationLabel(lesson.duration_minutes)}`
}

/**
 * "10:00 to 11:00 AM" style range used by Reschedule and clash lines. When the
 * lesson ends on another day both days are named: "Mon 11:00 PM to Tue 1:00 AM".
 */
export function lessonRangeText(startIso: string, endIso: string, zone: string) {
  const start = formatClock(startIso, zone)
  const end = formatClock(endIso, zone)
  if (crossesMidnight(startIso, endIso, zone)) return `${weekdayShort(startIso, zone)} ${start} to ${weekdayShort(endIso, zone)} ${end}`
  const startPart = start.slice(-2)
  const endPart = end.slice(-2)
  return startPart === endPart ? `${start.slice(0, -3)} to ${end}` : `${start} to ${end}`
}

function weekdayShort(instant: string, zone: string) {
  return new Intl.DateTimeFormat('en-GB', { timeZone: zone, weekday: 'short' }).format(new Date(instant))
}

/** "Ends the next day" or "Ends on Wed 4 Mar" under the Ends field, empty when the lesson ends the day it starts. Wall strings in the lesson's zone. */
export function endsDayNote(startLocal: string, endLocal: string) {
  if (!isValidWall(startLocal) || !isValidWall(endLocal)) return ''
  const endMidday = Date.parse(`${endLocal.slice(0, 10)}T12:00:00Z`)
  const startMidday = Date.parse(`${startLocal.slice(0, 10)}T12:00:00Z`)
  if (!Number.isFinite(endMidday) || !Number.isFinite(startMidday)) return ''
  const days = Math.round((endMidday - startMidday) / 86_400_000)
  if (days <= 0) return ''
  if (days === 1) return 'Ends the next day'
  return `Ends on ${new Intl.DateTimeFormat('en-GB', { timeZone: 'UTC', weekday: 'short', day: 'numeric', month: 'short' }).format(new Date(endMidday)).replace(',', '')}`
}

const STATUS_WORDS: Record<LessonStatus, string> = {
  planned: 'Planned',
  live: 'Live',
  not_held: 'Not held',
  awaiting_summary: 'Awaiting summary',
  missed: 'Missed',
  complete: 'Complete',
  cancelled: 'Cancelled',
}

export function statusWord(lesson: Pick<LessonRow, 'status' | 'starting_soon'>) {
  return lesson.status === 'planned' && lesson.starting_soon ? 'Starting soon' : STATUS_WORDS[lesson.status]
}

/** The chip for a lesson (SH-15). */
export function chipStatus(lesson: Pick<LessonRow, 'status' | 'starting_soon'>): ChipStatus {
  switch (lesson.status) {
    case 'planned': return lesson.starting_soon ? 'starting-soon' : 'planned'
    case 'live': return 'live'
    case 'not_held': return 'not-held'
    case 'awaiting_summary': return 'awaiting-summary'
    case 'missed': return 'missed'
    case 'complete': return 'complete'
    case 'cancelled': return 'cancelled'
  }
}

export const LESSON_TABS: Array<{ id: LessonTab; label: string }> = [
  { id: 'all', label: 'All' },
  { id: 'upcoming', label: 'Upcoming' },
  { id: 'awaiting_summary', label: 'Awaiting summary' },
  { id: 'not_held', label: 'Not held' },
  { id: 'missed', label: 'Missed' },
  { id: 'complete', label: 'Complete' },
  { id: 'cancelled', label: 'Cancelled' },
]

/** The empty-tab line from 05 LL-01. */
export function emptyTabText(tab: LessonTab) {
  if (tab === 'awaiting_summary') return 'No summaries to write.'
  if (tab === 'not_held') return 'Every lesson went ahead.'
  return 'No lessons here.'
}

const DAY_NAMES = ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday']
export const DAY_LABELS = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun']

export function dayName(weekday: number) {
  return DAY_NAMES[weekday - 1] ?? ''
}

/** ISO weekday (1 = Monday) of a YYYY-MM-DD date. */
export function weekdayOf(date: string) {
  const day = new Date(`${date}T12:00:00Z`).getUTCDay()
  return day === 0 ? 7 : day
}

/** "Every Monday, 10 lessons" / "Every 2 weeks on Monday and Thursday, until 2 Feb 2027". Empty when it does not repeat. */
export function repeatText(repeat: RepeatInput | null | undefined) {
  if (!repeat) return ''
  const days = [...repeat.weekdays].sort((a, b) => a - b).map(dayName)
  const list = days.length <= 1 ? days.join('') : `${days.slice(0, -1).join(', ')} and ${days[days.length - 1]}`
  const lead = repeat.every_weeks === 1 ? `Every ${list}` : `Every ${repeat.every_weeks} weeks on ${list}`
  if (repeat.after) return `${lead}, ${repeat.after} ${repeat.after === 1 ? 'lesson' : 'lessons'}`
  if (repeat.until) {
    const until = new Intl.DateTimeFormat('en-GB', { timeZone: 'UTC', day: 'numeric', month: 'short', year: 'numeric' }).format(new Date(`${repeat.until}T12:00:00Z`))
    return `${lead}, until ${until}`
  }
  return lead
}

/** The next whole hour after `now` in a zone, as wall date and time. */
export function nextWholeHour(now: Date, zone: string) {
  const later = new Date(now.getTime() + 60 * 60_000)
  const { date, time } = wallParts(later, zone)
  return { date, time: `${time.slice(0, 2)}:00` }
}

/** What a student's clash reads as: "Casey has Algebra 1 from 10:00 to 11:00 AM." Other tutors' lessons come without a title. */
export function activityText(event: string, details: { from?: string | null; to?: string | null; timezone?: string | null; added?: number; removed?: number }, zone: string) {
  switch (event) {
    case 'created': return 'Lesson created'
    case 'rescheduled': return details.from ? `Rescheduled from ${formatMoment(details.from, details.timezone || zone)}` : 'Rescheduled'
    case 'cancelled': return 'Lesson cancelled'
    case 'restored': return 'Cancel undone'
    case 'students_changed': {
      const bits = [details.added ? `${details.added} added` : '', details.removed ? `${details.removed} removed` : ''].filter(Boolean)
      return bits.length ? `Students changed: ${bits.join(', ')}` : 'Students changed'
    }
    case 'tutor_changed': return 'Tutor changed'
    case 'started': return 'Lesson started'
    case 'restarted': return 'Lesson started again'
    case 'joined': return 'Joined'
    case 'left': return 'Left'
    case 'ended': return 'Lesson ended'
    case 'ended_automatically': return 'Lesson ended when everyone left'
    case 'link_replaced': return 'Join link replaced'
    case 'link_opened_elsewhere': return 'Join link opened on another device'
    case 'summary_completed': return 'Summary sent'
    case 'summary_reopened': return 'Summary reopened'
    case 'summary_closed': return 'Closed without a summary'
    case 'marked_missed': return 'Marked as missed'
    default: return 'Lesson updated'
  }
}
