import { cleanup, render, screen } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'

vi.mock('next/link', () => ({ default: ({ href, children, ...rest }: { href: string; children: React.ReactNode }) => <a href={href} {...rest}>{children}</a> }))

import { BookingPreview } from './booking-preview'

afterEach(cleanup)

const states: Array<[string, RegExp]> = [
  ['pick', /March 2037/],
  ['pick-time', /Next/],
  ['details', /Book lesson/],
  ['done', /You're booked/],
  ['pay', /Choose your time after you pay/],
  ['pay-confirming', /Confirming your payment/],
  ['pay-received', /Payment received/],
  ['pay-pick', /· Paid/],
  ['pay-confirm', /Confirm your time/],
  ['pay-done', /You're booked/],
  ['pay-failed', /didn't go through/],
  ['loading', /Powered by Kanvise/],
  ['empty-month', /No free times in March 2037/],
  ['empty', /Check again later/],
  ['taken', /Someone just took that time/],
  ['offline', /You're offline/],
  ['off', /This link is turned off/],
  ['tutor', /Open Mon to Sat/],
  ['tutor-own', /Students book within your hours/],
  ['tutor-calendly', /In sync with your Calendly/],
  ['new', /Lesson name/],
  ['hours', /Set your hours/],
]

describe('booking preview', () => {
  it.each(states)('renders %s', (state, text) => {
    render(<BookingPreview state={state} />)
    expect(document.body.textContent).toMatch(text)
    expect(screen.getByRole('navigation', { name: 'Preview states', hidden: true })).toBeTruthy()
  })
})
