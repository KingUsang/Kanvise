import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import Link from 'next/link'
import { NO_TOUR, type TourData } from '@/lib/tour'
import { TourProvider, finishIdeas } from './tour-provider'
import { TourJourney } from './tour-slots'

const mocks = vi.hoisted(() => ({
  pathname: '/dashboard',
  push: vi.fn(),
  view: 'admin' as 'admin' | 'tutor',
  tour: undefined as unknown,
  send: vi.fn(async () => undefined),
}))

vi.mock('next/navigation', () => ({ usePathname: () => mocks.pathname, useRouter: () => ({ push: mocks.push }) }))
vi.mock('@/lib/dashboard-session', () => ({
  useDashboardSession: () => ({ isSuccess: true, data: { user: { first_name: 'Ada' }, account: { name: 'Bright Path' }, view: { active: mocks.view }, capabilities: {} } }),
}))
vi.mock('@/lib/tour-api', () => ({ useTourQuery: () => ({ data: mocks.tour }), sendTourEvent: mocks.send }))
vi.mock('@/lib/use-sample-course', () => ({ useSampleCourse: () => ({ sample: null }) }))
vi.mock('@/components/dashboard/lessons/new-lesson-wizard-container', () => ({ NewLessonWizardContainer: () => <div>Wizard open</div> }))
vi.mock('@/components/dashboard/payments/payout-account-dialog', () => ({ PayoutAccountDialog: () => <div>Bank account dialog</div> }))

const tour = (patch: Partial<TourData> = {}): TourData => ({ ...NO_TOUR, kind: 'independent', ...patch })

function show() {
  return render(
    <QueryClientProvider client={new QueryClient()}>
      <TourProvider enabled><TourJourney /></TourProvider>
    </QueryClientProvider>,
  )
}

describe('TourProvider (23)', () => {
  beforeEach(() => {
    mocks.pathname = '/dashboard'
    mocks.view = 'admin'
    mocks.push.mockClear()
    mocks.send.mockClear()
  })
  afterEach(cleanup)

  it('welcomes a new independent tutor, then points at the button to press', async () => {
    mocks.tour = tour()
    render(
      <QueryClientProvider client={new QueryClient()}>
        <TourProvider enabled><Link href="/dashboard/lessons?new=1">Schedule lesson</Link></TourProvider>
      </QueryClientProvider>,
    )
    fireEvent.click(screen.getByRole('button', { name: /Show me how/ }))
    expect(mocks.send).toHaveBeenCalledWith('welcome_seen')
    expect(await screen.findByRole('dialog', { name: 'Click Schedule lesson' })).toBeInTheDocument()
    expect(screen.queryByText('Wizard open')).not.toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: 'Not now' }))
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
  })

  it('shows the getting started card after the welcome, with its actions', () => {
    mocks.tour = tour({ state: { welcomeSeen: true, hidden: false, finished: false } })
    show()
    expect(screen.queryByRole('button', { name: /Show me how/ })).not.toBeInTheDocument()
    expect(screen.getByRole('heading', { name: 'Getting started' })).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: 'Test classroom' }))
    expect(mocks.push).toHaveBeenCalledWith('/class/test')
  })

  it('stays away from other pages, from the tutor view of an agency owner, and when hidden', () => {
    mocks.tour = tour()
    mocks.pathname = '/dashboard/students'
    show()
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
    cleanup()
    mocks.pathname = '/dashboard'
    mocks.view = 'tutor'
    mocks.tour = tour({ kind: 'agency_owner' })
    show()
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
    cleanup()
    mocks.view = 'admin'
    mocks.tour = tour({ state: { welcomeSeen: true, hidden: true, finished: false } })
    show()
    expect(screen.queryByRole('heading', { name: 'Getting started' })).not.toBeInTheDocument()
  })

  it('ends the tour for an invited admin as soon as they answer the welcome', async () => {
    mocks.tour = tour({ kind: 'invited_admin' })
    show()
    fireEvent.click(screen.getByRole('button', { name: /Skip for now/ }))
    await waitFor(() => expect(mocks.send).toHaveBeenCalledWith('finished'))
  })

  it('offers at most three next ideas', () => {
    expect(finishIdeas(tour({ hasStudentsAnswer: true }), 'sample-1')).toHaveLength(3)
    expect(finishIdeas(tour({ kind: 'agency_owner' }), null).map((idea) => idea.id)).toEqual(['course', 'admin', 'live'])
  })
})
