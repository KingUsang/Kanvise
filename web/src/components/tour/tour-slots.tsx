'use client'

import { tourProgress } from '@/lib/tour'
import { JourneyCard } from './journey-card'
import { useTour } from './tour-context'
import { TourPill } from './tour-pill'

/** The getting-started card, where the dashboard wants it. */
export function TourJourney() {
  const tour = useTour()
  if (!tour?.active || !tour.data.state.welcomeSeen) return null
  return (
    <JourneyCard
      steps={tour.steps}
      firstLessonHint={tour.data.kind === 'invited_tutor' ? 'One thing before your first lesson.' : undefined}
      onStart={tour.startStep}
      onSkip={tour.skipStep}
      onHide={tour.hide}
      onBookingLink={tour.bookingLink ?? undefined}
    />
  )
}

/** The sidebar and More sheet marker. */
export function ConnectedTourPill({ onNavigate, className }: { onNavigate?: () => void; className?: string }) {
  const tour = useTour()
  if (!tour?.active) return null
  const { completed, total } = tourProgress(tour.steps)
  return <TourPill completed={completed} total={total} onNavigate={onNavigate} className={className} />
}
