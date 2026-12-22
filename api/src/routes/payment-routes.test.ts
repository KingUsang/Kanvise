import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { createMemoryDb } from '../test/memory-db'

const A = 'account-1'
const OTHER = 'account-2'
const ADMIN = '00000000-0000-4000-8000-000000000001'
const TUTOR = '00000000-0000-4000-8000-000000000002'
const COURSE = '10000000-0000-4000-8000-000000000001'
const LESSON = '20000000-0000-4000-8000-000000000001'
const OFFER = '30000000-0000-4000-8000-000000000001'

const mocks = vi.hoisted(() => ({
  db: null as any,
  user: { id: '', first_name: 'Ada', last_name: 'Admin' } as any,
  account: { id: 'account-1', membershipId: 'm-1', role: 'admin', membershipRole: 'admin', canTeach: false } as any,
}))

vi.mock('../lib/supabase', () => ({
  supabase: { from: (table: string) => mocks.db.from(table), rpc: (name: string, args: unknown) => mocks.db.rpc(name, args) },
}))
vi.mock('../middleware/auth', () => ({
  jwtVerificationMiddleware: async (_c: any, next: () => Promise<void>) => { await next() },
  profileResolutionMiddleware: async (c: any, next: () => Promise<void>) => { c.set('user', mocks.user); await next() },
  accountContextMiddleware: async (c: any, next: () => Promise<void>) => { c.set('account', mocks.account); await next() },
  requireMembershipRole: (...roles: string[]) => async (c: any, next: () => Promise<void>) => {
    if (!roles.includes(c.get('account')?.role)) return c.json({ error: 'Insufficient role', code: 'INSUFFICIENT_ROLE' }, 403)
    await next()
  },
}))
vi.mock('../emails/send-payment-link', () => ({ sendPaymentLinkEmail: vi.fn(async () => ({ id: 'e1', provider: 'resend' })), sendPaymentReceiptEmail: vi.fn() }))
vi.mock('../payments/fx', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../payments/fx')>()),
  getRateToNaira: vi.fn(async (currency: string) => ({ rate: currency === 'NGN' ? 1 : 2000, fetchedAt: null })),
}))
vi.mock('../payments/confirm-order', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../payments/confirm-order')>()),
  confirmPaymentOrder: vi.fn(async () => ({ outcome: 'pending' })),
}))

import { paymentLinksRouter } from './payment-links'
import { publicPaymentsRouter } from './public-payments'
import { hashPaymentToken, offerToken } from '../payments/tokens'

const future = () => new Date(Date.now() + 3 * 86_400_000).toISOString()

function seed(over: Record<string, any[]> = {}) {
  return createMemoryDb({
    schools: [{ id: A, name: 'Ada Tutoring' }, { id: OTHER, name: 'Other School' }],
    user_profiles: [{ id: ADMIN, first_name: 'Ada', last_name: 'Admin' }, { id: TUTOR, first_name: 'Tess', last_name: 'Tutor' }],
    paystack_subaccounts: [{ school_id: A, subaccount_code: 'ACCT_1', percentage_charge: 0 }],
    courses: [{ id: COURSE, school_id: A, kind: 'course', name: 'Algebra', status: 'active', is_sample: false, seat_limit: 1 }],
    live_classes: [{ id: LESSON, school_id: A, course_id: COURSE, tutor_id: TUTOR, title: 'Trial', status: 'scheduled', scheduled_at: future(), timezone: 'Africa/Lagos' }],
    tutor_course_assignments: [],
    enrolments: [],
    payment_offers: [],
    payment_orders: [],
    ...over,
  })
}

const post = (router: any, path: string, body: unknown, headers: Record<string, string> = {}) =>
  router.request(path, { method: 'POST', headers: { 'Content-Type': 'application/json', ...headers }, body: JSON.stringify(body) })

beforeEach(() => {
  process.env.LESSON_LINK_SECRET = 'test-secret-for-payment-links-0123456789'
  process.env.FRONTEND_URL = 'https://app.kanvise.test'
  process.env.PAYSTACK_SECRET_KEY = 'sk_test_x'
  mocks.user = { id: ADMIN, first_name: 'Ada', last_name: 'Admin' }
  mocks.account = { id: A, membershipId: 'm-1', role: 'admin', membershipRole: 'admin', canTeach: false }
  mocks.db = seed()
})

afterEach(() => { vi.restoreAllMocks() })

describe('payment links (tutor side)', () => {
  const body = { target: 'lesson', lesson_id: LESSON, price: '20', currency: 'GBP', client_email: 'parent@example.com' }

  it('creates a link for a lesson, with the price in the tutor currency', async () => {
    const response = await post(paymentLinksRouter, '/', body)
    expect(response.status).toBe(201)
    const { data } = await response.json()
    expect(data.price).toMatchObject({ minor: 2000, currency: 'GBP' })
    expect(data.url).toMatch(/^https:\/\/app\.kanvise\.test\/pay\/[A-Za-z0-9_-]{43}$/)
    expect(data.status).toBe('active')
  })

  it('makes a link whose payer picks the time, giving a tutor with no hours the default ones', async () => {
    const pick = { target: 'lesson', title: 'Algebra trial', price: '20', currency: 'GBP', tutor_id: TUTOR, booking_source: 'kanvise', duration_minutes: 60 }
    mocks.db = seed({ tutor_availability: [] })
    mocks.db.rpcHandlers.course_tutor_is_eligible = () => ({ data: true })
    const made = await post(paymentLinksRouter, '/', pick)
    expect(made.status).toBe(201)
    expect((await made.json()).data.booking).toBe('payer_picks')
    expect(mocks.db.rows('tutor_availability')).toHaveLength(6)
    expect(mocks.db.rows('booking_settings')[0]).toMatchObject({ tutor_id: TUTOR, hours_are_default: true })
  })

  it('refuses until the account has a payout bank account', async () => {
    mocks.db = seed({ paystack_subaccounts: [] })
    const response = await post(paymentLinksRouter, '/', body)
    expect(response.status).toBe(409)
    expect((await response.json()).code).toBe('PAYOUT_REQUIRED')
  })

  it('never lets an agency tutor create a link', async () => {
    mocks.account = { ...mocks.account, role: 'tutor', membershipRole: 'tutor' }
    expect((await post(paymentLinksRouter, '/', body)).status).toBe(403)
    expect((await paymentLinksRouter.request('/')).status).toBe(403)
  })

  it("will not link another account's lesson or course", async () => {
    mocks.db = seed({ live_classes: [{ id: LESSON, school_id: OTHER, course_id: COURSE, tutor_id: TUTOR, title: 'Theirs', status: 'scheduled', scheduled_at: future(), timezone: 'UTC' }] })
    expect((await post(paymentLinksRouter, '/', body)).status).toBe(404)
    expect((await post(paymentLinksRouter, '/', { target: 'course', course_id: COURSE, price: '10', currency: 'NGN' })).status).toBe(201)
    mocks.db = seed({ paystack_subaccounts: [{ school_id: A, subaccount_code: 'ACCT_1', percentage_charge: 0 }, { school_id: OTHER, subaccount_code: 'ACCT_2', percentage_charge: 0 }] })
    mocks.account = { ...mocks.account, id: OTHER }
    expect((await post(paymentLinksRouter, '/', { target: 'course', course_id: COURSE, price: '10', currency: 'NGN' })).status).toBe(404)
  })

  it('rejects a lesson that has already started, and bad prices or currencies', async () => {
    mocks.db = seed({ live_classes: [{ id: LESSON, school_id: A, course_id: COURSE, tutor_id: TUTOR, title: 'Past', status: 'scheduled', scheduled_at: new Date(Date.now() - 3600_000).toISOString(), timezone: 'UTC' }] })
    expect((await post(paymentLinksRouter, '/', body)).status).toBe(409)
    mocks.db = seed()
    expect((await post(paymentLinksRouter, '/', { ...body, price: '0' })).status).toBe(400)
    expect((await post(paymentLinksRouter, '/', { ...body, price: 'abc' })).status).toBe(400)
    expect((await post(paymentLinksRouter, '/', { ...body, currency: 'JPY' })).status).toBe(400)
  })

  it('closes a link, and another account cannot close it', async () => {
    const created = (await (await post(paymentLinksRouter, '/', body)).json()).data
    mocks.account = { ...mocks.account, id: OTHER }
    expect((await post(paymentLinksRouter, `/${created.id}/close`, {})).status).toBe(404)
    mocks.account = { ...mocks.account, id: A }
    const closed = await post(paymentLinksRouter, `/${created.id}/close`, {})
    expect(closed.status).toBe(200)
    expect((await closed.json()).data.status).toBe('closed')
  })
})

describe('payment links (payer side)', () => {
  async function offerWithToken(over: Record<string, any> = {}) {
    const token = offerToken(OFFER)
    mocks.db = seed({
      payment_offers: [{
        id: OFFER, school_id: A, created_by: ADMIN, tutor_id: TUTOR, target: 'lesson', course_id: COURSE, lesson_id: LESSON, title: 'Trial',
        price_minor: 2000, price_currency: 'GBP', billing: 'once', client_name: 'Chidi', client_email: null, booking: 'fixed', booking_source: null,
        duration_minutes: null, token_hash: hashPaymentToken(token), status: 'active', closed_at: null, email_sent_at: null, created_at: new Date().toISOString(), ...over,
      }],
    })
    return token
  }
  const payer = { name: 'Chidi Eze', email: 'chidi@example.com' }
  const KEY = '11111111-1111-4111-8111-111111111111'

  it('shows the offer for a good token and 404s for any other', async () => {
    const token = await offerWithToken()
    const ok = await publicPaymentsRouter.request(`/${token}`)
    expect(ok.status).toBe(200)
    const { data } = await ok.json()
    expect(data).toMatchObject({ title: 'Trial', price: '£20.00', open: true, tutor_name: 'Tess Tutor' })
    expect(JSON.stringify(data)).not.toContain('token_hash')
    expect((await publicPaymentsRouter.request(`/${'x'.repeat(43)}`)).status).toBe(404)
    expect((await publicPaymentsRouter.request('/short')).status).toBe(404)
  })

  it('starts a checkout in naira with the school subaccount, and reuses the order for the same key', async () => {
    const token = await offerWithToken()
    const fetchSpy = vi.spyOn(globalThis, 'fetch').mockResolvedValue(new Response(JSON.stringify({ status: true, data: { authorization_url: 'https://checkout.paystack.com/x', access_code: 'ac' } }), { status: 200 }))
    const first = await post(publicPaymentsRouter, `/${token}/checkout`, payer, { 'Idempotency-Key': KEY })
    expect(first.status).toBe(200)
    const sent = JSON.parse(String((fetchSpy.mock.calls[0][1] as any).body))
    expect(sent).toMatchObject({ currency: 'NGN', amount: 4000000, subaccount: 'ACCT_1', email: 'chidi@example.com' })
    expect(sent.reference).toMatch(/^KPL-/)
    expect(sent).not.toHaveProperty('transaction_charge')
    const second = await post(publicPaymentsRouter, `/${token}/checkout`, payer, { 'Idempotency-Key': KEY })
    expect(second.status).toBe(200)
    expect(fetchSpy).toHaveBeenCalledTimes(1)
    fetchSpy.mockRestore()
  })

  it('makes whoever pays the student, ignoring a student name or email from an older page', async () => {
    const token = await offerWithToken()
    vi.spyOn(globalThis, 'fetch').mockResolvedValue(new Response(JSON.stringify({ status: true, data: { authorization_url: 'https://checkout.paystack.com/x', access_code: 'ac' } }), { status: 200 }))
    const response = await post(publicPaymentsRouter, `/${token}/checkout`, { ...payer, student_name: 'Kid', student_email: 'kid@example.com' }, { 'Idempotency-Key': KEY })
    expect(response.status).toBe(200)
    expect(mocks.db.rows('payment_orders')[0]).toMatchObject({ payer_email: 'chidi@example.com', student_name: null, student_email: null })
  })

  it('holds the chosen time before asking Paystack, and hands that browser its booking pass', async () => {
    const start = '2037-03-04T09:00:00.000Z'
    const picks = { lesson_id: null, course_id: null, booking: 'payer_picks', booking_source: 'kanvise', duration_minutes: 60, price_currency: 'NGN' }
    const fetchSpy = vi.spyOn(globalThis, 'fetch').mockImplementation(async () => new Response(JSON.stringify({ status: true, data: { authorization_url: 'https://checkout.paystack.com/x' } }), { status: 200 }))

    // An ordinary payment link takes no time with the payment.
    let token = await offerWithToken(picks)
    expect((await post(publicPaymentsRouter, `/${token}/checkout`, { ...payer, starts_at: start }, { 'Idempotency-Key': KEY })).status).toBe(400)

    token = await offerWithToken(picks)
    mocks.db.rows('booking_pages').push({ id: 'page-1', offer_id: OFFER })
    mocks.db.rpcHandlers.hold_booking_time = () => ({ error: { message: 'SLOT_TAKEN' } })
    const taken = await post(publicPaymentsRouter, `/${token}/checkout`, { ...payer, starts_at: start }, { 'Idempotency-Key': KEY })
    expect((await taken.json()).code).toBe('SLOT_TAKEN')
    expect(fetchSpy).not.toHaveBeenCalled()

    token = await offerWithToken(picks)
    mocks.db.rows('booking_pages').push({ id: 'page-1', offer_id: OFFER })
    mocks.db.rpcHandlers.hold_booking_time = () => ({ data: null })
    const held = await post(publicPaymentsRouter, `/${token}/checkout`, { ...payer, starts_at: start }, { 'Idempotency-Key': KEY })
    expect((await held.json()).data.booking_token).toBeTruthy()
    expect(fetchSpy).toHaveBeenCalledTimes(1)
    fetchSpy.mockRestore()
  })

  it('needs an Idempotency-Key and valid details, and never calls Paystack without them', async () => {
    const token = await offerWithToken()
    const fetchSpy = vi.spyOn(globalThis, 'fetch')
    expect((await post(publicPaymentsRouter, `/${token}/checkout`, payer)).status).toBe(400)
    expect((await post(publicPaymentsRouter, `/${token}/checkout`, { name: '', email: 'nope' }, { 'Idempotency-Key': KEY })).status).toBe(400)
    expect(fetchSpy).not.toHaveBeenCalled()
    fetchSpy.mockRestore()
  })

  it('refuses a closed link, a full course and a paused payout without calling Paystack', async () => {
    const fetchSpy = vi.spyOn(globalThis, 'fetch')
    let token = await offerWithToken({ status: 'closed' })
    let response = await post(publicPaymentsRouter, `/${token}/checkout`, payer, { 'Idempotency-Key': KEY })
    expect(response.status).toBe(409)
    expect((await response.json()).code).toBe('LINK_CLOSED')

    token = await offerWithToken({ target: 'course', lesson_id: null })
    mocks.db = seed({
      enrolments: [{ id: 'e1', school_id: A, course_id: COURSE, student_id: 's1' }],
      payment_offers: [{ id: OFFER, school_id: A, created_by: ADMIN, tutor_id: TUTOR, target: 'course', course_id: COURSE, lesson_id: null, title: 'Algebra', price_minor: 2000, price_currency: 'NGN', billing: 'once', booking: 'fixed', token_hash: hashPaymentToken(token), status: 'active', created_at: new Date().toISOString() }],
    })
    response = await post(publicPaymentsRouter, `/${token}/checkout`, payer, { 'Idempotency-Key': KEY })
    expect((await response.json()).code).toBe('LINK_FULL')

    token = offerToken(OFFER)
    mocks.db = seed({
      paystack_subaccounts: [],
      payment_offers: [{ id: OFFER, school_id: A, created_by: ADMIN, tutor_id: TUTOR, target: 'lesson', course_id: COURSE, lesson_id: LESSON, title: 'Trial', price_minor: 2000, price_currency: 'NGN', billing: 'once', booking: 'fixed', token_hash: hashPaymentToken(token), status: 'active', created_at: new Date().toISOString() }],
    })
    response = await post(publicPaymentsRouter, `/${token}/checkout`, payer, { 'Idempotency-Key': KEY })
    expect((await response.json()).code).toBe('LINK_PAUSED')
    expect(fetchSpy).not.toHaveBeenCalled()
    fetchSpy.mockRestore()
  })

  it('keeps the order pending and tells the payer to retry when Paystack cannot be reached', async () => {
    const token = await offerWithToken()
    const fetchSpy = vi.spyOn(globalThis, 'fetch').mockRejectedValue(new Error('timeout'))
    vi.spyOn(console, 'error').mockImplementation(() => {})
    const response = await post(publicPaymentsRouter, `/${token}/checkout`, payer, { 'Idempotency-Key': KEY })
    expect(response.status).toBe(502)
    expect((await response.json()).code).toBe('PAYSTACK_UNAVAILABLE')
    fetchSpy.mockRestore()
  })

  it('asks Paystack to zero an old 10% subaccount split before charging', async () => {
    const token = await offerWithToken()
    mocks.db = seed({
      paystack_subaccounts: [{ school_id: A, subaccount_code: 'ACCT_1', percentage_charge: 10 }],
      payment_offers: [{ id: OFFER, school_id: A, created_by: ADMIN, tutor_id: TUTOR, target: 'lesson', course_id: COURSE, lesson_id: LESSON, title: 'Trial', price_minor: 2000, price_currency: 'NGN', billing: 'once', booking: 'fixed', token_hash: hashPaymentToken(token), status: 'active', created_at: new Date().toISOString() }],
    })
    const fetchSpy = vi.spyOn(globalThis, 'fetch').mockImplementation(async (url: any) => new Response(JSON.stringify({ status: true, data: { authorization_url: 'https://checkout.paystack.com/x', access_code: 'ac' } }), { status: 200 }))
    const response = await post(publicPaymentsRouter, `/${token}/checkout`, payer, { 'Idempotency-Key': KEY })
    expect(response.status).toBe(200)
    const urls = fetchSpy.mock.calls.map((call) => String(call[0]))
    expect(urls[0]).toContain('/subaccount/ACCT_1')
    expect(JSON.parse(String((fetchSpy.mock.calls[0][1] as any).body))).toEqual({ percentage_charge: 0 })
    expect(urls[1]).toContain('/transaction/initialize')
    // The tutor pays Paystack's charge.
    expect(JSON.parse(String((fetchSpy.mock.calls[1][1] as any).body))).toMatchObject({ subaccount: 'ACCT_1', bearer: 'subaccount' })
    // Paystack's Cancel comes back to the return page for this order, so a declined card is not a dead end.
    const sent = JSON.parse(String((fetchSpy.mock.calls[1][1] as any).body))
    const metadata = JSON.parse(sent.metadata)
    expect(metadata.cancel_action).toBe(`${sent.callback_url}?reference=${encodeURIComponent(sent.reference)}&cancelled=1`)
    fetchSpy.mockRestore()
  })

  it('answers the return page only for a well formed reference, and never reveals a booking link', async () => {
    expect((await publicPaymentsRouter.request('/orders/not-a-reference')).status).toBe(404)
    expect((await publicPaymentsRouter.request('/orders/KPL-00000000-0000-0000-0000-000000000000')).status).toBe(404)
    mocks.db = seed({ payment_orders: [{ id: 'o1', offer_id: OFFER, school_id: A, reference: 'KPL-00000000-0000-0000-0000-000000000001', status: 'successful', price_minor: 2000, price_currency: 'GBP', amount_kobo: 4000000, booking_status: 'awaiting', lesson_id: null, created_at: new Date().toISOString() }], payment_offers: [{ id: OFFER, title: 'Trial' }] })
    const response = await publicPaymentsRouter.request('/orders/KPL-00000000-0000-0000-0000-000000000001')
    const text = await response.text()
    expect(response.status).toBe(200)
    expect(JSON.parse(text).data).toMatchObject({ status: 'successful', price: '£20.00', booking_status: 'awaiting' })
    expect(text).not.toMatch(/book\//)
  })
})
