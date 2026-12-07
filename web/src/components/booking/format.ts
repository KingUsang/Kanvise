/* Date helpers for the public booking screens. Everything takes the viewer's time zone. */

const format = (zone: string, options: Intl.DateTimeFormatOptions) => new Intl.DateTimeFormat('en-GB', { timeZone: zone, ...options })

/** "2037-03-04": the calendar day an instant falls on in `zone`. */
export const dayKey = (iso: string, zone: string) =>
  new Intl.DateTimeFormat('en-CA', { timeZone: zone, year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date(iso))

export const clock = (iso: string, zone: string) => format(zone, { hour: 'numeric', minute: '2-digit', hour12: true }).format(new Date(iso))

export const longMoment = (iso: string, zone: string) =>
  format(zone, { weekday: 'long', day: 'numeric', month: 'long', hour: 'numeric', minute: '2-digit', hour12: true }).format(new Date(iso))

/** Label for a day key. The key is already a calendar day, so it is formatted in UTC. */
export const keyLabel = (key: string) => format('UTC', { weekday: 'long', day: 'numeric', month: 'long' }).format(new Date(`${key}T12:00:00Z`))

export const monthLabel = (month: string) => format('UTC', { month: 'long', year: 'numeric' }).format(new Date(`${month}-15T12:00:00Z`))

export function shiftMonth(month: string, by: number) {
  const [year, index] = month.split('-').map(Number)
  return new Date(Date.UTC(year, index - 1 + by, 15)).toISOString().slice(0, 7)
}

/** The month as a Monday-first grid; `null` cells pad the first week. */
export function monthCells(month: string): Array<string | null> {
  const [year, index] = month.split('-').map(Number)
  const lead = (new Date(Date.UTC(year, index - 1, 1)).getUTCDay() + 6) % 7
  const days = new Date(Date.UTC(year, index, 0)).getUTCDate()
  return [...Array<null>(lead).fill(null), ...Array.from({ length: days }, (_, at) => `${month}-${String(at + 1).padStart(2, '0')}`)]
}

export const zoneCity = (zone: string) => (zone.split('/').pop() ?? zone).replace(/_/g, ' ')

export function allZones(current: string) {
  let zones: string[] = []
  try {
    zones = (Intl as unknown as { supportedValuesOf: (key: string) => string[] }).supportedValuesOf('timeZone')
  } catch {
    // Older browsers: only the current zone is offered.
  }
  return zones.includes(current) ? zones : [current, ...zones]
}

export const lengthLabel = (minutes: number) => {
  if (minutes < 60) return `${minutes} min`
  const hours = Math.floor(minutes / 60)
  const rest = minutes % 60
  return `${hours} ${hours === 1 ? 'hour' : 'hours'}${rest ? ` ${rest} min` : ''}`
}

/** A one-event calendar file as a data URL, for "Add to calendar". */
export function calendarFile(title: string, startsAt: string, minutes: number) {
  const stamp = (date: Date) => date.toISOString().replace(/[-:]/g, '').replace(/\.\d{3}/, '')
  const start = new Date(startsAt)
  const text = title.replace(/[\;,]/g, (found) => `\\${found}`).replace(/\n/g, ' ')
  const lines = ['BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//Kanvise//Booking//EN', 'BEGIN:VEVENT', `UID:${stamp(start)}@kanvise`, `DTSTAMP:${stamp(start)}`, `DTSTART:${stamp(start)}`, `DTEND:${stamp(new Date(start.getTime() + minutes * 60_000))}`, `SUMMARY:${text}`, 'END:VEVENT', 'END:VCALENDAR']
  return `data:text/calendar;charset=utf-8,${encodeURIComponent(lines.join('\r\n'))}`
}
