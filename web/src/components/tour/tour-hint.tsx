'use client'

import { KaviMark } from '@/components/onboarding/kavi-line'
import { useTour } from './tour-context'

/**
 * TOUR-03: a Kavi line inside a wizard, above what it is about. Shown only while
 * the person is still on their first lesson, so it never nags anyone else.
 */
export function TourHint({ children, show }: { children: React.ReactNode; /** Overrides the tour (tests, previews). */ show?: boolean }) {
  const tour = useTour()
  const running = show ?? Boolean(tour?.active && tour.steps.some((step) => step.id === 'lesson' && step.state === 'todo'))
  if (!running) return null
  return (
    <div className="flex animate-dashboard-chip-in items-start gap-3 rounded-dashboard-panel border border-[#dedbec] bg-[#f4f3fa] p-3">
      <KaviMark />
      <p className="min-w-0 flex-1 self-center text-dashboard-small text-dashboard-foreground">{children}</p>
    </div>
  )
}
