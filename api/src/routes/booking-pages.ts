import { randomBytes } from 'node:crypto'
import { Hono } from 'hono'
import { z } from 'zod'
import { supabase } from '../lib/supabase'
import { accountContextMiddleware, jwtVerificationMiddleware, profileResolutionMiddleware, requireMembershipRole } from '../middleware/auth'
import { UUID_PATTERN } from '../lib/product-courses'
import { ensureDefaultHours, hoursSource } from '../payments/booking'
import { pageUrl } from '../payments/tokens'
import type { AccountContext, TenantUser, TenantVariables } from '../types'

/*
 * Free booking links, the tutor side (22 payments and booking, Free booking links).
 * A tutor makes and turns off their own. An admin sees every link of the account.
 */

export const bookingPagesRouter = new Hono<{ Variables: TenantVariables }>()
bookingPagesRouter.use('*', jwtVerificationMiddleware, profileResolutionMiddleware, accountContextMiddleware)

const db = supabase as any
const staff = requireMembershipRole('admin', 'tutor')
const accountOf = (c: any) => c.get('account') as AccountContext
const userOf = (c: any) => c.get('user') as TenantUser
const COLUMNS = 'id, tutor_id, slug, title, duration_minutes, active, created_at'

type PageRow = { id: string; tutor_id: string; slug: string; title: string; duration_minutes: number; active: boolean }
const pageOut = (page: PageRow) => ({ id: page.id, tutor_id: page.tutor_id, title: page.title, duration_minutes: page.duration_minutes, active: page.active, url: pageUrl(page.slug) })

function failed(c: any, error: unknown, what: string) {
  console.error(`[booking-pages] ${what} failed`, { message: (error as any)?.message || 'unknown' })
  return c.json({ error: `We couldn't ${what}. Try again.`, code: 'BOOKING_UNAVAILABLE' }, 503)
}

bookingPagesRouter.get('/', staff, async (c) => {
  try {
    let query = db.from('booking_pages').select(COLUMNS).eq('school_id', accountOf(c).id)
    if (accountOf(c).role !== 'admin') query = query.eq('tutor_id', userOf(c).id)
    const { data, error } = await query.order('created_at', { ascending: false })
    if (error) throw error
    return c.json({ data: { pages: ((data || []) as PageRow[]).map(pageOut), hours: await hoursSource(accountOf(c).id, userOf(c).id) } })
  } catch (error) {
    return failed(c, error, 'load your booking links')
  }
})

/** "ada", or "ada-3f9k" when that is taken. */
function slugFor(name: string, suffix: boolean) {
  const base = name.normalize('NFKD').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 40)
  const safe = base.length >= 3 ? base : 'lesson'
  return suffix ? `${safe}-${randomBytes(3).toString('hex').slice(0, 4)}` : safe
}

const createSchema = z.object({ title: z.string().trim().min(1).max(80), duration_minutes: z.number().int().min(15).max(240) }).strict()

bookingPagesRouter.post('/', staff, async (c) => {
  const parsed = createSchema.safeParse(await c.req.json().catch(() => null))
  if (!parsed.success) {
    const field = String(parsed.error.issues[0]?.path[0] ?? 'body')
    return c.json({ error: field === 'duration_minutes' ? 'A lesson is 15 minutes to 4 hours long.' : 'Add a lesson name.', code: 'VALIDATION_ERROR', details: { field } }, 400)
  }
  try {
    const account = accountOf(c)
    const user = userOf(c)
    const { data: eligible, error: eligibleError } = await db.rpc('course_tutor_is_eligible', { p_school_id: account.id, p_person_id: user.id })
    if (eligibleError) throw eligibleError
    if (!eligible) return c.json({ error: 'Only people who teach can have a booking link.', code: 'NOT_A_TUTOR' }, 409)
    await ensureDefaultHours(account.id, user.id)
    const { data: profile } = await db.from('user_profiles').select('first_name').eq('id', user.id).maybeSingle()
    for (let attempt = 0; attempt < 5; attempt += 1) {
      const { data, error } = await db.from('booking_pages')
        .insert({ school_id: account.id, tutor_id: user.id, created_by: user.id, slug: slugFor(profile?.first_name ?? '', attempt > 0), title: parsed.data.title, duration_minutes: parsed.data.duration_minutes, active: true })
        .select(COLUMNS).single()
      if (!error && data) return c.json({ data: pageOut(data as PageRow) }, 201)
      if (error?.code !== '23505') throw error
    }
    throw new Error('No free link address')
  } catch (error) {
    return failed(c, error, 'make the booking link')
  }
})

bookingPagesRouter.patch('/:id', staff, async (c) => {
  const id = c.req.param('id') ?? ''
  const parsed = z.object({ active: z.boolean() }).strict().safeParse(await c.req.json().catch(() => null))
  if (!parsed.success || !UUID_PATTERN.test(id)) return c.json({ error: 'Check the request and try again.', code: 'VALIDATION_ERROR' }, 400)
  try {
    let query = db.from('booking_pages').update({ active: parsed.data.active, updated_at: new Date().toISOString() }).eq('school_id', accountOf(c).id).eq('id', id)
    if (accountOf(c).role !== 'admin') query = query.eq('tutor_id', userOf(c).id)
    const { data, error } = await query.select(COLUMNS).maybeSingle()
    if (error) throw error
    if (!data) return c.json({ error: 'Booking link not found.', code: 'NOT_FOUND' }, 404)
    return c.json({ data: pageOut(data as PageRow) })
  } catch (error) {
    return failed(c, error, 'change the booking link')
  }
})
