/**
 * The visitor's own time zone, sent when someone books, pays or joins, so a student with no account gets
 * lesson times and mails in their own time. Undefined when the browser does not say.
 */
export function browserTimezone(): string | undefined {
  try { return Intl.DateTimeFormat().resolvedOptions().timeZone || undefined } catch { return undefined }
}
