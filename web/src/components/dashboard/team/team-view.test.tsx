import { cleanup, fireEvent, render, screen, within } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import type { StaffRow } from '@/lib/team-api'
import { TeamView, teamRowActions } from './team-view'

afterEach(cleanup)

const row = (over: Partial<StaffRow> = {}): StaffRow => ({
  id: 'a-1', kind: 'person', first_name: 'Michael', last_name: 'Chen', email: 'michael@example.com', timezone: null, status: 'active', expired: false,
  is_admin: true, teaches: false, is_you: false, courses: [], invited_at: null, ...over,
})

describe('Team (TM-07)', () => {
  it('has no Remove on your own row or the only admin', () => {
    expect(teamRowActions(row({ is_you: true }), 3)).toEqual([])
    expect(teamRowActions(row(), 1)).toEqual([])
    expect(teamRowActions(row(), 2)).toEqual(['remove'])
  })

  it('offers Resend invite while not accepted and Invite again after a decline', () => {
    expect(teamRowActions(row({ kind: 'invitation', status: 'invited' }), 2)).toEqual(['resend', 'remove'])
    expect(teamRowActions(row({ kind: 'invitation', status: 'declined' }), 2)).toEqual(['invite-again', 'remove'])
  })

  it('shows the header, the chips and the actions as text buttons', () => {
    const onAction = vi.fn()
    const rows = [
      row({ is_you: true, teaches: true }),
      row({ id: 'a-2', first_name: 'Ada', last_name: 'Obi', email: 'ada@example.com' }),
      row({ id: 'i-1', kind: 'invitation', status: 'invited', first_name: 'Nia', last_name: 'Obi', email: 'nia@example.com' }),
    ]
    render(<TeamView state={{ kind: 'ready', rows }} agencyName="Science Students Academy" onAdd={vi.fn()} onRetry={vi.fn()} onAction={onAction} />)
    expect(screen.getByText('The admins who run Science Students Academy. Admins can see and change everything in the agency.')).toBeInTheDocument()
    expect(screen.getAllByRole('button', { name: /Add team member/ }).length).toBeGreaterThan(0)
    const table = within(screen.getByRole('table', { name: 'Team' }))
    expect(table.getByText('You')).toBeInTheDocument()
    expect(table.getByText('Teaches too')).toBeInTheDocument()
    expect(table.getByText('Invite not accepted')).toBeInTheDocument()
    expect(table.queryByRole('button', { name: 'Remove Michael Chen' })).not.toBeInTheDocument()
    fireEvent.click(table.getByRole('button', { name: 'Remove Ada Obi' }))
    expect(onAction).toHaveBeenCalledWith('remove', expect.objectContaining({ id: 'a-2' }))
    expect(table.getByRole('button', { name: 'Resend invite Nia Obi' })).toBeInTheDocument()
  })

  it('shows skeleton rows while loading and an error with Try again', () => {
    const onRetry = vi.fn()
    const { rerender } = render(<TeamView state={{ kind: 'loading' }} agencyName="" onAdd={vi.fn()} onRetry={onRetry} onAction={vi.fn()} />)
    expect(screen.getByRole('status', { name: 'Loading team' })).toBeInTheDocument()
    rerender(<TeamView state={{ kind: 'error' }} agencyName="" onAdd={vi.fn()} onRetry={onRetry} onAction={vi.fn()} />)
    expect(screen.getByText("Couldn't load your team. Try again.")).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: 'Try again' }))
    expect(onRetry).toHaveBeenCalled()
  })
})
