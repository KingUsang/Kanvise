import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { beforeEach, describe, expect, it, vi } from 'vitest'

import { AccountSwitcher } from './account-switcher'
import { clearActiveAccountId, getActiveAccountApp, getActiveAccountId, setActiveAccountId } from '@/lib/account-preference'

const mocks = vi.hoisted(() => ({
  authenticatedApiFetch: vi.fn(),
  replace: vi.fn(),
  assign: vi.fn(),
}))

vi.mock('@/lib/authenticated-fetch', () => ({ authenticatedApiFetch: mocks.authenticatedApiFetch }))
vi.mock('@/config/api', () => ({ getApiUrl: () => 'https://api.example.test' }))
vi.mock('next/navigation', () => ({ usePathname: () => '/dashboard', useRouter: () => ({ replace: mocks.replace }) }))

const firstAccount = { id: 'membership-1', school_id: '11111111-1111-4111-8111-111111111111', role: 'admin', joined_at: '2026-01-01T00:00:00.000Z', school: { id: '11111111-1111-4111-8111-111111111111', name: 'First Account' }, active: true }
const studentAccount = { id: 'membership-3', school_id: '33333333-3333-4333-8333-333333333333', role: 'learner', joined_at: '2026-01-03T00:00:00.000Z', school: { id: '33333333-3333-4333-8333-333333333333', name: 'Maths with Michael' }, active: false }
const secondAccount = { id: 'membership-2', school_id: '22222222-2222-4222-8222-222222222222', role: 'tutor', joined_at: '2026-01-02T00:00:00.000Z', school: { id: '22222222-2222-4222-8222-222222222222', name: 'Second Account' }, active: false }

function response(body: unknown, status = 200) {
  return Promise.resolve(new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } }))
}

function renderSwitcher(queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } })) {
  return { queryClient, ...render(<QueryClientProvider client={queryClient}><AccountSwitcher /></QueryClientProvider>) }
}

describe('AccountSwitcher', () => {
  beforeEach(() => {
    sessionStorage.clear()
    clearActiveAccountId()
    vi.clearAllMocks()
  })

  it('selects the only active membership automatically', async () => {
    mocks.authenticatedApiFetch.mockImplementationOnce(() => response({ data: [secondAccount] }))
    renderSwitcher()

    await waitFor(() => expect(getActiveAccountId()).toBe(secondAccount.school_id))
    expect(await screen.findByText('Second Account')).toBeInTheDocument()
  })

  it('leaves the choice to the person when several memberships exist and nothing is stored', async () => {
    mocks.authenticatedApiFetch.mockImplementationOnce(() => response({ data: [firstAccount, secondAccount] }))
    renderSwitcher()

    expect(await screen.findByText('Choose tutoring account')).toBeInTheDocument()
    await waitFor(() => expect(mocks.authenticatedApiFetch).toHaveBeenCalledOnce())
    expect(getActiveAccountId()).toBeNull()
  })

  it('clears a stored selection that is no longer an active membership', async () => {
    setActiveAccountId('33333333-3333-4333-8333-333333333333')
    mocks.authenticatedApiFetch.mockImplementationOnce(() => response({ data: [firstAccount, secondAccount] }))
    renderSwitcher()

    await waitFor(() => expect(getActiveAccountId()).toBeNull())
  })

  it('lists active accounts and switches without retaining old account cache', async () => {
    mocks.authenticatedApiFetch.mockImplementationOnce(() => response({ data: [firstAccount, secondAccount] }))
      .mockImplementationOnce(() => response({ data: { school_id: secondAccount.school_id } }))
    const { queryClient } = renderSwitcher()
    queryClient.setQueryData(['old-account-data'], { account: firstAccount.school_id })

    fireEvent.click(await screen.findByRole('button', { name: 'Choose tutoring account' }))
    fireEvent.click(await screen.findByRole('option', { name: /Second Account/ }))

    await waitFor(() => expect(getActiveAccountId()).toBe(secondAccount.school_id))
    expect(queryClient.getQueryData(['old-account-data'])).toBeUndefined()
    expect(mocks.authenticatedApiFetch).toHaveBeenCalledWith(expect.stringContaining(`/students/me/centres/${secondAccount.school_id}/select`), expect.objectContaining({ method: 'POST' }))
  })

  it('shows an empty state when no active memberships are available', async () => {
    mocks.authenticatedApiFetch.mockImplementationOnce(() => response({ data: [] }))
    renderSwitcher()

    fireEvent.click(await screen.findByRole('button', { name: 'Choose tutoring account' }))

    expect(await screen.findByText('No active tutoring accounts are available yet.')).toBeInTheDocument()
  })

  it('maps account lookup failures to safe retryable copy', async () => {
    mocks.authenticatedApiFetch.mockImplementationOnce(() => response({ error: 'secret database detail', code: 'CENTRES_UNAVAILABLE' }, 500))
    renderSwitcher()

    fireEvent.click(await screen.findByRole('button', { name: 'Choose tutoring account' }))

    expect(await screen.findByRole('alert')).toHaveTextContent('We could not verify your tutoring accounts. Try again.')
    expect(screen.queryByText('secret database detail')).not.toBeInTheDocument()
  })

  it('keeps the current preference when the selected account is revoked', async () => {
    setActiveAccountId(firstAccount.school_id)
    mocks.authenticatedApiFetch.mockImplementationOnce(() => response({ data: [firstAccount, secondAccount] }))
      .mockImplementationOnce(() => response({ error: 'membership detail', code: 'FORBIDDEN' }, 403))
    renderSwitcher()

    fireEvent.click(await screen.findByRole('button', { name: 'Choose tutoring account' }))
    fireEvent.click(await screen.findByRole('option', { name: /Second Account/ }))

    expect(await screen.findByRole('alert')).toHaveTextContent('That tutoring account is no longer available.')
    expect(getActiveAccountId()).toBe(firstAccount.school_id)
  })

  it('names the role in each account in words, with Student for a learner membership', async () => {
    mocks.authenticatedApiFetch.mockImplementationOnce(() => response({ data: [firstAccount, secondAccount, studentAccount] }))
    renderSwitcher()

    fireEvent.click(await screen.findByRole('button', { name: 'Choose tutoring account' }))

    expect(within(await screen.findByRole('option', { name: /First Account/ })).getByText('Admin')).toBeInTheDocument()
    expect(within(screen.getByRole('option', { name: /Second Account/ })).getByText('Tutor')).toBeInTheDocument()
    expect(within(screen.getByRole('option', { name: /Maths with Michael/ })).getByText('Student')).toBeInTheDocument()
    expect(screen.queryByText(/learner/i)).not.toBeInTheDocument()
  })

  it('opens the student app when the chosen account is a student one, and remembers the app', async () => {
    vi.spyOn(window, 'location', 'get').mockReturnValue({ ...window.location, assign: mocks.assign, search: '' } as unknown as Location)
    setActiveAccountId(firstAccount.school_id, 'admin')
    mocks.authenticatedApiFetch.mockImplementationOnce(() => response({ data: [firstAccount, studentAccount] }))
      .mockImplementationOnce(() => response({ data: { school_id: studentAccount.school_id } }))
    renderSwitcher()

    fireEvent.click(await screen.findByRole('button', { name: 'Choose tutoring account' }))
    fireEvent.click(await screen.findByRole('option', { name: /Maths with Michael/ }))

    await waitFor(() => expect(mocks.assign).toHaveBeenCalledWith('/dashboard/student'))
    expect(getActiveAccountId()).toBe(studentAccount.school_id)
    expect(getActiveAccountApp()).toBe('student')
  })

  it('stays on the page when the chosen account opens the same app', async () => {
    vi.spyOn(window, 'location', 'get').mockReturnValue({ ...window.location, assign: mocks.assign, search: '' } as unknown as Location)
    mocks.authenticatedApiFetch.mockImplementationOnce(() => response({ data: [firstAccount, secondAccount] }))
      .mockImplementationOnce(() => response({ data: { school_id: secondAccount.school_id } }))
    renderSwitcher()

    fireEvent.click(await screen.findByRole('button', { name: 'Choose tutoring account' }))
    fireEvent.click(await screen.findByRole('option', { name: /Second Account/ }))

    await waitFor(() => expect(getActiveAccountApp()).toBe('staff'))
    expect(mocks.assign).not.toHaveBeenCalled()
  })

  it('portals the dropdown to document.body and keeps it inside the viewport from a left sidebar', async () => {
    mocks.authenticatedApiFetch.mockImplementationOnce(() => response({ data: [firstAccount, secondAccount] }))
    const { container } = renderSwitcher()
    const button = await screen.findByRole('button', { name: 'Choose tutoring account' })
    vi.spyOn(button, 'getBoundingClientRect').mockReturnValue({
      top: 120, bottom: 164, left: 100, right: 244, width: 144, height: 44, x: 100, y: 120, toJSON: () => ({}),
    })

    fireEvent.click(button)

    const listbox = await screen.findByRole('listbox', { name: 'Tutoring accounts' })
    expect(container.contains(listbox)).toBe(false)
    expect(listbox.parentElement).toBe(document.body)
    expect(listbox.className).toContain('fixed')
    expect(listbox.className).not.toContain('right-0')
    expect(Number.parseFloat(listbox.style.left)).toBeGreaterThanOrEqual(8)
    expect(Number.parseFloat(listbox.style.top)).toBe(168)
  })

  it('closes on Escape (restoring focus) and on outside pointerdown', async () => {
    mocks.authenticatedApiFetch.mockImplementationOnce(() => response({ data: [firstAccount, secondAccount] }))
    renderSwitcher()
    const button = await screen.findByRole('button', { name: 'Choose tutoring account' })

    fireEvent.click(button)
    expect(await screen.findByRole('listbox', { name: 'Tutoring accounts' })).toBeInTheDocument()

    fireEvent.keyDown(document, { key: 'Escape' })
    expect(screen.queryByRole('listbox', { name: 'Tutoring accounts' })).not.toBeInTheDocument()
    expect(document.activeElement).toBe(button)

    fireEvent.click(button)
    expect(await screen.findByRole('listbox', { name: 'Tutoring accounts' })).toBeInTheDocument()

    fireEvent.pointerDown(document.body)
    expect(screen.queryByRole('listbox', { name: 'Tutoring accounts' })).not.toBeInTheDocument()
  })
})
