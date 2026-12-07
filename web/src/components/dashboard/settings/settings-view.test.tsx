import { cleanup, fireEvent, render, screen, within } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { SettingsView } from './settings-view'

afterEach(cleanup)

function setup(over: Partial<Parameters<typeof SettingsView>[0]> = {}) {
  const props = { isAdmin: true, section: null, onSelect: vi.fn(), query: '', onQuery: vi.fn(), onPickRow: vi.fn(), ...over }
  render(<SettingsView {...props}><p>Section content</p></SettingsView>)
  return props
}

describe('Settings layout (12)', () => {
  it('has the header, group labels and section names', () => {
    setup()
    expect(screen.getByRole('heading', { level: 1, name: 'Settings' })).toBeInTheDocument()
    expect(screen.getByText('Set up Kanvise the way you teach.')).toBeInTheDocument()
    const nav = screen.getByRole('navigation', { name: 'Settings sections' })
    expect(['PERSONAL', 'LESSONS', 'ACCOUNT'].every((label) => within(nav).getByText(label))).toBe(true)
    expect(within(nav).getAllByRole('button').map((button) => button.textContent)).toEqual(['My profile', 'Sign-in and security', 'Notifications', 'How you teach', 'Lessons and classroom', 'Availability', 'Kavi', 'General', 'Data and privacy'])
    expect(screen.getByRole('searchbox', { name: 'Find a setting' })).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: /Jump to/ })).toBeNull()
    expect(screen.queryByText(/Jump to/)).toBeNull()
  })

  it('marks the current section and opens the one chosen', () => {
    const props = setup({ section: 'lessons' })
    const nav = screen.getByRole('navigation', { name: 'Settings sections' })
    expect(within(nav).getByRole('button', { name: 'Lessons and classroom' })).toHaveAttribute('aria-current', 'page')
    fireEvent.click(within(nav).getByRole('button', { name: 'General' }))
    expect(props.onSelect).toHaveBeenCalledWith('general')
  })

  it('shows an agency tutor only PERSONAL, and never Billing or Kavi', () => {
    setup({ isAdmin: false })
    const nav = screen.getByRole('navigation', { name: 'Settings sections' })
    expect(within(nav).getAllByRole('button').map((button) => button.textContent)).toEqual(['My profile', 'Sign-in and security', 'Notifications', 'Availability'])
    expect(within(nav).queryByText('ACCOUNT')).toBeNull()
    expect(screen.queryByText(/Billing|Kavi/)).toBeNull()
  })

  it('replaces the content with a results card that names where each setting lives', () => {
    const props = setup({ section: 'lessons', query: 'record' })
    expect(screen.queryByText('Section content')).toBeNull()
    expect(screen.getByRole('status')).toHaveTextContent(/\d settings matching "record"/)
    const row = screen.getByRole('button', { name: /Record lessons/ })
    expect(row).toHaveTextContent('Lessons and classroom › Recordings')
    fireEvent.click(row)
    expect(props.onPickRow).toHaveBeenCalledWith(expect.objectContaining({ id: 'record-lessons', section: 'lessons' }))
  })

  it('says when nothing matches', () => {
    setup({ query: 'zoom' })
    expect(screen.getByRole('status')).toHaveTextContent('No settings match "zoom".')
  })

  it('gives phones a back arrow once a section is open', () => {
    setup({ section: 'general' })
    expect(screen.getByRole('button', { name: 'Settings' })).toBeInTheDocument()
    expect(screen.getByText('Section content')).toBeInTheDocument()
  })
})
