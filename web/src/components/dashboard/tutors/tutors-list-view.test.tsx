import { cleanup, fireEvent, render, screen, within } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import type { StaffRow, TutorList } from '@/lib/team-api'
import { TutorsListView, tutorRowActions, type TutorsListViewProps } from './tutors-list-view'

afterEach(cleanup)

const row = (over: Partial<StaffRow> = {}): StaffRow => ({
  id: 't-1', kind: 'person', first_name: 'Priya', last_name: 'Shah', email: 'priya@example.com', timezone: null, status: 'active',
  expired: false, is_admin: false, teaches: true, is_you: false, courses: [{ id: 'c-1', name: 'Algebra 1' }, { id: 'c-2', name: 'Biology' }, { id: 'c-3', name: 'Chemistry' }], invited_at: null, ...over,
})
const list = (rows: StaffRow[], over: Partial<TutorList> = {}): TutorList => ({
  rows, counts: { all: rows.length, active: 1, invited: 1, removed: 1 }, hasTutors: true, youTeach: true, ...over,
})
const props = (over: Partial<TutorsListViewProps> = {}): TutorsListViewProps => ({
  state: { kind: 'ready', list: list([row()]) }, status: 'all', q: '', onStatusChange: vi.fn(), onSearch: vi.fn(), onAdd: vi.fn(), onAddMe: vi.fn(), onRetry: vi.fn(), onClear: vi.fn(), onAction: vi.fn(), ...over,
})

describe('Tutors list (TM-01)', () => {
  it('shows the header, the chips with counts and the Courses column', () => {
    render(<TutorsListView {...props()} />)
    expect(screen.getByRole('heading', { name: 'Tutors' })).toBeInTheDocument()
    expect(screen.getByText("The tutors who teach your agency's courses.")).toBeInTheDocument()
    expect(screen.getAllByRole('button', { name: /Add tutor/ }).length).toBeGreaterThan(0)
    for (const tab of ['All 1', 'Active 1', 'Invited 1', 'Removed 1']) expect(screen.getByRole('tab', { name: tab })).toBeInTheDocument()
    const table = screen.getByRole('table', { name: 'Tutors' })
    expect(within(table).getByText('3 courses')).toBeInTheDocument()
    expect(within(table).queryByText('This week')).not.toBeInTheDocument()
  })

  it('marks invitations, declines, removed tutors, You and Admin', () => {
    const rows = [
      row({ id: 'a', first_name: 'Michael', last_name: 'Chen', email: 'm@example.com', is_admin: true, is_you: true }),
      row({ id: 'b', first_name: 'Nia', last_name: 'Obi', email: 'n@example.com', kind: 'invitation', status: 'invited', courses: [] }),
      row({ id: 'c', first_name: 'Lee', last_name: 'Late', email: 'l@example.com', kind: 'invitation', status: 'declined', courses: [] }),
      row({ id: 'd', first_name: 'Old', last_name: 'Tutor', email: 'o@example.com', status: 'removed', courses: [] }),
    ]
    render(<TutorsListView {...props({ state: { kind: 'ready', list: list(rows) } })} />)
    const table = within(screen.getByRole('table', { name: 'Tutors' }))
    expect(table.getByText('Invite not accepted')).toBeInTheDocument()
    expect(table.getByText('Invite declined')).toBeInTheDocument()
    expect(table.getByText('Removed')).toBeInTheDocument()
    expect(table.getByText('You')).toBeInTheDocument()
    expect(table.getByText('Admin')).toBeInTheDocument()
  })

  it('gives an admin who teaches Stop teaching, never Remove from agency', () => {
    const onAction = vi.fn()
    const labels = (r: StaffRow) => tutorRowActions(r, onAction).map((item) => ('label' in item ? item.label : '-'))
    expect(labels(row({ is_admin: true }))).toEqual(['Edit', 'Stop teaching'])
    expect(labels(row())).toEqual(['Edit', 'Remove from agency'])
    expect(labels(row({ kind: 'invitation', status: 'invited' }))).toEqual(['Resend invite', 'Edit', 'Remove'])
    expect(labels(row({ kind: 'invitation', status: 'declined' }))).toEqual(['Invite again', 'Remove'])
    expect(labels(row({ status: 'removed' }))).toEqual(['Invite again'])
  })

  it('opens the row menu and reports the chosen action', () => {
    const onAction = vi.fn()
    render(<TutorsListView {...props({ onAction })} />)
    fireEvent.click(screen.getByRole('button', { name: 'Actions for Priya Shah' }))
    fireEvent.click(screen.getByRole('menuitem', { name: 'Remove from agency' }))
    expect(onAction).toHaveBeenCalledWith('remove', expect.objectContaining({ id: 't-1' }))
  })

  it('shows the empty state with Add tutor and, for an admin who is not a tutor, Add me as a tutor', () => {
    const onAddMe = vi.fn()
    render(<TutorsListView {...props({ state: { kind: 'ready', list: list([], { hasTutors: false, youTeach: false }) }, onAddMe })} />)
    expect(screen.getByText('No tutors yet')).toBeInTheDocument()
    expect(screen.getByText("Tutors teach your agency's courses. Add one so you can put them on a course.")).toBeInTheDocument()
    fireEvent.click(screen.getAllByRole('button', { name: 'Add me as a tutor' })[0])
    expect(onAddMe).toHaveBeenCalled()
  })

  it('hides Add me as a tutor once the admin teaches', () => {
    render(<TutorsListView {...props({ state: { kind: 'ready', list: list([], { hasTutors: false, youTeach: true }) } })} />)
    expect(screen.queryByRole('button', { name: 'Add me as a tutor' })).not.toBeInTheDocument()
  })

  it('says no tutors match a search and clears it', () => {
    const onClear = vi.fn()
    render(<TutorsListView {...props({ q: 'mic', state: { kind: 'ready', list: list([]) }, onClear })} />)
    expect(screen.getByText('No tutors match "mic".')).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: 'Clear search' }))
    expect(onClear).toHaveBeenCalled()
  })

  it('shows five skeleton rows while loading and a retry on error', () => {
    const { rerender } = render(<TutorsListView {...props({ state: { kind: 'loading' } })} />)
    expect(screen.getByRole('status', { name: 'Loading tutors' }).children).toHaveLength(5)
    const onRetry = vi.fn()
    rerender(<TutorsListView {...props({ state: { kind: 'error' }, onRetry })} />)
    expect(screen.getByText("Couldn't load tutors. Try again.")).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: 'Try again' }))
    expect(onRetry).toHaveBeenCalled()
  })
})
