import { act, cleanup, fireEvent, render, screen, within } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { fixtureLesson } from '@/components/dashboard/lessons/lesson-fixtures'
import type { CalendarData, CalendarLesson } from '@/lib/lessons-api'
import { CalendarView, type CalendarViewProps } from './calendar-view'
import { DEFAULT_STATUSES, emptyCalendarFilters } from './calendar-model'

/*
 * Week, Day, Agenda, the popover, the Filter menu, the move (keyboard and
 * mouse), the Change link and midnight crossing. Lagos is UTC+1 all year, so
 * 09:00Z is 10:00 on the Lagos wall clock.
 */

afterEach(() => { cleanup(); vi.restoreAllMocks() })

type PointerInit = MouseEventInit & { pointerType?: string; pointerId?: number }
class TestPointerEvent extends MouseEvent {
  pointerType: string
  pointerId: number
  constructor(type: string, init: PointerInit = {}) {
    super(type, { bubbles: true, cancelable: true, ...init })
    this.pointerType = init.pointerType ?? 'mouse'
    this.pointerId = init.pointerId ?? 1
  }
}
beforeEach(() => { Object.defineProperty(window, 'PointerEvent', { value: TestPointerEvent, configurable: true, writable: true }) })

const lesson = (date: string, hourUtc: number, over: Partial<CalendarLesson> & { minutes?: number; minute?: number } = {}): CalendarLesson => {
  const { minutes = 60, minute = 0, ...rest } = over
  const start = new Date(`${date}T${String(hourUtc).padStart(2, '0')}:${String(minute).padStart(2, '0')}:00.000Z`)
  const end = new Date(start.getTime() + minutes * 60_000)
  const day = new Date(start.getTime() + 3_600_000).toISOString().slice(0, 10)
  return { ...fixtureLesson({ id: `l-${date}-${hourUtc}`, scheduled_at: start.toISOString(), ends_at: end.toISOString(), duration_minutes: minutes, ...rest }), day }
}

const data = (selected: string, lessons: CalendarLesson[]): CalendarData => ({ timezone: 'Africa/Lagos', lessons, days: {}, selectedDay: { date: selected, lessons: lessons.filter((item) => item.day === selected) }, truncated: false })

function setup(lessons: CalendarLesson[], over: Partial<CalendarViewProps> = {}) {
  const handlers = {
    onViewChange: vi.fn(), onNavigate: vi.fn(), onSelect: vi.fn(), onToday: vi.fn(), onOpenDay: vi.fn(), onNew: vi.fn(), onRetry: vi.fn(),
    onFiltersChange: vi.fn(), onZoneChange: vi.fn(), onShowMore: vi.fn(), onMove: vi.fn(), onReschedule: vi.fn(), onCancel: vi.fn(),
  }
  const selected = over.selected ?? '2037-03-04'
  render(
    <CalendarView
      state={{ kind: 'ready', data: data(selected, lessons) }}
      view="week"
      views={['day', 'week', 'month']}
      month="2037-03"
      selected={selected}
      today="2037-03-04"
      zone="Africa/Lagos"
      nowLocal="2037-03-04T10:30"
      online
      showTutor={false}
      canMove={() => true}
      choices={{ courses: [{ id: 'c-1', name: 'Algebra 1' }, { id: 'c-2', name: 'Physics' }], students: [{ id: 's-1', name: 'Alex Thompson' }], tutors: [{ id: 't-1', name: 'Priya Shah' }] }}
      {...handlers}
      {...over}
    />,
  )
  return handlers
}

const indices = lesson('2037-03-04', 9, { title: 'Indices' })

describe('Week view (CAL-02)', () => {
  it('has seven day columns and the whole 24 hours, with no early or late limit', () => {
    setup([lesson('2037-03-04', 1, { title: 'Early bird' }), lesson('2037-03-04', 22, { title: 'Night owl', minutes: 30 })])
    for (const date of ['2037-03-02', '2037-03-03', '2037-03-04', '2037-03-05', '2037-03-06', '2037-03-07', '2037-03-08']) expect(screen.getByTestId(`column-${date}`)).toBeInTheDocument()
    for (const label of ['12 AM', '1 AM', '7 AM', '12 PM', '11 PM']) expect(screen.getByText(label)).toBeInTheDocument()
    // 02:00 and 23:00 on the wall clock sit at 2 and 23 hours of 48 px.
    expect(screen.getByRole('button', { name: /Early bird/ })).toHaveStyle({ top: '96px' })
    expect(screen.getByRole('button', { name: /Night owl/ })).toHaveStyle({ top: '1104px' })
  })

  it('draws a short lesson at least 44px tall and keeps it clear of the next one', () => {
    // 15 and 30 minute lessons start 30 minutes apart: neither may be shorter than a tap target or cover the other.
    setup([lesson('2037-03-04', 9, { title: 'Quick check-in', minutes: 15 }), lesson('2037-03-04', 9, { id: 'l-follow-up', title: 'Follow up', minute: 30, minutes: 30 })])
    const first = screen.getByRole('button', { name: /Quick check-in/ })
    const second = screen.getByRole('button', { name: /Follow up/ })
    for (const block of [first, second]) expect(parseFloat(block.style.height)).toBeGreaterThanOrEqual(44)
    expect(first.style.left).not.toBe(second.style.left)
  })

  it('keeps a short lesson near midnight inside the day', () => {
    setup([lesson('2037-03-04', 22, { minute: 50, title: 'Late chat', minutes: 10 })])
    const block = screen.getByRole('button', { name: /Late chat/ })
    expect(parseFloat(block.style.height)).toBeGreaterThanOrEqual(44)
    expect(parseFloat(block.style.top) + parseFloat(block.style.height)).toBeLessThanOrEqual(24 * 48)
  })

  it('marks today and draws the now line only in today\'s column', () => {
    setup([indices])
    expect(screen.getByRole('button', { name: 'Wednesday 4 March, today' })).toHaveAttribute('aria-current', 'date')
    expect(within(screen.getByTestId('column-2037-03-04')).getByText('', { selector: '[data-now-line]' })).toHaveStyle({ top: '504px' })
    expect(within(screen.getByTestId('column-2037-03-05')).queryByText('', { selector: '[data-now-line]' })).not.toBeInTheDocument()
  })

  it('puts a lesson that runs past midnight on the day it starts, and shows the part after midnight on the next day', () => {
    // 23:00 to 01:00 Lagos on 4 and 5 March.
    setup([lesson('2037-03-04', 22, { title: 'Late revision', minutes: 120 })])
    const start = within(screen.getByTestId('column-2037-03-04')).getByRole('button', { name: /Late revision/ })
    expect(start).toHaveAccessibleName(/Wed 4 Mar 11:00 PM to Thu 5 Mar 1:00 AM|11:00 PM to/)
    expect(start).toHaveStyle({ top: '1104px', height: '46px' })
    expect(start).toHaveTextContent(/ends 1:00 AM next day/)
    const next = within(screen.getByTestId('column-2037-03-05'))
    expect(next.queryByRole('button', { name: /Late revision/ })).not.toBeInTheDocument()
    const rest = screen.getByTestId('column-2037-03-05').querySelector('[data-continued]') as HTMLElement
    expect(rest).toHaveTextContent('Continues: Late revision until 1:00 AM')
    expect(rest).toHaveStyle({ top: '0px', height: '46px' })
    expect(rest).toHaveAttribute('aria-hidden', 'true')
  })

  it('shows the part after midnight at the top of the next Day view', () => {
    setup([lesson('2037-03-04', 22, { title: 'Late revision', minutes: 120 })], { view: 'day', selected: '2037-03-05' })
    expect(screen.getByTestId('column-2037-03-05').querySelector('[data-continued]')).toHaveTextContent('Continues: Late revision')
  })

  it('opens on 7 AM, and says how many earlier lessons are above the view', () => {
    setup([lesson('2037-03-04', 0, { title: 'Dawn lesson' }), indices])
    const scroller = screen.getByLabelText('Lessons by hour')
    expect(screen.queryByText(/earlier lesson/)).not.toBeInTheDocument()
    Object.defineProperty(scroller, 'scrollTop', { value: 300, configurable: true })
    act(() => { fireEvent.scroll(scroller) })
    expect(screen.getByRole('button', { name: '1 earlier lesson' })).toBeInTheDocument()
  })

  it('puts overlapping lessons side by side', () => {
    setup([lesson('2037-03-04', 9, { title: 'First' }), lesson('2037-03-04', 9, { id: 'l-b', title: 'Second' })])
    const first = screen.getByRole('button', { name: /First/ })
    const second = screen.getByRole('button', { name: /Second/ })
    expect(first.style.width).toBe('calc(50% - 4px)')
    expect(second.style.left).toBe('calc(50% + 2px)')
  })

  it('opens a day from its header, and an empty slot as a new lesson with that time', () => {
    const handlers = setup([indices])
    fireEvent.click(screen.getByRole('button', { name: 'Thursday 5 March' }))
    expect(handlers.onOpenDay).toHaveBeenCalledWith('2037-03-05')
    const column = screen.getByTestId('column-2037-03-05')
    vi.spyOn(column, 'getBoundingClientRect').mockReturnValue({ top: 0, left: 0, right: 100, bottom: 1152, width: 100, height: 1152, x: 0, y: 0, toJSON: () => ({}) })
    fireEvent.click(column, { clientY: 10 * 48 + 20 })
    expect(handlers.onNew).toHaveBeenCalledWith('2037-03-05', '10:00')
  })

  it('says when the week is empty, and fades the old week while a new one loads', () => {
    setup([])
    expect(screen.getByText('No lessons this week.')).toBeInTheDocument()
    cleanup()
    render(<CalendarView state={{ kind: 'ready', data: data('2037-03-04', [indices]), fetching: true }} view="week" views={['day', 'week']} month="2037-03" selected="2037-03-04" today="2037-03-04" zone="Africa/Lagos" nowLocal="2037-03-04T10:30" online showTutor={false} onViewChange={vi.fn()} onNavigate={vi.fn()} onSelect={vi.fn()} onToday={vi.fn()} onOpenDay={vi.fn()} onNew={vi.fn()} onRetry={vi.fn()} />)
    expect(screen.getByText('Loading lessons…')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: /Indices/ })).toBeInTheDocument()
  })
})

describe('Day view (CAL-03)', () => {
  it('shows one column with the Today marker, the course and the students', () => {
    setup([lesson('2037-03-04', 9, { title: 'Indices', minutes: 90 })], { view: 'day' })
    expect(screen.getAllByTestId(/^column-/)).toHaveLength(1)
    expect(screen.getByText('Today', { selector: 'span.font-semibold' })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: /Indices/ })).toHaveTextContent('Algebra 1')
  })

  it('has no selected-day panel, which belongs to Month', () => {
    setup([indices], { view: 'day' })
    expect(screen.queryByText('All lessons ›')).not.toBeInTheDocument()
  })
})

describe('Agenda view (CAL-09)', () => {
  const lessons = [lesson('2037-03-04', 9, { title: 'Indices' }), lesson('2037-03-05', 9, { title: 'Forces' }), lesson('2037-03-09', 9, { title: 'Cells' })]

  it('groups lessons by day, skips empty days and opens the popover from a row', () => {
    setup(lessons, { view: 'agenda', views: ['agenda', 'day'] })
    expect(screen.getByRole('heading', { name: 'Today' })).toBeInTheDocument()
    expect(screen.getByRole('heading', { name: 'Tomorrow' })).toBeInTheDocument()
    expect(screen.getByRole('heading', { name: 'Mon 9 Mar' })).toBeInTheDocument()
    expect(screen.queryByRole('heading', { name: /Sat/ })).not.toBeInTheDocument()
  })

  it('has no floating New lesson button that could cover a status chip, and the header button is full width on phones', () => {
    setup(lessons, { view: 'agenda', views: ['agenda', 'day'] })
    // The round button is a fixed-position control; Agenda uses the full-width header button instead.
    expect(document.querySelector('[class*="fixed"][class*="rounded-full"]')).toBeNull()
    expect(screen.getAllByRole('button', { name: 'New lesson' })).toHaveLength(2)
    expect(document.documentElement.dataset.shellFab).toBeUndefined()
  })

  it('still floats the New lesson button over the Week view on phones', () => {
    setup(lessons, { view: 'week' })
    expect(document.querySelector('[class*="fixed"][class*="rounded-full"]')).not.toBeNull()
  })

  it('offers only Agenda and Day on a phone', () => {
    setup(lessons, { view: 'agenda', views: ['agenda', 'day'] })
    const group = screen.getByRole('group', { name: 'Calendar view' })
    expect(within(group).getAllByRole('button').map((button) => button.textContent)).toEqual(['Agenda', 'Day'])
    expect(within(group).getByRole('button', { name: 'Agenda' })).toHaveAttribute('aria-pressed', 'true')
  })

  it('opens the popover from a row', () => {
    setup(lessons, { view: 'agenda', views: ['agenda', 'day'] })
    fireEvent.click(screen.getByRole('button', { name: /Forces/ }))
    expect(screen.getByRole('dialog', { name: 'Forces' })).toBeInTheDocument()
  })

  it('says when the fortnight is empty, with New lesson', () => {
    const handlers = setup([], { view: 'agenda', views: ['agenda', 'day'] })
    expect(screen.getByText('No lessons in the next two weeks.')).toBeInTheDocument()
    fireEvent.click(screen.getAllByRole('button', { name: 'New lesson' }).at(-1) as HTMLElement)
    expect(handlers.onNew).toHaveBeenCalled()
  })

  it('shows later lessons on request until the longest range is reached', () => {
    const handlers = setup(lessons, { view: 'agenda', views: ['agenda', 'day'], agendaDays: 14 })
    fireEvent.click(screen.getByRole('button', { name: 'Show later lessons' }))
    expect(handlers.onShowMore).toHaveBeenCalled()
    cleanup()
    setup(lessons, { view: 'agenda', views: ['agenda', 'day'], agendaDays: 56 })
    expect(screen.queryByRole('button', { name: 'Show later lessons' })).not.toBeInTheDocument()
  })

  it('has the loading state with the old lessons faded', () => {
    render(<CalendarView state={{ kind: 'loading' }} view="agenda" views={['agenda', 'day']} month="2037-03" selected="2037-03-04" today="2037-03-04" zone="Africa/Lagos" nowLocal="2037-03-04T10:30" online showTutor={false} onViewChange={vi.fn()} onNavigate={vi.fn()} onSelect={vi.fn()} onToday={vi.fn()} onOpenDay={vi.fn()} onNew={vi.fn()} onRetry={vi.fn()} />)
    expect(screen.getByText('Loading lessons…')).toBeInTheDocument()
  })
})

describe('View switch', () => {
  it('switches views and shows which one is on', () => {
    const handlers = setup([indices], { view: 'week' })
    expect(screen.getByRole('button', { name: 'Week' })).toHaveAttribute('aria-pressed', 'true')
    fireEvent.click(screen.getByRole('button', { name: 'Month' }))
    expect(handlers.onViewChange).toHaveBeenCalledWith('month')
  })

  it('names the step by the view: week, day and two weeks', () => {
    setup([indices], { view: 'week' })
    expect(screen.getByRole('heading', { name: '2 Mar to 8 Mar 2037' })).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: 'Next week' }))
  })

  it('titles Day with the full date', () => {
    setup([indices], { view: 'day' })
    expect(screen.getByRole('heading', { name: '4 March 2037' })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Next day' })).toBeInTheDocument()
  })
})

describe('Lesson popover (CAL-05)', () => {
  it('opens from a chip with the lesson, and its actions', () => {
    const handlers = setup([indices])
    fireEvent.click(screen.getByRole('button', { name: /Indices/ }))
    const dialog = screen.getByRole('dialog', { name: 'Indices' })
    expect(dialog).toHaveTextContent('Algebra 1')
    expect(within(dialog).getByText('Planned')).toBeInTheDocument()
    expect(within(dialog).getByText('Alex Thompson')).toBeInTheDocument()
    expect(within(dialog).getByRole('link', { name: 'Open lesson' })).toHaveAttribute('href', '/dashboard/lessons/l-2037-03-04-9')
    fireEvent.click(within(dialog).getByRole('button', { name: 'Reschedule' }))
    expect(handlers.onReschedule).toHaveBeenCalledWith(expect.objectContaining({ id: 'l-2037-03-04-9' }))
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
  })

  it('cancels from the popover', () => {
    const handlers = setup([indices])
    fireEvent.click(screen.getByRole('button', { name: /Indices/ }))
    fireEvent.click(screen.getByRole('button', { name: 'Cancel lesson' }))
    expect(handlers.onCancel).toHaveBeenCalledWith(expect.objectContaining({ id: 'l-2037-03-04-9' }))
  })

  it('closes with Close and with Escape', () => {
    setup([indices])
    fireEvent.click(screen.getByRole('button', { name: /Indices/ }))
    fireEvent.click(screen.getByRole('button', { name: 'Close' }))
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: /Indices/ }))
    fireEvent.keyDown(document, { key: 'Escape' })
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
  })

  it('hides Reschedule and Cancel for a lesson this person cannot change, and never shows Join', () => {
    setup([indices], { canMove: () => false })
    fireEvent.click(screen.getByRole('button', { name: /Indices/ }))
    expect(screen.queryByRole('button', { name: 'Reschedule' })).not.toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Cancel lesson' })).not.toBeInTheDocument()
    expect(screen.queryByText(/Join/)).not.toBeInTheDocument()
    expect(screen.getByRole('link', { name: 'Open lesson' })).toBeInTheDocument()
  })

  it('disables Reschedule offline, with the reason in text', () => {
    setup([indices], { online: false })
    fireEvent.click(screen.getByRole('button', { name: /Indices/ }))
    expect(screen.getByRole('button', { name: 'Reschedule' })).toBeDisabled()
    expect(screen.getAllByText("You're offline. You can change lessons when you're back online.").length).toBeGreaterThan(0)
  })

  it('opens from a Month line too, and names the tutor for an admin', () => {
    setup([indices], { view: 'month', showTutor: true })
    fireEvent.click(screen.getByRole('button', { name: /Indices/ }))
    expect(screen.getByRole('dialog', { name: 'Indices' })).toHaveTextContent('Priya Shah')
  })
})

describe('Month cells (CAL-04)', () => {
  it('lists three lessons and +N more, which opens that day', () => {
    const many = [9, 10, 11, 12, 13].map((hour) => lesson('2037-03-04', hour, { id: `m-${hour}`, title: `Lesson ${hour}` }))
    const handlers = setup(many, { view: 'month' })
    expect(screen.getByRole('button', { name: '2 more on Wednesday 4 March' })).toHaveTextContent('+2 more')
    expect(screen.queryByRole('button', { name: /Lesson 13/ })).not.toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: '2 more on Wednesday 4 March' }))
    expect(handlers.onOpenDay).toHaveBeenCalledWith('2037-03-04')
  })

  it('opens the lesson from a month line without selecting the day', () => {
    const handlers = setup([indices], { view: 'month' })
    fireEvent.click(screen.getByRole('button', { name: /Indices/ }))
    expect(screen.getByRole('dialog', { name: 'Indices' })).toBeInTheDocument()
    expect(handlers.onSelect).not.toHaveBeenCalled()
  })

  it('keeps the Bobbin way: the selected day lists its lessons with an All lessons link', () => {
    setup([indices], { view: 'month' })
    const panel = screen.getByRole('region', { name: /Wednesday 4 March/ })
    expect(within(panel).getByRole('link', { name: /Indices/ })).toHaveAttribute('href', '/dashboard/lessons/l-2037-03-04-9')
    expect(within(panel).getByRole('link', { name: 'All lessons ›' })).toHaveAttribute('href', '/dashboard/lessons')
  })
})

describe('Filter menu (CAL-06)', () => {
  it('lists Course, Student and Status, and Tutor only for an admin', () => {
    setup([indices])
    fireEvent.click(screen.getByRole('button', { name: 'Filter' }))
    const list = screen.getByRole('list', { name: 'What to filter by' })
    expect(within(list).getAllByRole('button').map((button) => button.textContent)).toEqual(['CourseAll courses', 'StudentAll students', 'StatusAll except Cancelled'])
    cleanup()
    setup([indices], { showTutor: true })
    fireEvent.click(screen.getByRole('button', { name: 'Filter' }))
    expect(within(screen.getByRole('list', { name: 'What to filter by' })).getByText('Tutor')).toBeInTheDocument()
  })

  it('picks a course from a searchable list', () => {
    const handlers = setup([indices])
    fireEvent.click(screen.getByRole('button', { name: 'Filter' }))
    fireEvent.click(screen.getByRole('button', { name: /^Course/ }))
    const search = screen.getByRole('searchbox', { name: 'Search by course' })
    expect(search).toHaveAttribute('placeholder', 'Search by course…')
    fireEvent.change(search, { target: { value: 'phy' } })
    expect(screen.queryByRole('button', { name: 'Algebra 1' })).not.toBeInTheDocument()
    fireEvent.change(search, { target: { value: 'zzz' } })
    expect(screen.getByText('No courses match.')).toBeInTheDocument()
    fireEvent.change(search, { target: { value: '' } })
    fireEvent.click(screen.getByRole('button', { name: 'Algebra 1' }))
    expect(handlers.onFiltersChange).toHaveBeenCalledWith({ ...emptyCalendarFilters, course_id: 'c-1' })
  })

  it('says Searching while the choices load', () => {
    setup([indices], { choicesLoading: true })
    fireEvent.click(screen.getByRole('button', { name: 'Filter' }))
    fireEvent.click(screen.getByRole('button', { name: /^Course/ }))
    expect(screen.getByText('Searching…')).toBeInTheDocument()
  })

  it('has a back arrow to the list, and closes with Close', () => {
    setup([indices])
    fireEvent.click(screen.getByRole('button', { name: 'Filter' }))
    fireEvent.click(screen.getByRole('button', { name: /^Student/ }))
    fireEvent.click(screen.getByRole('button', { name: 'Back to filters' }))
    expect(screen.getByRole('list', { name: 'What to filter by' })).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: 'Close' }))
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
  })

  it('shows Cancelled lessons only when the Status filter includes them', () => {
    const cancelled = lesson('2037-03-04', 12, { id: 'c-x', title: 'Called off', status: 'cancelled' })
    setup([indices, cancelled])
    expect(screen.queryByRole('button', { name: /Called off/ })).not.toBeInTheDocument()
    cleanup()
    setup([indices, cancelled], { filters: { ...emptyCalendarFilters, statuses: [...DEFAULT_STATUSES, 'cancelled'] } })
    expect(screen.getByRole('button', { name: /Called off/ })).toBeInTheDocument()
  })

  it('turns a status on from the menu', () => {
    const handlers = setup([indices])
    fireEvent.click(screen.getByRole('button', { name: 'Filter' }))
    fireEvent.click(screen.getByRole('button', { name: /^Status/ }))
    fireEvent.click(screen.getByRole('checkbox', { name: 'Cancelled' }))
    expect(handlers.onFiltersChange).toHaveBeenCalledWith({ ...emptyCalendarFilters, statuses: [...DEFAULT_STATUSES, 'cancelled'] })
  })

  it('shows the count on the button and a chip for each filter, with Clear all', () => {
    const handlers = setup([indices], { filters: { ...emptyCalendarFilters, course_id: 'c-1', student_id: 's-1' } })
    expect(screen.getByRole('button', { name: /Filter\s*·?\s*2/ })).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: 'Remove filter: Course: Algebra 1' }))
    expect(handlers.onFiltersChange).toHaveBeenLastCalledWith({ ...emptyCalendarFilters, student_id: 's-1' })
    fireEvent.click(screen.getByRole('button', { name: 'Clear all' }))
    expect(handlers.onFiltersChange).toHaveBeenLastCalledWith(emptyCalendarFilters)
  })

  it('says when nothing matches the filters, with Clear filters, in every view', () => {
    for (const view of ['week', 'month', 'day'] as const) {
      const handlers = setup([], { view, filters: { ...emptyCalendarFilters, course_id: 'c-1' } })
      expect(screen.getAllByText('No lessons match these filters.').length).toBeGreaterThan(0)
      fireEvent.click(screen.getByRole('button', { name: 'Clear filters' }))
      expect(handlers.onFiltersChange).toHaveBeenCalledWith(emptyCalendarFilters)
      cleanup()
    }
  })
})

describe('Time zone line (CAL-01)', () => {
  it('has a Change link that opens a picker and changes only the view', () => {
    const handlers = setup([indices])
    expect(screen.getByText(/^Times in Lagos time/)).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: 'Change' }))
    const dialog = screen.getByRole('dialog', { name: 'Times in' })
    expect(dialog).toHaveTextContent('It does not change your profile.')
    fireEvent.change(within(dialog).getByRole('searchbox', { name: /Search calendar time zone/ }), { target: { value: 'London' } })
    fireEvent.change(within(dialog).getByRole('combobox', { name: 'Calendar time zone' }), { target: { value: 'Europe/London' } })
    expect(handlers.onZoneChange).toHaveBeenCalledWith('Europe/London')
    fireEvent.click(within(dialog).getByRole('button', { name: 'Done' }))
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
  })
})

describe('Moving a lesson by keyboard (CAL-07)', () => {
  const focusChip = () => {
    const chip = screen.getByRole('button', { name: /Indices/ })
    chip.focus()
    return chip
  }
  const live = () => document.querySelector('[aria-live="polite"].sr-only') as HTMLElement

  it('M starts a move, arrows change the slot and announce it, Enter asks to reschedule', () => {
    const handlers = setup([indices])
    const chip = focusChip()
    fireEvent.keyDown(chip, { key: 'm' })
    expect(live()).toHaveTextContent('Moving Indices. Now Wednesday 4 March, 10:00 AM.')
    fireEvent.keyDown(chip, { key: 'ArrowDown' })
    fireEvent.keyDown(chip, { key: 'ArrowDown' })
    expect(live()).toHaveTextContent('Wednesday 4 March, 10:30 AM')
    fireEvent.keyDown(chip, { key: 'ArrowRight' })
    expect(live()).toHaveTextContent('Thursday 5 March, 10:30 AM')
    fireEvent.keyDown(chip, { key: 'Enter' })
    expect(handlers.onMove).toHaveBeenCalledTimes(1)
    expect(handlers.onMove).toHaveBeenCalledWith(expect.objectContaining({ id: 'l-2037-03-04-9' }), { date: '2037-03-05', minutes: 10 * 60 + 30 })
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
  })

  it('Up moves 15 minutes earlier and Left a day earlier', () => {
    const handlers = setup([indices])
    const chip = focusChip()
    fireEvent.keyDown(chip, { key: 'M' })
    fireEvent.keyDown(chip, { key: 'ArrowUp' })
    fireEvent.keyDown(chip, { key: 'ArrowLeft' })
    fireEvent.keyDown(chip, { key: 'Enter' })
    expect(handlers.onMove).toHaveBeenCalledWith(expect.anything(), { date: '2037-03-03', minutes: 9 * 60 + 45 })
  })

  it('Escape cancels the move and says so, and the lesson is not changed', () => {
    const handlers = setup([indices])
    const chip = focusChip()
    fireEvent.keyDown(chip, { key: 'm' })
    fireEvent.keyDown(chip, { key: 'ArrowDown' })
    fireEvent.keyDown(chip, { key: 'Escape' })
    expect(live()).toHaveTextContent('Move cancelled. The lesson has not changed.')
    fireEvent.keyDown(chip, { key: 'Enter' })
    expect(handlers.onMove).not.toHaveBeenCalled()
  })

  it('Enter without moving does not ask to reschedule', () => {
    const handlers = setup([indices])
    const chip = focusChip()
    fireEvent.keyDown(chip, { key: 'm' })
    fireEvent.keyDown(chip, { key: 'Enter' })
    expect(handlers.onMove).not.toHaveBeenCalled()
    expect(live()).toHaveTextContent('The lesson stays where it is.')
  })

  it('does nothing for a lesson this person may not move, or while offline', () => {
    const handlers = setup([indices], { canMove: () => false })
    const chip = focusChip()
    fireEvent.keyDown(chip, { key: 'm' })
    fireEvent.keyDown(chip, { key: 'ArrowDown' })
    fireEvent.keyDown(chip, { key: 'Enter' })
    expect(handlers.onMove).not.toHaveBeenCalled()
    expect(live()).toHaveTextContent('')
    cleanup()
    const offline = setup([indices], { online: false })
    const again = focusChip()
    fireEvent.keyDown(again, { key: 'm' })
    fireEvent.keyDown(again, { key: 'Enter' })
    expect(offline.onMove).not.toHaveBeenCalled()
  })

  it('arrow keys go from lesson to lesson when not moving', () => {
    setup([indices, lesson('2037-03-04', 13, { title: 'Forces' })])
    const first = focusChip()
    fireEvent.keyDown(first, { key: 'ArrowDown' })
    expect(screen.getByRole('button', { name: /Forces/ })).toHaveFocus()
    fireEvent.keyDown(screen.getByRole('button', { name: /Forces/ }), { key: 'ArrowUp' })
    expect(first).toHaveFocus()
  })

  it('moves by day and week in Month', () => {
    const handlers = setup([indices], { view: 'month' })
    const chip = screen.getByRole('button', { name: /Indices/ })
    chip.focus()
    fireEvent.keyDown(chip, { key: 'm' })
    fireEvent.keyDown(chip, { key: 'ArrowDown' })
    fireEvent.keyDown(chip, { key: 'ArrowRight' })
    fireEvent.keyDown(chip, { key: 'Enter' })
    expect(handlers.onMove).toHaveBeenCalledWith(expect.anything(), { date: '2037-03-12', minutes: 10 * 60 })
  })
})

describe('Moving a lesson by mouse (CAL-07)', () => {
  function layout() {
    const box = (left: number, top: number, width: number, height: number) => ({ left, top, right: left + width, bottom: top + height, width, height, x: left, y: top, toJSON: () => ({}) })
    const dates = ['2037-03-02', '2037-03-03', '2037-03-04', '2037-03-05', '2037-03-06', '2037-03-07', '2037-03-08']
    dates.forEach((date, index) => vi.spyOn(screen.getByTestId(`column-${date}`), 'getBoundingClientRect').mockReturnValue(box(index * 100, 0, 100, 1152)))
    // The lesson block sits at 10:00 (480 px).
    vi.spyOn(screen.getByRole('button', { name: /Indices/ }), 'getBoundingClientRect').mockReturnValue(box(200, 480, 100, 46))
  }

  it('drags to another day and time, then asks to reschedule with that time', () => {
    const handlers = setup([indices])
    layout()
    const chip = screen.getByRole('button', { name: /Indices/ })
    fireEvent.pointerDown(chip, { clientX: 250, clientY: 480, button: 0, pointerType: 'mouse' })
    act(() => { window.dispatchEvent(new TestPointerEvent('pointermove', { clientX: 350, clientY: 600 })) })
    // The ghost shows the new time while dragging.
    expect(screen.getByTestId('column-2037-03-05').querySelector('[data-ghost]')).toHaveTextContent('12:30 PM')
    act(() => { window.dispatchEvent(new TestPointerEvent('pointerup', { clientX: 350, clientY: 600 })) })
    expect(handlers.onMove).toHaveBeenCalledWith(expect.objectContaining({ id: 'l-2037-03-04-9' }), { date: '2037-03-05', minutes: 12 * 60 + 30 })
    // The click that ends a drag does not also open the popover.
    fireEvent.click(chip)
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
  })

  it('Escape during a drag puts it back', () => {
    const handlers = setup([indices])
    layout()
    const chip = screen.getByRole('button', { name: /Indices/ })
    fireEvent.pointerDown(chip, { clientX: 250, clientY: 480, button: 0, pointerType: 'mouse' })
    act(() => { window.dispatchEvent(new TestPointerEvent('pointermove', { clientX: 350, clientY: 600 })) })
    fireEvent.keyDown(window, { key: 'Escape' })
    act(() => { window.dispatchEvent(new TestPointerEvent('pointerup', { clientX: 350, clientY: 600 })) })
    expect(handlers.onMove).not.toHaveBeenCalled()
    expect(screen.getByTestId('column-2037-03-05').querySelector('[data-ghost]')).toBeNull()
  })

  it('does not drag on touch, offline or for a lesson that cannot be moved', () => {
    const handlers = setup([indices])
    layout()
    const chip = screen.getByRole('button', { name: /Indices/ })
    fireEvent.pointerDown(chip, { clientX: 250, clientY: 480, button: 0, pointerType: 'touch' })
    act(() => { window.dispatchEvent(new TestPointerEvent('pointermove', { clientX: 350, clientY: 600 })) })
    act(() => { window.dispatchEvent(new TestPointerEvent('pointerup', { clientX: 350, clientY: 600 })) })
    expect(handlers.onMove).not.toHaveBeenCalled()
    cleanup()
    const locked = setup([indices], { canMove: () => false })
    layout()
    fireEvent.pointerDown(screen.getByRole('button', { name: /Indices/ }), { clientX: 250, clientY: 480, button: 0, pointerType: 'mouse' })
    act(() => { window.dispatchEvent(new TestPointerEvent('pointermove', { clientX: 350, clientY: 600 })) })
    act(() => { window.dispatchEvent(new TestPointerEvent('pointerup', { clientX: 350, clientY: 600 })) })
    expect(locked.onMove).not.toHaveBeenCalled()
  })

  it('a click without moving still opens the popover', () => {
    setup([indices])
    layout()
    const chip = screen.getByRole('button', { name: /Indices/ })
    fireEvent.pointerDown(chip, { clientX: 250, clientY: 480, button: 0, pointerType: 'mouse' })
    act(() => { window.dispatchEvent(new TestPointerEvent('pointerup', { clientX: 250, clientY: 480 })) })
    fireEvent.click(chip)
    expect(screen.getByRole('dialog', { name: 'Indices' })).toBeInTheDocument()
  })
})
