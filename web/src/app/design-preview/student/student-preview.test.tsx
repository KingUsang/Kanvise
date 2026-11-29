import { render, screen, within } from '@testing-library/react'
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
    ['sa-03-home-lessons', 'Factorising'],
    ['sa-03-home-lessons-error', "We couldn't load your next lesson."],
    ['sa-03-home-second-account', 'Ada will add your next one.'],
    ['sa-04-saved-zone', /10:00/],
    ['sa-04-upcoming', 'Tomorrow'],
    ['sa-04-past', "Didn't go ahead"],
    ['sa-04-empty', 'No lessons yet.'],
    ['sa-04-upcoming-empty', 'No lessons coming up.'],
    ['sa-04-past-empty', 'No past lessons yet.'],
    ['sa-04-error', "We couldn't load your lessons."],
    ['sa-04-offline-error', "You're offline. Connect to see your lessons."],
    ['sa-04-offline', "You're offline. You're seeing what was loaded before."],
    ['sa-05-upcoming', 'Factorising'],
    ['sa-05-other-zone', /Michael's time/],
    ['sa-05-not-held', "This lesson didn't go ahead."],
    ['sa-05-cancelled', 'This lesson was cancelled.'],
    ['sa-05-missed', 'You missed this lesson.'],
    ['sa-05-error', "We couldn't load this lesson."],
    ['sa-05-offline-error', "You're offline. Connect to see this lesson."],
    ['sa-05-not-found', "We couldn't find that lesson."],
    ['sa-07-list', '12 of 32 topics covered'],
    ['sa-07-filtered', 'Physics: Forces'],
    ['sa-07-one-tutor', 'Next: Factorising'],
    ['sa-07-empty', 'No courses yet'],
    ['sa-07-error', "We couldn't load your courses."],
    ['sa-07-offline', "You're offline. You're seeing what was loaded before."],
    ['sa-07-offline-error', "You're offline. Connect to see your courses."],
    ['sa-08-plan', '12 of 32 topics covered.'],
    ['sa-08-plan-empty', 'No plan yet.'],
    ['sa-08-resources', 'Algebra revision notes'],
    ['sa-08-resources-empty', "Michael hasn't shared any files yet."],
    ['sa-08-error', "We couldn't load this course."],
    ['sa-08-not-found', "We couldn't find that course."],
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

  it('shows Lessons and Courses in the student tabs and never Homework', () => {
    render(<StudentPreview state="sa-07-list" />)
    const bottom = screen.getByRole('navigation', { name: 'Student bottom bar' })
    expect(bottom).toHaveTextContent('Lessons')
    expect(bottom).toHaveTextContent('Courses')
    expect(bottom).not.toHaveTextContent('Homework')
  })

  it('marks Lessons as current on the lesson states', () => {
    render(<StudentPreview state="sa-05-upcoming" />)
    const bottom = screen.getByRole('navigation', { name: 'Student bottom bar' })
    expect(within(bottom).getByRole('link', { name: 'Lessons' })).toHaveAttribute('aria-current', 'page')
  })

  it('shows the Courses tab as current on the courses states', () => {
    render(<StudentPreview state="sa-08-plan" />)
    const bottom = screen.getByRole('navigation', { name: 'Student bottom bar' })
    expect(within(bottom).getByRole('link', { name: 'Courses' })).toHaveAttribute('aria-current', 'page')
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

  it('shows the Recording card on a past lesson with only the student\'s own attendance (17 REC-08)', () => {
    const cases: Array<[string, RegExp]> = [
      ['sa-05-rec', /You joined at 4:02 PM/],
      ['sa-05-rec-missed', /You missed this lesson\./],
      ['sa-05-rec-none', /No recording for this lesson\./],
      ['sa-05-rec-processing', /The recording will be here soon\./],
      ['sa-05-rec-error', /We couldn't load the recording\./],
      ['sa-05-rec-offline', /You're offline\. Reconnect to see the recording\./],
    ]
    for (const [state, text] of cases) {
      const { unmount } = render(<StudentPreview state={state} />)
      expect(screen.getAllByText(text).length).toBeGreaterThan(0)
      unmount()
    }
    render(<StudentPreview state="sa-05-rec-loading" />)
    expect(screen.getByRole('status', { name: 'Loading the recording' })).toBeInTheDocument()
  })
})
