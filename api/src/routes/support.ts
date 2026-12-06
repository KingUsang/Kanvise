import { createHmac } from 'node:crypto'
import { Hono } from 'hono'
import { jwtVerificationMiddleware } from '../middleware/auth'
import type { AppVariables } from '../types'

/**
 * Identity proof for the PostHog Support widget. The widget asks PostHog to
 * show only the signed-in person's own tickets; PostHog trusts that only when
 * the id arrives with an HMAC-SHA256 signed by a secret the browser never sees.
 * The id is the Supabase auth user id (the JWT `sub`), the same id the web app
 * uses to identify the person in PostHog.
 *
 * The secret is the "Secret API key" under PostHog Support settings, Identity
 * verification. It is not a project API key or a personal API key.
 */
export const supportRouter = new Hono<{ Variables: AppVariables }>()

export function signSupportIdentity(distinctId: string, secret: string) {
  return createHmac('sha256', secret).update(distinctId).digest('hex')
}

supportRouter.get('/identity', jwtVerificationMiddleware, (c) => {
  const secret = process.env.POSTHOG_SUPPORT_IDENTITY_SECRET?.trim()
  if (!secret) return c.json({ error: 'Support chat is not set up yet.', code: 'SUPPORT_NOT_CONFIGURED' }, 503)
  const subject = (c.get('jwt_payload') as { sub?: unknown } | undefined)?.sub
  if (typeof subject !== 'string' || !subject) return c.json({ error: 'Invalid token', code: 'INVALID_TOKEN' }, 401)
  c.header('Cache-Control', 'no-store')
  return c.json({ distinct_id: subject, hash: signSupportIdentity(subject, secret) })
})
