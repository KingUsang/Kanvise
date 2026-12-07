'use client'

import { createContext, useContext } from 'react'
import type { TourData, TourStep } from '@/lib/tour'

export type TourContextValue = {
  data: TourData
  steps: TourStep[]
  /** The getting-started card and pill are showing. */
  active: boolean
  startStep: (id: TourStep['id']) => void
  skipStep: (id: TourStep['id']) => void
  hide: () => void
  /** Take the tour (SH-04): the walk-through again. */
  replay: () => void
  /** Make a booking link instead of picking a time. Null for people who don't teach. */
  bookingLink: (() => void) | null
}

export const TourContext = createContext<TourContextValue | null>(null)

/** Null outside the dashboard shell (tests, design previews, other apps). */
export const useTour = () => useContext(TourContext)
