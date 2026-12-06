import type { Metadata } from 'next'
import BookClient from './BookClient'

export const metadata: Metadata = {
  title: 'Pick your time | Kanvise',
  // The booking link is a credential: keep it out of search results and never send it on as a referrer.
  robots: { index: false, follow: false },
  referrer: 'no-referrer',
}

const TOKEN_PATTERN = /^[A-Za-z0-9_-]{43}$/

export default async function BookPage({ params }: { params: Promise<{ token: string }> }) {
  const { token } = await params
  return <BookClient token={TOKEN_PATTERN.test(token) ? token : null} />
}
