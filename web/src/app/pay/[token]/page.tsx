import type { Metadata } from 'next'
import PayCheckout from './PayCheckout'

export const metadata: Metadata = {
  title: 'Pay | Kanvise',
  // A payment link is a credential: keep it out of search results and never send it on as a referrer.
  robots: { index: false, follow: false },
  referrer: 'no-referrer',
}

const TOKEN_PATTERN = /^[A-Za-z0-9_-]{43}$/

/** The page a payment link opens. No sign-in: the token is the credential. */
export default async function PayPage({ params }: { params: Promise<{ token: string }> }) {
  const { token } = await params
  return <PayCheckout token={TOKEN_PATTERN.test(token) ? token : null} />
}
