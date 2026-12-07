import type { Metadata } from 'next'
import BookingPageClient from './BookingPageClient'

export const metadata: Metadata = {
  title: 'Book a lesson | Kanvise',
  // Shared by the tutor with the people they choose, not for search results.
  robots: { index: false, follow: false },
}

export default async function BookingLinkPage({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params
  return <BookingPageClient slug={slug} />
}
