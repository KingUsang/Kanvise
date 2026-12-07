import { cleanup, render, screen, within } from '@testing-library/react'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { afterEach, describe, expect, it, vi } from 'vitest'

vi.mock('next/navigation', () => ({ usePathname: () => '/design-preview/people', useRouter: () => ({ push: vi.fn(), replace: vi.fn() }), useSearchParams: () => new URLSearchParams() }))
vi.mock('@/lib/students-api', async (importOriginal) => ({ ...(await importOriginal<typeof import('@/lib/students-api')>()) }))

import { PeoplePreview } from './people-preview'

// The import step refreshes the students list when it finishes, so it needs a query client, as under the app's root layout.
const queryClient = new QueryClient()
const withQueries = { wrapper: ({ children }: { children: React.ReactNode }) => <QueryClientProvider client={queryClient}>{children}</QueryClientProvider> }

afterEach(cleanup)

/** Every state ID the Students spec defines for this step has a URL that renders (06). */
const states: Array<[string, RegExp]> = [
  ['stu-01', /Showing 1–5 of 61/],
  ['stu-01-error', /We couldn't load your students\./],
  ['stu-01-no-results', /No students match "kel"\./],
  ['stu-01-invited', /Invited · 3 days ago/],
  ['stu-02', /No students yet/],
  ['stu-03', /Recording consent already given/],
  ['stu-03-errors', /Add a first or last name\./],
  ['stu-03-duplicate', /is already one of your students\./],
  ['stu-04-upload', /Download the template/],
  ['stu-04-match', /Tell us what each column/],
  ['stu-04-check', /1 ready · 2 need fixing · 1 already added\./],
  ['stu-04-importing', /Adding 58 students…/],
  ['stu-04-failed', /We added 31 students before something went wrong\./],
  ['stu-04-done', /58 students added\. 2 skipped\./],
  ['stu-05', /Lesson recording/],
  ['stu-05-invited', /Invite not accepted/],
  ['stu-05-no-email', /Alex has no email/],
  ['stu-05-loading', /Loading summary…/],
  ['stu-05-error', /We couldn't load this student\./],
  ['stu-05-record', /Record consent for Casey\?/],
  ['stu-05-withdraw', /Withdraw consent for Casey\?/],
  ['stu-06', /Only you, your admins and the course's tutors can see these/],
  ['stu-07', /Update this student's details\./],
  ['stu-08', /Invite not accepted/],
  ['stu-10', /Showing 1–5 of 61/],
  ['stu-09', /Remove Casey Davis\?/],
  ['db-05', /1 student hasn't joined yet/],
  ['db-05-quiet', /all caught up/],
  // Tutors and team (19)
  ['tm-01', /Invite not accepted/],
  ['tm-01-invited', /Invite declined/],
  ['tm-01-removed', /Removed/],
  ['tm-02-empty', /Tutors teach your agency's courses\. Add one so you can put them on a course\./],
  ['tm-02-error', /Couldn't load tutors\. Try again\./],
  ['tm-02-no-results', /No tutors match "mic"\./],
  ['tm-03', /They'll see only the courses you give them\./],
  ['tm-04', /No courses yet\.|Algebra 1 Small Group/],
  ['tm-04-invited', /Invite not accepted/],
  ['tm-04-removed', /Removed/],
  ['tm-04-error', /Couldn't load this tutor\. Try again\./],
  ['tm-05', /manages their own email now\./],
  ['tm-05-invited', /Update Nia Obi's details\./],
  ['tm-06', /Remove Michael Chen from Science Students Academy\?/],
  ['tm-06-step2', /Who teaches Michael's courses now\?/],
  ['tm-07', /Teaches too/],
  ['tm-07-error', /Couldn't load your team\. Try again\./],
  ['tm-08', /Team members can manage everything in Science Students Academy/],
  ['tm-09', /Remove from team\?/],
  ['tm-10', /Add yourself as a tutor\?/],
  ['tm-10-stop', /You'll stay an admin\./],
  ['db-05-tutors', /1 tutor hasn't joined yet/],
  ['db-02-tutor', /Welcome to Science Students Academy\./],
  ['db-02-admin', /Open Team ›/],
]

describe('design preview: people', () => {
  it.each(states)('renders %s', (state, text) => {
    render(<PeoplePreview role="independent" state={state} />, withQueries)
    expect(screen.getAllByText(text).length).toBeGreaterThan(0)
  })

  it.each([['stu-01-loading', 'Loading students'], ['tm-02-loading', 'Loading tutors'], ['tm-04-loading', 'Loading tutor'], ['tm-07-loading', 'Loading team']])('shows skeleton rows for %s', (state, name) => {
    render(<PeoplePreview role="admin" state={state} />, withQueries)
    expect(screen.getByRole('status', { name })).toBeInTheDocument()
  })

  describe('Edit student states (STU-07)', () => {
    const dialog = () => screen.getByRole('dialog', { name: 'Edit student' })

    it.each(['admin', 'independent'] as const)('stu-07-edit-joined-locked for the %s: the note, read-only fields and Close only', (role) => {
      render(<PeoplePreview role={role} state="stu-07-edit-joined-locked" />, withQueries)
      const box = within(dialog())
      expect(box.getByText(/Casey keeps these details up to date on their own Me page, so you can't change them here\./)).toBeInTheDocument()
      for (const label of ['First name (optional)', 'Last name (optional)', 'Email (optional)', 'Phone (optional)']) expect(box.getByLabelText(label)).toBeDisabled()
      expect(box.getByLabelText('Email (optional)')).toHaveValue('casey.davis@example.com')
      // The header cross is also named Close; the footer button is the one with the word on it.
      expect(box.getAllByRole('button', { name: 'Close' }).filter((button) => button.textContent === 'Close')).toHaveLength(1)
      expect(box.queryByRole('button', { name: 'Cancel' })).not.toBeInTheDocument()
      expect(box.queryByRole('button', { name: 'Save changes' })).not.toBeInTheDocument()
      expect(dialog().textContent).not.toMatch(/another account|other account|elsewhere|already use/i)
    })

    it.each(['admin', 'independent'] as const)('stu-07-edit-unjoined-email for the %s: an invite was sent, so the new-invite line shows', (role) => {
      render(<PeoplePreview role={role} state="stu-07-edit-unjoined-email" />, withQueries)
      const box = within(dialog())
      expect(box.getByLabelText('Email (optional)')).toHaveValue('casey.davis@example.org')
      expect(box.getByLabelText('Email (optional)')).toBeEnabled()
      expect(box.getByText("We'll send Casey a new invite at this address. The link we sent before stops working.")).toBeInTheDocument()
      expect(box.getByRole('button', { name: 'Save changes' })).toBeInTheDocument()
    })

    it('stu-07-edit-unjoined-email-no-line: nothing had been sent, so there is no new-invite line', () => {
      render(<PeoplePreview role="admin" state="stu-07-edit-unjoined-email-no-line" />, withQueries)
      const box = within(dialog())
      expect(box.getByLabelText('Email (optional)')).toHaveValue('casey.davis@example.org')
      expect(box.queryByText(/new invite at this address/)).not.toBeInTheDocument()
      expect(box.getByText('Invites and lesson emails go to this address.')).toBeInTheDocument()
    })

    it('stu-07-edit-add-email: an address added to a student with none keeps its own line', () => {
      render(<PeoplePreview role="admin" state="stu-07-edit-add-email" />, withQueries)
      const box = within(dialog())
      expect(box.getByText("We'll email Alex an invite to set a password and sign in. Lesson emails reach them once they accept.")).toBeInTheDocument()
      expect(box.queryByText(/new invite at this address/)).not.toBeInTheDocument()
    })
  })

  it('shows an agency tutor the read-only list, empty state and student page', () => {
    render(<PeoplePreview role="tutor" state="stu-01" />, withQueries)
    expect(screen.getAllByText('The students on your courses.').length).toBeGreaterThan(0)
    expect(screen.queryByRole('button', { name: /Add student/ })).not.toBeInTheDocument()
    cleanup()
    render(<PeoplePreview role="tutor" state="stu-02" />, withQueries)
    expect(screen.getAllByText('No students on your courses yet.').length).toBeGreaterThan(0)
    cleanup()
    render(<PeoplePreview role="tutor" state="stu-05" />, withQueries)
    expect(screen.queryByRole('button', { name: 'Edit' })).not.toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Withdraw consent' })).not.toBeInTheDocument()
  })
})
