import { describe, expect, it } from 'vitest'
import { NO_TOUR, parseTour, tourMoment, tourProgress, tourStops, tourSteps, type TourData } from './tour'

const tour = (patch: Partial<TourData> = {}, facts: Partial<TourData['facts']> = {}, state: Partial<TourData['state']> = {}): TourData => ({
  ...NO_TOUR, kind: 'independent', ...patch, facts: { ...NO_TOUR.facts, ...facts }, state: { ...NO_TOUR.state, ...state },
})

describe('tour', () => {
  it('gives an independent tutor lesson, classroom and get paid, in that order', () => {
    expect(tourSteps(tour()).map((step) => step.id)).toEqual(['lesson', 'classroom', 'paid'])
  })

  it('ticks the lesson step for a lesson, a payment link or a booking link', () => {
    for (const facts of [{ lessons: 1 }, { paymentLinks: 1 }, { bookingLinks: 1 }]) {
      expect(tourSteps(tour({}, facts))[0].state).toBe('done')
    }
  })

  it('counts a skipped Get paid towards the finish', () => {
    const data = tour({ skippedSteps: ['get_paid'] }, { lessons: 1, classroomChecked: true }, { welcomeSeen: true })
    expect(tourProgress(tourSteps(data)).allDone).toBe(true)
    expect(tourMoment(data)).toBe('finish')
  })

  it('welcomes once, then shows the journey, and nothing when hidden', () => {
    expect(tourMoment(tour())).toBe('welcome')
    expect(tourMoment(tour({}, {}, { welcomeSeen: true }))).toBe('journey')
    expect(tourMoment(tour({}, {}, { hidden: true }))).toBe('none')
  })

  it('never walks through someone who had already done everything', () => {
    expect(tourMoment(tour({}, { lessons: 3, classroomChecked: true, payoutAccount: true }))).toBe('none')
  })

  it('welcomes an invited admin and has no steps for them', () => {
    expect(tourMoment(tour({ kind: 'invited_admin' }))).toBe('welcome')
    expect(tourSteps(tour({ kind: 'invited_admin' }))).toEqual([])
    expect(tourStops('invited_admin')).toHaveLength(3)
  })

  it('reads an unknown answer as no tour', () => {
    expect(parseTour({ kind: 'surprise' })).toBe(NO_TOUR)
    expect(parseTour(null)).toBe(NO_TOUR)
  })
})
