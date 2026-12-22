import type { Metadata } from 'next'
import PayReturn from './PayReturn'

export const metadata: Metadata = {
  title: 'Your payment | Kanvise',
  robots: { index: false, follow: false },
  referrer: 'no-referrer',
}

const REFERENCE_PATTERN = /^KPL-[0-9a-f-]{36}$/

/** Where Paystack sends the payer back. The reference only lets this page ask how the payment went; it grants nothing. */
export default async function PayReturnPage({ searchParams }: { searchParams: Promise<{ reference?: string; trxref?: string; cancelled?: string }> }) {
  const query = await searchParams
  const reference = query.reference ?? query.trxref ?? ''
  return <PayReturn reference={REFERENCE_PATTERN.test(reference) ? reference : null} cancelled={query.cancelled === '1'} />
}
