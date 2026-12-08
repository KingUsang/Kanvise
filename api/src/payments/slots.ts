/*
 * Free times a payer can pick from. Pure maths: the caller loads the tutor's
 * weekly hours, settings and existing lessons. Everything is worked out in the
 * tutor's own time zone (so daylight saving is right) and returned in UTC.
 */

export type Window = { weekday: number; start: string; end: string }
export type BookedLesson = { startsAt: Date; durationMinutes: number }
export type SlotSettings = { timezone: string; minNoticeMinutes: number; bufferMinutes: number; horizonDays: number }

export const SLOT_STEP_MINUTES = 30

const partsOf = (at: Date, timeZone: string) => {
  const parts = new Intl.DateTimeFormat('en-GB', { timeZone, hourCycle: 'h23', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', second: '2-digit' }).formatToParts(at)
  const get = (type: string) => Number(parts.find((part) => part.type === type)?.value)
  return { year: get('year'), month: get('month'), day: get('day'), hour: get('hour'), minute: get('minute'), second: get('second') }
}

export { partsOf as wallClock }

/** The UTC instant at which a wall-clock time happens in `timeZone`. Skipped (spring forward) times return null. */
export function zonedToUtc(date: string, time: string, timeZone: string): Date | null {
  const [year, month, day] = date.split('-').map(Number)
  const [hour, minute] = time.split(':').map(Number)
  const wanted = Date.UTC(year, month - 1, day, hour, minute)
  let guess = wanted
  for (let attempt = 0; attempt < 3; attempt += 1) {
    const seen = partsOf(new Date(guess), timeZone)
    const shown = Date.UTC(seen.year, seen.month - 1, seen.day, seen.hour, seen.minute)
    guess += wanted - shown
  }
  const check = partsOf(new Date(guess), timeZone)
  if (check.hour !== hour || check.minute !== minute) return null
  return new Date(guess)
}

const pad = (value: number) => String(value).padStart(2, '0')
const minutesOf = (time: string) => Number(time.slice(0, 2)) * 60 + Number(time.slice(3, 5))

export function freeSlots(input: {
  now: Date
  from: Date
  to: Date
  durationMinutes: number
  windows: Window[]
  lessons: BookedLesson[]
  settings: SlotSettings
}): Date[] {
  const { now, durationMinutes, windows, lessons, settings } = input
  const earliest = Math.max(input.from.getTime(), now.getTime() + settings.minNoticeMinutes * 60_000)
  const latest = Math.min(input.to.getTime(), now.getTime() + settings.horizonDays * 86_400_000)
  const gap = settings.bufferMinutes * 60_000
  const out: Date[] = []

  // Walk the tutor's local days from a day before `earliest` to a day after `latest`.
  for (let cursor = earliest - 86_400_000; cursor <= latest + 86_400_000; cursor += 86_400_000) {
    const day = partsOf(new Date(cursor), settings.timezone)
    const date = `${day.year}-${pad(day.month)}-${pad(day.day)}`
    const weekday = new Date(Date.UTC(day.year, day.month - 1, day.day)).getUTCDay()
    for (const window of windows.filter((item) => item.weekday === weekday)) {
      const start = minutesOf(window.start)
      const end = minutesOf(window.end)
      for (let minute = start; minute + durationMinutes <= end; minute += SLOT_STEP_MINUTES) {
        const startsAt = zonedToUtc(date, `${pad(Math.floor(minute / 60))}:${pad(minute % 60)}`, settings.timezone)
        if (!startsAt) continue
        const t = startsAt.getTime()
        if (t < earliest || t > latest) continue
        const endsAt = t + durationMinutes * 60_000
        const clash = lessons.some((lesson) => {
          const lessonStart = lesson.startsAt.getTime()
          return lessonStart < endsAt + gap && lessonStart + lesson.durationMinutes * 60_000 > t - gap
        })
        if (!clash) out.push(startsAt)
      }
    }
  }
  return [...new Map(out.map((slot) => [slot.getTime(), slot])).values()].sort((a, b) => a.getTime() - b.getTime())
}
