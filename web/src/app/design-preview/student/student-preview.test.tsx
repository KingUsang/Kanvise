import { render, screen } from '@testing-library/react'
import { beforeEach, describe, expect, it, vi } from 'vitest'

vi.mock('@/lib/supabase/client', () => ({ createClient: () => ({}) }))
vi.mock('@/lib/authenticated-fetch', () => ({ authenticatedApiFetch: vi.fn() }))

import { StudentPreview } from './student-preview'

describe('student design preview', () => {
  beforeEach(() => {
    window.matchMedia = ((query: string) => ({ matches: query.includes('reduce'), media: query, addEventListener: vi.fn(), removeEventListener: vi.fn() })) as unknown as typeof window.matchMedia
  })

  it.each([
    ['sa-01-invite', 'Michael has invited you to Kanvise.'],
    ['sa-01-password', 'Set your password'],
    ['sa-01-password-error', "We couldn't finish accepting this invitation right now. Try again."],
    ['sa-01-expired', 'This invitation has expired. Ask Michael to send a new one.'],
    ['sa-01-welcome', "Hi Casey, I'm Kavi. This is where your lessons with Michael live."],
    ['sa-03-home', 'No lesson booked yet.'],
    ['sa-03-home-answered', 'Nothing due right now.'],
    ['sa-03-home-error', "We couldn't load Home."],
    ['sa-09-list', 'Your lesson on Mon was cancelled.'],
    ['sa-09-empty', 'Nothing new yet.'],
    ['sa-09-error', "We couldn't load your notifications."],
    ['sa-10-me', 'Lesson times are shown in this timezone.'],
    ['sa-10-me-tutors', 'Bright Minds Academy'],
    ['sa-10-me-install', 'Install Kanvise on your phone'],
    ['sa-10-me-device-blocked', /Notifications are blocked/],
  ])('%s renders', (state, text) => {
    render(<StudentPreview state={state} />)
    expect(screen.getAllByText(text).length).toBeGreaterThan(0)
  })

  it('shows the phone number on Me, and the empty optional field before one is added', () => {
    const { unmount } = render(<StudentPreview state="sa-10-me" />)
    expect(screen.getByLabelText('Phone (optional)')).toHaveValue('+2348012345678')
    expect(screen.getByText('Your tutor can use it to message you on WhatsApp.')).toBeInTheDocument()
    unmount()
    render(<StudentPreview state="sa-10-me-phone" />)
    expect(screen.getByLabelText('Phone (optional)')).toHaveValue('')
    expect(screen.getByLabelText('Phone (optional)')).toHaveAttribute('type', 'tel')
  })

  it('shows the reminder card only until it is answered', () => {
    const { unmount } = render(<StudentPreview state="sa-03-home" />)
    expect(screen.getByText('Get a reminder before each lesson.')).toBeInTheDocument()
    unmount()
    render(<StudentPreview state="sa-03-home-answered" />)
    expect(screen.queryByText('Get a reminder before each lesson.')).not.toBeInTheDocument()
  })
})
