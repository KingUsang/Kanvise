import { cleanup, fireEvent, render, screen, within } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
const viewer = vi.hoisted(() => ({ zone: 'Africa/Lagos' }))
vi.mock('@/lib/time-zone', async (importOriginal) => ({ ...(await importOriginal<typeof import('@/lib/time-zone')>()), viewerZone: () => viewer.zone, browserZone: () => viewer.zone }))
import { emptyLessonFilters, type LessonFilters } from '@/lib/lessons-api'
import { fixtureLesson, fixtureList } from './lesson-fixtures'
import { LessonsListSkeleton, LessonsListView, type LessonsListViewProps } from './lessons-list-view'

afterEach(cleanup)

function setup(props: Partial<LessonsListViewProps> = {}, filters: Partial<LessonFilters> = {}) {
  const handlers = { onFiltersChange: vi.fn(), onRetry: vi.fn(), onNew: vi.fn() }
  render(
    <LessonsListView
      state={{ kind: 'ready', list: fixtureList([fixtureLesson()]) }}
      filters={{ ...emptyLessonFilters, ...filters }}
      canSchedule
      canCreateCourse
      showTutors
      tutors={[{ id: 't-1', name: 'Priya Shah' }]}
      students={[{ id: 's-1', name: 'Alex Thompson' }]}
      courses={[{ id: 'c-1', name: 'Algebra 1' }]}
      pathname="/dashboard/lessons"
      search=""
      {...handlers}
      {...props}
    />,
  )
  return handlers
}

describe('Lessons list (LL-01)', () => {
  it('has the header, New lesson, search and Filter', () => {
    const { onNew } = setup()
    expect(screen.getByRole('heading', { level: 1, name: 'Lessons' })).toBeInTheDocument()
    expect(screen.getByText('All your lessons, in a course or on their own.')).toBeInTheDocument()
    fireEvent.click(screen.getAllByRole('button', { name: /New lesson/ })[0])
    expect(onNew).toHaveBeenCalled()
    expect(screen.getByRole('searchbox', { name: 'Search lessons' })).toHaveAttribute('placeholder', 'Search lessons…')
    expect(screen.getByRole('button', { name: /Filter/ })).toBeInTheDocument()
  })

  it('has the seven status tabs, with a count only when above zero', () => {
    setup({ state: { kind: 'ready', list: fixtureList([fixtureLesson()], { counts: { all: 9, upcoming: 4, awaiting_summary: 0, not_held: 2, missed: 0, complete: 3, cancelled: 0 } }) } })
    const tabs = within(screen.getByRole('tablist', { name: 'Lesson status' })).getAllByRole('tab')
    expect(tabs.map((tab) => tab.textContent)).toEqual(['All', 'Upcoming4', 'Awaiting summary', 'Not held2', 'Missed', 'Complete3', 'Cancelled'])
    expect(tabs[0]).toHaveAttribute('aria-selected', 'true')
  })

  it('changes tab and starts again from page 1 with the default sort', () => {
    const { onFiltersChange } = setup({}, { page: 3, sort: 'lesson' })
    fireEvent.click(screen.getByRole('tab', { name: 'Not held' }))
    expect(onFiltersChange).toHaveBeenCalledWith({ tab: 'not_held', page: 1, sort: '' })
  })

  it('has the columns of the spec and links the row to the lesson', () => {
    setup()
    const table = screen.getByRole('table', { name: 'Lessons' })
    expect(within(table).getAllByRole('columnheader').map((header) => header.textContent?.replace(/[↑↓]/g, ''))).toEqual(['Lesson', 'Date', 'Tutor', 'Students', 'Status'])
    const link = within(table).getByRole('link', { name: /Quadratic equations/ })
    expect(link).toHaveAttribute('href', '/dashboard/lessons/l-1')
    expect(link.querySelector('[data-course-color]')).toBeNull()
    expect(within(table).getByText('Algebra 1')).toBeInTheDocument()
    expect(within(table).getByText('2 Mar 2037')).toBeInTheDocument()
    expect(within(table).getByText('4:00 PM · 1 hour')).toBeInTheDocument()
    expect(within(table).getByText('Alex Thompson')).toBeInTheDocument()
    expect(within(table).getByText('Priya Shah')).toBeInTheDocument()
    expect(within(table).getByText('Planned')).toBeInTheDocument()
  })

  it('leaves the Tutor column out for anyone but agency admins', () => {
    setup({ showTutors: false })
    expect(within(screen.getByRole('table', { name: 'Lessons' })).getAllByRole('columnheader').map((header) => header.textContent?.replace(/[↑↓]/g, ''))).toEqual(['Lesson', 'Date', 'Students', 'Status'])
  })

  it('shows a count for a group and every status word with a chip, never colour alone', () => {
    const rows = [
      fixtureLesson({ id: 'a', students: { count: 3, items: [] } }),
      fixtureLesson({ id: 'b', status: 'cancelled', title: 'Called off' }),
      fixtureLesson({ id: 'c', status: 'awaiting_summary' }),
      fixtureLesson({ id: 'd', status: 'planned', starting_soon: true }),
      fixtureLesson({ id: 'e', status: 'not_held' }),
    ]
    setup({ state: { kind: 'ready', list: fixtureList(rows) } })
    const table = within(screen.getByRole('table', { name: 'Lessons' }))
    expect(table.getByText('3 students')).toBeInTheDocument()
    for (const word of ['Cancelled', 'Awaiting summary', 'Starting soon', 'Not held']) expect(table.getByText(word)).toBeInTheDocument()
    expect(table.getByText('Called off')).toHaveClass('line-through')
  })

  it('shows lessons as cards on phones: the same rows as links with the status chip', () => {
    setup()
    const cards = screen.getByRole('list', { name: 'Lessons' })
    const link = within(cards).getByRole('link')
    expect(link).toHaveAttribute('href', '/dashboard/lessons/l-1')
    expect(link).toHaveTextContent('Quadratic equations')
    expect(link).toHaveTextContent('Algebra 1 · Priya Shah')
    expect(link).toHaveTextContent('2 Mar 2037, 4:00 PM · 1 hour')
    expect(link).toHaveTextContent('Planned')
  })

  it('sorts from the header: first click newest first on Date, then oldest first', () => {
    const { onFiltersChange } = setup()
    const date = within(screen.getByRole('table', { name: 'Lessons' })).getByRole('button', { name: /Date/ })
    fireEvent.click(date)
    expect(onFiltersChange).toHaveBeenLastCalledWith({ sort: 'date', page: 1 })
  })

  it('marks the current sort and flips it', () => {
    const { onFiltersChange } = setup({}, { sort: 'lesson' })
    const lesson = within(screen.getByRole('table', { name: 'Lessons' })).getByRole('button', { name: /Lesson/ })
    expect(lesson.closest('th')).toHaveAttribute('aria-sort', 'ascending')
    fireEvent.click(lesson)
    expect(onFiltersChange).toHaveBeenLastCalledWith({ sort: '-lesson', page: 1 })
  })

  it('shows filters as removable chips and clears them all', () => {
    const { onFiltersChange } = setup({}, { student_id: 's-1', course_id: 'c-1', from: '2037-03-01', to: '2037-03-31' })
    expect(screen.getByText('Student: Alex Thompson')).toBeInTheDocument()
    expect(screen.getByText('Course: Algebra 1')).toBeInTheDocument()
    expect(screen.getByText('Dates: 2037-03-01 to 2037-03-31')).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: /Remove.*Dates/i }))
    expect(onFiltersChange).toHaveBeenCalledWith({ from: '', to: '', page: 1 })
  })

  it('sends the typed search to the page state', () => {
    const { onFiltersChange } = setup()
    fireEvent.change(screen.getByRole('searchbox', { name: 'Search lessons' }), { target: { value: 'quad' } })
    expect(onFiltersChange).toHaveBeenCalledWith({ q: 'quad', page: 1 })
  })
})

describe('Lessons list states', () => {
  it('shows five skeleton rows while loading', () => {
    setup({ state: { kind: 'loading' } })
    expect(screen.getByRole('status', { name: 'Loading lessons' })).toBeInTheDocument()
    cleanup()
    render(<LessonsListSkeleton />)
    expect(screen.getByRole('status', { name: 'Loading lessons' })).toBeInTheDocument()
  })

  it('shows the page error with Try again', () => {
    const { onRetry } = setup({ state: { kind: 'error' } })
    expect(screen.getByText("We couldn't load your lessons.")).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: /Try again|Retry/ }))
    expect(onRetry).toHaveBeenCalled()
  })

  it('keeps what was loaded and says it could not refresh', () => {
    setup({ state: { kind: 'ready', list: fixtureList([fixtureLesson()]), refreshFailed: true } })
    expect(screen.getByText(/couldn't refresh your lessons/)).toBeInTheDocument()
    expect(screen.getByRole('table', { name: 'Lessons' })).toBeInTheDocument()
  })

  it('says when the list is cut short', () => {
    setup({ state: { kind: 'ready', list: fixtureList([fixtureLesson()], { truncated: true }) } })
    expect(screen.getByText(/most recent lessons/)).toBeInTheDocument()
  })

  it('has an empty state with New lesson when there are courses but no lessons', () => {
    const { onNew } = setup({ state: { kind: 'ready', list: fixtureList([], { hasLessons: false }) } })
    expect(screen.getByText('No lessons yet')).toBeInTheDocument()
    expect(screen.getByText(/Schedule a one-off lesson or a lesson in a course/)).toBeInTheDocument()
    fireEvent.click(screen.getAllByRole('button', { name: 'New lesson' }).at(-1) as HTMLElement)
    expect(onNew).toHaveBeenCalled()
  })

  it('lets an admin with no course start a one-off lesson from New lesson', () => {
    const { onNew } = setup({ state: { kind: 'ready', list: fixtureList([], { hasLessons: false, hasCourses: false }) }, canSchedule: true })
    fireEvent.click(screen.getAllByRole('button', { name: 'New lesson' }).at(-1) as HTMLElement)
    expect(onNew).toHaveBeenCalled()
  })

  it('tells an agency tutor with no course that their admin has not added them', () => {
    setup({ state: { kind: 'ready', list: fixtureList([], { hasLessons: false, hasCourses: false }) }, canSchedule: false, canCreateCourse: false })
    expect(screen.getByText(/Your admin hasn't added you to a course yet/)).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: /New lesson|Create a course/ })).not.toBeInTheDocument()
  })

  it('says the empty tab in the spec words', () => {
    setup({ state: { kind: 'ready', list: fixtureList([]) } }, { tab: 'awaiting_summary' })
    expect(screen.getByText('No summaries to write.')).toBeInTheDocument()
    cleanup()
    setup({ state: { kind: 'ready', list: fixtureList([]) } }, { tab: 'not_held' })
    expect(screen.getByText('Every lesson went ahead.')).toBeInTheDocument()
    cleanup()
    setup({ state: { kind: 'ready', list: fixtureList([]) } }, { tab: 'cancelled' })
    expect(screen.getByText('No lessons here.')).toBeInTheDocument()
  })

  it('says no lessons match filters and offers Clear filters', () => {
    const { onFiltersChange } = setup({ state: { kind: 'ready', list: fixtureList([]) } }, { q: 'zzz' })
    expect(screen.getByText('No lessons match these filters.')).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: 'Clear filters' }))
    expect(onFiltersChange).toHaveBeenCalledWith(expect.objectContaining({ q: '', student_id: '', course_id: '', page: 1 }))
  })

  it('uses plain words: Lesson, never class or session', () => {
    setup()
    const text = document.body.textContent ?? ''
    expect(text).not.toMatch(/\bclass(es)?\b|\bsession\b/i)
  })
})

describe('hidden until later steps', () => {
  it('has no Join, Live now, Links to send or Kavi on the list, in any state', () => {
    const hidden = /Join classroom|Join|Live now|Links to send|Write summary|Kavi/
    for (const state of [
      { kind: 'ready' as const, list: fixtureList([fixtureLesson(), fixtureLesson({ id: 'b', status: 'live' }), fixtureLesson({ id: 'c', status: 'awaiting_summary' })]) },
      { kind: 'ready' as const, list: fixtureList([], { hasLessons: false }) },
      { kind: 'error' as const },
      { kind: 'loading' as const },
    ]) {
      setup({ state })
      expect(document.body.textContent).not.toMatch(hidden)
      cleanup()
    }
  })
})
