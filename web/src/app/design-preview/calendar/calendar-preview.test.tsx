import { cleanup, render, screen } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'

vi.mock('next/navigation', () => ({ usePathname: () => '/design-preview/calendar', useRouter: () => ({ push: vi.fn(), replace: vi.fn() }), useSearchParams: () => new URLSearchParams() }))

import { CalendarPreview } from './calendar-preview'

afterEach(cleanup)

const states: Array<[string, RegExp]> = [
  ['cal', /Indices and surds/],
  ['cal-week', /Late revision/],
  ['cal-day', /Forces and motion/],
  ['cal-agenda', /Tomorrow/],
  ['cal-overnight', /Continues: Late revision until 1:00 AM/],
  ['cal-popover', /Open lesson/],
  ['cal-filter', /What to filter by|Filter/],
  ['cal-filter-course', /Filter by course/],
  ['cal-empty', /No lessons in March 2037\./],
  ['cal-empty-day', /No lessons on this day\./],
  ['cal-loading', /Loading lessons…/],
  ['cal-error', /We couldn't load your lessons\./],
  ['cal-stale', /We couldn't refresh the calendar\./],
]

describe('calendar preview states', () => {
  it.each(states)('%s renders', (state, text) => {
    render(<CalendarPreview role="admin" state={state} />)
    expect(screen.getAllByText(text).length).toBeGreaterThan(0)
  })

  it('shows the offline reason when the connection is offline', () => {
    render(<CalendarPreview role="independent" state="cal" connection="offline" />)
    expect(screen.getAllByText(/You're offline/).length).toBeGreaterThan(0)
  })
})
