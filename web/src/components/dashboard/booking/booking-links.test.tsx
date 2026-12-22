import { cleanup, render, screen } from '@testing-library/react'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

const mocks = vi.hoisted(() => ({ fetchBookingPages: vi.fn() }))

vi.mock('next/navigation', () => ({ useRouter: () => ({ push: vi.fn() }) }))
vi.mock('@/lib/account-preference', () => ({ useActiveAccountId: () => 'account-1' }))
vi.mock('@/lib/dashboard-session', async (importOriginal) => ({ ...(await importOriginal<typeof import('@/lib/dashboard-session')>()), useDashboardSession: () => ({ data: { user: { id: 't-1' } } }) }))
vi.mock('@/lib/booking-pages-api', async (importOriginal) => ({ ...(await importOriginal<typeof import('@/lib/booking-pages-api')>()), fetchBookingPages: mocks.fetchBookingPages }))
vi.mock('@/lib/toast', () => ({ toast: { success: vi.fn(), error: vi.fn() } }))

import { BookingLinks } from './booking-links'

const link = { id: 'bp-1', tutor_id: 't-1', title: 'Trial lesson', duration_minutes: 60, active: true, url: 'https://kanvise.com/b/tess', price: null }

function renderLinks(compact = false) {
  return render(<QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}><BookingLinks compact={compact} onNew={vi.fn()} /></QueryClientProvider>)
}

beforeEach(() => vi.clearAllMocks())
afterEach(cleanup)

describe('Booking links, for someone who may not make one', () => {
  it('shows the links made for them without a way to make another', async () => {
    mocks.fetchBookingPages.mockResolvedValue({ pages: [link], hours: 'own', can_create: false })
    renderLinks()
    expect(await screen.findByText('Trial lesson')).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'New booking link' })).not.toBeInTheDocument()
    cleanup()
    renderLinks(true)
    expect(await screen.findByRole('link', { name: 'See booking links' })).toBeInTheDocument()
    expect(screen.queryByRole('link', { name: 'New booking link' })).not.toBeInTheDocument()
  })

  it('shows nothing when no link was made for them', async () => {
    mocks.fetchBookingPages.mockResolvedValue({ pages: [], hours: 'default', can_create: false })
    const { container } = renderLinks(true)
    await vi.waitFor(() => expect(mocks.fetchBookingPages).toHaveBeenCalled())
    await new Promise((resolve) => setTimeout(resolve, 0))
    expect(container).toBeEmptyDOMElement()
  })

  it('offers a new link to someone who may make one', async () => {
    mocks.fetchBookingPages.mockResolvedValue({ pages: [], hours: 'default', can_create: true })
    renderLinks()
    expect(await screen.findByRole('button', { name: 'New booking link' })).toBeInTheDocument()
  })
})
