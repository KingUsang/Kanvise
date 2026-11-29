import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

const mocks = vi.hoisted(() => ({
  search: '',
  replace: vi.fn(),
  push: vi.fn(),
  session: {} as unknown,
  fetchCalendar: vi.fn(),
  online: true,
}))

vi.mock('next/navigation', () => ({
  usePathname: () => '/dashboard/schedule',
  useRouter: () => ({ replace: mocks.replace, push: mocks.push }),
  useSearchParams: () => new URLSearchParams(mocks.search),
}))
vi.mock('@/lib/dashboard-session', () => ({ useDashboardSession: () => mocks.session }))
vi.mock('@/lib/account-preference', () => ({ useActiveAccountId: () => 'account-1' }))
vi.mock('@/lib/offline/use-online', () => ({ useOnline: () => mocks.online }))
vi.mock('@/lib/lessons-format', async (importOriginal) => ({ ...(await importOriginal<typeof import('@/lib/lessons-format')>()), viewerZone: () => 'UTC' }))
vi.mock('@/lib/lessons-api', async (importOriginal) => ({ ...(await importOriginal<typeof import('@/lib/lessons-api')>()), fetchCalendar: mocks.fetchCalendar }))
vi.mock('@/components/dashboard/lessons/new-lesson-wizard-container', () => ({
  NewLessonWizardContainer: ({ open, slot, onClose, onCreated }: { open: boolean; slot?: { date: string; start: string }; onClose: () => void; onCreated: (result: { first_lesson_id: string | null; count: number }) => void }) => (
    open ? <div role="dialog" aria-label="New lesson" data-date={slot?.date ?? ''} data-start={slot?.start ?? ''}><button onClick={onClose}>Close wizard</button><button onClick={() => onCreated({ first_lesson_id: 'l-new', count: 1 })}>Finish wizard</button></div> : null
  ),
}))

import { CalendarClient } from './calendar-client'

const session = { isPending: false, isSuccess: true, data: { capabilities: { isAdmin: false, organisationType: 'individual' }, view: { active: 'tutor' } } }
const empty = (day: string) => ({ timezone: 'UTC', lessons: [], days: {}, selectedDay: { date: day, lessons: [] }, truncated: false })

function mount() {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } })
  return render(<QueryClientProvider client={client}><CalendarClient /></QueryClientProvider>)
}

beforeEach(() => {
  vi.clearAllMocks()
  vi.useFakeTimers({ toFake: ['Date'] })
  vi.setSystemTime(new Date('2037-03-04T10:00:00Z'))
  mocks.search = ''
  mocks.online = true
  mocks.session = session
  mocks.fetchCalendar.mockImplementation(async ({ day }: { day: string }) => empty(day))
})
afterEach(() => { cleanup(); vi.useRealTimers() })

describe('CalendarClient', () => {
  it('opens on this month with today selected and asks for the whole grid', async () => {
    mount()
    await waitFor(() => expect(mocks.fetchCalendar).toHaveBeenCalled())
    // March 2037 starts on a Sunday: the grid runs 23 Feb to 4 Apr.
    expect(mocks.fetchCalendar).toHaveBeenCalledWith({ from: '2037-02-23', to: '2037-04-05', day: '2037-03-04' })
    expect(await screen.findByText('No lessons on this day.')).toBeInTheDocument()
  })

  it('keeps the month and day in the URL', async () => {
    mount()
    fireEvent.click(await screen.findByRole('button', { name: 'Next month' }))
    expect(mocks.replace).toHaveBeenLastCalledWith('/dashboard/schedule?month=2037-04&day=2037-04-01', { scroll: false })
    fireEvent.click(screen.getByRole('button', { name: /Friday 6 March/ }))
    expect(mocks.replace).toHaveBeenLastCalledWith('/dashboard/schedule?month=2037-03&day=2037-03-06', { scroll: false })
  })

  it('reads the month and day from the URL, and ignores a bad one', async () => {
    mocks.search = 'month=2037-06&day=2037-06-10'
    mount()
    await waitFor(() => expect(mocks.fetchCalendar).toHaveBeenCalledWith({ from: '2037-06-01', to: '2037-07-05', day: '2037-06-10' }))
    cleanup()
    mocks.search = 'month=nonsense&day=2037-99-99'
    mount()
    await waitFor(() => expect(mocks.fetchCalendar).toHaveBeenLastCalledWith({ from: '2037-02-23', to: '2037-04-05', day: '2037-03-04' }))
  })

  it('fills the clicked day into the wizard, and goes to the new lesson when it is made', async () => {
    mount()
    fireEvent.click(await screen.findByRole('button', { name: 'Schedule a lesson on this day' }))
    const dialog = screen.getByRole('dialog', { name: 'New lesson' })
    expect(dialog).toHaveAttribute('data-date', '2037-03-04')
    expect(dialog).toHaveAttribute('data-start', '11:00')
    fireEvent.click(screen.getByRole('button', { name: 'Finish wizard' }))
    expect(mocks.push).toHaveBeenCalledWith('/dashboard/lessons/l-new')
  })

  it('opens the wizard with no slot from New lesson', async () => {
    mount()
    await screen.findByText('No lessons on this day.')
    fireEvent.click(screen.getAllByRole('button', { name: 'New lesson' })[0])
    expect(screen.getByRole('dialog', { name: 'New lesson' })).toHaveAttribute('data-date', '')
  })

  it('shows the error state and retries', async () => {
    mocks.fetchCalendar.mockRejectedValueOnce(new Error('no'))
    mount()
    expect(await screen.findByRole('alert')).toHaveTextContent("We couldn't load your lessons.")
    fireEvent.click(screen.getByRole('button', { name: 'Try again' }))
    expect(await screen.findByText('No lessons on this day.')).toBeInTheDocument()
  })

  it('disables New lesson offline', async () => {
    mocks.online = false
    mount()
    await screen.findByText('No lessons on this day.')
    expect(screen.getAllByRole('button', { name: 'New lesson' })[0]).toBeDisabled()
  })
})
