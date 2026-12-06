/*
 * A calendar invite (RFC 5545) for one lesson. The UID is the lesson id, so a
 * later change (higher SEQUENCE) or a cancel (METHOD:CANCEL) updates the same
 * entry in the payer's calendar instead of adding another.
 */

export type IcsInput = {
  uid: string
  startsAt: Date
  durationMinutes: number
  title: string
  description: string
  url: string
  organizerName: string
  organizerEmail: string
  attendeeEmail: string
  sequence?: number
  cancel?: boolean
}

const stamp = (date: Date) => date.toISOString().replace(/[-:]/g, '').replace(/\.\d{3}/, '')

/** Escapes text values and keeps a line to 75 bytes by folding, as the spec requires. */
export const icsText = (value: string) => value.replace(/\\/g, '\\\\').replace(/\r?\n/g, '\\n').replace(/,/g, '\\,').replace(/;/g, '\;')

function fold(line: string) {
  const parts: string[] = []
  let rest = line
  while (Buffer.byteLength(rest) > 75) {
    let cut = 75
    while (Buffer.byteLength(rest.slice(0, cut)) > 75) cut -= 1
    parts.push(rest.slice(0, cut))
    rest = ` ${rest.slice(cut)}`
  }
  parts.push(rest)
  return parts.join('\r\n')
}

export function buildIcs(input: IcsInput): { filename: string; content: string; contentType: string } {
  const end = new Date(input.startsAt.getTime() + input.durationMinutes * 60_000)
  const lines = [
    'BEGIN:VCALENDAR',
    'VERSION:2.0',
    'PRODID:-//Kanvise//Lessons//EN',
    'CALSCALE:GREGORIAN',
    `METHOD:${input.cancel ? 'CANCEL' : 'REQUEST'}`,
    'BEGIN:VEVENT',
    `UID:${input.uid}@kanvise.com`,
    `DTSTAMP:${stamp(new Date())}`,
    `DTSTART:${stamp(input.startsAt)}`,
    `DTEND:${stamp(end)}`,
    `SEQUENCE:${input.sequence ?? 0}`,
    `SUMMARY:${icsText(input.title)}`,
    `DESCRIPTION:${icsText(input.description)}`,
    `URL:${input.url}`,
    `LOCATION:${icsText(input.url)}`,
    `ORGANIZER;CN=${icsText(input.organizerName)}:mailto:${input.organizerEmail}`,
    `ATTENDEE;RSVP=FALSE:mailto:${input.attendeeEmail}`,
    `STATUS:${input.cancel ? 'CANCELLED' : 'CONFIRMED'}`,
    'END:VEVENT',
    'END:VCALENDAR',
  ]
  return { filename: 'lesson.ics', content: `${lines.map(fold).join('\r\n')}\r\n`, contentType: `text/calendar; charset=utf-8; method=${input.cancel ? 'CANCEL' : 'REQUEST'}` }
}
