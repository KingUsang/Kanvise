import { fireEvent, render, screen, waitFor } from '@testing-library/react'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { ApiRequestError } from '@/lib/api-request'

const mocks = vi.hoisted(() => ({ fetchBookingPage: vi.fn(), bookFreeLesson: vi.fn() }))
vi.mock('@/lib/public-booking-api', () => mocks)

import BookingPageClient from './[slug]/BookingPageClient'

const slot = new Date(Date.now() + 72 * 3_600_000).toISOString()
const page = { title: 'Trial lesson', tutor_name: 'Tess Tutor', duration_minutes: 60, slots: [slot] }

async function fillAndBook() {
  fireEvent.click((await screen.findAllByRole('button', { name: /^\d{1,2}:\d\d/ }))[0])
  fireEvent.click(await screen.findByRole('button', { name: 'Next' }))
  fireEvent.change(screen.getByRole('textbox', { name: /Your name/ }), { target: { value: 'Ada Obi' } })
  fireEvent.change(screen.getByRole('textbox', { name: /Email/ }), { target: { value: 'ada@example.com' } })
  fireEvent.click(screen.getByRole('button', { name: 'Book lesson' }))
}

describe('A tutor booking link', () => {
  beforeEach(() => Object.values(mocks).forEach((mock) => mock.mockReset()))

  it('books a free lesson with only a name and an email', async () => {
    mocks.fetchBookingPage.mockResolvedValue(page)
    mocks.bookFreeLesson.mockResolvedValue({ starts_at: slot, manage_url: 'https://app.kanvise.test/book/abc' })
    render(<BookingPageClient slug="tess" />)
    await fillAndBook()
    expect(await screen.findByRole('heading', { name: "You're booked" })).toBeInTheDocument()
    expect(mocks.bookFreeLesson).toHaveBeenCalledWith('tess', { starts_at: slot, name: 'Ada Obi', email: 'ada@example.com' })
    expect(screen.getByRole('link', { name: 'Change or cancel' })).toHaveAttribute('href', 'https://app.kanvise.test/book/abc')
  })

  it('goes back to the calendar with fresh times when the time was just taken', async () => {
    mocks.fetchBookingPage.mockResolvedValue(page)
    mocks.bookFreeLesson.mockRejectedValue(new ApiRequestError(409, 'Someone just took that time. Pick another.', { code: 'SLOT_TAKEN' }))
    render(<BookingPageClient slug="tess" />)
    await fillAndBook()
    expect(await screen.findByText('Someone just took that time. Pick another.')).toBeInTheDocument()
    expect(screen.getByRole('region', { name: 'Choose a day' })).toBeInTheDocument()
    await waitFor(() => expect(mocks.fetchBookingPage).toHaveBeenCalledTimes(2))
  })

  it('says when the link is turned off', async () => {
    mocks.fetchBookingPage.mockRejectedValue(new ApiRequestError(404, 'This link is turned off.'))
    render(<BookingPageClient slug="tess" />)
    expect(await screen.findByRole('heading', { name: 'This link is turned off' })).toBeInTheDocument()
  })
})
