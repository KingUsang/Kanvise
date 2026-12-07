import { cleanup, fireEvent, render, screen, within } from '@testing-library/react'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

vi.mock('next/navigation', () => ({ usePathname: () => '/dashboard/student', useRouter: () => ({ push: vi.fn(), replace: vi.fn() }), useSearchParams: () => new URLSearchParams() }))
vi.mock('@/lib/students-api', async (importOriginal) => ({ ...(await importOriginal<typeof import('@/lib/students-api')>()) }))

import { InvitePreview } from './invite-preview'

// The import step refreshes the students list when it finishes, so it needs a query client, as under the app's root layout.
const queryClient = new QueryClient()
const withQueries = { wrapper: ({ children }: { children: React.ReactNode }) => <QueryClientProvider client={queryClient}>{children}</QueryClientProvider> }

afterEach(cleanup)

/** Every state ID this fix defines has a URL that renders, with the screen's own words. */
const states: Array<[string, string, RegExp]> = [
  ['tutor', 'au-07-signed-in-tutor', /Science Students Academy invited you to teach on Kanvise\./],
  ['admin', 'au-07-signed-in-team', /Science Students Academy invited you to join the team\./],
  ['student', 'au-07-signed-in-student', /Michael has invited you to Kanvise\./],
  ['tutor', 'au-07-signed-out-sign-in', /Sign in to accept/],
  ['student', 'au-07-signed-out-student', /Sign in to accept/],
  ['tutor', 'au-07-wrong-account', /This invitation is for a different email\./],
  ['tutor', 'au-07-accepting', /Accepting…/],
  ['tutor', 'au-07-accept-error', /We could not accept this invitation right now\. Try again\./],
  ['tutor', 'au-07-conflict', /You're already a student of Science Students Academy\. Ask them to use another email for teaching\./],
  ['tutor', 'au-07-declined', /You've declined this invitation\./],
  ['tutor', 'au-07-expired', /This invite has expired\. Ask Science Students Academy to send a new one\./],
  ['tutor', 'au-07-withdrawn', /This invitation was withdrawn\./],
  ['tutor', 'au-07-already-accepted', /This invitation has already been accepted\./],
  ['tutor', 'au-07-suspended', /Your access to this tutoring agency is suspended\. Ask its admin for help\./],
  ['student', 'au-07-agency-unavailable', /This tutoring agency is not available right now\./],
  ['tutor', 'au-07-profile-not-ready', /Your Kanvise profile is not ready to accept this invitation\./],
  ['student', 'au-07-link-gone', /This invitation is no longer available\. Ask the person who invited you to check it\./],
  ['admin', 'stu-01-waiting', /Wendy Okoro/],
  ['independent', 'stu-01-waiting', /Invited · yesterday/],
]

describe('design preview: invitation for a person with a sign-in', () => {
  it.each(states)('renders %s %s', (role, state, text) => {
    render(<InvitePreview role={role} state={state} />, withQueries)
    expect(screen.getAllByText(text).length).toBeGreaterThan(0)
  })

  it('offers Accept and Decline to staff and only Accept invitation to a student', () => {
    render(<InvitePreview role="tutor" state="au-07-signed-in-tutor" />, withQueries)
    expect(screen.getByRole('button', { name: 'Accept' })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Decline' })).toBeInTheDocument()
    cleanup()
    render(<InvitePreview role="student" state="au-07-signed-in-student" />, withQueries)
    expect(screen.getByRole('button', { name: 'Accept invitation' })).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Decline' })).not.toBeInTheDocument()
  })

  it('signed out: Sign in to accept, no password form and no email sign-up button', () => {
    render(<InvitePreview role="tutor" state="au-07-signed-out-sign-in" />, withQueries)
    expect(screen.getByRole('link', { name: /Sign in to accept/ })).toHaveAttribute('href', expect.stringContaining('/auth/login?redirect='))
    expect(screen.queryByLabelText(/password/i)).not.toBeInTheDocument()
    expect(screen.queryByRole('button', { name: /Continue with email/ })).not.toBeInTheDocument()
  })

  it('wrong account: names both emails and offers Sign out and continue', () => {
    render(<InvitePreview role="tutor" state="au-07-wrong-account" />, withQueries)
    expect(screen.getByRole('button', { name: /Sign out and continue/ })).toBeInTheDocument()
    expect(screen.getByText('alex.thompson@example.com')).toBeInTheDocument()
  })

  it('has no Sign in button on the four accept failures, because the person is already signed in', () => {
    for (const [role, state] of [['tutor', 'au-07-suspended'], ['student', 'au-07-agency-unavailable'], ['tutor', 'au-07-profile-not-ready'], ['student', 'au-07-link-gone']]) {
      cleanup()
      render(<InvitePreview role={role} state={state} />, withQueries)
      expect(screen.getByRole('heading', { name: 'Invitation unavailable' })).toBeInTheDocument()
      expect(screen.queryByRole('link', { name: /Sign in/ })).not.toBeInTheDocument()
    }
  })

  it('keeps the Sign in button on a link problem, which a signed-out visitor can reach', () => {
    for (const state of ['au-07-expired', 'au-07-withdrawn', 'au-07-already-accepted']) {
      cleanup()
      render(<InvitePreview role="tutor" state={state} />, withQueries)
      expect(screen.getByRole('link', { name: /Sign in/ })).toHaveAttribute('href', '/auth/login')
    }
  })

  it('shows a waiting person as Invited in the Students list', () => {
    render(<InvitePreview role="admin" state="stu-01-waiting" />, withQueries)
    expect(screen.getAllByText(/Invited · yesterday/).length).toBeGreaterThan(0)
  })

  it('lists the staff accounts in words, with Student for a learner membership (SH-07)', async () => {
    render(<InvitePreview role="tutor" state="sh-07-two-accounts" />, withQueries)
    const menu = await screen.findByRole('menu')
    expect(within(menu).getByText('Chen Maths')).toBeInTheDocument()
    expect(within(menu).getByText('Student')).toBeInTheDocument()
    expect(within(menu).getByText('Tutor')).toBeInTheDocument()
    expect(within(menu).queryByText(/learner/i)).not.toBeInTheDocument()
  })

  it('shows the switcher in the student top bar and opens it with both accounts', async () => {
    render(<InvitePreview role="student" state="sh-07-two-accounts" />, withQueries)
    fireEvent.click(await screen.findByRole('button', { name: 'Choose tutoring account' }))
    const list = await screen.findByRole('listbox', { name: 'Tutoring accounts' })
    expect(within(list).getByText('Student')).toBeInTheDocument()
    expect(within(list).getByText('Tutor')).toBeInTheDocument()
  })
})

describe('design preview: import check (phone cards, table from 640 px)', () => {
  const original = window.matchMedia
  beforeEach(() => {
    window.matchMedia = ((query: string) => ({
      matches: query === '(max-width: 639px)', media: query, onchange: null,
      addEventListener: vi.fn(), removeEventListener: vi.fn(), addListener: vi.fn(), removeListener: vi.fn(), dispatchEvent: vi.fn(),
    })) as unknown as typeof window.matchMedia
  })
  afterEach(() => { window.matchMedia = original })

  it('keeps the table from 640 px up', () => {
    window.matchMedia = ((query: string) => ({ matches: false, media: query, onchange: null, addEventListener: vi.fn(), removeEventListener: vi.fn(), addListener: vi.fn(), removeListener: vi.fn(), dispatchEvent: vi.fn() })) as unknown as typeof window.matchMedia
    render(<InvitePreview role="admin" state="stu-04-check-phone" />, withQueries)
    expect(within(screen.getByRole('dialog')).getByRole('table')).toBeInTheDocument()
  })

  it('draws one card per row with Fix row, and no table', () => {
    render(<InvitePreview role="admin" state="stu-04-check-phone" />, withQueries)
    expect(screen.getAllByRole('button', { name: /Fix row/ }).length).toBeGreaterThan(0)
    const dialog = screen.getByRole('dialog')
    expect(within(dialog).queryByRole('table')).not.toBeInTheDocument()
  })
})
