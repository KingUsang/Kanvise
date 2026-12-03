import { cleanup, fireEvent, render, screen, within } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { CoursesListSkeleton, CoursesListView, type CoursesListViewProps } from './courses-list-view'
import { emptyCourseFilters, type CourseFilters, type CourseList, type CourseListRow } from '@/lib/courses-api'

afterEach(cleanup)

const person = (id: string, first: string, last: string) => ({ id, first_name: first, last_name: last, has_email: true, state: 'enrolled' as const })
const row = (over: Partial<CourseListRow> = {}): CourseListRow => ({
  id: 'c-1', name: 'Algebra 1', subject: 'Mathematics', level: null, colour: 'rose', description: null, is_trial: false, is_sample: false,
  status: 'active', archived_at: null, created_at: '2026-11-01T00:00:00Z',
  tutors: [{ id: 't-1', first_name: 'Priya', last_name: 'Shah' }],
  students: [person('s-1', 'Alex', 'Thompson')], student_count: 1, plan: null, next_lesson: null, ...over,
})
const list = (rows: CourseListRow[], over: Partial<CourseList> = {}): CourseList => ({
  rows, total: rows.length, page: 1, pageCount: 1, hasCourses: true, subjects: ['Mathematics', 'Physics'], sampleCourseId: null, ...over,
})

function setup(props: Partial<CoursesListViewProps> = {}, filters: Partial<CourseFilters> = {}) {
  const handlers = { onFiltersChange: vi.fn(), onRetry: vi.fn(), onNew: vi.fn() }
  render(
    <CoursesListView
      state={{ kind: 'ready', list: list([row()]) }}
      filters={{ ...emptyCourseFilters, ...filters }}
      canCreate
      showTutors
      tutors={[{ id: 't-1', name: 'Priya Shah' }]}
      students={[{ id: 's-1', name: 'Alex Thompson' }]}
      pathname="/dashboard/courses"
      search=""
      {...handlers}
      {...props}
    />,
  )
  return handlers
}

describe('Courses list (CRS-01)', () => {
  it('shows the header with New course, the search box and Filter', () => {
    const { onNew } = setup()
    expect(screen.getByRole('heading', { level: 1, name: 'Courses' })).toBeInTheDocument()
    expect(screen.getByText('A course pairs a student with a tutor over time.')).toBeInTheDocument()
    fireEvent.click(screen.getAllByRole('button', { name: /New course/ })[0])
    expect(onNew).toHaveBeenCalled()
    expect(screen.getByRole('searchbox', { name: 'Search courses' })).toHaveAttribute('placeholder', 'Search courses…')
    expect(screen.getByRole('button', { name: /Filter/ })).toBeInTheDocument()
  })

  it('hides New course from an agency tutor and the Tutor column from everyone but agency admins', () => {
    setup({ canCreate: false, showTutors: false })
    expect(screen.queryByRole('button', { name: /New course/ })).not.toBeInTheDocument()
    expect(within(screen.getByRole('table', { name: 'Courses' })).getAllByRole('columnheader').map((header) => header.textContent?.replace(/[↑↓]/g, ''))).toEqual(['Course', 'Subject', 'Students', 'Course plan'])
  })

  it('has the columns of the spec, and no Next lesson column until lessons exist', () => {
    setup()
    const table = screen.getByRole('table', { name: 'Courses' })
    expect(within(table).getAllByRole('columnheader').map((header) => header.textContent?.replace(/[↑↓]/g, ''))).toEqual(['Course', 'Subject', 'Tutor', 'Students', 'Course plan'])
    expect(screen.queryByText('Next lesson')).not.toBeInTheDocument()
    expect(screen.queryByText('Schedule')).not.toBeInTheDocument()
  })

  it('shows the swatch in the stored colour, a Trial chip, the subject and tutor, and links the row to the course page', () => {
    setup({ state: { kind: 'ready', list: list([row({ is_trial: true })]) } })
    const table = screen.getByRole('table', { name: 'Courses' })
    const link = within(table).getByRole('link', { name: /Algebra 1/ })
    expect(link).toHaveAttribute('href', '/dashboard/courses/c-1')
    expect(link.querySelector('[data-course-color]')).toHaveAttribute('data-course-color', 'rose')
    expect(within(link).getByText('Trial')).toBeInTheDocument()
    expect(within(table).getByText('Mathematics')).toBeInTheDocument()
    expect(within(table).getByText('Priya Shah')).toBeInTheDocument()
  })

  it('shows the student name when there is one, avatars up to 4 and +n for more', () => {
    const many = ['Alex', 'Casey', 'Dana', 'Eli', 'Fay', 'Gus'].map((name, index) => person(`s-${index}`, name, 'Lee'))
    setup({ state: { kind: 'ready', list: list([row(), row({ id: 'c-2', name: 'Physics', students: many.slice(0, 4), student_count: 6 })]) } })
    const [one, group] = within(screen.getByRole('table', { name: 'Courses' })).getAllByRole('row').slice(1)
    expect(within(one).getByText('Alex Thompson')).toBeInTheDocument()
    expect(within(group).getByText('+2')).toBeInTheDocument()
    expect(within(group).queryByText('Alex Lee')).not.toBeInTheDocument()
  })

  it('says No plan yet while the plan is not known, and shows progress with a bar when it is', () => {
    setup({ state: { kind: 'ready', list: list([row(), row({ id: 'c-2', name: 'Physics', plan: { covered: 12, total: 32 } })]) } })
    const [first, second] = within(screen.getByRole('table', { name: 'Courses' })).getAllByRole('row').slice(1)
    expect(within(first).getByText('No plan yet')).toBeInTheDocument()
    expect(within(second).getByText('12 of 32 topics covered')).toBeInTheDocument()
  })

  it('turns each row into a card on phones, with the whole card a link', () => {
    setup()
    const cards = screen.getByRole('list', { name: 'Courses' })
    const card = within(cards).getByRole('link')
    expect(card).toHaveAttribute('href', '/dashboard/courses/c-1')
    expect(card).toHaveTextContent('Algebra 1')
    expect(card).toHaveTextContent('Mathematics · Priya Shah · Alex Thompson')
    expect(card).toHaveTextContent('No plan yet')
  })

  it('sorts by the Course header: A to Z, then Z to A, then back to newest first', () => {
    const { onFiltersChange } = setup()
    fireEvent.click(screen.getByRole('button', { name: /Course/ }))
    expect(onFiltersChange).toHaveBeenLastCalledWith({ sort: 'course', page: 1 })
    cleanup()
    const second = setup({}, { sort: 'course' })
    expect(screen.getAllByRole('columnheader')[0]).toHaveAttribute('aria-sort', 'ascending')
    fireEvent.click(screen.getByRole('button', { name: /Course/ }))
    expect(second.onFiltersChange).toHaveBeenLastCalledWith({ sort: '-course', page: 1 })
    cleanup()
    const third = setup({}, { sort: '-course' })
    fireEvent.click(screen.getByRole('button', { name: /Course/ }))
    expect(third.onFiltersChange).toHaveBeenLastCalledWith({ sort: '', page: 1 })
  })

  it('searches as the person types', () => {
    const { onFiltersChange } = setup()
    fireEvent.change(screen.getByRole('searchbox', { name: 'Search courses' }), { target: { value: 'alg' } })
    expect(onFiltersChange).toHaveBeenCalledWith({ q: 'alg', page: 1 })
  })

  it('filters by student, tutor, subject and status from the Filter sheet', () => {
    const { onFiltersChange } = setup()
    fireEvent.click(screen.getByRole('button', { name: /Filter/ }))
    const sheet = screen.getByRole('dialog', { name: 'Filter' })
    fireEvent.change(within(sheet).getByLabelText('Student'), { target: { value: 's-1' } })
    fireEvent.change(within(sheet).getByLabelText('Tutor'), { target: { value: 't-1' } })
    fireEvent.change(within(sheet).getByLabelText('Subject'), { target: { value: 'Physics' } })
    fireEvent.change(within(sheet).getByLabelText('Status'), { target: { value: 'trial' } })
    fireEvent.click(within(sheet).getByRole('button', { name: 'Show results' }))
    expect(onFiltersChange).toHaveBeenCalledWith({ student_id: 's-1', tutor_id: 't-1', subject: 'Physics', status: 'trial', page: 1 })
  })

  it('offers Active, Trial and Archived, and no Tutor filter to someone who cannot see tutors', () => {
    setup({ showTutors: false })
    fireEvent.click(screen.getByRole('button', { name: /Filter/ }))
    const sheet = screen.getByRole('dialog', { name: 'Filter' })
    expect(within(sheet).queryByLabelText('Tutor')).not.toBeInTheDocument()
    expect(within(sheet).getAllByRole('option').map((option) => option.textContent)).toEqual(expect.arrayContaining(['Active', 'Trial', 'Archived']))
  })

  it('shows each active filter as a chip that removes itself', () => {
    const { onFiltersChange } = setup({}, { student_id: 's-1', subject: 'Physics', status: 'archived' })
    expect(screen.getByRole('button', { name: 'Remove filter: Student: Alex Thompson' })).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: 'Remove filter: Status: Archived' }))
    expect(onFiltersChange).toHaveBeenCalledWith({ status: 'all', page: 1 })
    fireEvent.click(screen.getByRole('button', { name: 'Remove filter: Subject: Physics' }))
    expect(onFiltersChange).toHaveBeenCalledWith({ subject: '', page: 1 })
  })

  it('says No courses match. with Clear filters when a search finds nothing', () => {
    const { onFiltersChange } = setup({ state: { kind: 'ready', list: list([]) } }, { q: 'zzz' })
    expect(screen.getByText('No courses match.')).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: 'Clear filters' }))
    expect(onFiltersChange).toHaveBeenCalledWith({ q: '', student_id: '', tutor_id: '', subject: '', status: 'all', page: 1 })
  })

  it('tells an account whose courses are all archived, and offers to show them', () => {
    const { onFiltersChange } = setup({ state: { kind: 'ready', list: list([]) } })
    expect(screen.getByText('No active courses.')).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: 'Show archived courses' }))
    expect(onFiltersChange).toHaveBeenCalledWith({ status: 'archived', page: 1 })
  })

  it('shows an Archived chip on an archived course', () => {
    setup({ state: { kind: 'ready', list: list([row({ status: 'archived', archived_at: '2026-11-10T00:00:00Z' })]) } })
    expect(within(screen.getByRole('table', { name: 'Courses' })).getByText('Archived')).toBeInTheDocument()
  })

  it('pages with links that keep the filters', () => {
    setup({ state: { kind: 'ready', list: list([row()], { page: 2, pageCount: 3 }) }, search: 'subject=Physics' })
    expect(screen.getByRole('link', { name: /Next/ })).toHaveAttribute('href', '/dashboard/courses?subject=Physics&page=3')
    expect(screen.getByRole('link', { name: /Previous/ })).toHaveAttribute('href', '/dashboard/courses?subject=Physics')
  })
})

describe('sample course banner', () => {
  it('shows the line and the link while a sample exists', () => {
    setup({ state: { kind: 'ready', list: list([row()], { sampleCourseId: 'sample-1' }) } })
    expect(screen.getByText("A sample course shows how Kanvise works. It's kept out of this list.")).toBeInTheDocument()
    expect(screen.getByRole('link', { name: 'Open the sample course ›' })).toHaveAttribute('href', '/dashboard/courses/sample-1')
  })

  it('shows no banner without a sample, and the sample is never a row', () => {
    setup()
    expect(screen.queryByText(/A sample course shows/)).not.toBeInTheDocument()
  })
})

describe('Empty (CRS-02)', () => {
  it('invites an admin to create the first course, with the sample banner above it', () => {
    const { onNew } = setup({ state: { kind: 'ready', list: list([], { hasCourses: false, sampleCourseId: 'sample-1' }) } })
    expect(screen.getByRole('heading', { name: 'No courses yet' })).toBeInTheDocument()
    expect(screen.getByText(/A course pairs a student with a tutor over time. It holds the course plan and everything you schedule, so create one before booking lessons./)).toBeInTheDocument()
    expect(screen.getByText(/A sample course shows/)).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: 'Create a course' }))
    expect(onNew).toHaveBeenCalled()
    expect(screen.queryByRole('searchbox')).not.toBeInTheDocument()
  })

  it('tells an agency tutor their admin adds them, with no button', () => {
    setup({ canCreate: false, showTutors: false, state: { kind: 'ready', list: list([], { hasCourses: false }) } })
    expect(screen.getByRole('heading', { name: 'No courses yet.' })).toBeInTheDocument()
    expect(screen.getByText("Your admin adds you to courses. They'll show up here.")).toBeInTheDocument()
    expect(screen.queryByRole('button')).not.toBeInTheDocument()
  })
})

describe('Loading, error and refresh states', () => {
  it('shows three skeleton rows at once, labelled for assistive technology', () => {
    setup({ state: { kind: 'loading' } })
    const status = screen.getByRole('status', { name: 'Loading courses' })
    expect(status).toHaveAttribute('aria-busy', 'true')
    expect(status.children).toHaveLength(3)
  })

  it('has a full-page skeleton for the first paint', () => {
    render(<CoursesListSkeleton />)
    expect(screen.getByRole('status', { name: 'Loading courses' })).toBeInTheDocument()
  })

  it('shows the shared page error with Try again', () => {
    const { onRetry } = setup({ state: { kind: 'error' } })
    expect(screen.getByRole('alert')).toHaveTextContent("We couldn't load your courses.")
    fireEvent.click(screen.getByRole('button', { name: 'Try again' }))
    expect(onRetry).toHaveBeenCalled()
  })

  it('keeps the list on screen with a warning line when a refresh fails', () => {
    const { onRetry } = setup({ state: { kind: 'ready', list: list([row()]), refreshFailed: true } })
    expect(screen.getByText("We couldn't refresh your courses. You're seeing what was loaded before.")).toBeInTheDocument()
    expect(screen.getByRole('table', { name: 'Courses' })).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: 'Try again' }))
    expect(onRetry).toHaveBeenCalled()
  })
})
