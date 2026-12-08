import { Hono } from 'hono'
import { z } from 'zod'
import { supabase } from '../lib/supabase'
import { accountContextMiddleware, jwtVerificationMiddleware, profileResolutionMiddleware, requireMembershipRole } from '../middleware/auth'
import { UUID_PATTERN } from '../lib/product-courses'
import { DEFAULT_SETTINGS, loadBookingSettings, loadWindows } from '../payments/booking'
import { refreshHours, saveHoursToCalendly } from '../calendly/availability'
import { CalendlyError } from '../calendly/client'
import type { AccountContext, TenantUser, TenantVariables } from '../types'

/*
 * A tutor's weekly hours and booking rules (22 payments and booking, PAY-20).
 * A tutor edits their own. An owner or agency admin may edit any tutor's of the same account.
 * For a tutor on Calendly, days, hours and time zone live there: they are read from it, and
 * changes are written to it. The booking rules stay Kanvise's.
 */

export const availabilityRouter = new Hono<{ Variables: TenantVariables }>()
availabilityRouter.use('*', jwtVerificationMiddleware, profileResolutionMiddleware, accountContextMiddleware)

const db = supabase as any
const accountOf = (c: any) => c.get('account') as AccountContext
const userOf = (c: any) => c.get('user') as TenantUser
const staff = requireMembershipRole('admin', 'tutor')
const time = z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/)

function isZone(value: string) {
  try { new Intl.DateTimeFormat('en-GB', { timeZone: value }); return true } catch { return false }
}

/** Which tutor's hours: your own, or (admins only) another tutor of this account. */
async function resolveTutor(c: any, requested: string | undefined | null): Promise<string | null | 'forbidden'> {
  const me = userOf(c).id
  if (!requested || requested === me) return me
  if (accountOf(c).role !== 'admin') return 'forbidden'
  if (!UUID_PATTERN.test(requested)) return null
  const { data } = await db.from('account_memberships').select('person_id').eq('school_id', accountOf(c).id).eq('person_id', requested).in('role', ['tutor', 'admin']).eq('status', 'active').maybeSingle()
  return data ? requested : null
}

availabilityRouter.get('/', staff, async (c) => {
  try {
    const tutor = await resolveTutor(c, c.req.query('tutor_id'))
    if (tutor === 'forbidden') return c.json({ error: 'You can only change your own hours.', code: 'INSUFFICIENT_ROLE' }, 403)
    if (!tutor) return c.json({ error: 'That tutor is not on this account.', code: 'NOT_FOUND' }, 404)
    // If Calendly cannot answer just now, the last copy is shown.
    const calendly = await refreshHours(accountOf(c).id, tutor).catch((error) => {
      console.error('[availability] calendly refresh failed', { message: (error as any)?.message || 'unknown' })
      return true
    })
    const [windows, settings] = await Promise.all([loadWindows(accountOf(c).id, tutor), loadBookingSettings(accountOf(c).id, tutor)])
    return c.json({ data: { tutor_id: tutor, windows, settings, calendly } })
  } catch (error) {
    console.error('[availability] load failed', { message: (error as any)?.message || 'unknown' })
    return c.json({ error: "We couldn't load your hours. Try again.", code: 'AVAILABILITY_UNAVAILABLE' }, 503)
  }
})

const saveSchema = z.object({
  tutor_id: z.string().regex(UUID_PATTERN).optional(),
  windows: z.array(z.object({ weekday: z.number().int().min(0).max(6), start: time, end: time }).strict()).max(70),
  settings: z.object({
    timezone: z.string().min(1).max(64),
    min_notice_minutes: z.number().int().min(0).max(20160),
    buffer_minutes: z.union([z.literal(0), z.literal(15), z.literal(30), z.literal(45), z.literal(60)]),
    horizon_days: z.number().int().min(1).max(120),
    cancel_notice_hours: z.number().int().min(0).max(168),
  }).strict(),
  /** False when only the rules were edited, so a page left open never writes old hours over Calendly's. */
  hours_changed: z.boolean().optional(),
}).strict()

availabilityRouter.put('/', staff, async (c) => {
  const parsed = saveSchema.safeParse(await c.req.json().catch(() => null))
  if (!parsed.success) return c.json({ error: 'Check your hours and try again.', code: 'VALIDATION_ERROR', details: parsed.error.flatten() }, 400)
  const { windows, settings } = parsed.data
  if (!isZone(settings.timezone)) return c.json({ error: 'Choose a valid time zone.', code: 'VALIDATION_ERROR', details: { field: 'timezone' } }, 400)
  if (windows.some((window) => window.end <= window.start)) return c.json({ error: 'Each range must end after it starts.', code: 'VALIDATION_ERROR', details: { field: 'windows' } }, 400)
  for (const day of new Set(windows.map((window) => window.weekday))) {
    const sorted = windows.filter((window) => window.weekday === day).sort((a, b) => a.start.localeCompare(b.start))
    if (sorted.some((window, index) => index > 0 && window.start < sorted[index - 1].end)) return c.json({ error: 'Ranges on the same day cannot overlap.', code: 'VALIDATION_ERROR', details: { field: 'windows' } }, 400)
  }
  try {
    const tutor = await resolveTutor(c, parsed.data.tutor_id)
    if (tutor === 'forbidden') return c.json({ error: 'You can only change your own hours.', code: 'INSUFFICIENT_ROLE' }, 403)
    if (!tutor) return c.json({ error: 'That tutor is not on this account.', code: 'NOT_FOUND' }, 404)
    const schoolId = accountOf(c).id
    if (parsed.data.hours_changed !== false) await saveHoursToCalendly(schoolId, tutor, settings.timezone, windows)
    if (await refreshHours(schoolId, tutor)) {
      // Calendly's copy is already in place; only the rules are left to save.
      const { timezone: _fromCalendly, ...rules } = settings
      const kept = await db.from('booking_settings').upsert({ school_id: schoolId, tutor_id: tutor, ...rules, updated_at: new Date().toISOString() }, { onConflict: 'school_id,tutor_id' })
      if (kept.error) throw kept.error
      const [now, saved] = await Promise.all([loadWindows(schoolId, tutor), loadBookingSettings(schoolId, tutor)])
      return c.json({ data: { tutor_id: tutor, windows: now, settings: saved, calendly: true } })
    }
    const removed = await db.from('tutor_availability').delete().eq('school_id', schoolId).eq('tutor_id', tutor)
    if (removed.error) throw removed.error
    if (windows.length) {
      const inserted = await db.from('tutor_availability').insert(windows.map((window) => ({ school_id: schoolId, tutor_id: tutor, weekday: window.weekday, start_local: window.start, end_local: window.end })))
      if (inserted.error) throw inserted.error
    }
    const saved = await db.from('booking_settings').upsert({ school_id: schoolId, tutor_id: tutor, ...settings, hours_are_default: false, updated_at: new Date().toISOString() }, { onConflict: 'school_id,tutor_id' })
    if (saved.error) throw saved.error
    return c.json({ data: { tutor_id: tutor, windows, settings } })
  } catch (error) {
    console.error('[availability] save failed', { message: (error as any)?.message || 'unknown', status: error instanceof CalendlyError ? error.status : null })
    if (error instanceof CalendlyError) {
      return error.status === 403
        ? c.json({ error: "Calendly didn't let Kanvise change your hours. Connect Calendly again, then save.", code: 'CALENDLY_RECONNECT' }, 409)
        : c.json({ error: "We couldn't reach Calendly, so nothing was saved. Try again.", code: 'CALENDLY_UNAVAILABLE' }, 503)
    }
    return c.json({ error: "We couldn't save your hours. Try again.", code: 'AVAILABILITY_UNAVAILABLE' }, 503)
  }
})

export { DEFAULT_SETTINGS }
