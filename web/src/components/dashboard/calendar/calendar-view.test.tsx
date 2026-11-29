import { cleanup, fireEvent, render, screen, within } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { fixtureLesson } from '@/components/dashboard/lessons/lesson-fixtures'
import type { CalendarData, CalendarLesson } from '@/lib/lessons-api'
import { CalendarSkeleton, CalendarView, type CalendarState } from './calendar-view'

afterEach(cleanup)

const day = (date: string, hour: number, over: Partial<CalendarLesson> = {}): CalendarLesson => {
  const start = `${date}T${String(hour).padStart(2, '0')}:00:00.000Z`
  const end = `${date}T${String(hour + 1).padStart(2, '0')}:00:00.000Z`
  return { ...fixtureLesson({ id: `l-${date}-${hour}`, scheduled_at: start, ends_at: end, ...over }), day: date }
}

function data(selected: string, lessons: CalendarLesson[]): CalendarData {
  const days: Record<string, number> = {}
  for (const lesson of lessons) if (lesson.status !== 'cancelled') days[lesson.day] = (days[lesson.day] || 0) + 1
  return { timezone: 'Africa/Lagos', lessons, days, selectedDay: { date: selected, lessons: lessons.filter((lesson) => lesson.day === selected) }, truncated: false }
}

const MONTH_VIEWS = ['day', 'week', 'month'] as const

function setup(state: CalendarState, over: Partial<Parameters<typeof CalendarView>[0]> = {}) {
  const handlers = {
    onViewChange: vi.fn(), onNavigate: vi.fn(), onSelect: vi.fn(), onToday: vi.fn(), onOpenDay: vi.fn(), onNew: vi.fn(), onRetry: vi.fn(),
    onFiltersChange: vi.fn(), onZoneChange: vi.fn(), onShowMore: vi.fn(), onMove: vi.fn(), onReschedule: vi.fn(), onCancel: vi.fn(),
  }
  render(<CalendarView state={state} view="month" views={[...MONTH_VIEWS]} month="2037-03" selected="2037-03-04" today="2037-03-04" zone="Africa/Lagos" nowLocal="2037-03-04T10:30" online showTutor={false} canMove={() => true} {...handlers} {...over} />)
  return handlers
}

const lessons = [day('2037-03-04', 9, { title: 'Indices' }), day('2037-03-04', 13, { title: 'Forces', status: 'cancelled' }), day('2037-03-11', 10, { title: 'Factorising' })]

describe('Calendar (CAL-01)', () => {
  it('shows the month grid with counts, the selected day below and an All lessons link', () => {
    setup({ kind: 'ready', data: data('2037-03-04', lessons) })
    expect(screen.getByRole('heading', { level: 1, name: 'Calendar' })).toBeInTheDocument()
    expect(screen.getByText('View and plan lessons.')).toBeInTheDocument()
    expect(screen.getByRole('heading', { name: 'March 2037' })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Wednesday 4 March, today, 1 lesson' })).toHaveAttribute('aria-pressed', 'true')
    expect(screen.getByRole('button', { name: 'Wednesday 11 March, 1 lesson' })).toBeInTheDocument()
    const panel = screen.getByRole('region', { name: /Wednesday 4 March/ })
    expect(within(panel).getByRole('link', { name: 'All lessons ›' })).toHaveAttribute('href', '/dashboard/lessons')
    expect(within(panel).getByRole('link', { name: /Indices/ })).toHaveAttribute('href', '/dashboard/lessons/l-2037-03-04-9')
    // Cancelled lessons are left out unless the Status filter includes them (CAL-06).
    expect(within(panel).queryByText('Cancelled')).not.toBeInTheDocument()
    expect(screen.getByText(/^Times in Lagos time/)).toBeInTheDocument()
  })

  it('selects a day, moves months and goes back to today', () => {
    const handlers = setup({ kind: 'ready', data: data('2037-03-04', lessons) })
    fireEvent.click(screen.getByRole('button', { name: 'Wednesday 11 March, 1 lesson' }))
    expect(handlers.onSelect).toHaveBeenCalledWith('2037-03-11')
    fireEvent.click(screen.getByRole('button', { name: 'Next month' }))
    expect(handlers.onNavigate).toHaveBeenLastCalledWith(1)
    fireEvent.click(screen.getByRole('button', { name: 'Previous month' }))
    expect(handlers.onNavigate).toHaveBeenLastCalledWith(-1)
    fireEvent.click(screen.getByRole('button', { name: 'Today' }))
    expect(handlers.onToday).toHaveBeenCalled()
  })

  it('says when a day has no lessons and offers to schedule one on it', () => {
    const handlers = setup({ kind: 'ready', data: data('2037-03-20', lessons) }, { selected: '2037-03-20' })
    expect(screen.getByText('No lessons on this day.')).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: 'Schedule a lesson on this day' }))
    expect(handlers.onNew).toHaveBeenCalledWith('2037-03-20')
  })

  it('says when the whole month is empty', () => {
    setup({ kind: 'ready', data: data('2037-03-04', []) })
    expect(screen.getByText('No lessons in March 2037.')).toBeInTheDocument()
  })

  it('opens the wizard from New lesson without a day', () => {
    const handlers = setup({ kind: 'ready', data: data('2037-03-04', lessons) })
    fireEvent.click(screen.getAllByRole('button', { name: 'New lesson' })[0])
    expect(handlers.onNew).toHaveBeenCalledWith()
  })

  it('names the tutor on each lesson for an agency admin only', () => {
    setup({ kind: 'ready', data: data('2037-03-04', lessons) }, { showTutor: true })
    expect(screen.getAllByText(/with Priya Shah/).length).toBeGreaterThan(0)
  })
})

describe('Calendar states', () => {
  it('loading keeps the grid, with the old lessons faded and Loading lessons', () => {
    setup({ kind: 'loading' })
    expect(screen.getByRole('button', { name: /Wednesday 4 March/ })).toBeInTheDocument()
    expect(screen.getByText('Loading lessons…')).toBeInTheDocument()
  })

  it('error shows We couldn\'t load your lessons with Try again, and keeps the controls', () => {
    const handlers = setup({ kind: 'error' })
    expect(screen.getByRole('alert')).toHaveTextContent("We couldn't load your lessons.")
    fireEvent.click(screen.getByRole('button', { name: 'Try again' }))
    expect(handlers.onRetry).toHaveBeenCalled()
    expect(screen.getByRole('button', { name: 'Next month' })).toBeInTheDocument()
  })

  it('a failed refresh keeps the lessons with a notice', () => {
    setup({ kind: 'ready', data: data('2037-03-04', lessons), refreshFailed: true })
    expect(screen.getByRole('status')).toHaveTextContent("We couldn't refresh the calendar.")
    expect(screen.getByText('Indices')).toBeInTheDocument()
  })

  it('offline disables New lesson with the reason in text, and keeps what was loaded', () => {
    setup({ kind: 'ready', data: data('2037-03-04', lessons) }, { online: false })
    expect(screen.getAllByRole('button', { name: 'New lesson' })[0]).toBeDisabled()
    expect(screen.getAllByText("You're offline. You can schedule a lesson when you're back online.").length).toBeGreaterThan(0)
    expect(screen.getByText('Indices')).toBeInTheDocument()
  })

  it('has a skeleton for the first paint', () => {
    render(<CalendarSkeleton />)
    expect(screen.getByRole('status', { name: 'Loading the calendar' })).toBeInTheDocument()
  })

  it('draws no animation of its own, so reduced motion has nothing to switch off', () => {
    for (const view of ['month', 'week', 'day', 'agenda'] as const) {
      const { container, unmount } = render(<CalendarView state={{ kind: 'ready', data: data('2037-03-04', lessons) }} view={view} views={[...MONTH_VIEWS]} month="2037-03" selected="2037-03-04" today="2037-03-04" zone="Africa/Lagos" nowLocal="2037-03-04T10:30" online showTutor={false} onViewChange={vi.fn()} onNavigate={vi.fn()} onSelect={vi.fn()} onToday={vi.fn()} onOpenDay={vi.fn()} onNew={vi.fn()} onRetry={vi.fn()} />)
      expect(container.innerHTML).not.toMatch(/animate-|transition|duration-/)
      unmount()
    }
  })
})
