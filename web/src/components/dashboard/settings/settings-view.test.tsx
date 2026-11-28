import { cleanup, fireEvent, render, screen, within } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { SettingsView } from './settings-view'

afterEach(cleanup)

function setup(over: Partial<Parameters<typeof SettingsView>[0]> = {}) {
  const props = { isAdmin: true, section: null, onSelect: vi.fn(), query: '', onQuery: vi.fn(), onPickRow: vi.fn(), onJump: vi.fn(), ...over }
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
    expect(within(nav).getAllByRole('button').map((button) => button.textContent)).toEqual(['My profile', 'Sign-in and security', 'How you teach', 'Lessons and classroom', 'General', 'Data and privacy'])
    expect(screen.getByRole('searchbox', { name: 'Find a setting' })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: /Jump to/ })).toBeInTheDocument()
  })

  it('marks the current section and opens the one chosen', () => {
    const props = setup({ section: 'lessons' })
    const nav = screen.getByRole('navigation', { name: 'Settings sections' })
    expect(within(nav).getByRole('button', { name: 'Lessons and classroom' })).toHaveAttribute('aria-current', 'page')
    fireEvent.click(within(nav).getByRole('button', { name: 'General' }))
    expect(props.onSelect).toHaveBeenCalledWith('general')
  })

  it('shows an agency tutor only PERSONAL, and never Billing, Notifications or Kavi', () => {
    setup({ isAdmin: false })
    const nav = screen.getByRole('navigation', { name: 'Settings sections' })
    expect(within(nav).getAllByRole('button').map((button) => button.textContent)).toEqual(['My profile', 'Sign-in and security'])
    expect(within(nav).queryByText('LESSONS')).toBeNull()
    expect(screen.queryByText(/Billing|Notifications|Kavi/)).toBeNull()
  })

  it('lists the cards of the current section under Jump to', () => {
    const props = setup({ section: 'lessons' })
    fireEvent.click(screen.getByRole('button', { name: /Jump to/ }))
    fireEvent.click(screen.getByRole('menuitem', { name: 'Recordings' }))
    expect(props.onJump).toHaveBeenCalledWith('recordings')
    expect(screen.queryByRole('menuitem', { name: 'Lessons' })).toBeNull()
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
