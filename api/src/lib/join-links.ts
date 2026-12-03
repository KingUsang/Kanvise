import { createHash, createHmac, randomUUID } from 'node:crypto'

/*
 * Personal join links (05 LP-05, 20 DM-07).
 *
 * The database stores only sha256(token). The token itself is HMAC-SHA256(secret, link id), so the server can show
 * the same link again (Copy, WhatsApp, Email) without storing it. Get a new link makes a new row with a new id, so the
 * old token can never be rebuilt into a working link: its row is revoked.
 */

function secret() {
  const value = process.env.LESSON_LINK_SECRET || process.env.CLASS_LINK_ENCRYPTION_KEY
  if (!value || value.length < 16) throw new Error('LESSON_LINK_SECRET is required to make lesson join links')
  return value
}

export function linkToken(linkId: string): string {
  return createHmac('sha256', secret()).update(`lesson-join-link:${linkId}`).digest('base64url')
}

export function hashToken(token: string): string {
  return createHash('sha256').update(token).digest('hex')
}

export function newLinkParts() {
  const id = randomUUID()
  const token = linkToken(id)
  return { id, token, hash: hashToken(token) }
}

/** The page a student opens (SA-02). */
export function joinUrl(token: string, origin = process.env.FRONTEND_URL || ''): string {
  return `${origin.replace(/\/$/, '')}/join/lesson/${encodeURIComponent(token)}`
}

/** A token is 43 base64url characters; anything else is refused before the database is asked. */
export const TOKEN_PATTERN = /^[A-Za-z0-9_-]{43}$/

/** "Hi Casey, here's your link for Monday's lesson at 4:00 PM: {link}" (05 LP-05). */
export function lessonShareMessage(input: { firstName: string; weekday: string; time: string; link: string }): string {
  return `Hi ${input.firstName}, here's your link for ${input.weekday}'s lesson at ${input.time}: ${input.link}`
}

export function whatsAppUrl(input: { phone: string | null | undefined; firstName: string; weekday: string; time: string; link: string }): string | null {
  const digits = (input.phone || '').replace(/[^\d]/g, '')
  if (digits.length < 7 || digits.length > 15) return null
  const text = lessonShareMessage(input)
  return `https://wa.me/${digits}?text=${encodeURIComponent(text)}`
}

/** "Mon" style words for the message: the weekday and the clock time in the lesson's own zone. */
export function lessonWords(scheduledAt: string, timeZone: string): { weekday: string; time: string } {
  const date = new Date(scheduledAt)
  return {
    weekday: new Intl.DateTimeFormat('en-GB', { weekday: 'long', timeZone }).format(date),
    time: new Intl.DateTimeFormat('en-US', { hour: 'numeric', minute: '2-digit', hour12: true, timeZone }).format(date),
  }
}
