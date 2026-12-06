import { supabase } from '../lib/supabase'
import type { ForeignCurrency, PriceCurrency } from './money'

/**
 * Exchange rates to naira for payment links.
 *
 * A rate is cached in public.fx_rates and refreshed when it is older than a
 * day. If the rate source is down the last rate is still used for up to 48
 * hours; after that a foreign-currency checkout is refused and naira links
 * keep working. The rate is locked onto the order (payment_orders.fx_rate).
 */

export const FX_FRESH_MS = 24 * 60 * 60 * 1000
export const FX_STALE_LIMIT_MS = 48 * 60 * 60 * 1000
const DEFAULT_SOURCE_URL = 'https://open.er-api.com/v6/latest/USD'
const FOREIGN: readonly ForeignCurrency[] = ['USD', 'GBP', 'EUR', 'CAD']

export class FxUnavailableError extends Error {
  constructor() {
    super('FX_UNAVAILABLE')
    this.name = 'FxUnavailableError'
  }
}

export type StoredRate = { base: string; rate: number; fetched_at: string }

export type FxDeps = {
  now: () => number
  readRates: () => Promise<StoredRate[]>
  writeRates: (rows: Array<{ base: ForeignCurrency; rate: number; source: string; fetched_at: string }>) => Promise<void>
  fetchSource: () => Promise<Record<string, number>>
}

/** Naira per one unit of each foreign currency, from a table of rates against one base (USD by default). */
export function nairaRatesFromTable(table: Record<string, number>): Partial<Record<ForeignCurrency, number>> {
  const ngn = table.NGN
  const out: Partial<Record<ForeignCurrency, number>> = {}
  if (!Number.isFinite(ngn) || ngn <= 0) return out
  for (const currency of FOREIGN) {
    const against = currency === 'USD' ? 1 : table[currency]
    if (Number.isFinite(against) && against > 0) out[currency] = ngn / against
  }
  return out
}

export async function getRateToNaira(currency: PriceCurrency, deps: FxDeps = defaultDeps()): Promise<{ rate: number; fetchedAt: string | null }> {
  if (currency === 'NGN') return { rate: 1, fetchedAt: null }
  const now = deps.now()
  const stored = (await deps.readRates()).find((row) => row.base === currency)
  const age = stored ? now - new Date(stored.fetched_at).getTime() : Infinity
  if (stored && age < FX_FRESH_MS) return { rate: Number(stored.rate), fetchedAt: stored.fetched_at }

  try {
    const table = await deps.fetchSource()
    const rates = nairaRatesFromTable(table)
    const fetchedAt = new Date(now).toISOString()
    const rows = FOREIGN.filter((base) => rates[base]).map((base) => ({ base, rate: rates[base] as number, source: 'fx_source', fetched_at: fetchedAt }))
    if (rows.length > 0) await deps.writeRates(rows)
    const fresh = rates[currency as ForeignCurrency]
    if (fresh) return { rate: fresh, fetchedAt }
  } catch (error) {
    console.error('[fx] Rate refresh failed', { message: error instanceof Error ? error.message : 'unknown' })
  }

  if (stored && age < FX_STALE_LIMIT_MS) return { rate: Number(stored.rate), fetchedAt: stored.fetched_at }
  throw new FxUnavailableError()
}

export function defaultDeps(): FxDeps {
  return {
    now: () => Date.now(),
    readRates: async () => {
      const { data, error } = await (supabase as any).from('fx_rates').select('base, rate, fetched_at')
      if (error) throw error
      return (data || []) as StoredRate[]
    },
    writeRates: async (rows) => {
      const { error } = await (supabase as any).from('fx_rates').upsert(rows.map((row) => ({ ...row, quote: 'NGN' })), { onConflict: 'base,quote' })
      if (error) throw error
    },
    fetchSource: async () => {
      const response = await fetch(process.env.FX_RATES_URL || DEFAULT_SOURCE_URL, { signal: AbortSignal.timeout(10_000) })
      if (!response.ok) throw new Error(`FX source ${response.status}`)
      const body = (await response.json()) as { rates?: Record<string, number> }
      if (!body.rates) throw new Error('FX source returned no rates')
      return body.rates
    },
  }
}
