import { cleanup, fireEvent, render, screen, within } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { StudentsListView, type StudentsListViewProps } from './students-list-view'
import type { StudentFilters, StudentList, StudentListRow } from '@/lib/students-api'

afterEach(cleanup)

const filters: StudentFilters = { status: 'all', q: '', course_id: '', tutor_id: '', page: 1 }
const row = (over: Partial<StudentListRow> = {}): StudentListRow => ({
  id: 's-1', first_name: 'Casey', last_name: 'Davis', email: 'casey@example.com', status: 'joined', invited_at: null,
  courses: [{ id: 'c-1', name: 'Algebra 1' }], next_lesson_at: null, recording_consent: true, ...over,
})
const list = (rows: StudentListRow[], over: Partial<StudentList> = {}): StudentList => ({ rows, total: rows.length, page: 1, pageCount: 1, hasStudents: true, ...over })

function setup(props: Partial<StudentsListViewProps> = {}) {
  const handlers = { onFiltersChange: vi.fn(), onRetry: vi.fn(), onAdd: vi.fn(), onImport: vi.fn(), onExport: vi.fn() }
  render(
    <StudentsListView
      state={{ kind: 'ready', list: list([row()]) }}
      filters={filters}
      canManage
      courses={[{ id: 'c-1', name: 'Algebra 1' }]}
      pathname="/dashboard/students"
      search=""
      {...handlers}
      {...props}
    />,
  )
  return handlers
}

describe('Students list (STU-01)', () => {
  it('shows the header, the status tabs and the actions for someone who manages students', () => {
    const { onAdd, onImport } = setup()
    expect(screen.getByRole('heading', { level: 1, name: 'Students' })).toBeInTheDocument()
    expect(screen.getByText('The people you teach. Add them here, then put them on a course.')).toBeInTheDocument()
    expect(screen.getAllByRole('tab').map((tab) => tab.textContent)).toEqual(['All', 'Joined', 'Invited', 'No email'])
    fireEvent.click(screen.getAllByRole('button', { name: /Add student/ })[0])
    expect(onAdd).toHaveBeenCalled()
    fireEvent.click(screen.getAllByRole('button', { name: 'Import a list' })[0])
    expect(onImport).toHaveBeenCalled()
    expect(screen.getByRole('searchbox', { name: 'Search students' })).toHaveAttribute('placeholder', 'Search by name or email…')
  })

  it('shows the table columns and a row per student: courses, next lesson, recording, status', () => {
    setup({
      state: {
        kind: 'ready',
        list: list([
          row({ courses: [{ id: 'c-1', name: 'Algebra 1' }, { id: 'c-2', name: 'Physics' }, { id: 'c-3', name: 'Chemistry' }], next_lesson_at: '2026-11-30T10:00:00Z' }),
          row({ id: 's-2', first_name: 'Alex', last_name: 'Okoro', email: null, status: 'no_email', courses: [], recording_consent: false }),
          row({ id: 's-3', first_name: 'Dana', last_name: 'Lee', email: 'dana@example.com', status: 'invited', invited_at: new Date(Date.now() - 3 * 86_400_000).toISOString() }),
        ]),
      },
    })
    const table = screen.getByRole('table', { name: 'Students' })
    expect(within(table).getAllByRole('columnheader').map((header) => header.textContent)).toEqual(['Student', 'Courses', 'Next lesson', 'Recording', 'Status'])
    const [casey, alex, dana] = within(table).getAllByRole('row').slice(1)
    expect(within(casey).getByText('+1')).toBeInTheDocument()
    expect(within(casey).getByText('Consented')).toBeInTheDocument()
    expect(within(alex).getAllByText('No email').length).toBeGreaterThan(0)
    expect(within(alex).getByText('No consent')).toBeInTheDocument()
    expect(within(alex).getByText('None scheduled')).toBeInTheDocument()
    expect(within(dana).getByText('Invited · 3 days ago')).toBeInTheDocument()
    expect(within(casey).getByRole('link', { name: /Casey Davis/ })).toHaveAttribute('href', '/dashboard/students/s-1')
  })

  it('has table rows from 768 px and cards on phones (R-04)', () => {
    setup()
    const table = screen.getByRole('table', { name: 'Students' })
    expect(table.parentElement?.className).toMatch(/hidden[^"]*md:block/)
    const cards = screen.getByRole('list', { name: 'Students' })
    expect(cards.className).toContain('md:hidden')
    expect(within(cards).getByRole('link', { name: /Casey Davis/ })).toHaveAttribute('href', '/dashboard/students/s-1')
  })

  it('says which students are shown out of how many, and pages in the URL', () => {
    const rows = Array.from({ length: 25 }, (_, index) => row({ id: `s-${index}` }))
    setup({ state: { kind: 'ready', list: list(rows, { total: 61, pageCount: 3 }) }, search: 'status=joined' })
    expect(screen.getByText('Showing 1–25 of 61')).toBeInTheDocument()
    expect(screen.getByRole('link', { name: /Next/ })).toHaveAttribute('href', '/dashboard/students?status=joined&page=2')
  })

  it('switches the status tab and resets to page 1', () => {
    const { onFiltersChange } = setup()
    fireEvent.click(screen.getByRole('tab', { name: 'Invited' }))
    expect(onFiltersChange).toHaveBeenCalledWith({ status: 'invited', page: 1 })
  })

  it('offers Export as CSV in the more menu', () => {
    const { onExport } = setup()
    fireEvent.click(screen.getByRole('button', { name: 'List actions' }))
    fireEvent.click(screen.getByRole('menuitem', { name: 'Export as CSV' }))
    expect(onExport).toHaveBeenCalled()
  })

  it('shows Course and Tutor filters, with the Tutor filter only when tutors are given', () => {
    setup({ tutors: [{ id: 't-1', name: 'Priya Shah' }] })
    fireEvent.click(screen.getByRole('button', { name: /Filter/ }))
    expect(screen.getByLabelText('Course')).toBeInTheDocument()
    expect(screen.getByLabelText('Tutor')).toBeInTheDocument()
  })

  it('shows loading, error and no-results states', () => {
    cleanup()
    const { onRetry } = setup({ state: { kind: 'error' } })
    expect(screen.getByText("We couldn't load your students.")).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: 'Try again' }))
    expect(onRetry).toHaveBeenCalled()

    cleanup()
    setup({ state: { kind: 'loading' } })
    expect(screen.getByRole('status', { name: 'Loading students' })).toBeInTheDocument()

    cleanup()
    const { onFiltersChange } = setup({ state: { kind: 'ready', list: list([], { hasStudents: true }) }, filters: { ...filters, q: 'kel' } })
    expect(screen.getByText('No students match "kel".')).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: 'Clear search' }))
    expect(onFiltersChange).toHaveBeenCalledWith(expect.objectContaining({ q: '', page: 1 }))
  })
})

describe('Students empty (STU-02)', () => {
  it('invites an admin to add a student or import a list', () => {
    const { onAdd, onImport } = setup({ state: { kind: 'ready', list: list([], { hasStudents: false }) } })
    expect(screen.getByRole('heading', { name: 'No students yet' })).toBeInTheDocument()
    expect(screen.getByText('Students are the people you teach. Add one at a time, or bring in a whole list from a spreadsheet.')).toBeInTheDocument()
    const region = screen.getByRole('heading', { name: 'No students yet' }).closest('section') as HTMLElement
    fireEvent.click(within(region).getByRole('button', { name: 'Add student' }))
    fireEvent.click(within(region).getByRole('button', { name: 'Import a list' }))
    expect(onAdd).toHaveBeenCalled()
    expect(onImport).toHaveBeenCalled()
  })
})

describe('agency tutor view', () => {
  it('reads "The students on your courses." with no buttons and no export', () => {
    setup({ canManage: false })
    expect(screen.getByText('The students on your courses.')).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: /Add student/ })).not.toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Import a list' })).not.toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'List actions' })).not.toBeInTheDocument()
  })

  it('has an empty state with no buttons', () => {
    setup({ canManage: false, state: { kind: 'ready', list: list([], { hasStudents: false }) } })
    expect(screen.getByRole('heading', { name: 'No students on your courses yet.' })).toBeInTheDocument()
    expect(screen.getByText('An admin adds students and puts them on your courses.')).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Add student' })).not.toBeInTheDocument()
  })
})
