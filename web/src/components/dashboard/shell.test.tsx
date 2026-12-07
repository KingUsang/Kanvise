import { act, cleanup, fireEvent, render, screen, within } from '@testing-library/react'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

const mocks = vi.hoisted(() => ({
  pathname: '/dashboard',
  session: { data: undefined as unknown, isPending: false, isError: false, isSuccess: false, refetch: vi.fn() },
}))

vi.mock('next/navigation', () => ({ usePathname: () => mocks.pathname, useRouter: () => ({ push: vi.fn() }) }))
// The tour has its own tests; here it stays out of the way of the shell.
vi.mock('@/lib/tour-api', () => ({ useTourQuery: () => ({ data: undefined }), sendTourEvent: vi.fn(async () => undefined) }))
vi.mock('@/lib/dashboard-session', () => ({ useDashboardSession: () => mocks.session }))
vi.mock('@/components/account/account-switcher', () => ({
  AccountSwitcherError: class extends Error {},
  switchAccountOnServer: vi.fn(),
  useAccountMemberships: () => ({ data: [], selected: { school_id: '11111111-1111-4111-8111-111111111111', school: { name: 'Science Students Academy' } } }),
}))
vi.mock('@/lib/supabase/client', () => ({
  createClient: () => ({ auth: { onAuthStateChange: () => ({ data: { subscription: { unsubscribe: () => undefined } } }) } }),
}))
vi.mock('@/lib/authenticated-fetch', () => ({
  SESSION_ENDED_EVENT: 'kanvise:session-ended',
  authenticatedApiFetch: vi.fn(async () => new Response(JSON.stringify({ data: { count: 0 } }))),
}))

import { DashboardShell } from './shell'

function sessionFor(capabilities: Record<string, unknown>, view: { canTeach: boolean; active: 'admin' | 'tutor'; available: Array<'admin' | 'tutor'> } = { canTeach: false, active: 'tutor', available: ['tutor'] }) {
  return {
    data: {
      token: 't',
      capabilities,
      view,
      user: { id: 'p-1', first_name: 'Michael', last_name: 'Chen', email: 'michael@example.com', photo_url: null },
      account: { name: 'Science Students Academy', logo_url: null },
    },
    isPending: false,
    isError: false,
    isSuccess: true,
    refetch: vi.fn(),
  }
}

function renderShell(role = 'tutor', setupRequired = false) {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } })
  return render(
    <QueryClientProvider client={client}>
      <DashboardShell user={{ first_name: 'Michael', last_name: 'Chen', role, email: 'michael@example.com' }} setupRequired={setupRequired}>
        <p>Page content</p>
      </DashboardShell>
    </QueryClientProvider>,
  )
}

describe('DashboardShell', () => {
  beforeEach(() => {
    mocks.pathname = '/dashboard'
    mocks.session = sessionFor({ isAdmin: false, isTutor: true, organisationType: 'centre' })
  })
  afterEach(cleanup)

  it('renders the page inside the shell', () => {
    renderShell()
    expect(within(screen.getByRole('main')).getByText('Page content')).toBeInTheDocument()
    expect(screen.getByText('Tutor · Science Students Academy')).toBeInTheDocument()
  })

  it('shows Not available in place for an admin-only page instead of redirecting', () => {
    mocks.pathname = '/dashboard/tutors'
    renderShell()
    const main = within(screen.getByRole('main'))
    expect(main.getByRole('heading', { level: 1 })).toHaveTextContent('This page is for admins')
    expect(main.queryByText('Page content')).toBeNull()
  })

  it('refuses admin pages to a tutor before access has loaded', () => {
    mocks.pathname = '/dashboard/payments'
    mocks.session = { data: undefined, isPending: true, isError: false, isSuccess: false, refetch: vi.fn() }
    renderShell()
    expect(within(screen.getByRole('main')).getByRole('heading', { level: 1 })).toHaveTextContent('This page is for admins')
  })

  it('shows the shell error state when access cannot be loaded', () => {
    const refetch = vi.fn()
    mocks.session = { data: undefined, isPending: false, isError: true, isSuccess: false, refetch }
    renderShell()
    const main = within(screen.getByRole('main'))
    expect(main.getByRole('alert')).toHaveTextContent("We couldn't load this.")
    main.getByRole('button', { name: 'Try again' }).click()
    expect(refetch).toHaveBeenCalled()
    expect(screen.getByRole('complementary', { name: 'Sidebar' })).toBeInTheDocument()
  })

  it('keeps the page and asks to sign in again when the sign-in ends', () => {
    mocks.pathname = '/dashboard/classes'
    renderShell()
    act(() => { window.dispatchEvent(new Event('kanvise:session-ended')) })
    const dialog = within(screen.getByRole('alertdialog', { name: "You've been signed out" }))
    expect(dialog.getByRole('link', { name: 'Sign in again' })).toHaveAttribute('href', '/auth/login?redirect=%2Fdashboard%2Fclasses')
    expect(screen.getByText('Page content')).toBeInTheDocument()
  })

  it('shows only the setup item to a new agency admin', () => {
    mocks.pathname = '/dashboard/school-setup'
    renderShell('admin', true)
    const sidebar = within(screen.getByRole('complementary', { name: 'Sidebar' }))
    expect(sidebar.getAllByRole('link').filter((link) => link.getAttribute('href') !== '/dashboard').map((link) => link.textContent)).toEqual(['Set up tutoring agency'])
    const bar = within(screen.getByRole('navigation', { name: 'Bottom bar' }))
    expect(bar.getAllByRole('link').map((link) => link.textContent)).toEqual(['Set up tutoring agency'])
  })
})

describe('DashboardShell roles (SH-06)', () => {
  const account = '11111111-1111-4111-8111-111111111111'
  const location = window.location
  const assign = vi.fn()
  beforeEach(() => {
    mocks.pathname = '/dashboard'
    window.localStorage.clear()
    window.sessionStorage.clear()
    assign.mockClear()
    Object.defineProperty(window, 'location', { configurable: true, value: { ...location, assign, pathname: '/dashboard/tutors', search: '' } })
  })
  afterEach(() => {
    cleanup()
    Object.defineProperty(window, 'location', { configurable: true, value: location })
  })

  it('switches to the Tutor view, remembers it on this device and reloads', async () => {
    mocks.session = sessionFor({ isAdmin: true, isTutor: true, organisationType: 'centre' }, { canTeach: true, active: 'admin', available: ['admin', 'tutor'] })
    renderShell('admin')
    fireEvent.click(within(screen.getByRole('complementary', { name: 'Sidebar' })).getByRole('button', { name: /Michael Chen/ }))
    await act(async () => { fireEvent.click(screen.getByRole('menuitem', { name: 'Tutor' })) })
    expect(window.localStorage.getItem(`kanvise:view:v1:${account}`)).toBe('tutor')
    expect(window.sessionStorage.getItem('kanvise:role-switched:v1')).toBe('tutor')
    expect(assign).toHaveBeenCalledWith('/dashboard')
  })

  it('shows the toast once after the reload', () => {
    window.sessionStorage.setItem('kanvise:role-switched:v1', 'tutor')
    mocks.session = sessionFor({ isAdmin: false, isTutor: true, organisationType: 'centre' }, { canTeach: true, active: 'tutor', available: ['admin', 'tutor'] })
    renderShell('admin')
    expect(window.sessionStorage.getItem('kanvise:role-switched:v1')).toBeNull()
  })

  it('opens a link that needs the other role by switching to it', async () => {
    mocks.pathname = '/dashboard/tutors'
    mocks.session = sessionFor({ isAdmin: false, isTutor: true, organisationType: 'centre' }, { canTeach: true, active: 'tutor', available: ['admin', 'tutor'] })
    renderShell('admin')
    await act(async () => undefined)
    expect(window.localStorage.getItem(`kanvise:view:v1:${account}`)).toBeNull()
    expect(assign).toHaveBeenCalledWith('/dashboard/tutors')
  })

  it('shows Not available when the person holds neither role the page needs', () => {
    mocks.pathname = '/dashboard/tutors'
    mocks.session = sessionFor({ isAdmin: false, isTutor: true, organisationType: 'centre' }, { canTeach: false, active: 'tutor', available: ['tutor'] })
    renderShell()
    expect(within(screen.getByRole('main')).getByRole('heading', { level: 1 })).toHaveTextContent('This page is for admins')
    expect(assign).not.toHaveBeenCalled()
  })
})
