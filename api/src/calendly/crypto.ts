import { createHash, createCipheriv, createDecipheriv, createHmac, randomBytes, timingSafeEqual } from 'node:crypto'

/*
 * Calendly tokens and webhook keys are encrypted before they reach the database
 * (AES-256-GCM, key from CALENDLY_TOKEN_KEY, base64 of 32 bytes). The OAuth
 * `state` is an HMAC so the callback can trust which tutor started the connection.
 */

function key() {
  const value = Buffer.from(process.env.CALENDLY_TOKEN_KEY || '', 'base64')
  if (value.length !== 32) throw new Error('CALENDLY_TOKEN_KEY must be a base64-encoded 32-byte key')
  return value
}

export function calendlyConfigured() {
  return Boolean(process.env.CALENDLY_CLIENT_ID && process.env.CALENDLY_CLIENT_SECRET && Buffer.from(process.env.CALENDLY_TOKEN_KEY || '', 'base64').length === 32)
}

export function encryptSecret(plain: string) {
  const iv = randomBytes(12)
  const cipher = createCipheriv('aes-256-gcm', key(), iv)
  const encrypted = Buffer.concat([cipher.update(plain, 'utf8'), cipher.final()])
  return [iv, cipher.getAuthTag(), encrypted].map((part) => part.toString('base64url')).join('.')
}

export function decryptSecret(value: string) {
  const [ivPart, tagPart, encryptedPart] = value.split('.')
  if (!ivPart || !tagPart || !encryptedPart) throw new Error('Invalid encrypted value')
  const decipher = createDecipheriv('aes-256-gcm', key(), Buffer.from(ivPart, 'base64url'))
  decipher.setAuthTag(Buffer.from(tagPart, 'base64url'))
  return Buffer.concat([decipher.update(Buffer.from(encryptedPart, 'base64url')), decipher.final()]).toString('utf8')
}

function stateSecret() {
  const value = process.env.LESSON_LINK_SECRET || process.env.CLASS_LINK_ENCRYPTION_KEY
  if (!value || value.length < 16) throw new Error('LESSON_LINK_SECRET is required for Calendly')
  return value
}

const STATE_TTL_MS = 15 * 60_000

export function signState(schoolId: string, tutorId: string, now = Date.now()) {
  const body = `${schoolId}.${tutorId}.${now}`
  const mac = createHmac('sha256', stateSecret()).update(`calendly-state:${body}`).digest('base64url')
  return `${body}.${mac}`
}

/**
 * PKCE, which Calendly requires. The verifier is worked out again from the
 * signed state at the callback, so nothing has to be stored in between and only
 * this server (which holds the secret) can produce it.
 */
export function pkceVerifier(state: string) {
  return createHmac('sha256', stateSecret()).update(`calendly-pkce:${state}`).digest('base64url')
}

export const pkceChallenge = (verifier: string) => createHash('sha256').update(verifier).digest('base64url')

export function readState(state: string, now = Date.now()): { schoolId: string; tutorId: string } | null {
  const parts = state.split('.')
  if (parts.length !== 4) return null
  const [schoolId, tutorId, issued, mac] = parts
  const expected = createHmac('sha256', stateSecret()).update(`calendly-state:${schoolId}.${tutorId}.${issued}`).digest('base64url')
  const left = Buffer.from(mac)
  const right = Buffer.from(expected)
  if (left.length !== right.length || !timingSafeEqual(left, right)) return null
  const age = now - Number(issued)
  if (!Number.isFinite(age) || age < 0 || age > STATE_TTL_MS) return null
  return { schoolId, tutorId }
}
