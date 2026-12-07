import { fireEvent, render, screen, waitFor } from '@testing-library/react'
import { beforeEach, describe, expect, it, vi } from 'vitest'

const mocks = vi.hoisted(() => ({ fetchBooking: vi.fn(), fetchSlots: vi.fn(), bookSlot: vi.fn(), cancelBooking: vi.fn() }))
vi.mock('@/lib/public-booking-api', () => mocks)

import BookClient from './[token]/BookClient'

const soon = (hours: number) => new Date(Date.now() + hours * 3_600_000).toISOString()
const awaiting = { title: 'Algebra trial', tutor_name: 'Tess Tutor', payer_name: 'Ada', payer_email: 'ada@example.com', duration_minutes: 60, source: 'kanvise', status: 'awaiting', tutor_timezone: 'Africa/Lagos', cancel_notice_hours: 24, lesson: null }

describe('Booking page', () => {
  beforeEach(() => Object.values(mocks).forEach((mock) => mock.mockReset()))

  it('says the link is not available when the token is malformed', () => {
    render(<BookClient token={null} />)
    expect(screen.getByRole('heading', { name: "This booking link isn't available" })).toBeInTheDocument()
  })

  it('lists free times, confirms the chosen one and shows the booked lesson', async () => {
    const slot = soon(72)
    mocks.fetchBooking.mockResolvedValueOnce(awaiting).mockResolvedValue({ ...awaiting, status: 'booked', lesson: { starts_at: slot, timezone: 'Africa/Lagos', can_change: true } })
    mocks.fetchSlots.mockResolvedValue({ slots: [slot], tutor_timezone: 'Africa/Lagos', has_hours: true })
    mocks.bookSlot.mockResolvedValue({ starts_at: slot })
    render(<BookClient token={'a'.repeat(43)} />)
    expect(await screen.findByRole('heading', { name: 'Algebra trial' })).toBeInTheDocument()
    const chips = await screen.findAllByRole('button', { name: /^\d{1,2}:\d\d/ })
    fireEvent.click(chips[0])
    fireEvent.click(await screen.findByRole('button', { name: 'Next' }))
    fireEvent.click(await screen.findByRole('button', { name: 'Book lesson' }))
    expect(await screen.findByRole('heading', { name: "You're booked" })).toBeInTheDocument()
    expect(mocks.bookSlot).toHaveBeenCalledWith('a'.repeat(43), slot)
    expect(screen.getByRole('button', { name: /Cancel and pick another time/ })).toBeInTheDocument()
  })

  it('says a taken time is taken and offers the list again', async () => {
    const slot = soon(72)
    mocks.fetchBooking.mockResolvedValue(awaiting)
    mocks.fetchSlots.mockResolvedValue({ slots: [slot], tutor_timezone: 'Africa/Lagos', has_hours: true })
    mocks.bookSlot.mockRejectedValue(new Error('Someone just took that time. Pick another.'))
    render(<BookClient token={'a'.repeat(43)} />)
    const chips = await screen.findAllByRole('button', { name: /^\d{1,2}:\d\d/ })
    fireEvent.click(chips[0])
    fireEvent.click(await screen.findByRole('button', { name: 'Next' }))
    fireEvent.click(await screen.findByRole('button', { name: 'Book lesson' }))
    expect(await screen.findByText('Someone just took that time. Pick another.')).toBeInTheDocument()
    await waitFor(() => expect(mocks.fetchSlots).toHaveBeenCalledTimes(2))
  })

  it('reassures a payer when the tutor has no free times, and when the notice window has closed', async () => {
    mocks.fetchBooking.mockResolvedValue(awaiting)
    mocks.fetchSlots.mockResolvedValue({ slots: [], tutor_timezone: 'Africa/Lagos', has_hours: false })
    const { unmount } = render(<BookClient token={'a'.repeat(43)} />)
    expect(await screen.findByText(/has not set their hours yet/)).toBeInTheDocument()
    unmount()
    mocks.fetchBooking.mockResolvedValue({ ...awaiting, status: 'booked', lesson: { starts_at: soon(2), timezone: 'Africa/Lagos', can_change: false } })
    render(<BookClient token={'a'.repeat(43)} />)
    expect(await screen.findByText(/contact Tess Tutor/)).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: /Cancel/ })).not.toBeInTheDocument()
  })
})
