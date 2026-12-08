import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import InvitePage from './page'
import { clearActiveAccountId, getActiveAccountApp, getActiveAccountId } from '@/lib/account-preference'
import { takeAccountSwitch } from '@/lib/shell-preferences'

const mocks = vi.hoisted(() => ({ router: { replace: vi.fn() }, getUser: vi.fn(), getSession: vi.fn(), signOut: vi.fn(), assign: vi.fn() }))

vi.mock('next/navigation', () => ({
  useRouter: () => mocks.router,
  useSearchParams: () => new URLSearchParams('token=valid-invitation-token'),
}))
vi.mock('@/lib/supabase/client', () => ({
  createClient: () => ({ auth: { getUser: mocks.getUser, getSession: mocks.getSession, signOut: mocks.signOut } }),
}))

const schoolId = '44444444-4444-4444-8444-444444444444'
const base = { sign_in_required: true, email: 'nia@example.com', school_name: 'Science Students Academy', status: 'pending', expires_at: '2099-01-01T00:00:00.000Z' }
const signedInAs = (email: string | null) => mocks.getUser.mockResolvedValue({ data: { user: email ? { email } : null } })

type Handler = (url: string, init?: RequestInit) => { status?: number; body: unknown }
function api(preview: Record<string, unknown>, handlers: Record<string, Handler> = {}) {
  const fetchMock = vi.fn(async (url: string, init?: RequestInit) => {
    const key = Object.keys(handlers).find(path => String(url).endsWith(path))
    const out = key ? handlers[key](String(url), init) : { body: { data: preview } }
    return new Response(JSON.stringify(out.body), { status: out.status ?? 200 })
  })
  vi.stubGlobal('fetch', fetchMock)
  return fetchMock
}
const calls = (fetchMock: ReturnType<typeof vi.fn>, path: string) => fetchMock.mock.calls.filter(([url]) => String(url).endsWith(path)) as unknown as Array<[string, RequestInit]>
const accepted = (role: string) => ({ '/auth/invitation/accept': () => ({ body: { data: { status: 'accepted', role, school_id: schoolId, school_name: 'Science Students Academy' } } }) })

beforeEach(() => {
  vi.restoreAllMocks()
  vi.clearAllMocks()
  clearActiveAccountId()
  takeAccountSwitch()
  mocks.getSession.mockResolvedValue({ data: { session: { access_token: 'session-token' } } })
  mocks.signOut.mockResolvedValue({ error: null })
  vi.spyOn(window, 'location', 'get').mockReturnValue({ ...window.location, assign: mocks.assign } as unknown as Location)
})

describe('invitation for a person who must sign in to answer (AU-07)', () => {
  it.each([
    ['tutor', 'Science Students Academy invited you to teach on Kanvise.'],
    ['admin', 'Science Students Academy invited you to join the team.'],
  ])('signed in as the invited email, a %s invitation offers Accept and Decline and no password form', async (role, title) => {
    signedInAs('Nia@example.com')
    const fetchMock = api({ ...base, role })
    render(<InvitePage />)
    expect(await screen.findByRole('heading', { name: title })).toBeInTheDocument()
    expect(screen.getByText('Accept to join Science Students Academy.')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Accept' })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Decline' })).toBeInTheDocument()
    expect(screen.getByText("Didn't expect this? Decline, or ignore this page. Nothing changes unless you answer.")).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: /Continue with email/ })).not.toBeInTheDocument()
    expect(calls(fetchMock, '/auth/invitation/start')).toHaveLength(0)
  })

  it('Accept posts the link token with the bearer token, selects the new account and opens /dashboard for a tutor', async () => {
    signedInAs('nia@example.com')
    const fetchMock = api({ ...base, role: 'tutor' }, accepted('tutor'))
    render(<InvitePage />)
    fireEvent.click(await screen.findByRole('button', { name: 'Accept' }))

    await waitFor(() => expect(mocks.assign).toHaveBeenCalledWith('/dashboard'))
    const [url, init] = calls(fetchMock, '/auth/invitation/accept')[0]
    expect(url).toMatch(/\/auth\/invitation\/accept$/)
    expect(JSON.parse(String(init.body))).toEqual({ token: 'valid-invitation-token' })
    expect((init.headers as Record<string, string>).Authorization).toBe('Bearer session-token')
    expect(getActiveAccountId()).toBe(schoolId)
    expect(getActiveAccountApp()).toBe('staff')
    expect(takeAccountSwitch()).toBe('Science Students Academy')
  })

  it('a student invitation offers Accept invitation only and opens the student app', async () => {
    signedInAs('nia@example.com')
    api({ ...base, role: 'student', metadata: { invited_by_name: 'Michael Chen' } }, accepted('student'))
    render(<InvitePage />)
    expect(await screen.findByRole('heading', { name: 'Michael has invited you to Kanvise.' })).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Decline' })).not.toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: 'Accept invitation' }))

    await waitFor(() => expect(mocks.assign).toHaveBeenCalledWith('/dashboard/student'))
    expect(getActiveAccountId()).toBe(schoolId)
    expect(getActiveAccountApp()).toBe('student')
  })

  it('a team invitation opens /dashboard with the staff app selected', async () => {
    signedInAs('nia@example.com')
    api({ ...base, role: 'admin' }, accepted('admin'))
    render(<InvitePage />)
    fireEvent.click(await screen.findByRole('button', { name: 'Accept' }))
    await waitFor(() => expect(mocks.assign).toHaveBeenCalledWith('/dashboard'))
    expect(getActiveAccountApp()).toBe('staff')
  })

  it('Decline posts to the decline endpoint and says so', async () => {
    signedInAs('nia@example.com')
    const fetchMock = api({ ...base, role: 'tutor' }, { '/auth/invitation/decline': () => ({ body: { data: { status: 'declined' } } }) })
    render(<InvitePage />)
    fireEvent.click(await screen.findByRole('button', { name: 'Decline' }))
    fireEvent.click(await screen.findByRole('button', { name: 'Decline invitation' }))
    expect(await screen.findByText("You've declined this invitation.")).toBeInTheDocument()
    expect(JSON.parse(String(calls(fetchMock, '/auth/invitation/decline')[0][1].body))).toEqual({ token: 'valid-invitation-token' })
  })

  it('signed out, shows Sign in to accept, never the new-password form, and does not call start', async () => {
    signedInAs(null)
    const fetchMock = api({ ...base, role: 'tutor' })
    render(<InvitePage />)
    const link = await screen.findByRole('link', { name: /Sign in to accept/ })
    expect(link).toHaveAttribute('href', `/auth/login?redirect=${encodeURIComponent('/invite?token=valid-invitation-token')}`)
    expect(screen.queryByRole('button', { name: /Continue with email/ })).not.toBeInTheDocument()
    expect(screen.queryByRole('link', { name: 'Continue with Google' })).not.toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Decline' })).toBeInTheDocument()
    expect(calls(fetchMock, '/auth/invitation/start')).toHaveLength(0)
  })

  it('signed out on a student invitation has Sign in to accept and no Decline', async () => {
    signedInAs(null)
    api({ ...base, role: 'student' })
    render(<InvitePage />)
    expect(await screen.findByRole('link', { name: /Sign in to accept/ })).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Decline' })).not.toBeInTheDocument()
  })

  it('signed in as someone else, names both emails and signs out before continuing', async () => {
    signedInAs('other@example.com')
    const fetchMock = api({ ...base, role: 'tutor' })
    render(<InvitePage />)
    expect(await screen.findByRole('heading', { name: 'This invitation is for a different email.' })).toBeInTheDocument()
    expect(screen.getByText('nia@example.com', { selector: 'span' })).toBeInTheDocument()
    expect(screen.getByText('other@example.com', { selector: 'span' })).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Accept' })).not.toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: /Sign out and continue/ }))

    await waitFor(() => expect(mocks.assign).toHaveBeenCalledWith('/invite?token=valid-invitation-token'))
    expect(mocks.signOut).toHaveBeenCalled()
    expect(calls(fetchMock, '/auth/invitation/accept')).toHaveLength(0)
  })

  it('shows the role conflict in plain words and does not move the person', async () => {
    signedInAs('nia@example.com')
    api({ ...base, role: 'tutor' }, { '/auth/invitation/accept': () => ({ status: 409, body: { error: 'x', code: 'INVITATION_ROLE_CONFLICT' } }) })
    render(<InvitePage />)
    fireEvent.click(await screen.findByRole('button', { name: 'Accept' }))
    expect(await screen.findByText("You're already a student of Science Students Academy. Ask them to use another email for teaching.")).toBeInTheDocument()
    expect(mocks.assign).not.toHaveBeenCalled()
    expect(getActiveAccountId()).toBeNull()
  })

  it('keeps the screen and offers Accept again after a temporary failure', async () => {
    signedInAs('nia@example.com')
    api({ ...base, role: 'tutor' }, { '/auth/invitation/accept': () => ({ status: 503, body: { code: 'INVITATION_UNAVAILABLE' } }) })
    render(<InvitePage />)
    fireEvent.click(await screen.findByRole('button', { name: 'Accept' }))
    expect(await screen.findByText('We could not accept this invitation right now. Try again.')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Accept' })).toBeEnabled()
    expect(mocks.assign).not.toHaveBeenCalled()
  })

  it('moves to the wrong-account screen when the API says the email does not match', async () => {
    signedInAs('nia@example.com')
    api({ ...base, role: 'tutor' }, { '/auth/invitation/accept': () => ({ status: 403, body: { code: 'INVITATION_EMAIL_MISMATCH' } }) })
    render(<InvitePage />)
    fireEvent.click(await screen.findByRole('button', { name: 'Accept' }))
    expect(await screen.findByRole('heading', { name: 'This invitation is for a different email.' })).toBeInTheDocument()
  })

  it('shows the usual expired message for INVITATION_EXPIRED', async () => {
    signedInAs('nia@example.com')
    api({ ...base, role: 'tutor' }, { '/auth/invitation/accept': () => ({ status: 410, body: { code: 'INVITATION_EXPIRED' } }) })
    render(<InvitePage />)
    fireEvent.click(await screen.findByRole('button', { name: 'Accept' }))
    expect(await screen.findByText('This invite has expired. Ask Science Students Academy to send a new one.')).toBeInTheDocument()
  })

  // Failures that trying again cannot change get their own plain message and no retry.
  it.each([
    ['MEMBERSHIP_SUSPENDED', 403, 'Your access to this tutoring agency is suspended. Ask its admin for help.'],
    ['ACCOUNT_UNAVAILABLE', 409, 'This tutoring agency is not available right now.'],
    ['PERSON_NOT_FOUND', 403, 'Your Kanvise profile is not ready to accept this invitation.'],
    ['INVITATION_NOT_PENDING', 409, 'This invitation is no longer available. Ask the person who invited you to check it.'],
  ])('answers %s with its own message, no Try again and no Accept', async (code, status, message) => {
    for (const role of ['tutor', 'student']) {
      cleanup()
      signedInAs('nia@example.com')
      api({ ...base, role }, { '/auth/invitation/accept': () => ({ status, body: { error: 'x', code } }) })
      const { container } = render(<InvitePage />)
      fireEvent.click(await screen.findByRole('button', { name: role === 'student' ? 'Accept invitation' : 'Accept' }))
      expect(await screen.findByText(message)).toBeInTheDocument()
      expect(screen.queryByRole('button', { name: /try again/i })).not.toBeInTheDocument()
      expect(container.textContent).not.toMatch(/Try again|withdrawn|right now\. Try/)
      expect(screen.queryByRole('button', { name: /^Accept/ })).not.toBeInTheDocument()
      // The person is already signed in, so there is nothing to sign in to.
      expect(screen.queryByRole('link', { name: /Sign in/ })).not.toBeInTheDocument()
      expect(container.textContent).not.toMatch(/already use|uses Kanvise|another account|start your|own account/i)
      expect(mocks.assign).not.toHaveBeenCalled()
      expect(getActiveAccountId()).toBeNull()
    }
  })

  it('does not say the link was withdrawn when it is not pending, since it may have been accepted by someone else or declined', async () => {
    signedInAs('nia@example.com')
    api({ ...base, role: 'tutor' }, { '/auth/invitation/accept': () => ({ status: 409, body: { code: 'INVITATION_NOT_PENDING' } }) })
    const { container } = render(<InvitePage />)
    fireEvent.click(await screen.findByRole('button', { name: 'Accept' }))
    await screen.findByText(/no longer available/)
    expect(container.textContent).not.toMatch(/withdrawn/i)
  })

  it('keeps the temporary-failure path for a code it does not know', async () => {
    signedInAs('nia@example.com')
    api({ ...base, role: 'tutor' }, { '/auth/invitation/accept': () => ({ status: 500, body: { code: 'SOMETHING_ELSE' } }) })
    render(<InvitePage />)
    fireEvent.click(await screen.findByRole('button', { name: 'Accept' }))
    expect(await screen.findByText('We could not accept this invitation right now. Try again.')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Accept' })).toBeEnabled()
  })
})

describe('invitation for a person who sets a password', () => {
  it('keeps the new-person path and says nothing about other accounts or signing in', async () => {
    signedInAs(null)
    api({ ...base, sign_in_required: false, role: 'tutor' })
    const { container } = render(<InvitePage />)
    expect(await screen.findByRole('button', { name: /Continue with email/ })).toBeInTheDocument()
    expect(screen.getByRole('link', { name: 'Continue with Google' })).toBeInTheDocument()
    expect(screen.queryByRole('link', { name: 'Sign in' })).not.toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Accept' })).not.toBeInTheDocument()
    expect(container.textContent).not.toMatch(/already use|already have|another account|existing/i)
  })

  it('switches to Sign in to accept when start answers INVITATION_SIGN_IN_REQUIRED', async () => {
    signedInAs(null)
    api({ ...base, sign_in_required: false, role: 'tutor' }, { '/auth/invitation/start': () => ({ status: 409, body: { code: 'INVITATION_SIGN_IN_REQUIRED' } }) })
    render(<InvitePage />)
    fireEvent.click(await screen.findByRole('button', { name: /Continue with email/ }))
    expect(await screen.findByRole('link', { name: /Sign in to accept/ })).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: /Continue with email/ })).not.toBeInTheDocument()
  })
})

describe('invitation text never says whether the person uses Kanvise, and never offers a new account', () => {
  const forbidden = /already use|already have (a|an) (account|sign)|uses Kanvise|existing (account|password|sign)|another account|start your|create your own|own account/i

  it.each([
    ['tutor', true], ['admin', true], ['student', true],
    ['tutor', false], ['admin', false], ['student', false],
  ] as const)('a %s invitation with sign_in_required=%s shows no such wording', async (role, signInRequired) => {
    signedInAs(null)
    api({ ...base, sign_in_required: signInRequired, role, metadata: { invited_by_name: 'Michael Chen' } })
    const { container } = render(<InvitePage />)
    await waitFor(() => expect(container.textContent).toMatch(/invited you/))
    expect(container.textContent).not.toMatch(forbidden)
    expect(screen.queryByRole('link', { name: /start|create/i })).not.toBeInTheDocument()
    if (signInRequired) {
      expect(screen.queryByLabelText(/password/i)).not.toBeInTheDocument()
      expect(screen.queryByRole('button', { name: /Continue with email/ })).not.toBeInTheDocument()
      expect(screen.getByRole('link', { name: /Sign in to accept/ })).toBeInTheDocument()
    }
  })

  it('the signed-in screens show no such wording either', async () => {
    signedInAs('nia@example.com')
    api({ ...base, role: 'student' })
    const { container } = render(<InvitePage />)
    await screen.findByRole('button', { name: 'Accept invitation' })
    expect(container.textContent).not.toMatch(forbidden)
  })

  it('the sign-in-required message from start is neutral', async () => {
    signedInAs(null)
    api({ ...base, sign_in_required: false, role: 'tutor' }, { '/auth/invitation/start': () => ({ status: 409, body: { error: 'Sign in to accept this invitation.', code: 'INVITATION_SIGN_IN_REQUIRED' } }) })
    const { container } = render(<InvitePage />)
    fireEvent.click(await screen.findByRole('button', { name: /Continue with email/ }))
    await screen.findByRole('link', { name: /Sign in to accept/ })
    expect(container.textContent).not.toMatch(forbidden)
  })
})
