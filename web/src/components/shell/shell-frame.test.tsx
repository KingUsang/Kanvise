import { act, cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { ChangelogEntry } from '@/content/changelog'
import { ShellFrame } from './shell-frame'
import { NotAvailable } from './not-available'
import type { ShellActions, ShellData } from './types'
import { TourContext, type TourContextValue } from '@/components/tour/tour-context'
import { NO_TOUR, tourSteps } from '@/lib/tour'

vi.mock('next/navigation', () => ({ usePathname: () => '/dashboard' }))

const entries: ChangelogEntry[] = [
  { id: 'new', date: '2026-11-28', sections: { features: [{ name: 'New thing', text: 'Does something.' }] } },
  { id: 'old', date: '2026-11-20', sections: { features: [{ name: 'Old thing', text: 'Did something.' }], fixes: [{ name: 'Fix', text: 'Fixed.' }] } },
]

function adminData(overrides: Partial<ShellData> = {}): ShellData {
  return {
    person: { id: 'p-chidi', name: 'Chidi Okafor', email: 'chidi@example.com', photoUrl: null },
    capabilities: { isAdmin: true, isTutor: true, organisationType: 'centre' },
    account: { id: 'a-1', name: 'Science Students Academy', logoUrl: null },
    accounts: [
      { id: 'a-1', name: 'Science Students Academy', role: 'admin' },
      { id: 'a-2', name: 'Bright Path Tutors', role: 'tutor' },
    ],
    badges: { ungradedQuizzes: 3 },
    ...overrides,
  }
}

const tutorData = (): ShellData => adminData({
  person: { id: 'p-michael', name: 'Michael Chen', email: 'michael@example.com', photoUrl: null },
  capabilities: { isAdmin: false, isTutor: true, organisationType: 'centre' },
  accounts: [{ id: 'a-1', name: 'Science Students Academy', role: 'tutor' }],
})

function actions(overrides: Partial<ShellActions> = {}): ShellActions {
  return {
    switchAccount: vi.fn(async () => undefined),
    signOut: vi.fn(async () => undefined),
    sendFeedback: vi.fn(async () => undefined),
    getPendingUploadCount: vi.fn(async () => 0),
    ...overrides,
  }
}

function renderShell({ data = adminData(), shellActions = actions(), helpUrl, pathname = '/dashboard', initialOverlay }: {
  data?: ShellData
  shellActions?: ShellActions
  helpUrl?: string
  pathname?: string
  initialOverlay?: Parameters<typeof ShellFrame>[0]['initialOverlay']
} = {}, wrap: (children: React.ReactElement) => React.ReactElement = (children) => children) {
  return render(wrap(
    <ShellFrame shellData={data} actions={shellActions} links={{ helpUrl, changelog: entries }} pathname={pathname} initialOverlay={initialOverlay}>
      <h1>Page</h1>
    </ShellFrame>,
  ))
}

function sidebar() {
  return within(screen.getByRole('complementary', { name: 'Sidebar' }))
}

describe('ShellFrame', () => {
  beforeEach(() => window.localStorage.clear())
  afterEach(cleanup)

  it('puts the Kanvise logo and name at the top left of the phone top bar, not the page name', () => {
    renderShell({ pathname: '/dashboard/courses' })
    const bar = screen.getAllByRole('banner').find((header) => header.className.includes('md:hidden'))!
    const brand = within(bar).getByRole('link', { name: 'Kanvise' })
    expect(brand).toHaveAttribute('href', '/dashboard')
    expect(brand.querySelector('img')).not.toBeNull()
    expect(within(bar).queryByText('Courses')).toBeNull()
  })

  it('keeps every desktop sidebar row at 44 px (I29)', () => {
    renderShell()
    for (const link of sidebar().getAllByRole('link', { name: 'Courses' })) {
      expect(link).toHaveClass('min-h-11')
      expect(link.className).not.toMatch(/lg:min-h-9/)
    }
  })

  const tourWith = (hidden: boolean, showAgain = vi.fn()): TourContextValue => {
    const data = { ...NO_TOUR, kind: 'independent' as const, state: { welcomeSeen: true, hidden, finished: false } }
    return { data, steps: tourSteps(data), active: !hidden, startStep: vi.fn(), skipStep: vi.fn(), hide: vi.fn(), showAgain, bookingLink: null }
  }

  it('shows the getting started pill while the tour runs, with nothing extra under Help (23)', () => {
    renderShell({ data: adminData() }, (children) => <TourContext.Provider value={tourWith(false)}>{children}</TourContext.Provider>)
    expect(sidebar().getByRole('link', { name: /Getting started/ })).toHaveAttribute('href', '/dashboard')
    fireEvent.click(sidebar().getByRole('button', { name: /Help/ }))
    expect(screen.queryByRole('menuitem', { name: /getting started|Take the tour/i })).not.toBeInTheDocument()
  })

  it('offers to bring a hidden getting started card back', () => {
    const showAgain = vi.fn()
    renderShell({ data: adminData() }, (children) => <TourContext.Provider value={tourWith(true, showAgain)}>{children}</TourContext.Provider>)
    fireEvent.click(sidebar().getByRole('button', { name: /Help/ }))
    fireEvent.click(screen.getByRole('menuitem', { name: 'Show getting started' }))
    expect(showAgain).toHaveBeenCalled()
  })

  it('shows no pill once there is no tour', () => {
    renderShell({ data: adminData() })
    expect(screen.queryByRole('link', { name: /Getting started/ })).not.toBeInTheDocument()
  })

  it('renders exactly one main landmark with the skip link target', () => {
    renderShell()
    expect(screen.getAllByRole('main')).toHaveLength(1)
    expect(screen.getByRole('main')).toHaveAttribute('id', 'main-content')
    expect(screen.getByRole('link', { name: 'Skip to main content' })).toHaveAttribute('href', '#main-content')
  })

  it('marks the active item with aria-current and the location bar', () => {
    renderShell({ pathname: '/dashboard/lessons/abc' })
    const active = sidebar().getByRole('link', { name: /Lessons/ })
    expect(active).toHaveAttribute('aria-current', 'page')
    expect(active.querySelector('[data-location-bar]')).not.toBeNull()
    const other = sidebar().getByRole('link', { name: 'Dashboard' })
    expect(other).not.toHaveAttribute('aria-current')
    expect(other.querySelector('[data-location-bar]')).toBeNull()
  })

  it('shows the Step 7 Work items while retired items stay hidden', () => {
    renderShell({ data: adminData({ badges: { ungradedQuizzes: 3 } }) })
    for (const label of ['Quizzes', 'Homework']) expect(sidebar().getByRole('link', { name: new RegExp(label) })).toBeInTheDocument()
    for (const label of ['Timetable', 'Question banks']) expect(sidebar().queryByRole('link', { name: new RegExp(label) })).toBeNull()
  })

  it('toggles the collapse button and remembers it on this device', () => {
    renderShell()
    const toggle = sidebar().getByRole('button', { name: 'Collapse sidebar' })
    expect(toggle).toHaveAttribute('aria-expanded', 'true')
    fireEvent.click(toggle)
    const expand = sidebar().getByRole('button', { name: 'Expand sidebar' })
    expect(expand).toHaveAttribute('aria-expanded', 'false')
    expect(window.localStorage.getItem('kanvise:sidebar-collapsed:v1')).toBe('1')
    cleanup()
    renderShell()
    expect(sidebar().getByRole('button', { name: 'Expand sidebar' })).toHaveAttribute('aria-expanded', 'false')
  })

  it('shows Today, Calendar, Lessons, Students and More to an agency admin', () => {
    renderShell()
    const bar = within(screen.getByRole('navigation', { name: 'Bottom bar' }))
    expect(bar.getAllByRole('listitem').map((item) => item.textContent)).toEqual(['Today', 'Calendar', 'Lessons', 'Students', 'More'])
    expect(bar.getByRole('link', { name: 'Today' })).toHaveAttribute('aria-current', 'page')
    expect(bar.getByRole('link', { name: 'Today' }).querySelector('[data-location-bar]')).not.toBeNull()
  })

  it('shows Today, Calendar, Lessons, Students and More to an agency tutor', () => {
    renderShell({ data: tutorData() })
    const bar = within(screen.getByRole('navigation', { name: 'Bottom bar' }))
    expect(bar.getAllByRole('listitem').map((item) => item.textContent)).toEqual(['Today', 'Calendar', 'Lessons', 'Students', 'More'])
  })

  it('opens More as a sheet with every visible group, the account card and the user card', () => {
    renderShell()
    fireEvent.click(within(screen.getByRole('navigation', { name: 'Bottom bar' })).getByRole('button', { name: 'More' }))
    const sheet = within(screen.getByRole('dialog', { name: 'More' }))
    for (const label of ['Dashboard', 'Calendar', 'Lessons', 'Courses', 'Students', 'Tutors', 'Team', 'Homework', 'Quizzes', 'Resources', 'Settings', 'Payments']) {
      expect(sheet.getByRole('link', { name: label })).toBeInTheDocument()
    }
    for (const group of ['People', 'Work', 'Library', 'Account']) expect(sheet.getByText(group)).toBeInTheDocument()
    for (const gone of ['Timetable', 'Question banks']) expect(sheet.queryByText(gone)).toBeNull()
    expect(sheet.getByRole('button', { name: /switch tutoring account/i })).toBeInTheDocument()
    expect(sheet.getByRole('button', { name: /Chidi Okafor/ })).toBeInTheDocument()
    // Recordings ships in step 5 (spec 17), so it is a linked Library item now.
    expect(sheet.getByRole('link', { name: /Recordings/ })).toHaveAttribute('href', '/dashboard/recordings')
  })

  it('hides Help guide when there is no help site', () => {
    renderShell()
    fireEvent.click(sidebar().getByRole('button', { name: 'Help, new updates' }))
    const menu = within(screen.getByRole('menu'))
    expect(menu.queryByRole('menuitem', { name: /Help guide/ })).toBeNull()
    expect(menu.getByRole('menuitem', { name: /What's new/ })).toHaveTextContent('New')
    expect(menu.getByRole('menuitem', { name: /Privacy policy/ })).toHaveAttribute('href', '/privacy')
  })

  it('shows Help guide in a new tab when the help site is set', () => {
    renderShell({ helpUrl: 'https://help.example.com' })
    fireEvent.click(sidebar().getByRole('button', { name: /^Help/ }))
    expect(screen.getByRole('menuitem', { name: /Help guide/ })).toHaveAttribute('target', '_blank')
  })

  it('clears the unread dot when What\'s new opens', () => {
    renderShell()
    fireEvent.click(sidebar().getByRole('button', { name: 'Help, new updates' }))
    fireEvent.click(screen.getByRole('menuitem', { name: /What's new/ }))
    const dialog = within(screen.getByRole('dialog', { name: "What's new" }))
    expect(dialog.getAllByText('Recent updates to Kanvise').length).toBeGreaterThan(0)
    expect(dialog.getByText('Old thing', { exact: false, selector: 'strong' })).not.toBeVisible()
    fireEvent.click(dialog.getByRole('button', { name: /20 November/ }))
    expect(dialog.getByText('1 feature, 1 fix', { exact: false })).toBeInTheDocument()
    expect(dialog.queryByText('See the full changelog')).toBeNull()
    expect(window.localStorage.getItem('kanvise:whats-new-read:v1:p-chidi')).toBe('new')
    expect(sidebar().getByRole('button', { name: 'Help' })).toBeInTheDocument()
  })

  it('keeps Send disabled until something is typed, and keeps the text when sending fails', async () => {
    const sendFeedback = vi.fn(async () => { throw new Error('nope') })
    renderShell({ shellActions: actions({ sendFeedback }), initialOverlay: 'feedback' })
    const dialog = within(screen.getByRole('dialog', { name: 'Share feedback' }))
    const send = dialog.getByRole('button', { name: 'Send' })
    expect(send).toBeDisabled()
    fireEvent.change(dialog.getByLabelText('Message'), { target: { value: 'The calendar is great' } })
    expect(send).toBeEnabled()
    await act(async () => { fireEvent.click(send) })
    expect(sendFeedback).toHaveBeenCalledWith('The calendar is great')
    expect(await dialog.findByRole('alert')).toHaveTextContent("We couldn't send that. Try again in a moment.")
    expect(dialog.getByLabelText('Message')).toHaveValue('The calendar is great')
  })

  it('closes Share feedback after sending', async () => {
    renderShell({ initialOverlay: 'feedback' })
    fireEvent.change(screen.getByLabelText('Message'), { target: { value: 'Thanks' } })
    await act(async () => { fireEvent.click(screen.getByRole('button', { name: 'Send' })) })
    await waitFor(() => expect(screen.queryByRole('dialog', { name: 'Share feedback' })).toBeNull())
  })

  it('signs out at once when nothing is waiting to upload', async () => {
    const shellActions = actions()
    renderShell({ shellActions })
    fireEvent.click(sidebar().getByRole('button', { name: /Chidi Okafor/ }))
    expect(screen.getByRole('menu')).toHaveTextContent('chidi@example.com')
    expect(screen.getByRole('menuitem', { name: 'My profile' })).toHaveAttribute('href', '/dashboard/profile')
    await act(async () => { fireEvent.click(screen.getByRole('menuitem', { name: 'Sign out' })) })
    expect(shellActions.signOut).toHaveBeenCalled()
    expect(screen.queryByRole('alertdialog')).toBeNull()
  })

  it('asks before signing out when changes have not uploaded', async () => {
    const shellActions = actions({ getPendingUploadCount: vi.fn(async () => 2) })
    renderShell({ shellActions })
    fireEvent.click(sidebar().getByRole('button', { name: /Chidi Okafor/ }))
    await act(async () => { fireEvent.click(screen.getByRole('menuitem', { name: 'Sign out' })) })
    const alert = within(screen.getByRole('alertdialog'))
    expect(alert.getByText("Some changes haven't uploaded yet. Sign out anyway?")).toBeInTheDocument()
    expect(alert.getByText("They'll be lost from this device.")).toBeInTheDocument()
    expect(shellActions.signOut).not.toHaveBeenCalled()
    fireEvent.click(alert.getByRole('button', { name: 'Stay signed in' }))
    expect(screen.queryByRole('alertdialog')).toBeNull()
    expect(shellActions.signOut).not.toHaveBeenCalled()
  })

  it('drops the waiting changes only after Sign out anyway', async () => {
    const order: string[] = []
    const shellActions = actions({
      getPendingUploadCount: vi.fn(async () => 1),
      discardPendingUploads: vi.fn(async () => { order.push('discard') }),
      signOut: vi.fn(async () => { order.push('sign-out') }),
    })
    renderShell({ shellActions })
    fireEvent.click(sidebar().getByRole('button', { name: /Chidi Okafor/ }))
    await act(async () => { fireEvent.click(screen.getByRole('menuitem', { name: 'Sign out' })) })
    expect(shellActions.discardPendingUploads).not.toHaveBeenCalled()
    await act(async () => { fireEvent.click(within(screen.getByRole('alertdialog')).getByRole('button', { name: 'Sign out anyway' })) })
    expect(order).toEqual(['discard', 'sign-out'])
  })

  it('does not drop anything when nothing is waiting', async () => {
    const shellActions = actions({ discardPendingUploads: vi.fn(async () => undefined) })
    renderShell({ shellActions })
    fireEvent.click(sidebar().getByRole('button', { name: /Chidi Okafor/ }))
    await act(async () => { fireEvent.click(screen.getByRole('menuitem', { name: 'Sign out' })) })
    expect(shellActions.signOut).toHaveBeenCalled()
    expect(shellActions.discardPendingUploads).not.toHaveBeenCalled()
  })

  it('shows the offline banner above the page content, not at the bottom', () => {
    const { rerender } = render(
      <ShellFrame shellData={adminData()} actions={actions()} links={{ changelog: entries }} pathname="/dashboard" offlineBanner={{ mode: 'offline', count: 0 }}>
        <h1>Page</h1>
      </ShellFrame>,
    )
    const banner = screen.getByText("You're offline. Changes are saved on this device and will upload when you're back.")
    const main = screen.getByRole('main')
    expect(banner.compareDocumentPosition(main) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy()
    rerender(
      <ShellFrame shellData={adminData()} actions={actions()} links={{ changelog: entries }} pathname="/dashboard" offlineBanner={{ mode: 'reconnecting', count: 1 }}>
        <h1>Page</h1>
      </ShellFrame>,
    )
    expect(screen.getByText('Back online. Uploading 1 change…')).toBeInTheDocument()
  })

  it('switches account from the account card', async () => {
    const shellActions = actions()
    renderShell({ shellActions })
    fireEvent.click(sidebar().getByRole('button', { name: /switch tutoring account/i }))
    const menu = within(screen.getByRole('menu', { name: 'Switch tutoring account' }))
    expect(menu.getByRole('menuitem', { name: /Science Students Academy/ })).toHaveTextContent('(current)')
    fireEvent.click(menu.getByRole('menuitem', { name: /Bright Path Tutors/ }))
    expect(shellActions.switchAccount).toHaveBeenCalledWith(expect.objectContaining({ id: 'a-2' }))
  })

  it('always shows the chevron and opens the switcher for tutors and admins, even with one account (SH-02)', () => {
    renderShell({ data: tutorData() })
    const card = sidebar().getByRole('button', { name: /switch tutoring account/i })
    expect(card.querySelector('svg')).not.toBeNull()
    expect(sidebar().getByText('Tutoring agency')).toBeInTheDocument()
    expect(sidebar().getByText('Tutor · Science Students Academy')).toBeInTheDocument()
    fireEvent.click(card)
    const menu = within(screen.getByRole('menu', { name: 'Switch tutoring account' }))
    expect(menu.getAllByRole('menuitem')).toHaveLength(1)
    expect(menu.getByText('(current)')).toBeInTheDocument()
  })

  it('puts Create another account at the bottom of the switcher (SH-07)', () => {
    const createAccount = vi.fn()
    renderShell({ data: adminData(), shellActions: actions({ createAccount }) })
    fireEvent.click(sidebar().getByRole('button', { name: /switch tutoring account/i }))
    const items = within(screen.getByRole('menu', { name: 'Switch tutoring account' })).getAllByRole('menuitem')
    expect(items.map((item) => item.textContent)).toEqual(expect.arrayContaining(['Create another account']))
    expect(items[items.length - 1]).toHaveTextContent('Create another account')
    fireEvent.click(items[items.length - 1])
    expect(createAccount).toHaveBeenCalled()
  })

  it('leaves Create another account out when it is not offered', () => {
    renderShell({ data: adminData() })
    fireEvent.click(sidebar().getByRole('button', { name: /switch tutoring account/i }))
    expect(screen.queryByRole('menuitem', { name: 'Create another account' })).toBeNull()
  })

  it('shows Switch role in the account menu only for someone who holds both roles, with the active one ticked (SH-06)', () => {
    const switchRole = vi.fn(async () => undefined)
    renderShell({ data: adminData({ roles: { active: 'admin', available: ['admin', 'tutor'] } }), shellActions: actions({ switchRole }) })
    fireEvent.click(sidebar().getByRole('button', { name: /Chidi Okafor/ }))
    const menu = within(screen.getByRole('menu', { name: 'Account menu' }))
    expect(menu.getByText('Switch role')).toBeInTheDocument()
    expect(menu.getByRole('menuitem', { name: /Admin/ })).toHaveTextContent('(current)')
    expect(menu.getByRole('menuitem', { name: 'Tutor' })).not.toHaveTextContent('(current)')
    fireEvent.click(menu.getByRole('menuitem', { name: 'Tutor' }))
    expect(switchRole).toHaveBeenCalledWith('tutor')
  })

  it('hides Switch role for someone with one role', () => {
    renderShell({ data: adminData({ roles: { active: 'admin', available: ['admin'] } }), shellActions: actions({ switchRole: vi.fn(async () => undefined) }) })
    fireEvent.click(sidebar().getByRole('button', { name: /Chidi Okafor/ }))
    expect(screen.queryByText('Switch role')).toBeNull()
  })

  it('shows the active role on the user card for someone who holds both (SH-02)', () => {
    renderShell({ data: adminData({ capabilities: { isAdmin: false, isTutor: true, organisationType: 'centre' }, roles: { active: 'tutor', available: ['admin', 'tutor'] } }) })
    expect(sidebar().getByText('Tutor · Science Students Academy')).toBeInTheDocument()
  })

  it('labels an independent tutor\'s account and shows their email', () => {
    renderShell({ data: adminData({
      person: { id: 'p-alex', name: 'Alex Thompson', email: 'alex@example.com', photoUrl: null },
      capabilities: { isAdmin: true, isTutor: true, organisationType: 'independent' },
      account: { id: 'a-3', name: 'Alex Thompson Tutoring', logoUrl: null },
      accounts: [{ id: 'a-3', name: 'Alex Thompson Tutoring', role: 'admin' }],
    }) })
    expect(sidebar().getByText('Your tutoring')).toBeInTheDocument()
    expect(sidebar().getByText('alex@example.com')).toBeInTheDocument()
    expect(sidebar().queryByRole('link', { name: 'Tutors' })).toBeNull()
  })

  it('shows skeleton rows while access is loading', () => {
    renderShell({ data: adminData({ loading: true }) })
    expect(sidebar().getByRole('status', { name: 'Loading the menu' })).toBeInTheDocument()
  })

  it('shows the signed-out dialog without a way to dismiss it', () => {
    render(
      <ShellFrame shellData={adminData()} actions={actions()} links={{ changelog: entries }} signedOut signInHref="/auth/login?redirect=%2Fdashboard">
        <p>Work in progress</p>
      </ShellFrame>,
    )
    const dialog = within(screen.getByRole('alertdialog', { name: "You've been signed out" }))
    expect(dialog.getByRole('link', { name: 'Sign in again' })).toHaveAttribute('href', '/auth/login?redirect=%2Fdashboard')
    expect(dialog.queryByRole('button', { name: 'Close' })).toBeNull()
    fireEvent.keyDown(document, { key: 'Escape' })
    expect(screen.getByRole('alertdialog')).toBeInTheDocument()
  })

  it('sets the bottom offset marker for toasts while the bottom bar shows', () => {
    renderShell()
    expect(document.documentElement.dataset.shellBottomBar).toBe('visible')
    cleanup()
    expect(document.documentElement.dataset.shellBottomBar).toBeUndefined()
  })
})

describe('NotAvailable', () => {
  afterEach(cleanup)

  it('uses the admin-only title for admin routes', () => {
    render(<NotAvailable reason="admin" />)
    expect(screen.getByRole('heading', { level: 1 })).toHaveTextContent('This page is for admins')
    expect(screen.getByRole('link', { name: 'Go to dashboard' })).toHaveAttribute('href', '/dashboard')
  })

  it('leaves out the admin line for independent tutors', () => {
    render(<NotAvailable independent />)
    expect(screen.getByRole('heading', { level: 1 })).toHaveTextContent("We can't show this page")
    expect(screen.getByText(/It may have been removed, or it belongs to someone else\./)).not.toHaveTextContent('ask your admin')
  })

  it('asks agency staff to check with their admin', () => {
    render(<NotAvailable />)
    expect(screen.getByText(/ask your admin/)).toBeInTheDocument()
  })
})
