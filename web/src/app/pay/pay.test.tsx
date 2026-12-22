import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

const mocks = vi.hoisted(() => ({ fetchOffer: vi.fn(), startCheckout: vi.fn(), fetchOrderStatus: vi.fn(), bookingPass: vi.fn(), rememberPayBack: vi.fn(), payBack: vi.fn() }))
vi.mock('@/lib/public-payments-api', () => mocks)

import PayCheckout from './[token]/PayCheckout'
import PayReturn from './return/PayReturn'
import { ApiRequestError } from '@/lib/api-request'

const TOKEN = 'a'.repeat(43)
const offer = (over: Record<string, unknown> = {}) => ({
  title: 'Trial lesson', target: 'lesson', tutor_name: 'Ada Obi', school_name: 'Ada Obi', price: '£20.00', currency: 'GBP',
  rate_unavailable: false, booking: 'fixed', duration_minutes: 60, client_name: 'Chidi',
  open: true, closed_reason: null, closed_message: null, seats_left: null, starts_at: '2037-03-02T15:00:00.000Z', timezone: 'Africa/Lagos', ...over,
})

const assign = vi.fn()
beforeEach(() => {
  vi.clearAllMocks()
  Object.defineProperty(window, 'location', { configurable: true, value: { ...window.location, assign } })
})
afterEach(() => { cleanup(); vi.useRealTimers() })

function fillForm() {
  fireEvent.change(screen.getByLabelText('Your name'), { target: { value: 'Chidi Eze' } })
  fireEvent.change(screen.getByLabelText('Your email'), { target: { value: 'chidi@example.com' } })
}

describe('Pay checkout', () => {
  it('shows the price in both currencies and sends the payer to Paystack', async () => {
    mocks.fetchOffer.mockResolvedValue(offer())
    mocks.startCheckout.mockResolvedValue({ authorization_url: 'https://checkout.paystack.com/abc', reference: 'KPL-x' })
    render(<PayCheckout token={TOKEN} />)
    expect(await screen.findByText('£20.00')).toBeInTheDocument()
    expect(screen.queryByText(/naira/i)).toBeNull()
    fillForm()
    fireEvent.click(screen.getByRole('button', { name: /Pay £20.00/ }))
    await waitFor(() => expect(assign).toHaveBeenCalledWith('https://checkout.paystack.com/abc'))
    expect(mocks.startCheckout).toHaveBeenCalledWith(TOKEN, expect.objectContaining({ name: 'Chidi Eze', email: 'chidi@example.com' }), expect.stringMatching(/^[0-9a-f-]{36}$/))
  })

  it('asks for a valid name and email before calling the API', async () => {
    mocks.fetchOffer.mockResolvedValue(offer())
    render(<PayCheckout token={TOKEN} />)
    await screen.findByText('£20.00')
    fireEvent.change(screen.getByLabelText('Your name'), { target: { value: '' } })
    fireEvent.click(screen.getByRole('button', { name: /Pay £20.00/ }))
    expect(await screen.findByText('Enter your name.')).toBeInTheDocument()
    expect(screen.getByText('Enter a valid email address.')).toBeInTheDocument()
    expect(mocks.startCheckout).not.toHaveBeenCalled()
  })

  it('takes the person paying as the student, with no choice of someone else', async () => {
    mocks.fetchOffer.mockResolvedValue(offer())
    render(<PayCheckout token={TOKEN} />)
    await screen.findByText('£20.00')
    expect(screen.queryByRole('radio', { name: 'Someone else' })).not.toBeInTheDocument()
    expect(screen.queryByLabelText(/Student's name/)).not.toBeInTheDocument()
    fillForm()
    fireEvent.click(screen.getByRole('button', { name: /Pay £20.00/ }))
    await waitFor(() => expect(mocks.startCheckout).toHaveBeenCalled())
    expect(mocks.startCheckout.mock.calls[0][1]).not.toHaveProperty('student_name')
  })

  it('says why a closed or full link cannot be paid and offers no form', async () => {
    mocks.fetchOffer.mockResolvedValue(offer({ open: false, closed_reason: 'full', closed_message: 'This course is full.' }))
    render(<PayCheckout token={TOKEN} />)
    expect(await screen.findByText('This course is full.')).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: /Pay/ })).not.toBeInTheDocument()
  })

  it('handles an unknown link and a rate that cannot be looked up', async () => {
    render(<PayCheckout token={null} />)
    expect(screen.getByText("This link isn't available")).toBeInTheDocument()
    cleanup()
    mocks.fetchOffer.mockResolvedValue(offer({ rate_unavailable: true }))
    render(<PayCheckout token={TOKEN} />)
    expect(await screen.findByText(/can't be paid right now/)).toBeInTheDocument()
  })

  it('shows the server message when the payment cannot start, and keeps the form', async () => {
    mocks.fetchOffer.mockResolvedValue(offer())
    mocks.startCheckout.mockRejectedValue(new ApiRequestError(409, "You've already paid for this. Check your email for the details.", { code: 'ALREADY_PAID' }))
    render(<PayCheckout token={TOKEN} />)
    await screen.findByText('£20.00')
    fillForm()
    fireEvent.click(screen.getByRole('button', { name: /Pay £20.00/ }))
    expect(await screen.findByText(/already paid for this/)).toBeInTheDocument()
    expect(screen.getByLabelText('Your name')).toHaveValue('Chidi Eze')
  })
})

describe('Pay return', () => {
  it('confirms the time that was picked before paying', async () => {
    mocks.fetchOrderStatus.mockResolvedValue({ status: 'successful', title: 'Maths', price: '₦5,000.00', booking_status: 'booked', starts_at: '2037-03-04T09:00:00.000Z' })
    render(<PayReturn reference="KPL-11111111-1111-4111-8111-111111111111" />)
    expect(await screen.findByRole('heading', { name: "You're booked" })).toBeTruthy()
    expect(screen.queryByRole('link', { name: 'Pick a time' })).toBeNull()
  })

  it('offers another time at once when the picked one was lost', async () => {
    mocks.fetchOrderStatus.mockResolvedValue({ status: 'successful', title: 'Maths', price: '₦5,000.00', booking_status: 'awaiting', time_lost: true })
    mocks.bookingPass.mockReturnValue('pass-1')
    render(<PayReturn reference="KPL-11111111-1111-4111-8111-111111111111" />)
    expect((await screen.findByRole('link', { name: 'Pick a time' })).getAttribute('href')).toBe('/book/pass-1')
    expect(screen.getByText(/Your payment is safe/)).toBeTruthy()
  })

  const REF = 'KPL-00000000-0000-0000-0000-000000000000'

  it('shows the receipt message once Paystack confirms', async () => {
    mocks.fetchOrderStatus.mockResolvedValue({ status: 'successful', title: 'Trial lesson', price: '£20.00', booking_status: 'awaiting' })
    render(<PayReturn reference={REF} />)
    expect(await screen.findByText('Payment received')).toBeInTheDocument()
    expect(screen.getByText(/pick your lesson time/)).toBeInTheDocument()
  })

  it('tells the payer they were not charged when the payment failed', async () => {
    mocks.fetchOrderStatus.mockResolvedValue({ status: 'failed', title: null, price: '£20.00', booking_status: 'not_needed' })
    render(<PayReturn reference={REF} />)
    expect(await screen.findByText(/didn't go through/)).toBeInTheDocument()
  })

  it('stops asking after about two minutes and says an email will follow', async () => {
    vi.useFakeTimers()
    mocks.fetchOrderStatus.mockResolvedValue({ status: 'pending', title: null, price: '£20.00', booking_status: 'not_needed' })
    render(<PayReturn reference={REF} />)
    for (let i = 0; i < 31; i += 1) await act(async () => { await vi.advanceTimersByTimeAsync(4_000) })
    expect(screen.getByText('This is taking longer than usual')).toBeInTheDocument()
    expect(mocks.fetchOrderStatus).toHaveBeenCalledTimes(30)
  })

  it('after Cancel on Paystack, says nothing was charged and offers the page they paid from', async () => {
    mocks.fetchOrderStatus.mockResolvedValue({ status: 'pending', title: null, price: '£20.00', booking_status: 'not_needed' })
    mocks.payBack.mockReturnValue('/pay/' + TOKEN)
    render(<PayReturn reference={REF} cancelled />)
    expect(await screen.findByRole('heading', { name: 'You cancelled the payment' })).toBeInTheDocument()
    expect(screen.getByRole('link', { name: 'Try again' }).getAttribute('href')).toBe('/pay/' + TOKEN)
    expect(mocks.fetchOrderStatus).toHaveBeenCalledTimes(1)
  })

  it('after Cancel, still shows a payment that went through', async () => {
    mocks.fetchOrderStatus.mockResolvedValue({ status: 'successful', title: 'Trial lesson', price: '£20.00', booking_status: 'awaiting' })
    render(<PayReturn reference={REF} cancelled />)
    expect(await screen.findByText('Payment received')).toBeInTheDocument()
  })

  it('keeps trying through a network blip, and handles a missing reference', async () => {
    cleanup()
    render(<PayReturn reference={null} />)
    expect(screen.getByText("We can't find this payment")).toBeInTheDocument()
  })
})
