import type { Metadata } from 'next'
import { notFound } from 'next/navigation'
import { CalendarPreview } from './calendar-preview'

export const metadata: Metadata = {
  title: 'Calendar preview | Kanvise',
  robots: { index: false, follow: false },
}

function one(value: string | string[] | undefined) {
  return Array.isArray(value) ? value[0] : value
}

/**
 * Dev-only preview of the Calendar (05 CAL-01) with sample data. A 404 unless
 * NEXT_PUBLIC_ENABLE_DESIGN_PREVIEW=1.
 *
 * Query: role=admin|independent|tutor, connection=offline, state=<state id>:
 * cal (Month, March 2037 with the 4th selected) cal-week cal-day cal-agenda (the phone view)
 * cal-overnight (a lesson from 11 PM to 1 AM in Week) cal-popover cal-filter cal-filter-course
 * cal-empty (no lessons) cal-empty-day (a day with none) cal-loading cal-error cal-stale (refresh failed, old lessons stay).
 */
export default async function CalendarPreviewPage({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  if (process.env.NEXT_PUBLIC_ENABLE_DESIGN_PREVIEW !== '1') notFound()
  const params = await searchParams
  const role = one(params.role) === 'tutor' ? 'tutor' : one(params.role) === 'independent' ? 'independent' : 'admin'
  return <CalendarPreview role={role} state={one(params.state) ?? 'cal'} connection={one(params.connection)} />
}
