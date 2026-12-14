import { randomBytes, randomUUID } from 'node:crypto'
import { Hono } from 'hono'
import { z } from 'zod'
import { supabase } from '../lib/supabase'
import { accountContextMiddleware, jwtVerificationMiddleware, profileResolutionMiddleware, requireMembershipRole } from '../middleware/auth'
import { UUID_PATTERN } from '../lib/product-courses'
import { ensureDefaultHours, hoursSource } from '../payments/booking'
import { hashPaymentToken, offerToken, pageUrl } from '../payments/tokens'
import { formatMinor, MAX_PRICE_MINOR, PRICE_CURRENCIES, toMinor } from '../payments/money'
import { addStudentsRefusal, canAddStudents } from '../lib/student-intake'
import type { AccountContext, TenantUser, TenantVariables } from '../types'

/*
 * Booking links, the tutor side (22 payments and booking, Booking links).
 * Whoever books through one becomes a student, so only the roles in
 * ROLES_THAT_ADD_STUDENTS make one (admins today); an admin can make one for any
 * tutor in the account. A tutor sees and turns off the links made for them.
 * Only owners and admins put a price on one, as with payment links.
 */

export const bookingPagesRouter = new Hono<{ Variables: TenantVariables }>()
bookingPagesRouter.use('*', jwtVerificationMiddleware, profileResolutionMiddleware, accountContextMiddleware)

const db = supabase as any
const staff = requireMembershipRole('admin', 'tutor')
const accountOf = (c: any) => c.get('account') as AccountContext
const userOf = (c: any) => c.get('user') as TenantUser
const COLUMNS = 'id, tutor_id, slug, title, duration_minutes, active, created_at, offer_id'

type PageRow = { id: string; tutor_id: string; slug: string; title: string; duration_minutes: number; active: boolean; offer_id?: string | null }
const pageOut = (page: PageRow, price: string | null = null, tutorName: string | null = null) => ({ id: page.id, tutor_id: page.tutor_id, tutor_name: tutorName, title: page.title, duration_minutes: page.duration_minutes, active: page.active, url: pageUrl(page.slug), price })

/** "₦5,000" for each priced page, by offer id. */
async function prices(schoolId: string, pages: PageRow[]) {
  const ids = pages.map((page) => page.offer_id).filter(Boolean)
  if (ids.length === 0) return new Map<string, string>()
  const { data, error } = await db.from('payment_offers').select('id, price_minor, price_currency').eq('school_id', schoolId).in('id', ids)
  if (error) throw error
  return new Map<string, string>(((data || []) as Array<{ id: string; price_minor: number; price_currency: any }>).map((offer) => [offer.id, formatMinor(offer.price_minor, offer.price_currency)]))
}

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
    const rows = (data || []) as PageRow[]
    const priced = await prices(accountOf(c).id, rows)
    const names = new Map<string, string>()
    const others = [...new Set(rows.map((page) => page.tutor_id).filter((id) => id !== userOf(c).id))]
    if (others.length > 0) {
      const profiles = await db.from('user_profiles').select('id, first_name, last_name').in('id', others)
      if (profiles.error) throw profiles.error
      for (const row of profiles.data || []) names.set(row.id, [row.first_name, row.last_name].filter(Boolean).join(' '))
    }
    return c.json({ data: {
      pages: rows.map((page) => pageOut(page, priced.get(page.offer_id ?? '') ?? null, names.get(page.tutor_id) ?? null)),
      hours: await hoursSource(accountOf(c).id, userOf(c).id),
      can_create: canAddStudents(accountOf(c).role),
    } })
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

const createSchema = z.object({
  title: z.string().trim().min(1).max(80),
  duration_minutes: z.number().int().min(15).max(240),
  price: z.number().positive().optional(),
  currency: z.enum(PRICE_CURRENCIES).optional(),
  tutor_id: z.string().regex(UUID_PATTERN).optional(),
}).strict()

bookingPagesRouter.post('/', staff, async (c) => {
  const parsed = createSchema.safeParse(await c.req.json().catch(() => null))
  if (!parsed.success) {
    const field = String(parsed.error.issues[0]?.path[0] ?? 'body')
    const message = field === 'duration_minutes' ? 'A lesson is 15 minutes to 4 hours long.' : field === 'price' || field === 'currency' ? 'Enter a price greater than zero.' : 'Add a lesson name.'
    return c.json({ error: message, code: 'VALIDATION_ERROR', details: { field } }, 400)
  }
  const { price, currency = 'NGN' } = parsed.data
  const priceMinor = price === undefined ? null : toMinor(price)
  if (price !== undefined && (priceMinor === null || priceMinor > MAX_PRICE_MINOR)) return c.json({ error: 'Enter a price greater than zero.', code: 'VALIDATION_ERROR', details: { field: 'price' } }, 400)
  if (!canAddStudents(accountOf(c).role)) return c.json(addStudentsRefusal(accountOf(c).membershipRole, 'make a booking link'), 403)
  if (priceMinor !== null && accountOf(c).role !== 'admin') return c.json({ error: 'Ask an admin to make a paid link.', code: 'FORBIDDEN' }, 403)
  try {
    const account = accountOf(c)
    const user = userOf(c)
    const tutorId = parsed.data.tutor_id ?? user.id
    if (tutorId !== user.id && account.role !== 'admin') return c.json({ error: 'Ask an admin to make a link for another tutor.', code: 'FORBIDDEN' }, 403)
    // Checked within this account, so a person from another account is refused too.
    const { data: eligible, error: eligibleError } = await db.rpc('course_tutor_is_eligible', { p_school_id: account.id, p_person_id: tutorId })
    if (eligibleError) throw eligibleError
    if (!eligible) return c.json({ error: 'Only people who teach can have a booking link.', code: 'NOT_A_TUTOR' }, 409)
    // No payout account, no price: the money would have nowhere to go.
    if (priceMinor !== null) {
      const { data: subaccount, error: subError } = await db.from('paystack_subaccounts').select('subaccount_code').eq('school_id', account.id).maybeSingle()
      if (subError) throw subError
      if (!subaccount) return c.json({ error: 'Add your bank account on the Payments page first.', code: 'PAYOUT_REQUIRED' }, 409)
    }
    await ensureDefaultHours(account.id, tutorId)
    const { data: profile } = await db.from('user_profiles').select('first_name').eq('id', tutorId).maybeSingle()
    const offerId = priceMinor === null ? null : randomUUID()
    if (offerId) {
      const { error } = await db.from('payment_offers').insert({
        id: offerId, school_id: account.id, created_by: user.id, tutor_id: tutorId, target: 'lesson', title: parsed.data.title,
        price_minor: priceMinor, price_currency: currency, booking: 'payer_picks', booking_source: 'kanvise',
        duration_minutes: parsed.data.duration_minutes, token_hash: hashPaymentToken(offerToken(offerId)), status: 'active',
      })
      if (error) throw error
    }
    for (let attempt = 0; attempt < 5; attempt += 1) {
      const { data, error } = await db.from('booking_pages')
        .insert({ school_id: account.id, tutor_id: tutorId, created_by: user.id, slug: slugFor(profile?.first_name ?? '', attempt > 0), title: parsed.data.title, duration_minutes: parsed.data.duration_minutes, active: true, offer_id: offerId })
        .select(COLUMNS).single()
      if (!error && data) return c.json({ data: pageOut(data as PageRow, priceMinor === null ? null : formatMinor(priceMinor, currency)) }, 201)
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
    const page = data as PageRow
    if (page.offer_id) {
      // The payment link behind a priced page stops and starts with it.
      const now = new Date().toISOString()
      const { error: offerError } = await db.from('payment_offers')
        .update({ status: parsed.data.active ? 'active' : 'closed', closed_at: parsed.data.active ? null : now, updated_at: now })
        .eq('school_id', accountOf(c).id).eq('id', page.offer_id).neq('status', 'revoked')
      if (offerError) throw offerError
    }
    return c.json({ data: pageOut(page, (await prices(accountOf(c).id, [page])).get(page.offer_id ?? '') ?? null) })
  } catch (error) {
    return failed(c, error, 'change the booking link')
  }
})
