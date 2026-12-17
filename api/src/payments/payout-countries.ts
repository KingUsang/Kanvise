/**
 * Countries a tutor can choose for their payout bank account. Nigeria is the
 * only one Kanvise has run end to end. South Africa lists banks from Paystack's
 * South African list; Paystack's automatic account-name check is not available
 * for it, so the tutor types the account holder's name.
 *
 * India is deliberately absent: Paystack does not operate there.
 */
export const PAYOUT_COUNTRIES = {
  nigeria: { paystackCountry: 'nigeria', accountNumber: /^\d{10}$/, checksName: true },
  south_africa: { paystackCountry: 'south africa', accountNumber: /^\d{7,13}$/, checksName: false },
} as const

export type PayoutCountry = keyof typeof PAYOUT_COUNTRIES

export function parsePayoutCountry(value: unknown): PayoutCountry | null {
  if (value === undefined || value === null || value === '') return 'nigeria'
  return typeof value === 'string' && Object.hasOwn(PAYOUT_COUNTRIES, value) ? (value as PayoutCountry) : null
}
