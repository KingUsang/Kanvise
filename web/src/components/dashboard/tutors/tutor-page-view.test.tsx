import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import type { StaffRow } from '@/lib/team-api'
import { TutorPageView, tutorPageActions } from './tutor-page-view'

afterEach(cleanup)

const row = (over: Partial<StaffRow> = {}): StaffRow => ({
  id: 't-1', kind: 'invitation', first_name: 'Michael', last_name: 'Chen', email: 'michael@example.com', timezone: 'Africa/Lagos', status: 'invited', expired: false,
  is_admin: false, teaches: true, is_you: false, courses: [], invited_at: null, ...over,
})

describe('Tutor page (TM-04)', () => {
  it('shows the Invite not accepted chip, Edit, an empty Courses card and the contact', () => {
    const onAction = vi.fn()
    render(<TutorPageView state={{ kind: 'ready', row: row() }} onAction={onAction} onRetry={vi.fn()} />)
    expect(screen.getByRole('heading', { name: 'Michael Chen' })).toBeInTheDocument()
    expect(screen.getAllByText('Invite not accepted').length).toBeGreaterThan(0)
    expect(screen.getByText('No courses yet.')).toBeInTheDocument()
    expect(screen.getByRole('link', { name: 'michael@example.com' })).toHaveAttribute('href', 'mailto:michael@example.com')
    fireEvent.click(screen.getAllByRole('button', { name: 'Edit' })[0])
    expect(onAction).toHaveBeenCalledWith('edit', expect.objectContaining({ id: 't-1' }))
  })

  it('lists each course in its own colour and links it to the course page', () => {
    render(<TutorPageView state={{ kind: 'ready', row: row({ kind: 'person', status: 'active', courses: [{ id: 'c-1', name: 'Algebra 1', colour: 'lime' }, { id: 'c-2', name: 'Biology' }] }) }} onAction={vi.fn()} onRetry={vi.fn()} />)
    const link = screen.getByRole('link', { name: 'Algebra 1' })
    expect(link).toHaveAttribute('href', '/dashboard/courses/c-1')
    expect(link.closest('li')?.querySelector('[data-course-color]')).toHaveAttribute('data-course-color', 'lime')
    expect(screen.getByRole('link', { name: 'Biology' })).toHaveAttribute('href', '/dashboard/courses/c-2')
    expect(document.querySelector('a[href*="/dashboard/classes"]')).toBeNull()
  })

  it('has no tabs for lessons, summaries or attendance until those pages ship', () => {
    render(<TutorPageView state={{ kind: 'ready', row: row() }} onAction={vi.fn()} onRetry={vi.fn()} />)
    expect(screen.queryByRole('tab')).not.toBeInTheDocument()
  })

  it('offers Stop teaching for an admin and Invite again for a removed tutor', () => {
    const labels = (r: StaffRow) => tutorPageActions(r, vi.fn()).map((item) => item.label)
    expect(labels(row({ kind: 'person', status: 'active', is_admin: true }))).toEqual(['Stop teaching'])
    expect(labels(row({ kind: 'person', status: 'removed' }))).toEqual(['Invite again'])
    expect(labels(row())).toEqual(['Resend invite', 'Remove'])
  })

  it('shows loading and error states', () => {
    const onRetry = vi.fn()
    const { rerender } = render(<TutorPageView state={{ kind: 'loading' }} onAction={vi.fn()} onRetry={onRetry} />)
    expect(screen.getByRole('status', { name: 'Loading tutor' })).toBeInTheDocument()
    rerender(<TutorPageView state={{ kind: 'error' }} onAction={vi.fn()} onRetry={onRetry} />)
    fireEvent.click(screen.getByRole('button', { name: 'Try again' }))
    expect(onRetry).toHaveBeenCalled()
  })
})
