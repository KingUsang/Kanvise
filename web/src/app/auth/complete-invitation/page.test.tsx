import { fireEvent, render, screen, waitFor } from '@testing-library/react'
import { beforeEach, describe, expect, it, vi } from 'vitest'

const auth = vi.hoisted(() => ({
  getUser: vi.fn(), updateUser: vi.fn(), getSession: vi.fn(), refreshSession: vi.fn(),
}))
vi.mock('next/navigation', () => ({ useSearchParams: () => new URLSearchParams('token=student-token') }))
vi.mock('@/lib/supabase/client', () => ({ createClient: () => ({ auth }) }))

import CompleteInvitationPage from './page'

const student = { role: 'student', email: 'casey@example.com', school_name: 'Chen Maths', status: 'pending', metadata: { first_name: 'Casey', last_name: 'Davis', invited_by_name: 'Michael Chen' } }
const assign = vi.fn()

function respond(data: Record<string, unknown>, activate = true) {
  const fetchMock = vi.fn(async (url: string) => String(url).endsWith('/auth/invitation/preview')
    ? new Response(JSON.stringify({ data }), { status: 200 })
    : new Response('{}', { status: activate ? 200 : 500 }))
  vi.stubGlobal('fetch', fetchMock)
  return fetchMock
}

describe('complete invitation for a student (SA-01)', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    vi.stubEnv('NEXT_PUBLIC_API_URL', 'https://api.test')
    Object.defineProperty(window, 'location', { value: { ...window.location, assign }, configurable: true })
    window.matchMedia = ((query: string) => ({ matches: query.includes('reduce'), media: query, addEventListener: vi.fn(), removeEventListener: vi.fn() })) as unknown as typeof window.matchMedia
    auth.getUser.mockResolvedValue({ data: { user: { email: 'casey@example.com', user_metadata: { first_name: 'Casey', last_name: 'Davis' } } } })
    auth.updateUser.mockResolvedValue({ error: null })
    auth.getSession.mockResolvedValue({ data: { session: { access_token: 'token' } } })
    auth.refreshSession.mockResolvedValue({ data: { session: { access_token: 'fresh' } }, error: null })
  })

  it('sets the password, activates the student, welcomes them as Kavi and goes to Home on Let\'s go', async () => {
    const fetchMock = respond(student)
    render(<CompleteInvitationPage />)
    expect(await screen.findByRole('heading', { name: 'Set your password' })).toBeInTheDocument()
    expect(screen.getByLabelText('Name')).toHaveValue('Casey Davis')
    expect(screen.getByLabelText('Email')).toHaveValue('casey@example.com')
    fireEvent.change(screen.getByLabelText('Password'), { target: { value: 'Secret123' } })
    fireEvent.click(screen.getByRole('button', { name: /Create account/ }))

    expect(await screen.findByText("Hi Casey, I'm Kavi. This is where your lessons with Michael live.")).toBeInTheDocument()
    expect(auth.updateUser).toHaveBeenCalledWith({ password: 'Secret123', data: { first_name: 'Casey', last_name: 'Davis' } })
    const activate = (fetchMock.mock.calls as unknown as Array<[string, RequestInit]>).find(([url]) => String(url).endsWith('/auth/profile/activate'))!
    expect(JSON.parse(activate[1].body as string)).toEqual({ first_name: 'Casey', last_name: 'Davis', account_invitation_token: 'student-token' })
    expect(assign).not.toHaveBeenCalled()
    fireEvent.click(await screen.findByRole('button', { name: "Let's go" }))
    expect(assign).toHaveBeenCalledWith('/dashboard/student')
  })

  it('keeps the form and shows a plain error when the account cannot be created', async () => {
    respond(student, false)
    render(<CompleteInvitationPage />)
    await screen.findByRole('heading', { name: 'Set your password' })
    fireEvent.change(screen.getByLabelText('Password'), { target: { value: 'Secret123' } })
    fireEvent.click(screen.getByRole('button', { name: /Create account/ }))
    await waitFor(() => expect(screen.getByRole('alert')).toHaveTextContent("We couldn't finish accepting this invitation right now. Try again."))
    expect(screen.queryByText(/I'm Kavi/)).not.toBeInTheDocument()
  })

  it('says the invitation has expired and who to ask', async () => {
    respond({ ...student, status: 'expired' })
    render(<CompleteInvitationPage />)
    expect(await screen.findByText('This invitation has expired. Ask Michael to send a new one.')).toBeInTheDocument()
  })

  it('still asks tutors and team members for the longer form and validates inline on submit', async () => {
    respond({ ...student, role: 'tutor' })
    render(<CompleteInvitationPage />)
    expect(await screen.findByRole('heading', { name: 'Complete your account creation' })).toBeInTheDocument()
    expect(screen.getByLabelText('Confirm password')).toBeInTheDocument()
    fireEvent.change(screen.getByLabelText('Full name'), { target: { value: 'Casey' } })
    fireEvent.change(screen.getByLabelText('Create password'), { target: { value: 'short' } })
    fireEvent.change(screen.getByLabelText('Confirm password'), { target: { value: 'different' } })
    const submit = screen.getByRole('button', { name: /Complete account/ })
    expect(submit).not.toBeDisabled()
    fireEvent.click(submit)
    expect(screen.getByText('Enter both your first and last name.')).toBeInTheDocument()
    expect(screen.getByText('Passwords do not match.')).toBeInTheDocument()
    expect(auth.updateUser).not.toHaveBeenCalled()
  })
})
