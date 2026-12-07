import { describe, expect, it, vi } from 'vitest'

vi.mock('../lib/supabase', () => ({ supabase: {} }))
vi.mock('../jobs/durable-jobs', () => ({ durableJobStore: { enqueue: vi.fn() } }))

import { toKobo, toMinor, formatMinor } from './money'
import { FxUnavailableError, FX_FRESH_MS, getRateToNaira, nairaRatesFromTable, type FxDeps } from './fx'
import { confirmPaymentOrder, ConfirmRetryableError, type ConfirmDeps, type OrderRow } from './confirm-order'
import { eventKey, processPaystackEvent, recordPaystackEvent, routeFor } from './paystack-events'
import { runPaymentReconciliation } from './reconcile'

describe('money', () => {
  it('turns typed prices into minor units and kobo', () => {
    expect(toMinor('20')).toBe(2000)
    expect(toMinor(20.5)).toBe(2050)
    expect(toMinor(0)).toBeNull()
    expect(toMinor('abc')).toBeNull()
    expect(toKobo(2000, 2156.4)).toBe(4312800)
    expect(() => toKobo(0, 1)).toThrow()
    expect(formatMinor(2000, 'GBP')).toContain('20.00')
  })
})

describe('fx', () => {
  const baseDeps = (over: Partial<FxDeps> = {}): FxDeps => ({
    now: () => 1_000_000_000_000,
    readRates: async () => [],
    writeRates: vi.fn(async () => {}),
    fetchSource: async () => ({ NGN: 1500, GBP: 0.75, EUR: 0.9, CAD: 1.35 }),
    ...over,
  })

  it('converts a table against USD into naira per unit', () => {
    const rates = nairaRatesFromTable({ NGN: 1500, GBP: 0.75 })
    expect(rates.USD).toBe(1500)
    expect(rates.GBP).toBe(2000)
  })

  it('returns 1 for naira and a fresh stored rate without fetching', async () => {
    expect((await getRateToNaira('NGN', baseDeps())).rate).toBe(1)
    const fetchSource = vi.fn()
    const now = 1_000_000_000_000
    const result = await getRateToNaira('GBP', baseDeps({ fetchSource, readRates: async () => [{ base: 'GBP', rate: 2100, fetched_at: new Date(now - 1000).toISOString() }] }))
    expect(result.rate).toBe(2100)
    expect(fetchSource).not.toHaveBeenCalled()
  })

  it('uses a stale rate under 48h when the source is down, and refuses beyond that', async () => {
    const now = 1_000_000_000_000
    const down = async () => { throw new Error('down') }
    const stale = new Date(now - FX_FRESH_MS - 1000).toISOString()
    vi.spyOn(console, 'error').mockImplementation(() => {})
    const ok = await getRateToNaira('GBP', baseDeps({ fetchSource: down, readRates: async () => [{ base: 'GBP', rate: 2050, fetched_at: stale }] }))
    expect(ok.rate).toBe(2050)
    const tooOld = new Date(now - 49 * 3600_000).toISOString()
    await expect(getRateToNaira('GBP', baseDeps({ fetchSource: down, readRates: async () => [{ base: 'GBP', rate: 2050, fetched_at: tooOld }] }))).rejects.toBeInstanceOf(FxUnavailableError)
  })
})

const order = (over: Partial<OrderRow> = {}): OrderRow => ({
  id: 'o1', school_id: 's1', offer_id: 'f1', reference: 'KPL-x', status: 'pending', amount_kobo: 100000,
  payer_name: 'Ada', payer_email: 'ada@example.com', payer_phone: null, student_name: null, student_email: null,
  student_id: null, payment_id: null, lesson_id: null, booking_status: 'not_needed', ...over,
})

function confirmDeps(over: Partial<ConfirmDeps> = {}): ConfirmDeps & { confirm: ReturnType<typeof vi.fn>; markStatus: ReturnType<typeof vi.fn> } {
  return {
    verify: vi.fn(async () => ({ kind: 'success' as const, id: '99', reference: 'KPL-x', currency: 'NGN', requestedKobo: 100000, authorizationCode: null, last4: null })),
    loadOrder: vi.fn(async () => order()),
    markStatus: vi.fn(async () => {}),
    ensureStudent: vi.fn(async () => ({ studentId: 'st1' })),
    confirm: vi.fn(async () => ({ outcome: 'confirmed', order_id: 'o1' })),
    ...over,
  } as any
}

describe('confirmPaymentOrder', () => {
  it('confirms a verified order once', async () => {
    const deps = confirmDeps()
    expect((await confirmPaymentOrder('KPL-x', deps)).outcome).toBe('confirmed')
    expect(deps.confirm).toHaveBeenCalledWith(expect.objectContaining({ transactionId: '99', requestedKobo: 100000, studentId: 'st1' }))
  })

  it('does nothing for an order that is already successful', async () => {
    const deps = confirmDeps({ loadOrder: async () => order({ status: 'successful' }) })
    expect((await confirmPaymentOrder('KPL-x', deps)).outcome).toBe('already_processed')
    expect(deps.verify).not.toHaveBeenCalled()
  })

  it('sends a non-NGN or mismatched reference to review without granting access', async () => {
    const deps = confirmDeps({ verify: async () => ({ kind: 'success', id: '1', reference: 'KPL-x', currency: 'USD', requestedKobo: 100000, authorizationCode: null, last4: null }) })
    const result = await confirmPaymentOrder('KPL-x', deps)
    expect(result.outcome).toBe('needs_review')
    expect(deps.confirm).not.toHaveBeenCalled()
    expect(deps.markStatus).toHaveBeenCalledWith('o1', 'needs_review', expect.any(Array))
  })

  it('refuses a staff email and does not grant access', async () => {
    const deps = confirmDeps({ ensureStudent: async () => ({ refused: 'STAFF_EMAIL' as const }) })
    expect((await confirmPaymentOrder('KPL-x', deps)).outcome).toBe('needs_review')
    expect(deps.confirm).not.toHaveBeenCalled()
  })

  it('marks a failed transaction failed and leaves a pending one pending', async () => {
    const failed = confirmDeps({ verify: async () => ({ kind: 'failed' as const }) })
    expect((await confirmPaymentOrder('KPL-x', failed)).outcome).toBe('failed_recorded')
    const pending = confirmDeps({ verify: async () => ({ kind: 'pending' as const }) })
    expect((await confirmPaymentOrder('KPL-x', pending)).outcome).toBe('pending')
    expect(pending.markStatus).not.toHaveBeenCalled()
  })

  it('lets a Paystack outage propagate as retryable', async () => {
    const deps = confirmDeps({ verify: async () => { throw new ConfirmRetryableError('down') } })
    await expect(confirmPaymentOrder('KPL-x', deps)).rejects.toBeInstanceOf(ConfirmRetryableError)
  })

  it('returns not_found for an unknown reference', async () => {
    expect((await confirmPaymentOrder('KPL-none', confirmDeps({ loadOrder: async () => null }))).outcome).toBe('not_found')
  })
})

describe('paystack events', () => {
  it('builds a stable key and routes by reference prefix', () => {
    expect(eventKey({ event: 'charge.success', data: { id: 7, reference: 'KPL-a' } })?.providerEventId).toBe('charge.success:7')
    expect(eventKey({ event: '', data: {} })).toBeNull()
    expect(routeFor('KPL-a')).toBe('link')
    expect(routeFor('KAN-a')).toBe('legacy')
    expect(routeFor(null)).toBe('legacy')
  })

  it('stores an event once and does not enqueue a repeat', async () => {
    const enqueue = vi.fn(async () => {})
    const insert = vi.fn().mockResolvedValueOnce({ id: 'i1' }).mockResolvedValueOnce(null)
    const event = { event: 'charge.success', data: { id: 1, reference: 'KPL-a' } }
    expect(await recordPaystackEvent(event, { insert, enqueue })).toMatchObject({ accepted: true, route: 'link', duplicate: false })
    expect(await recordPaystackEvent(event, { insert, enqueue })).toMatchObject({ duplicate: true })
    expect(enqueue).toHaveBeenCalledTimes(1)
  })

  const procDeps = (row: any) => ({
    load: vi.fn(async () => row),
    finish: vi.fn(async () => {}),
    confirm: vi.fn(async () => ({ outcome: 'confirmed' as const })),
    markLegacyFailed: vi.fn(async () => {}),
  })

  it('confirms link events, marks legacy failures, and skips processed rows', async () => {
    const link = procDeps({ id: 'i', event_name: 'charge.success', reference: 'KPL-a', processed_at: null })
    expect(await processPaystackEvent('i', link)).toBe('confirmed')
    const legacyFail = procDeps({ id: 'i', event_name: 'charge.failed', reference: 'KAN-a', processed_at: null })
    expect(await processPaystackEvent('i', legacyFail)).toBe('failed_recorded')
    expect(legacyFail.markLegacyFailed).toHaveBeenCalledWith('KAN-a')
    const done = procDeps({ id: 'i', event_name: 'charge.success', reference: 'KPL-a', processed_at: 'x' })
    expect(await processPaystackEvent('i', done)).toBe('already_processed')
    expect(done.confirm).not.toHaveBeenCalled()
  })

  it('records a retry and rethrows when confirmation fails', async () => {
    const deps = procDeps({ id: 'i', event_name: 'charge.success', reference: 'KPL-a', processed_at: null })
    deps.confirm = vi.fn(async () => { throw new Error('paystack down') })
    await expect(processPaystackEvent('i', deps)).rejects.toThrow('paystack down')
    expect(deps.finish).toHaveBeenCalledWith('i', 'retrying', 'paystack down')
  })
})

describe('reconciliation', () => {
  it('checks pending orders, counts confirmations, and survives one failure', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => {})
    const confirm = vi.fn()
      .mockResolvedValueOnce({ outcome: 'confirmed' })
      .mockRejectedValueOnce(new ConfirmRetryableError('down'))
      .mockResolvedValueOnce({ outcome: 'pending' })
    const result = await runPaymentReconciliation({
      now: () => 1_000_000_000_000,
      expireOld: async () => 2,
      listPending: async () => [{ reference: 'a' }, { reference: 'b' }, { reference: 'c' }],
      confirm,
    })
    expect(result).toEqual({ checked: 3, confirmed: 1, failures: 1, expired: 2 })
  })
})
