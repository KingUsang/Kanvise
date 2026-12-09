import type { Metadata } from 'next'
import { notFound } from 'next/navigation'
import { BookingPreview } from './booking-preview'

export const metadata: Metadata = {
  title: 'Booking preview | Kanvise',
  robots: { index: false, follow: false },
}

function one(value: string | string[] | undefined) {
  return Array.isArray(value) ? value[0] : value
}

/**
 * Dev-only preview of the booking link screens with sample data. A 404 unless
 * NEXT_PUBLIC_ENABLE_DESIGN_PREVIEW=1.
 *
 * Query: state=<state id>:
 * Free: pick pick-time details done loading empty-month empty taken offline off
 * Paid: pay pay-confirming pay-received pay-pick pay-confirm pay-done pay-failed
 * Tutor: tutor tutor-own tutor-calendly new hours charges
 */
export default async function BookingPreviewPage({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  if (process.env.NEXT_PUBLIC_ENABLE_DESIGN_PREVIEW !== '1') notFound()
  const params = await searchParams
  return <BookingPreview state={one(params.state) ?? 'pick'} hideNav={one(params.chrome) === '0'} />
}
