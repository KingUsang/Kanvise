import { randomBytes } from 'node:crypto'
import { Hono } from 'hono'
import { z } from 'zod'
import { supabase } from '../lib/supabase'
import { accountContextMiddleware, jwtVerificationMiddleware, profileResolutionMiddleware, requireMembershipRole } from '../middleware/auth'
import { addStudentsRefusal, canAddStudents } from '../lib/student-intake'
import { UUID_PATTERN } from '../lib/product-courses'
import { authorizeUrl, CalendlyError, createSingleUseLink, createWebhook, currentUser, deleteWebhook, exchangeCode, listEventTypes } from '../calendly/client'
import { calendlyConfigured, decryptSecret, encryptSecret, readState, signState, pkceChallenge, pkceVerifier } from '../calendly/crypto'
import { loadConnection, validAccessToken } from '../calendly/connection'
import type { AccountContext, TenantUser, TenantVariables } from '../types'

/*
 * A tutor connects their own Calendly (22 payments and booking, PAY-21). Calendly
 * is optional: without it a payer picks from the tutor's Kanvise hours. The
 * callback is public (Calendly sends the browser there) and trusts only its
 * signed `state`, never a query value, to know which tutor connected.
 */

export const calendlyRouter = new Hono<{ Variables: TenantVariables }>()
export const calendlyCallbackRouter = new Hono()

const db = supabase as any
const accountOf = (c: any) => c.get('account') as AccountContext
const userOf = (c: any) => c.get('user') as TenantUser
const staff = requireMembershipRole('admin', 'tutor')

const apiBase = () => (process.env.API_PUBLIC_URL || '').replace(/\/$/, '')
const redirectUri = () => `${apiBase()}/calendly/callback`
const webhookUrl = () => `${apiBase()}/public/calendly/webhook`
const frontend = () => (process.env.FRONTEND_URL || '').replace(/\/$/, '')

calendlyRouter.use('*', jwtVerificationMiddleware, profileResolutionMiddleware, accountContextMiddleware)

const unavailable = (c: any, message = "Calendly isn't available right now. Try again in a moment.") => c.json({ error: message, code: 'CALENDLY_UNAVAILABLE' }, 503)

calendlyRouter.get('/status', staff, async (c) => {
  try {
    const connection = calendlyConfigured() ? await loadConnection(accountOf(c).id, userOf(c).id) : null
    return c.json({ data: {
      configured: calendlyConfigured(),
      // Whoever books on a connected Calendly becomes a student (lib/student-intake).
      can_connect: canAddStudents(accountOf(c).role),
      connected: Boolean(connection),
      email: connection?.email ?? null,
      event_type: connection?.event_type_uri ? { uri: connection.event_type_uri, name: connection.event_type_name } : null,
    } })
  } catch {
    return unavailable(c)
  }
})

calendlyRouter.post('/connect', staff, async (c) => {
  if (!canAddStudents(accountOf(c).role)) return c.json(addStudentsRefusal(accountOf(c).membershipRole, 'connect Calendly'), 403)
  if (!calendlyConfigured() || !apiBase()) return c.json({ error: 'Calendly is not set up on this Kanvise yet.', code: 'CALENDLY_NOT_CONFIGURED' }, 409)
  const state = signState(accountOf(c).id, userOf(c).id)
  return c.json({ data: { url: authorizeUrl(state, redirectUri(), pkceChallenge(pkceVerifier(state))) } })
})

calendlyRouter.get('/event-types', staff, async (c) => {
  try {
    const connection = await loadConnection(accountOf(c).id, userOf(c).id)
    if (!connection) return c.json({ error: 'Connect Calendly first.', code: 'NOT_CONNECTED' }, 409)
    const token = await validAccessToken(connection)
    if (!token) return c.json({ error: 'Your Calendly connection has expired. Connect it again.', code: 'RECONNECT' }, 409)
    return c.json({ data: await listEventTypes(token, connection.calendly_user_uri) })
  } catch (error) {
    return unavailable(c, error instanceof CalendlyError ? error.message : undefined)
  }
})

/** Choosing the event type also proves the plan allows single-use links: a test link is made once and thrown away. */
calendlyRouter.put('/event-type', staff, async (c) => {
  const parsed = z.object({ uri: z.string().url().max(300), name: z.string().trim().max(200) }).strict().safeParse(await c.req.json().catch(() => null))
  if (!parsed.success) return c.json({ error: 'Choose an event type.', code: 'VALIDATION_ERROR' }, 400)
  try {
    const connection = await loadConnection(accountOf(c).id, userOf(c).id)
    if (!connection) return c.json({ error: 'Connect Calendly first.', code: 'NOT_CONNECTED' }, 409)
    const token = await validAccessToken(connection)
    if (!token) return c.json({ error: 'Your Calendly connection has expired. Connect it again.', code: 'RECONNECT' }, 409)
    try {
      await createSingleUseLink(token, parsed.data.uri)
    } catch (error) {
      if (error instanceof CalendlyError && error.status >= 400 && error.status < 500) {
        return c.json({ error: "Your Calendly plan doesn't allow single-use booking links. Payers will pick from your Kanvise hours instead.", code: 'PLAN_NOT_SUPPORTED' }, 409)
      }
      throw error
    }
    const { error } = await db.from('calendly_connections').update({ event_type_uri: parsed.data.uri, event_type_name: parsed.data.name, updated_at: new Date().toISOString() })
      .eq('school_id', accountOf(c).id).eq('tutor_id', userOf(c).id)
    if (error) throw error
    return c.json({ data: { uri: parsed.data.uri, name: parsed.data.name } })
  } catch (error) {
    return unavailable(c, error instanceof CalendlyError ? error.message : undefined)
  }
})

calendlyRouter.delete('/', staff, async (c) => {
  try {
    const connection = await loadConnection(accountOf(c).id, userOf(c).id)
    if (connection?.webhook_uri) {
      const token = await validAccessToken(connection)
      if (token) await deleteWebhook(token, connection.webhook_uri)
    }
    const { error } = await db.from('calendly_connections').delete().eq('school_id', accountOf(c).id).eq('tutor_id', userOf(c).id)
    if (error) throw error
    return c.json({ data: { connected: false } })
  } catch {
    return unavailable(c)
  }
})

// GET /calendly/callback : Calendly sends the browser here after the tutor agrees ---------------------

calendlyCallbackRouter.get('/', async (c) => {
  const back = (result: string) => c.redirect(`${frontend()}/dashboard/settings?section=availability&calendly=${result}`)
  const state = readState(c.req.query('state') || '')
  const code = c.req.query('code')
  if (!state || !code) return back('failed')
  if (!UUID_PATTERN.test(state.schoolId) || !UUID_PATTERN.test(state.tutorId)) return back('failed')
  try {
    const tokens = await exchangeCode(code, redirectUri(), pkceVerifier(c.req.query('state') || ''))
    const me = await currentUser(tokens.accessToken)
    const signingKey = randomBytes(24).toString('base64url')
    let webhookUri: string | null = null
    // Calendly allows one subscription per address. Connecting again must drop the old one first, or the new key is never used.
    const previous = await loadConnection(state.schoolId, state.tutorId)
    if (previous?.webhook_uri) await deleteWebhook(tokens.accessToken, previous.webhook_uri)
    try {
      webhookUri = await createWebhook(tokens.accessToken, { url: webhookUrl(), userUri: me.uri, organizationUri: me.organizationUri || tokens.organizationUri || '', signingKey })
    } catch (error) {
      // Webhooks can need a paid Calendly plan. Without them the booking page still works; only a cancel made inside Calendly is missed.
      console.error('[calendly] webhook subscription failed', { status: error instanceof CalendlyError ? error.status : null })
    }
    const { error } = await db.from('calendly_connections').upsert({
      school_id: state.schoolId, tutor_id: state.tutorId, calendly_user_uri: me.uri, organization_uri: me.organizationUri || tokens.organizationUri,
      email: me.email, access_token_enc: encryptSecret(tokens.accessToken), refresh_token_enc: encryptSecret(tokens.refreshToken),
      expires_at: tokens.expiresAt.toISOString(), webhook_uri: webhookUri, webhook_signing_key_enc: webhookUri ? encryptSecret(signingKey) : null,
      event_type_uri: null, event_type_name: null, updated_at: new Date().toISOString(),
    }, { onConflict: 'school_id,tutor_id' })
    if (error) throw error
    return back('connected')
  } catch (error) {
    console.error('[calendly] callback failed', { message: error instanceof Error ? error.message : 'unknown', status: error instanceof CalendlyError ? error.status : null })
    return back('failed')
  }
})

export { decryptSecret }
