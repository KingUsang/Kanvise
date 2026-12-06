/**
 * Money rules for payment links.
 *
 * A tutor prices in the currency their payer thinks in. Paystack only charges
 * NGN on this account, so the order stores the price (in minor units) and the
 * naira amount (in kobo) worked out at checkout. All five currencies have two
 * decimal places, so minor-unit x rate = kobo.
 */

export const PRICE_CURRENCIES = ['NGN', 'USD', 'GBP', 'EUR', 'CAD'] as const
export type PriceCurrency = (typeof PRICE_CURRENCIES)[number]
export type ForeignCurrency = Exclude<PriceCurrency, 'NGN'>

/** Biggest price accepted, in minor units (1,000,000,000.00). */
export const MAX_PRICE_MINOR = 100_000_000_000

export function isPriceCurrency(value: unknown): value is PriceCurrency {
  return typeof value === 'string' && (PRICE_CURRENCIES as readonly string[]).includes(value)
}

/** Whole minor units from a decimal amount the tutor typed (e.g. 20.5 -> 2050). Null when it is not a usable price. */
export function toMinor(amount: unknown): number | null {
  const value = typeof amount === 'string' ? Number(amount.trim()) : amount
  if (typeof value !== 'number' || !Number.isFinite(value) || value <= 0) return null
  const minor = Math.round(value * 100)
  if (minor < 1 || minor > MAX_PRICE_MINOR) return null
  return minor
}

/** Kobo to charge for a price, at a rate in naira per unit of that currency. Rounded to a whole kobo. */
export function toKobo(priceMinor: number, rate: number): number {
  if (!Number.isInteger(priceMinor) || priceMinor <= 0) throw new Error('INVALID_PRICE')
  if (!Number.isFinite(rate) || rate <= 0) throw new Error('INVALID_RATE')
  const kobo = Math.round(priceMinor * rate)
  if (kobo < 1) throw new Error('INVALID_PRICE')
  return kobo
}

const FORMATTERS = new Map<string, Intl.NumberFormat>()

/** "£20.00", "₦43,120.00": the currency is always shown. */
export function formatMinor(minor: number, currency: PriceCurrency | 'NGN'): string {
  let formatter = FORMATTERS.get(currency)
  if (!formatter) {
    formatter = new Intl.NumberFormat(currency === 'NGN' ? 'en-NG' : 'en', { style: 'currency', currency, currencyDisplay: 'symbol' })
    FORMATTERS.set(currency, formatter)
  }
  return formatter.format(minor / 100)
}
