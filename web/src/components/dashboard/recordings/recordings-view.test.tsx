import { cleanup, fireEvent, render, screen, within } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { RecordingsSkeleton, RecordingsView, type RecordingsViewProps } from './recordings-view'
import { CHOICES, fixtureItem, fixtureList, filters, READY } from './recordings-fixtures'

afterEach(cleanup)

function setup(over: Partial<RecordingsViewProps> = {}) {
  const handlers = { onExpand: vi.fn(), onFiltersChange: vi.fn(), onRetry: vi.fn(), onWatch: vi.fn() }
  render(
    <RecordingsView
      state={{ kind: 'ready', list: fixtureList([fixtureItem()]) }}
      filters={filters()}
      choices={CHOICES}
      zone="Africa/Lagos"
      pathname="/dashboard/recordings"
      search=""
      expandedId={null}
      renderPanel={(item) => <p>Panel for {item.title}</p>}
      {...handlers}
      {...over}
    />,
  )
  return handlers
}

describe('Recordings list (REC-01)', () => {
  it('has the header, the Filter button and no Export CSV', () => {
    setup()
    expect(screen.getByRole('heading', { level: 1, name: 'Recordings' })).toBeInTheDocument()
    expect(screen.getByText('Online lessons, who joined them, and their recordings.')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: /Filter/ })).toBeInTheDocument()
    expect(document.body.textContent).not.toMatch(/Export|CSV|Billed|In person/)
  })

  it('shows the lesson, course, times in the viewer zone, length, tutor and the people line', () => {
    setup()
    const table = screen.getByRole('table', { name: 'Recordings' })
    expect(within(table).getByText('Quadratic equations')).toBeInTheDocument()
    expect(within(table).getByText('Algebra 1 Small Group')).toBeInTheDocument()
    expect(within(table).getByText('2 Mar 2037, 4:00 to 4:58 PM')).toBeInTheDocument()
    expect(within(table).getByText('58 min', { selector: 'span.inline-flex' })).toBeInTheDocument()
    expect(within(table).getByText('Priya Shah')).toBeInTheDocument()
    expect(within(table).getByText('All 2 joined')).toBeInTheDocument()
  })

  it('shows a red line for a student who missed and for a tutor who did not join', () => {
    setup({ state: { kind: 'ready', list: fixtureList([fixtureItem({ people: { kind: 'students_missed', count: 1 } }), fixtureItem({ lesson_id: 'l-2', people: { kind: 'tutor_didnt_join' } })]) } })
    expect(screen.getAllByText('1 student missed')[0].className).toMatch(/text-dashboard-danger/)
    expect(screen.getAllByText("Tutor didn't join")[0].className).toMatch(/text-dashboard-danger/)
  })

  it('shows every recording state in its own words', () => {
    const states = [
      { state: READY, expect: /Watch/ },
      { state: { kind: 'processing' as const }, expect: /Processing…/ },
      { state: { kind: 'not_recorded_consent' as const, missing_names: ['Casey'] }, expect: /Not recorded/ },
      { state: { kind: 'not_recorded_off' as const }, expect: /Not recorded/ },
      { state: { kind: 'failed' as const }, expect: /Recording failed/ },
      { state: { kind: 'deleted' as const, deleted_at: '2037-02-25T10:00:00Z', reason: 'retention', deleted_by_name: null }, expect: /Deleted on 25 Feb after the keep period\./ },
      { state: { kind: 'deleted' as const, deleted_at: '2037-03-03T10:00:00Z', reason: 'manual', deleted_by_name: 'Chidi Okafor' }, expect: /Deleted by Chidi Okafor on 3 Mar\./ },
    ]
    for (const entry of states) {
      cleanup()
      setup({ state: { kind: 'ready', list: fixtureList([fixtureItem({ state: entry.state })]) } })
      const cell = screen.getAllByRole('cell')[3]
      expect(cell.textContent).toMatch(entry.expect)
    }
  })

  it('says processing will be ready within 30 minutes, for assistive tech and on hover', () => {
    setup({ state: { kind: 'ready', list: fixtureList([fixtureItem({ state: { kind: 'processing' } })]) } })
    expect(screen.getAllByText(/Usually ready within 30 minutes of the lesson ending\./).length).toBeGreaterThan(0)
  })

  it('opens the player from Watch', () => {
    const { onWatch } = setup()
    fireEvent.click(screen.getAllByRole('button', { name: /Watch/ })[0])
    expect(onWatch).toHaveBeenCalledWith(expect.objectContaining({ lesson_id: 'l-1' }))
  })

  it('shows a Live chip and In progress for a lesson that is running', () => {
    setup({ state: { kind: 'ready', list: fixtureList([fixtureItem({ state: { kind: 'running' }, ended_at: null, length_seconds: null })]) } })
    const table = screen.getByRole('table', { name: 'Recordings' })
    expect(within(table).getByText('Live')).toBeInTheDocument()
    expect(within(table).getByText('In progress')).toBeInTheDocument()
  })
})

describe('Expanding a row (REC-02)', () => {
  it('toggles with a button that says what it does, one row at a time', () => {
    const { onExpand } = setup()
    const toggle = screen.getAllByRole('button', { name: /Quadratic equations/ })[0]
    expect(toggle).toHaveAttribute('aria-expanded', 'false')
    fireEvent.click(toggle)
    expect(onExpand).toHaveBeenCalledWith('l-1')
  })

  it('draws the panel under the expanded row and closes it with the same button', () => {
    const { onExpand } = setup({ expandedId: 'l-1' })
    expect(screen.getAllByText('Panel for Quadratic equations').length).toBeGreaterThan(0)
    fireEvent.click(screen.getAllByRole('button', { name: /Quadratic equations/ })[0])
    expect(onExpand).toHaveBeenCalledWith(null)
  })
})

describe('Sort and filter (REC-01, REC-03)', () => {
  it('sorts newest first by default and switches to oldest first', () => {
    const { onFiltersChange } = setup()
    fireEvent.click(screen.getByRole('button', { name: 'Sorted newest first. Switch to oldest first.' }))
    expect(onFiltersChange).toHaveBeenCalledWith({ sort: 'oldest', page: 1 })
  })

  it('offers Course, Student and Tutor (admins) and two dates, and applies them', () => {
    const { onFiltersChange } = setup()
    fireEvent.click(screen.getByRole('button', { name: /Filter/ }))
    const dialog = screen.getByRole('dialog')
    fireEvent.change(within(dialog).getByLabelText('Course'), { target: { value: 'c-2' } })
    expect(within(dialog).getByLabelText('Tutor')).toBeInTheDocument()
    fireEvent.change(within(dialog).getByLabelText('From date'), { target: { value: '2037-03-01' } })
    fireEvent.click(within(dialog).getByRole('button', { name: 'Show results' }))
    expect(onFiltersChange).toHaveBeenCalledWith(expect.objectContaining({ course_id: 'c-2', from: '2037-03-01', page: 1 }))
  })

  it('leaves out the Tutor filter for agency tutors', () => {
    setup({ state: { kind: 'ready', list: fixtureList([fixtureItem()], { viewer: { can_delete: false, can_filter_tutor: false } }) } })
    fireEvent.click(screen.getByRole('button', { name: /Filter/ }))
    expect(within(screen.getByRole('dialog')).queryByLabelText('Tutor')).not.toBeInTheDocument()
  })

  it('says to pick a date after the From date, and drops a To date that comes first', () => {
    const { onFiltersChange } = setup()
    fireEvent.click(screen.getByRole('button', { name: /Filter/ }))
    const dialog = screen.getByRole('dialog')
    fireEvent.change(within(dialog).getByLabelText('From date'), { target: { value: '2037-03-10' } })
    fireEvent.change(within(dialog).getByLabelText('To date'), { target: { value: '2037-03-05' } })
    expect(within(dialog).getByRole('alert')).toHaveTextContent('Pick a date after 10 Mar.')
    fireEvent.click(within(dialog).getByRole('button', { name: 'Show results' }))
    expect(onFiltersChange).toHaveBeenCalledWith(expect.objectContaining({ from: '2037-03-10', to: '' }))
  })

  it('shows applied filters as chips with Clear all', () => {
    const { onFiltersChange } = setup({ filters: filters({ course_id: 'c-1', from: '2037-03-01' }) })
    expect(screen.getByRole('button', { name: 'Remove filter: Course: Algebra 1 Small Group' })).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: 'Remove filter: From 1 Mar' }))
    expect(onFiltersChange).toHaveBeenCalledWith({ from: '', page: 1 })
    fireEvent.click(screen.getByRole('button', { name: 'Clear all' }))
    expect(onFiltersChange).toHaveBeenCalledWith(expect.objectContaining({ course_id: '', from: '', page: 1 }))
  })
})

describe('Empty, no results, loading, error (REC-07)', () => {
  it('has an empty state that sends tutors to Lessons, and no filter controls', () => {
    setup({ state: { kind: 'ready', list: fixtureList([]) } })
    expect(screen.getByText('No lessons yet')).toBeInTheDocument()
    expect(screen.getByText('Lessons appear here once someone joins the classroom.')).toBeInTheDocument()
    expect(screen.getByRole('link', { name: 'Go to Lessons' })).toHaveAttribute('href', '/dashboard/lessons')
    expect(screen.queryByRole('button', { name: /Filter/ })).not.toBeInTheDocument()
  })

  it('says no lessons match when filters are on, with Clear filters', () => {
    const { onFiltersChange } = setup({ state: { kind: 'ready', list: fixtureList([]) }, filters: filters({ course_id: 'c-2' }) })
    expect(screen.getByText('No lessons match these filters.')).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: 'Clear filters' }))
    expect(onFiltersChange).toHaveBeenCalledWith(expect.objectContaining({ course_id: '' }))
  })

  it('shows five skeleton rows while loading', () => {
    setup({ state: { kind: 'loading' } })
    const status = screen.getByRole('status', { name: 'Loading recordings' })
    expect(status.children).toHaveLength(5)
    cleanup()
    render(<RecordingsSkeleton />)
    expect(screen.getByRole('heading', { level: 1, name: 'Recordings' })).toBeInTheDocument()
  })

  it('shows the error banner over the table and keeps the filters', () => {
    const { onRetry } = setup({ state: { kind: 'error' }, filters: filters({ course_id: 'c-1' }) })
    expect(screen.getByRole('alert')).toHaveTextContent("Couldn't load recordings. Check your connection and try again.")
    expect(screen.getByRole('button', { name: 'Remove filter: Course: Algebra 1 Small Group' })).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: 'Try again' }))
    expect(onRetry).toHaveBeenCalled()
  })

  it('says so when the error is because you are offline', () => {
    setup({ state: { kind: 'error' }, online: false })
    expect(screen.getByRole('alert')).toHaveTextContent("You're offline. Reconnect to see your recordings.")
  })

  it('keeps the old list with a warning when a refresh fails', () => {
    setup({ state: { kind: 'ready', list: fixtureList([fixtureItem()]), refreshFailed: true } })
    expect(screen.getByText("We couldn't refresh recordings. You're seeing what was loaded before.")).toBeInTheDocument()
    expect(screen.getAllByText('Quadratic equations').length).toBeGreaterThan(0)
  })
})

describe('Phones', () => {
  it('says In progress on the card of a lesson that is running', () => {
    setup({ state: { kind: 'ready', list: fixtureList([fixtureItem({ state: { kind: 'running' }, ended_at: null, length_seconds: null })]) } })
    const cards = screen.getByRole('list', { name: 'Recordings' })
    expect(within(cards).getByText('In progress')).toBeInTheDocument()
  })

  it('draws one card per lesson with the people line and Watch', () => {
    setup()
    const cards = screen.getByRole('list', { name: 'Recordings' })
    expect(within(cards).getAllByRole('listitem')).toHaveLength(1)
    expect(within(cards).getByRole('button', { name: /Watch/ }).className).toMatch(/min-h-11/)
    expect(within(cards).getByText('All 2 joined')).toBeInTheDocument()
  })

  it('uses 44px targets on every control', () => {
    setup()
    for (const control of [...screen.getAllByRole('button')]) {
      expect(control.className, control.textContent ?? '').toMatch(/min-h-11|size-11|min-h-\[44px\]|h-11/)
    }
  })
})
