/*
 * Dates for the month calendar (05 CAL-01, CAL-04). Everything here works on
 * plain `YYYY-MM-DD` keys, so the viewer's zone never shifts a day.
 */

import { wallLocal } from '@/lib/lessons-format'

const MONTH = /^\d{4}-(0[1-9]|1[0-2])$/
const DATE = /^\d{4}-\d{2}-\d{2}$/

export const isMonthKey = (value: string | null | undefined): value is string => Boolean(value && MONTH.test(value))
export const isDateKey = (value: string | null | undefined): value is string => Boolean(value && DATE.test(value) && !Number.isNaN(new Date(`${value}T12:00:00Z`).getTime()))

const utcNoon = (date: string) => new Date(`${date}T12:00:00Z`)
const keyOf = (at: Date) => at.toISOString().slice(0, 10)

export const monthOf = (date: string) => date.slice(0, 7)

/** The month before or after (delta -1 or 1), as `YYYY-MM`. */
export function addMonths(month: string, delta: number) {
  const [year, number] = month.split('-').map(Number)
  const at = new Date(Date.UTC(year, number - 1 + delta, 1, 12))
  return keyOf(at).slice(0, 7)
}

/** Whole weeks, Monday first, covering the month. Days outside the month are included so the grid is full. */
export function monthGrid(month: string): string[][] {
  const first = utcNoon(`${month}-01`)
  const lead = (first.getUTCDay() + 6) % 7
  const start = new Date(first.getTime() - lead * 86_400_000)
  const last = utcNoon(`${addMonths(month, 1)}-01`)
  const length = Math.ceil(((last.getTime() - start.getTime()) / 86_400_000) / 7) * 7
  const weeks: string[][] = []
  for (let index = 0; index < length; index += 7) {
    weeks.push(Array.from({ length: 7 }, (_, offset) => keyOf(new Date(start.getTime() + (index + offset) * 86_400_000))))
  }
  return weeks
}

/** First and last day on the grid, for the range the API is asked for. */
export function gridRange(month: string) {
  const weeks = monthGrid(month)
  return { from: weeks[0][0], to: weeks[weeks.length - 1][6] }
}

/** "November 2026" */
export function monthTitle(month: string) {
  return new Intl.DateTimeFormat('en-GB', { month: 'long', year: 'numeric', timeZone: 'UTC' }).format(utcNoon(`${month}-01`))
}

/** "Friday 27 November" */
export function dayTitle(date: string) {
  return new Intl.DateTimeFormat('en-GB', { weekday: 'long', day: 'numeric', month: 'long', timeZone: 'UTC' }).format(utcNoon(date))
}

export const dayNumber = (date: string) => String(Number(date.slice(8, 10)))

/** Today in a zone, as a date key. */
export function todayKey(zone: string, now: Date = new Date()) {
  const parts = new Intl.DateTimeFormat('en-GB', { timeZone: zone, year: 'numeric', month: '2-digit', day: '2-digit' }).formatToParts(now)
  const pick = (type: string) => parts.find((part) => part.type === type)?.value ?? '00'
  return `${pick('year')}-${pick('month')}-${pick('day')}`
}

/* ------------------------------------------------------------------------ */
/* Views, ranges and navigation (05 CAL-01, CAL-09)                           */
/* ------------------------------------------------------------------------ */

export type CalendarViewId = 'month' | 'week' | 'day' | 'agenda'
export type Tier = 'phone' | 'tablet' | 'desktop'

export const VIEW_LABELS: Record<CalendarViewId, string> = { month: 'Month', week: 'Week', day: 'Day', agenda: 'Agenda' }

export const isViewId = (value: string | null | undefined): value is CalendarViewId => value === 'month' || value === 'week' || value === 'day' || value === 'agenda'

/** Views a screen offers: phones get Agenda and Day only, everything else Day, Week and Month. */
export function allowedViews(tier: Tier): CalendarViewId[] {
  return tier === 'phone' ? ['agenda', 'day'] : ['day', 'week', 'month']
}

/** Month on desktop, Week on tablets, Agenda on phones (CAL-01, CAL-09). */
export function defaultView(tier: Tier): CalendarViewId {
  return tier === 'phone' ? 'agenda' : tier === 'tablet' ? 'week' : 'month'
}

/** The view to open: one in the link, else the one used last, else the default; always one this screen offers. */
export function pickView(tier: Tier, fromUrl: string | null | undefined, remembered: string | null | undefined): CalendarViewId {
  const allowed = allowedViews(tier)
  for (const candidate of [fromUrl, remembered]) if (isViewId(candidate) && allowed.includes(candidate)) return candidate
  return defaultView(tier)
}

export const addDays = (date: string, days: number) => keyOf(new Date(utcNoon(date).getTime() + days * 86_400_000))

/** Monday of the week that holds the date. */
export function weekStart(date: string) {
  return addDays(date, -((utcNoon(date).getUTCDay() + 6) % 7))
}

export const weekDays = (date: string) => Array.from({ length: 7 }, (_, offset) => addDays(weekStart(date), offset))

export const AGENDA_STEP_DAYS = 14
/** The API takes at most 62 days in one request. */
export const AGENDA_MAX_DAYS = 56

/**
 * The dates to ask the API for. Day and Week start a day early, because a
 * lesson that starts the evening before and runs past midnight is found by its
 * start, and its part after midnight is drawn on this day.
 */
export function rangeFor(view: CalendarViewId, input: { month: string; selected: string; agendaDays?: number }) {
  if (view === 'month') return gridRange(input.month)
  if (view === 'week') {
    const start = weekStart(input.selected)
    return { from: addDays(start, -1), to: addDays(start, 6) }
  }
  if (view === 'day') return { from: addDays(input.selected, -1), to: input.selected }
  return { from: input.selected, to: addDays(input.selected, (input.agendaDays ?? AGENDA_STEP_DAYS) - 1) }
}

/** Step the date shown by one page of the view: a month, a week or a day. */
export function shiftAnchor(view: CalendarViewId, selected: string, delta: number) {
  if (view === 'month') {
    const month = addMonths(monthOf(selected), delta)
    return `${month}-01`
  }
  return addDays(selected, delta * (view === 'week' ? 7 : view === 'day' ? 1 : AGENDA_STEP_DAYS))
}

const shortMonth = (date: string) => new Intl.DateTimeFormat('en-GB', { month: 'short', timeZone: 'UTC' }).format(utcNoon(date))

/** "23 Nov to 29 Nov 2026", "27 November 2026", "November 2026" */
export function rangeTitle(view: CalendarViewId, selected: string, agendaDays = AGENDA_STEP_DAYS) {
  if (view === 'month') return monthTitle(monthOf(selected))
  if (view === 'day') return new Intl.DateTimeFormat('en-GB', { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'UTC' }).format(utcNoon(selected))
  const first = view === 'week' ? weekStart(selected) : selected
  const last = view === 'week' ? addDays(first, 6) : addDays(first, agendaDays - 1)
  const part = (date: string) => `${Number(date.slice(8, 10))} ${shortMonth(date)}`
  return `${part(first)} to ${part(last)} ${last.slice(0, 4)}`
}

/** "MON 23" header pieces. */
export const weekdayShort = (date: string) => new Intl.DateTimeFormat('en-GB', { weekday: 'short', timeZone: 'UTC' }).format(utcNoon(date))

/** "Today", "Tomorrow", "Mon 1 Dec" */
export function agendaDayLabel(date: string, today: string) {
  if (date === today) return 'Today'
  if (date === addDays(today, 1)) return 'Tomorrow'
  return new Intl.DateTimeFormat('en-GB', { weekday: 'short', day: 'numeric', month: 'short', timeZone: 'UTC' }).format(utcNoon(date)).replace(',', '')
}

/* ------------------------------------------------------------------------ */
/* The 24 hour grid (CAL-02, CAL-03)                                          */
/* ------------------------------------------------------------------------ */

export const HOUR_PX = 48
export const DAY_MINUTES = 1440
export const GRID_PX = HOUR_PX * 24
export const SNAP_MINUTES = 15
/** A block on the week and day grid is never shorter than a 44px tap target (R-02). Short lessons are drawn taller than they last. */
export const MIN_BLOCK_PX = 44
export const MIN_BLOCK_MINUTES = Math.ceil(((MIN_BLOCK_PX + 2) / HOUR_PX) * 60)

/** The part of the day a block is drawn on: the real segment, stretched to the tap target and kept inside the day. */
export function drawnSegment(segment: Segment): Segment {
  const length = Math.max(segment.length, MIN_BLOCK_MINUTES)
  return { ...segment, length, top: Math.min(segment.top, DAY_MINUTES - length) }
}

/** "12 AM", "7 AM", "12 PM", "11 PM" */
export const hourLabel = (hour: number) => `${hour % 12 === 0 ? 12 : hour % 12} ${hour < 12 ? 'AM' : 'PM'}`

const minutesOf = (time: string) => Number(time.slice(0, 2)) * 60 + Number(time.slice(3, 5))

export type LessonSpan = { start: string; end: string }

/** One lesson drawn on one day. `continued` is true for the part after midnight on the next day. */
export type Segment = { date: string; top: number; length: number; continued: boolean; endsNextDay: boolean }

/**
 * Where a lesson sits on the grid, in the calendar's zone. It has a segment on
 * the day it starts, and one more on each day it runs into (a lesson is at
 * most four hours, so at most one). Lessons can start and end at any time.
 */
export function segmentsOf(span: { scheduled_at: string; ends_at: string }, zone: string): Segment[] {
  const start = wallLocal(span.scheduled_at, zone)
  const total = Math.max(Math.round((Date.parse(span.ends_at) - Date.parse(span.scheduled_at)) / 60_000), 1)
  const segments: Segment[] = []
  let date = start.slice(0, 10)
  let top = minutesOf(start.slice(11, 16))
  let left = total
  while (left > 0 && segments.length < 3) {
    const length = Math.min(left, DAY_MINUTES - top)
    left -= length
    segments.push({ date, top, length, continued: segments.length > 0, endsNextDay: left > 0 })
    date = addDays(date, 1)
    top = 0
  }
  return segments
}

export type Placed<T> = { item: T; segment: Segment; lane: number; lanes: number }

/** Lessons that overlap in time sit side by side: each gets a lane and the number of lanes in its group. */
export function layoutLanes<T>(entries: Array<{ item: T; segment: Segment }>): Array<Placed<T>> {
  const sorted = [...entries].sort((a, b) => a.segment.top - b.segment.top || b.segment.length - a.segment.length)
  const out: Array<Placed<T>> = []
  let group: Array<Placed<T>> = []
  let groupEnd = -1
  let laneEnds: number[] = []
  const flush = () => {
    for (const placed of group) placed.lanes = laneEnds.length
    group = []
    laneEnds = []
  }
  for (const entry of sorted) {
    if (entry.segment.top >= groupEnd) {
      flush()
      groupEnd = -1
    }
    let lane = laneEnds.findIndex((end) => end <= entry.segment.top)
    if (lane === -1) lane = laneEnds.length
    laneEnds[lane] = entry.segment.top + entry.segment.length
    groupEnd = Math.max(groupEnd, entry.segment.top + entry.segment.length)
    const placed = { ...entry, lane, lanes: 1 }
    group.push(placed)
    out.push(placed)
  }
  flush()
  return out
}

export const snapMinutes = (minutes: number) => Math.min(DAY_MINUTES - SNAP_MINUTES, Math.max(0, Math.round(minutes / SNAP_MINUTES) * SNAP_MINUTES))

/** Minutes into the day for a pointer height inside a day column, less where the block was grabbed. */
export const minutesAtOffset = (offsetPx: number, grabMinutes = 0) => snapMinutes((offsetPx / HOUR_PX) * 60 - grabMinutes)

/** Where the grid opens: 7 AM, or the earliest lesson when it is earlier (CAL-02), as pixels from the top. */
export function initialScroll(earliestMinutes: number | null) {
  const minutes = earliestMinutes === null ? 7 * 60 : Math.min(7 * 60, earliestMinutes)
  return Math.max(0, Math.floor((minutes / 60) * HOUR_PX) - 8)
}

/* ------------------------------------------------------------------------ */
/* Moving a lesson (CAL-07)                                                   */
/* ------------------------------------------------------------------------ */

export type MoveTarget = { date: string; minutes: number }

/** One key press while a lesson is being moved. Time views: 15 minutes up and down, a day left and right. Month: a day left and right, a week up and down. */
export function stepMove(view: CalendarViewId, target: MoveTarget, key: string): MoveTarget | null {
  const timed = view === 'week' || view === 'day'
  switch (key) {
    case 'ArrowLeft': return { ...target, date: addDays(target.date, -1) }
    case 'ArrowRight': return { ...target, date: addDays(target.date, 1) }
    case 'ArrowUp': return timed ? { ...target, minutes: Math.max(0, target.minutes - SNAP_MINUTES) } : { ...target, date: addDays(target.date, -7) }
    case 'ArrowDown': return timed ? { ...target, minutes: Math.min(DAY_MINUTES - SNAP_MINUTES, target.minutes + SNAP_MINUTES) } : { ...target, date: addDays(target.date, 7) }
    default: return null
  }
}

/** The target as a wall string in the calendar's zone. */
export const targetWall = (target: MoveTarget) => `${target.date}T${String(Math.floor(target.minutes / 60)).padStart(2, '0')}:${String(target.minutes % 60).padStart(2, '0')}`

/** "Monday 9 March, 11:00 AM", said out loud after each key press. */
export function targetAnnouncement(target: MoveTarget, withTime: boolean) {
  const day = dayTitle(target.date)
  if (!withTime) return day
  const hour = Math.floor(target.minutes / 60)
  const minute = String(target.minutes % 60).padStart(2, '0')
  return `${day}, ${hour % 12 === 0 ? 12 : hour % 12}:${minute} ${hour < 12 ? 'AM' : 'PM'}`
}

/** Lesson status words that can be moved (CAL-07): Planned, Starting soon, Not held. */
export function canMoveLesson(lesson: { status: string; tutor: { id: string } | null }, viewer: { id: string; isAdmin: boolean }) {
  if (lesson.status !== 'planned' && lesson.status !== 'not_held') return false
  return viewer.isAdmin || lesson.tutor?.id === viewer.id
}

/* ------------------------------------------------------------------------ */
/* Filters (CAL-06)                                                           */
/* ------------------------------------------------------------------------ */

export type StatusKey = 'planned' | 'starting_soon' | 'live' | 'not_held' | 'awaiting_summary' | 'missed' | 'complete' | 'cancelled'

export const STATUS_OPTIONS: Array<{ key: StatusKey; label: string }> = [
  { key: 'planned', label: 'Planned' },
  { key: 'starting_soon', label: 'Starting soon' },
  { key: 'live', label: 'Live' },
  { key: 'not_held', label: 'Not held' },
  { key: 'awaiting_summary', label: 'Awaiting summary' },
  { key: 'missed', label: 'Missed' },
  { key: 'complete', label: 'Complete' },
  { key: 'cancelled', label: 'Cancelled' },
]

/** Every status except Cancelled is shown unless the person chooses (CAL-06). */
export const DEFAULT_STATUSES: StatusKey[] = STATUS_OPTIONS.filter((option) => option.key !== 'cancelled').map((option) => option.key)

export type CalendarFilters = { course_id: string; student_id: string; tutor_id: string; statuses: StatusKey[] | null }

export const emptyCalendarFilters: CalendarFilters = { course_id: '', student_id: '', tutor_id: '', statuses: null }

const isStatusKey = (value: string): value is StatusKey => STATUS_OPTIONS.some((option) => option.key === value)

export function readCalendarFilters(params: URLSearchParams): CalendarFilters {
  const raw = params.get('status')
  const statuses = raw ? raw.split(',').filter(isStatusKey) : []
  return { course_id: params.get('course') ?? '', student_id: params.get('student') ?? '', tutor_id: params.get('tutor') ?? '', statuses: statuses.length ? statuses : null }
}

export function filterParams(filters: CalendarFilters): Record<string, string | null> {
  return {
    course: filters.course_id || null,
    student: filters.student_id || null,
    tutor: filters.tutor_id || null,
    status: filters.statuses && filters.statuses.length ? filters.statuses.join(',') : null,
  }
}

export function statusKeyOf(lesson: { status: string; starting_soon: boolean }): StatusKey {
  return lesson.status === 'planned' && lesson.starting_soon ? 'starting_soon' : (lesson.status as StatusKey)
}

export const shownStatuses = (filters: CalendarFilters) => filters.statuses ?? DEFAULT_STATUSES

export const showsLesson = (lesson: { status: string; starting_soon: boolean }, filters: CalendarFilters) => shownStatuses(filters).includes(statusKeyOf(lesson))

/** How many filters are on. Status counts when it differs from the default. */
export function activeFilterCount(filters: CalendarFilters) {
  const status = filters.statuses && (filters.statuses.length !== DEFAULT_STATUSES.length || filters.statuses.some((key) => !DEFAULT_STATUSES.includes(key)))
  return [filters.course_id, filters.student_id, filters.tutor_id].filter(Boolean).length + (status ? 1 : 0)
}

/* ------------------------------------------------------------------------ */
/* The view the person used last (CAL-01)                                     */
/* ------------------------------------------------------------------------ */

const viewKey = (userId: string) => `kanvise:calendar-view:${userId}`

export function readRememberedView(userId: string): string | null {
  try {
    return window.localStorage.getItem(viewKey(userId))
  } catch {
    return null
  }
}

export function rememberView(userId: string, view: CalendarViewId) {
  try {
    window.localStorage.setItem(viewKey(userId), view)
  } catch {
    // Private mode or a full disk: the calendar still works, it just opens on the default next time.
  }
}
