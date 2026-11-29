/*
 * Dates for the month calendar (05 CAL-01, CAL-04). Everything here works on
 * plain `YYYY-MM-DD` keys, so the viewer's zone never shifts a day.
 */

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
