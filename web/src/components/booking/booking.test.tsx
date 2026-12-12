import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { BookingFlow, type BookResult } from './booking-flow'
import { calendarFile, monthCells, shiftMonth } from './format'
import { HoursEditor } from './hours-editor'
import { NewBookingLinkSheet } from './new-booking-link-sheet'

afterEach(cleanup)

const info = { tutorName: 'Ada', title: 'Trial lesson', durationMinutes: 60 }
const slots = ['2037-03-04T08:00:00.000Z', '2037-03-05T09:00:00.000Z']
const flow = (onBook: () => Promise<BookResult>) =>
  render(<BookingFlow info={info} slots={slots} zone="Africa/Lagos" today={new Date('2037-03-02T08:00:00Z')} onBook={onBook} />)

describe('booking dates', () => {
  it('lays a month out Monday first and crosses years', () => {
    // 1 March 2037 is a Sunday: six empty cells before it.
    expect(monthCells('2037-03').slice(0, 7)).toEqual([null, null, null, null, null, null, '2037-03-01'])
    expect(shiftMonth('2037-12', 1)).toBe('2038-01')
  })

  it('makes a calendar file that ends after the lesson length', () => {
    expect(decodeURIComponent(calendarFile('Maths, week 1', slots[0], 90))).toContain('DTEND:20370304T093000Z\r\nSUMMARY:Maths\\, week 1')
  })
})

describe('BookingFlow', () => {
  it('goes from a time to details to booked', async () => {
    const onBook = vi.fn(async (): Promise<BookResult> => ({ ok: true }))
    flow(onBook)
    expect(screen.getByRole('button', { name: 'Tuesday 3 March, no free times' })).toHaveProperty('disabled', true)
    fireEvent.click(screen.getByRole('button', { name: '9:00 am' }))
    fireEvent.click(screen.getByRole('button', { name: 'Next' }))
    fireEvent.change(screen.getByLabelText('Your name'), { target: { value: ' Tunde ' } })
    fireEvent.change(screen.getByLabelText('Email'), { target: { value: 'tunde@example.com' } })
    fireEvent.click(screen.getByRole('button', { name: 'Book lesson' }))
    await screen.findByRole('heading', { name: "You're booked" })
    expect(onBook).toHaveBeenCalledWith(slots[0], { name: 'Tunde', email: 'tunde@example.com' })
  })

  it('picks the time first on a paid link, then goes to pay', async () => {
    const onBook = vi.fn(async (): Promise<BookResult> => ({ ok: true, redirecting: true }))
    render(<BookingFlow info={info} slots={slots} zone="Africa/Lagos" today={new Date('2037-03-02T08:00:00Z')} onBook={onBook} payFirst={{ price: '£20.00' }} />)
    fireEvent.click(screen.getByRole('button', { name: '9:00 am' }))
    fireEvent.click(screen.getByRole('button', { name: 'Next' }))
    expect(screen.getByText(/hold this time for 20 minutes/)).toBeTruthy()
    expect(screen.queryByText(/charged in naira/)).toBeNull()
    fireEvent.change(screen.getByLabelText('Your name'), { target: { value: 'Tunde' } })
    fireEvent.change(screen.getByLabelText('Email'), { target: { value: 'tunde@example.com' } })
    fireEvent.click(screen.getByRole('button', { name: 'Pay £20.00 and book' }))
    await waitFor(() => expect(onBook).toHaveBeenCalledWith(slots[0], { name: 'Tunde', email: 'tunde@example.com' }))
    expect(screen.queryByRole('heading', { name: "You're booked" })).toBeNull()
  })

  it('returns to the calendar when the time was just taken', async () => {
    flow(async () => ({ ok: false, taken: true, message: 'Someone just took that time. Pick another.' }))
    fireEvent.click(screen.getByRole('button', { name: '9:00 am' }))
    fireEvent.click(screen.getByRole('button', { name: 'Next' }))
    fireEvent.submit(screen.getByLabelText('Your name').closest('form')!)
    await waitFor(() => expect(screen.getByRole('alert').textContent).toContain('just took that time'))
    expect(screen.getByRole('region', { name: 'Choose a day' })).toBeTruthy()
  })
})

describe('NewBookingLinkSheet', () => {
  it('takes a custom length within the limits', () => {
    const onCreate = vi.fn()
    render(<NewBookingLinkSheet open canCharge onClose={vi.fn()} onCreate={onCreate} />)
    fireEvent.change(screen.getByLabelText('Lesson name'), { target: { value: 'Revision' } })
    fireEvent.click(screen.getByRole('button', { name: 'Custom' }))
    fireEvent.change(screen.getByLabelText('Minutes'), { target: { value: '300' } })
    fireEvent.click(screen.getByRole('button', { name: 'Create link' }))
    expect(onCreate).not.toHaveBeenCalled()
    fireEvent.change(screen.getByLabelText('Minutes'), { target: { value: '45' } })
    fireEvent.click(screen.getByRole('button', { name: 'Create link' }))
    expect(onCreate).toHaveBeenCalledWith({ title: 'Revision', durationMinutes: 45, price: null })
  })

  it('takes a price and currency for a paid link', () => {
    const onCreate = vi.fn()
    render(<NewBookingLinkSheet open canCharge onClose={vi.fn()} onCreate={onCreate} />)
    fireEvent.change(screen.getByLabelText('Lesson name'), { target: { value: 'Maths' } })
    fireEvent.click(screen.getByRole('button', { name: 'Paid' }))
    fireEvent.change(screen.getByLabelText('Currency'), { target: { value: 'GBP' } })
    fireEvent.change(screen.getByLabelText('Amount'), { target: { value: '20' } })
    fireEvent.click(screen.getByRole('button', { name: 'Create link' }))
    expect(onCreate).toHaveBeenCalledWith({ title: 'Maths', durationMinutes: 60, price: 20, currency: 'GBP' })
  })
})

describe('HoursEditor', () => {
  const rules = { timezone: 'Africa/Lagos', min_notice_minutes: 720, buffer_minutes: 0, horizon_days: 30, cancel_notice_hours: 24 }

  it('turns days on and off and copies one day to the ticked days', () => {
    const onSave = vi.fn()
    render(<HoursEditor initialWindows={[{ weekday: 1, start: '10:00', end: '12:00' }]} initialRules={rules} onSave={onSave} />)
    fireEvent.click(screen.getByRole('checkbox', { name: 'Wednesday' }))
    fireEvent.click(screen.getByRole('button', { name: 'Use Monday hours on all ticked days' }))
    fireEvent.click(screen.getByRole('button', { name: 'Save hours' }))
    expect(onSave).toHaveBeenCalledWith([{ weekday: 1, start: '10:00', end: '12:00' }, { weekday: 3, start: '10:00', end: '12:00' }], rules)
  })

  it('refuses a range that ends before it starts', () => {
    render(<HoursEditor initialWindows={[{ weekday: 2, start: '12:00', end: '09:00' }]} initialRules={rules} onSave={vi.fn()} />)
    expect(screen.getByRole('alert').textContent).toContain('Tuesday')
    expect(screen.getByRole('button', { name: 'Save hours' })).toHaveProperty('disabled', true)
  })
})
