import { cleanup, fireEvent, render, screen, within } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'

vi.mock('next/navigation', () => ({ usePathname: () => '/design-preview/settings', useRouter: () => ({ push: vi.fn(), replace: vi.fn() }), useSearchParams: () => new URLSearchParams() }))
vi.mock('next/link', () => ({ default: ({ href, children, ...rest }: { href: string; children: React.ReactNode }) => <a href={href} {...rest}>{children}</a> }))

import { SettingsPreview } from './settings-preview'

afterEach(cleanup)

/** Every Settings state ID has a URL that renders (12). */
const states: Array<[string, RegExp]> = [
  ['cfg-p', /Your details/],
  ['cfg-s', /Sign out everywhere else/],
  ['cfg-n', /My lesson hasn't started on time/],
  ['cfg-n-blocked', /Notifications are blocked/],
  ['cfg-n-error', /Couldn't load browser notifications\. Try again\./],
  ['cfg-n-save-error', /Couldn't change browser notifications\. Try again\./],
  ['cfg-s-email', /Change your email/],
  ['cfg-s-email-sent', /We sent a link to chidi@newschool\.example\.com/],
  ['cfg-t', /They never delete anything\./],
  ['cfg-l', /Classroom opens for students/],
  ['cfg-a', /Used for times in emails and as the starting timezone for new students\./],
  ['cfg-d', /Export a student's data/],
  ['cfg-d-delete', /Type Casey Davis to confirm/],
  ['cfg-d-delete-typed', /Request Casey's export first/],
  ['cfg-d-delete-error', /Nothing was deleted\. Try again\./],
  ['cfg-search', /settings matching "record"/],
  ['cfg-search-empty', /No settings match "zoom"\./],
  ['cfg-highlight', /Record lessons/],
  ['cfg-loading', /Loading settings/],
  ['cfg-error', /We couldn't load your settings\./],
  ['cfg-list', /PERSONAL/],
]

describe('Settings design preview', () => {
  for (const [state, expected] of states) {
    it(`renders ${state}`, () => {
      render(<SettingsPreview role="admin" state={state} />)
      expect(screen.queryAllByText(expected).length + screen.queryAllByLabelText(expected).length).toBeGreaterThan(0)
    })
  }

  it.each(['admin', 'independent'] as const)('shows the delete dialog for the %s with counts, the same copy for everyone and no block', async (role) => {
    render(<SettingsPreview role={role} state="cfg-d-delete-typed" />)
    const dialog = await screen.findByRole('dialog', { name: "Delete Casey's data" })
    expect(await within(dialog).findByText('4 notes · 2 courses · 12 homework · 3 quizzes')).toBeInTheDocument()
    expect(within(dialog).getByText(/Casey is removed from your students, and everything your account holds about them is deleted/)).toBeInTheDocument()
    expect(within(dialog).getByText(/Casey's name, contact details and sign-in are deleted as well once nothing else in Kanvise depends on them\./)).toBeInTheDocument()
    expect(within(dialog).getByRole('button', { name: 'Delete data' })).toBeEnabled()
    expect(within(dialog).queryByRole('alert')).not.toBeInTheDocument()
    expect(dialog.textContent).not.toMatch(/can't be deleted from here|another account|other account|Remove them from your students instead/i)
  })

  it('keeps the unavailable retry state local to the load-error fixture', () => {
    render(<SettingsPreview role="admin" state="cfg-n-error" />)
    expect(screen.getByText('Browser notifications are temporarily unavailable.')).toBeInTheDocument()
    expect(screen.getByRole('alert')).toHaveTextContent("Couldn't load browser notifications. Try again.")
    fireEvent.click(screen.getByRole('button', { name: 'Try again' }))
    expect(screen.getByText('Browser notifications are temporarily unavailable.')).toBeInTheDocument()
  })

  it('keeps the Browser Push save-error fixture failed when its toggle is pressed', () => {
    render(<SettingsPreview role="admin" state="cfg-n-save-error" />)
    const toggle = screen.getByRole('button', { name: 'Enable browser notifications' })
    expect(screen.getByRole('alert')).toHaveTextContent("Couldn't change browser notifications. Try again.")
    fireEvent.click(toggle)
    expect(screen.getByRole('alert')).toHaveTextContent("Couldn't change browser notifications. Try again.")
  })

  it('keeps Delete data off in cfg-d-delete until the name is typed', async () => {
    render(<SettingsPreview role="admin" state="cfg-d-delete" />)
    const dialog = await screen.findByRole('dialog', { name: "Delete Casey's data" })
    await within(dialog).findByText('4 notes · 2 courses · 12 homework · 3 quizzes')
    expect(within(dialog).getByRole('button', { name: 'Delete data' })).toBeDisabled()
  })

  it('gives an independent tutor the same General fields as an agency admin', () => {
    const labels = (role: 'admin' | 'independent') => {
      const { container, unmount } = render(<SettingsPreview role={role} state="cfg-a" />)
      const text = Array.from(container.querySelectorAll('label, h2, p')).map((node) => node.textContent).filter((text) => /Name|Logo|Country|Currency|Timezone/.test(text ?? '') && (text ?? '').length < 12)
      unmount()
      return text
    }
    expect(labels('independent')).toEqual(labels('admin'))
    expect(labels('independent')).toContain('Logo')
  })

  it('shows an agency tutor only the PERSONAL group', () => {
    render(<SettingsPreview role="tutor" state="cfg-p" />)
    expect(screen.queryByText('LESSONS')).toBeNull()
    expect(screen.queryByText('ACCOUNT')).toBeNull()
    expect(screen.getAllByText('PERSONAL').length).toBeGreaterThan(0)
  })
})
