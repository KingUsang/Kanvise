import { fireEvent, render, screen } from '@testing-library/react'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import InvitePage from './page'

const replace = vi.fn()
const getUser = vi.fn()

vi.mock('next/navigation', () => ({
  useRouter: () => ({ replace }),
  useSearchParams: () => new URLSearchParams('token=valid-invitation-token'),
}))

vi.mock('@/lib/supabase/client', () => ({
  createClient: () => ({ auth: { getUser } }),
}))

describe('canonical invitation page', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    getUser.mockResolvedValue({ data: { user: null } })
  })

  it('shows verified invitation context without asking the recipient to choose a role', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(new Response(JSON.stringify({ data: {
      role: 'student',
      email: 'learner@example.com',
      school_name: 'Bright Future Tutorials',
      status: 'pending',
      expires_at: '2099-01-01T00:00:00.000Z',
      metadata: { programme_name: 'WAEC Mathematics', invited_by_name: 'Michael Chen' },
    } }), { status: 200, headers: { 'Content-Type': 'application/json' } })))

    render(<InvitePage />)

    expect(await screen.findByRole('heading', { name: 'Michael has invited you to Kanvise.' })).toBeInTheDocument()
    expect(screen.getByText(/You'll see your lessons, homework and what Michael says after each lesson\./)).toBeInTheDocument()
    expect(screen.getAllByText('WAEC Mathematics').length).toBeGreaterThan(0)
    expect(screen.getAllByText('learner@example.com').length).toBeGreaterThan(0)
    expect(screen.queryByText('Independent tutor')).not.toBeInTheDocument()
    expect(screen.queryByText('Tutoring agency')).not.toBeInTheDocument()
    expect(screen.getByRole('link', { name: 'Continue with Google' })).toHaveAttribute('href', expect.stringContaining('intent=invitation'))
  })

  it('uses safe recovery copy for an invalid link without displaying the API detail', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(new Response(JSON.stringify({
      error: 'database implementation detail',
      code: 'INVITATION_INVALID',
    }), { status: 404, headers: { 'Content-Type': 'application/json' } })))

    render(<InvitePage />)

    expect(await screen.findByRole('heading', { name: 'Invitation unavailable' })).toBeInTheDocument()
    expect(screen.getByText(/isn't valid/i)).toBeInTheDocument()
    expect(screen.queryByText(/database implementation detail/i)).not.toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Try again' })).not.toBeInTheDocument()
  })
})

describe('tutor and team invitation page (AU-07)', () => {
  const respond = (data: Record<string, unknown>) => vi.stubGlobal('fetch', vi.fn().mockResolvedValue(new Response(JSON.stringify({ data }), { status: 200, headers: { 'Content-Type': 'application/json' } })))
  const base = { email: 'nia@example.com', school_name: 'Science Students Academy', status: 'pending', expires_at: '2099-01-01T00:00:00.000Z' }

  beforeEach(() => {
    vi.clearAllMocks()
    getUser.mockResolvedValue({ data: { user: null } })
  })

  it('invites a tutor to teach and a team member to join the team', async () => {
    respond({ ...base, role: 'tutor' })
    const { unmount } = render(<InvitePage />)
    expect(await screen.findByRole('heading', { name: 'Science Students Academy invited you to teach on Kanvise.' })).toBeInTheDocument()
    unmount()
    respond({ ...base, role: 'admin' })
    render(<InvitePage />)
    expect(await screen.findByRole('heading', { name: 'Science Students Academy invited you to join the team.' })).toBeInTheDocument()
    expect(screen.getAllByText('Team member').length).toBeGreaterThan(0)
  })

  it('declines with a quiet link and then says so, with no further actions', async () => {
    const fetchMock = vi.fn(async (url: string) => new Response(JSON.stringify({ data: String(url).includes('/decline') ? { status: 'declined' } : { ...base, role: 'tutor' } }), { status: 200 }))
    vi.stubGlobal('fetch', fetchMock)
    render(<InvitePage />)
    fireEvent.click(await screen.findByRole('button', { name: 'Decline' }))
    // Declining is final, so it is confirmed first.
    fireEvent.click(await screen.findByRole('button', { name: 'Decline invitation' }))
    expect(await screen.findByText("You've declined this invitation.")).toBeInTheDocument()
    const call = fetchMock.mock.calls.find(([url]) => String(url).includes('/auth/invitation/decline')) as unknown as [string, { body: string }]
    expect(JSON.parse(call[1].body)).toEqual({ token: 'valid-invitation-token' })
    expect(screen.queryByRole('button', { name: 'Decline' })).not.toBeInTheDocument()
  })

  it('does not offer Decline on a student invitation', async () => {
    respond({ ...base, role: 'student', metadata: { invited_by_name: 'Michael Chen' } })
    render(<InvitePage />)
    expect(await screen.findByRole('heading', { name: 'Michael has invited you to Kanvise.' })).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Decline' })).not.toBeInTheDocument()
  })

  it.each([
    ['expired', 'This invite has expired. Ask Science Students Academy to send a new one.'],
    ['revoked', 'This invitation was withdrawn.'],
    ['accepted', 'This invitation has already been accepted.'],
    ['declined', "You've declined this invitation."],
  ])('shows the %s link problem', async (status, message) => {
    respond({ ...base, role: 'tutor', status })
    render(<InvitePage />)
    expect(await screen.findByText(message)).toBeInTheDocument()
    if (status === 'accepted') expect(screen.getByRole('link', { name: 'Sign in' })).toBeInTheDocument()
  })
})

describe('student invitation page (SA-01)', () => {
  const respond = (data: Record<string, unknown>) => vi.stubGlobal('fetch', vi.fn().mockResolvedValue(new Response(JSON.stringify({ data }), { status: 200, headers: { 'Content-Type': 'application/json' } })))
  const base = { role: 'student', email: 'casey@example.com', school_name: 'Chen Maths', expires_at: '2099-01-01T00:00:00.000Z', metadata: { invited_by_name: 'Michael Chen' } }

  it('says the invitation has expired and who to ask', async () => {
    respond({ ...base, status: 'expired' })
    render(<InvitePage />)
    expect(await screen.findByText('This invitation has expired. Ask Michael to send a new one.')).toBeInTheDocument()
  })

  it('falls back to "your tutor" when the invitation has no real inviter name', async () => {
    respond({ ...base, status: 'expired', metadata: {} })
    render(<InvitePage />)
    expect(await screen.findByText('This invitation has expired. Ask your tutor to send a new one.')).toBeInTheDocument()
  })
})
