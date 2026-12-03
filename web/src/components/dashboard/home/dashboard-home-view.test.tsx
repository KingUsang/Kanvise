import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { DashboardHomeSkeleton, DashboardHomeView } from './dashboard-home-view'
import type { DashboardOverview, OverviewLesson } from '@/lib/dashboard-overview'

// Friday 27 November 2026, 14:00 in Lagos.
const now = new Date('2026-11-27T13:00:00Z')
const days = ['2026-11-23', '2026-11-24', '2026-11-25', '2026-11-26', '2026-11-27', '2026-11-28', '2026-11-29']

const lesson = (overrides: Partial<OverviewLesson> = {}): OverviewLesson => ({
  id: 'l-1',
  title: 'Quadratics',
  scheduled_at: '2026-11-27T15:00:00Z',
  duration_minutes: 60,
  status: 'planned',
  course_id: 'c-1',
  course_name: 'Algebra 1 Small Group',
  student_count: 1,
  tutor_id: 't-1',
  tutor_name: null,
  ...overrides,
})

function overview(overrides: Partial<DashboardOverview> = {}): DashboardOverview {
  const today = overrides.today ?? []
  return {
    view: 'agency_tutor',
    teaches: true,
    scope: 'own',
    timezone: 'Africa/Lagos',
    classroom_opens_minutes: 15,
    has_any_lesson: today.length > 0,
    today,
    next_lesson: null,
    week: {
      offset: 0,
      today_index: 4,
      days: days.map((date) => ({ date, lesson_count: 0 })),
      lessons: [],
    },
    ...overrides,
  }
}

function renderView(data: DashboardOverview, props: Partial<Parameters<typeof DashboardHomeView>[0]> = {}) {
  const onWeekChange = vi.fn()
  const onMineOnlyChange = vi.fn()
  render(<DashboardHomeView overview={data} firstName="Michael" now={now} mineOnly={false} onMineOnlyChange={onMineOnlyChange} onWeekChange={onWeekChange} {...props} />)
  return { onWeekChange, onMineOnlyChange }
}

describe('dashboard header (DB-01)', () => {
  it('greets by local time with the date line and no emoji', () => {
    renderView(overview())
    expect(screen.getByRole('heading', { level: 1, name: 'Good afternoon, Michael' })).toBeInTheDocument()
    expect(screen.getByText('Friday, 27 November 2026')).toBeInTheDocument()
    expect(screen.queryByRole('img')).not.toBeInTheDocument()
  })

  it('uses the viewer zone for the greeting', () => {
    renderView(overview({ timezone: 'Pacific/Auckland' }))
    // 02:00 on Saturday in Auckland.
    expect(screen.getByRole('heading', { level: 1, name: 'Good morning, Michael' })).toBeInTheDocument()
    expect(screen.getByText('Saturday, 28 November 2026')).toBeInTheDocument()
  })
})

describe('Today (DB-03)', () => {
  it('lists lessons with times, students, course and a status chip', () => {
    renderView(overview({ today: [lesson(), lesson({ id: 'l-2', title: 'Graphs', status: 'live', student_count: 3, scheduled_at: '2026-11-27T17:00:00Z' })] }))
    const today = screen.getByRole('region', { name: /Today/ })
    expect(within(today).getByText('2 lessons')).toBeInTheDocument()
    expect(within(today).getByText('4:00 PM')).toBeInTheDocument()
    expect(within(today).getByText('1 student · Algebra 1 Small Group')).toBeInTheDocument()
    expect(within(today).getByText('3 students · Algebra 1 Small Group')).toBeInTheDocument()
    expect(within(today).getByText('Planned')).toBeInTheDocument()
    expect(within(today).getByText('Live')).toBeInTheDocument()
    expect(within(today).getByRole('link', { name: 'Open calendar ›' })).toHaveAttribute('href', '/dashboard/schedule')
  })

  it('says when there are no lessons today and names the next one', () => {
    renderView(overview({ has_any_lesson: true, next_lesson: lesson({ scheduled_at: '2026-11-30T09:00:00Z' }) }))
    expect(screen.getByText('No lessons today.')).toBeInTheDocument()
    expect(screen.getByText(/^Your next lesson is/)).toHaveTextContent('Your next lesson is Monday, 10:00 AM · Algebra 1 Small Group.')
  })

  it('says nothing is scheduled when no lesson exists at all', () => {
    renderView(overview())
    expect(screen.getByText('Nothing scheduled yet.')).toBeInTheDocument()
  })

  it('strikes through cancelled lessons and labels Not held', () => {
    renderView(overview({ today: [lesson({ status: 'cancelled' }), lesson({ id: 'l-2', title: 'Missed one', status: 'not-held' })] }))
    expect(screen.getByText('Quadratics').closest('p')).toHaveClass('line-through')
    expect(screen.getByText('Cancelled')).toBeInTheDocument()
    expect(screen.getByText('Not held')).toBeInTheDocument()
  })
})

describe('role views', () => {
  it('independent and agency tutors do not see tutor names or the Mine only toggle', () => {
    renderView(overview({ view: 'independent', today: [lesson()] }))
    expect(screen.queryByText(/with /)).not.toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Mine only' })).not.toBeInTheDocument()
  })

  it('agency admins see "with {tutor}" and can narrow to their own lessons', () => {
    const { onMineOnlyChange } = renderView(overview({ view: 'agency_admin', scope: 'all', today: [lesson({ tutor_name: 'Michael Chen' })] }))
    expect(screen.getByText('1 student · Algebra 1 Small Group · with Michael Chen')).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: 'Mine only' }))
    expect(onMineOnlyChange).toHaveBeenCalledWith(true)
  })

  it('hides Mine only for an admin who teaches nothing', () => {
    renderView(overview({ view: 'agency_admin', scope: 'all', teaches: false }))
    expect(screen.queryByRole('button', { name: 'Mine only' })).not.toBeInTheDocument()
  })
})

describe('This week (DB-04)', () => {
  const week = (counts: number[]): DashboardOverview['week'] => ({
    offset: 0,
    today_index: 4,
    days: days.map((date, index) => ({ date, lesson_count: counts[index] ?? 0 })),
    lessons: [
      { ...lesson({ id: 'w-1', title: 'Thursday lesson', scheduled_at: '2026-11-26T09:00:00Z' }), day_index: 3 },
      { ...lesson({ id: 'w-2', title: 'Saturday lesson', scheduled_at: '2026-11-28T09:00:00Z' }), day_index: 5 },
    ],
  })

  it('shows seven day tiles with accessible lesson counts and marks today', () => {
    renderView(overview({ week: week([0, 0, 0, 1, 0, 1, 0]) }))
    expect(screen.getAllByRole('button', { name: /^\w+day, \d+ lessons?$/ })).toHaveLength(7)
    expect(screen.getByRole('button', { name: 'Thursday, 1 lesson' })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Friday, 0 lessons' })).toHaveAttribute('aria-current', 'date')
    expect(screen.getByText('23 to 29 November')).toBeInTheDocument()
  })

  it('filters the list to one day and clears on a second press', () => {
    renderView(overview({ week: week([0, 0, 0, 1, 0, 1, 0]) }))
    expect(screen.getByText('Thursday lesson')).toBeInTheDocument()
    expect(screen.getByText('Saturday lesson')).toBeInTheDocument()
    const thursday = screen.getByRole('button', { name: 'Thursday, 1 lesson' })
    fireEvent.click(thursday)
    expect(thursday).toHaveAttribute('aria-pressed', 'true')
    expect(screen.queryByText('Saturday lesson')).not.toBeInTheDocument()
    fireEvent.click(thursday)
    expect(screen.getByText('Saturday lesson')).toBeInTheDocument()
  })

  it('moves between weeks', () => {
    const { onWeekChange } = renderView(overview())
    fireEvent.click(screen.getByRole('button', { name: 'Next week' }))
    expect(onWeekChange).toHaveBeenLastCalledWith(1)
    fireEvent.click(screen.getByRole('button', { name: 'Previous week' }))
    expect(onWeekChange).toHaveBeenLastCalledWith(-1)
  })

  it('has an empty state', () => {
    renderView(overview())
    expect(screen.getByText('Nothing scheduled this week.')).toBeInTheDocument()
  })
})

describe('links to unshipped screens stay hidden', () => {
  it('renders none of the step 6 to 8 controls or the device check, and every link goes to a screen that exists', () => {
    renderView(overview({
      view: 'agency_admin', scope: 'all', live_count: 0, today: [lesson({ status: 'starting-soon' })],
      needs_attention: {
        students_not_joined: { count: 0, oldest_invited_at: null },
        tutors_not_joined: { count: 0, oldest_invited_at: null },
        lessons_not_started: { count: 1, latest: { id: 'l-9', title: 'Missed', course_name: 'Algebra 1 Small Group', scheduled_at: '2026-11-24T15:00:00Z' } },
      },
    }), { agencyName: 'Science Students Academy' })
    for (const name of [/Write summary/, /lesson summar(y|ies) to write/, /lesson summar(y|ies) overdue/, /Test classroom/, /Let .* know/, /Export/, /sample course/i]) {
      expect(screen.queryByText(name)).not.toBeInTheDocument()
      expect(screen.queryByRole('link', { name })).not.toBeInTheDocument()
    }
    const hrefs = screen.getAllByRole('link').map((link) => link.getAttribute('href') ?? '')
    expect(hrefs.every((href) => /^\/(dashboard\/(schedule|lessons|students|tutors)|class\/)/.test(href))).toBe(true)
  })
})

describe('Join on Today rows (DB-03)', () => {
  const joinFor = (status: OverviewLesson['status']) => {
    cleanup()
    renderView(overview({ today: [lesson({ status })] }))
    return screen.queryByRole('link', { name: 'Join classroom for Quadratics' })
  }

  it('shows Join on every lesson that has not ended, pointing at the classroom', () => {
    for (const status of ['planned', 'starting-soon', 'live'] as const) expect(joinFor(status)).toHaveAttribute('href', '/class/l-1')
  })

  it('shows no Join once a lesson is over, cancelled or never held', () => {
    for (const status of ['complete', 'not-held', 'cancelled'] as const) expect(joinFor(status)).toBeNull()
  })

  it('draws Planned quietly and Starting soon and Live in indigo', () => {
    expect(joinFor('planned')?.className).toMatch(/bg-dashboard-surface /)
    expect(joinFor('starting-soon')?.className).toMatch(/bg-dashboard-primary/)
    expect(joinFor('live')?.className).toMatch(/bg-dashboard-primary/)
  })

  it('keeps the row link and the Join button apart, with a 44px Join', () => {
    renderView(overview({ today: [lesson()] }))
    expect(screen.getByRole('link', { name: 'Quadratics' })).toHaveAttribute('href', '/dashboard/lessons/l-1')
    expect(screen.getByRole('link', { name: 'Join classroom for Quadratics' }).className).toMatch(/min-h-11/)
  })

  it('disables Join while offline and says why', () => {
    renderView(overview({ today: [lesson()] }), { online: false })
    const join = screen.getByRole('link', { name: 'Join classroom for Quadratics' })
    expect(join).toHaveAttribute('aria-disabled', 'true')
    expect(join).toHaveAttribute('tabindex', '-1')
    expect(screen.getByText("You're offline.")).toBeInTheDocument()
    expect(fireEvent.click(join)).toBe(false)
  })
})

describe('Live now (DB-08)', () => {
  it('shows Live now beside Today for agency admins, with the count and a dot while lessons run', () => {
    renderView(overview({ view: 'agency_admin', scope: 'all', live_count: 2 }))
    const link = screen.getByRole('link', { name: /Live now \(2\)/ })
    expect(link).toHaveAttribute('href', '/dashboard/lessons/live')
    expect(link.querySelector('[class*="animate-dashboard-live-pulse"]')).not.toBeNull()
  })

  it('shows plain Live now when nothing runs, and nothing for tutors', () => {
    renderView(overview({ view: 'agency_admin', scope: 'all', live_count: 0 }))
    const link = screen.getByRole('link', { name: /Live now/ })
    expect(link.textContent).toBe('Live now ›')
    expect(link.querySelector('[class*="animate-dashboard-live-pulse"]')).toBeNull()
    cleanup()
    renderView(overview({ live_count: null }))
    expect(screen.queryByRole('link', { name: /Live now/ })).not.toBeInTheDocument()
  })
})

describe('Links to send (DB-05)', () => {
  it('shows the row with the student and the lessons, going to the lesson page at its join links', () => {
    renderView(overview({ links_to_send: { count: 2, lesson_id: 'l-7', students: [{ first_name: 'Alex', lessons: 2 }] } }))
    const row = screen.getByRole('link', { name: /2 join links to send/ })
    expect(row).toHaveAttribute('href', '/dashboard/lessons/l-7#join-links')
    expect(row).toHaveTextContent("Alex has no email. Send Alex's links for this week's 2 lessons.")
  })

  it('says it plainly for one lesson and for several students, and never mentions another account', () => {
    renderView(overview({ links_to_send: { count: 1, lesson_id: 'l-7', students: [{ first_name: 'Alex', lessons: 1 }] } }))
    expect(screen.getByRole('link', { name: /1 join link to send/ })).toHaveTextContent("Alex has no email. Send Alex's link for this week's lesson.")
    cleanup()
    renderView(overview({ links_to_send: { count: 3, lesson_id: 'l-7', students: [{ first_name: 'Alex', lessons: 2 }, { first_name: 'Dana', lessons: 1 }] } }))
    expect(screen.getByRole('link', { name: /3 join links to send/ })).toHaveTextContent("2 students have no email. Send their links for this week's lessons.")
    expect(document.body.textContent).not.toMatch(/another account|uses Kanvise/i)
  })

  it('is hidden when there is nothing to send, and an agency tutor sees it without the other rows', () => {
    renderView(overview({ links_to_send: null }))
    expect(screen.queryByText(/join link/)).not.toBeInTheDocument()
    cleanup()
    renderView(overview({ needs_attention: null, links_to_send: { count: 1, lesson_id: 'l-7', students: [{ first_name: 'Alex', lessons: 1 }] } }))
    expect(screen.getByRole('region', { name: 'Needs attention' })).toBeInTheDocument()
    expect(screen.queryByText(/hasn't joined yet|not joined yet/)).not.toBeInTheDocument()
  })
})

describe('Schedule lesson (DB-01, DB-03)', () => {
  it('puts Schedule lesson in the header, pointing at the New lesson wizard', () => {
    renderView(overview({ has_any_lesson: true, today: [lesson()] }))
    // The header draws the action once for wide screens and once under the description on phones.
    const links = screen.getAllByRole('link', { name: 'Schedule lesson' })
    expect(links.length).toBeGreaterThan(0)
    for (const link of links) expect(link).toHaveAttribute('href', '/dashboard/lessons?new=1')
  })

  it('offers Schedule lesson in the empty Today panel when nothing is booked at all', () => {
    renderView(overview())
    const today = screen.getByRole('region', { name: /Today/ })
    expect(within(today).getByRole('link', { name: 'Schedule lesson' })).toHaveAttribute('href', '/dashboard/lessons?new=1')
  })

  it('opens the lesson page from a Today row, a This week row and the next lesson line', () => {
    renderView(overview({
      today: [lesson()],
      week: { offset: 0, today_index: 4, days: days.map((date) => ({ date, lesson_count: date === '2026-11-27' ? 1 : 0 })), lessons: [{ ...lesson({ id: 'l-2', title: 'Graphs' }), day_index: 4 }] },
    }))
    expect(screen.getByRole('link', { name: 'Quadratics' })).toHaveAttribute('href', '/dashboard/lessons/l-1')
    expect(screen.getByRole('link', { name: 'Graphs' })).toHaveAttribute('href', '/dashboard/lessons/l-2')
    expect(screen.getByRole('link', { name: 'All lessons ›' })).toHaveAttribute('href', '/dashboard/lessons')
    cleanup()
    renderView(overview({ has_any_lesson: true, next_lesson: lesson({ id: 'l-3', scheduled_at: '2026-11-30T09:00:00Z' }) }))
    expect(screen.getByRole('link', { name: 'Monday, 10:00 AM · Algebra 1 Small Group' })).toHaveAttribute('href', '/dashboard/lessons/l-3')
  })
})

describe('Needs attention lesson rows (DB-05)', () => {
  const attention = (extra: Partial<NonNullable<DashboardOverview['needs_attention']>>) => overview({
    view: 'agency_admin', scope: 'all', needs_attention: { ...extra, students_not_joined: extra.students_not_joined ?? { count: 0, oldest_invited_at: null } },
  })

  it('shows Lessons that didn\'t start with the latest one, and opens Lessons filtered to Not held', () => {
    renderView(attention({ lessons_not_started: { count: 1, latest: { id: 'l-9', title: 'Quadratics', course_name: 'Algebra 1 Small Group', scheduled_at: '2026-11-24T15:00:00Z' } } }))
    const row = screen.getByRole('link', { name: /1 lesson didn't start/ })
    expect(row).toHaveAttribute('href', '/dashboard/lessons?tab=not_held')
    expect(row).toHaveTextContent('Not held · Algebra 1 Small Group, Tue 4:00 PM')
  })

  it('shows Lessons without a tutor with the course names and Choose who teaches them', () => {
    renderView(attention({ lessons_without_tutor: { count: 2, courses: [{ id: 'c-1', name: 'Algebra 1 Small Group', lessons: 2 }] } }))
    const row = screen.getByRole('link', { name: /2 lessons without a tutor/ })
    expect(row).toHaveAttribute('href', '/dashboard/courses/c-1')
    expect(row).toHaveTextContent('Algebra 1 Small Group. Choose who teaches them.')
  })

  it('shows neither row when there is nothing to show', () => {
    renderView(attention({ lessons_not_started: { count: 0, latest: null }, lessons_without_tutor: { count: 0, courses: [] } }))
    expect(screen.queryByText(/didn't start/)).not.toBeInTheDocument()
    expect(screen.queryByText(/without a tutor/)).not.toBeInTheDocument()
    cleanup()
    renderView(attention({}))
    expect(screen.queryByText(/didn't start/)).not.toBeInTheDocument()
  })
})

describe('Suggestions (DB-06)', () => {
  const noTopic = { kind: 'next_lesson_no_topic' as const, lesson_id: 'l-5', lesson_title: 'Lesson', scheduled_at: '2026-11-30T09:00:00Z', course_id: 'c-1', course_name: 'Algebra 1 Small Group', topic: { id: 'p-1', title: 'Quadratic graphs' } }
  const nothing = { kind: 'nothing_booked_next_week' as const, course_id: 'c-2', course_name: 'Biology Basics' }

  it('is hidden when there are no suggestions', () => {
    renderView(overview())
    expect(screen.queryByText('Suggestions')).not.toBeInTheDocument()
    cleanup()
    renderView(overview({ suggestions: [] }))
    expect(screen.queryByText('Suggestions')).not.toBeInTheDocument()
  })

  it('words the two cards and sends Schedule a lesson to the wizard on that course', () => {
    renderView(overview({ suggestions: [noTopic, nothing] }))
    expect(screen.getByText("Monday's lesson has no topic yet. Use the next topic in the plan, Quadratic graphs?")).toBeInTheDocument()
    expect(screen.getByText('Biology Basics has nothing booked next week. Schedule a lesson?')).toBeInTheDocument()
    expect(screen.getByRole('link', { name: 'Schedule a lesson' })).toHaveAttribute('href', '/dashboard/lessons?new=1&course=c-2')
    expect(screen.getByRole('link', { name: 'Open lesson' })).toHaveAttribute('href', '/dashboard/lessons/l-5')
  })

  it('Use this sets the topic and the card goes; a failure keeps the card', async () => {
    const onUseSuggestion = vi.fn().mockRejectedValueOnce(new Error('no')).mockResolvedValue(undefined)
    renderView(overview({ suggestions: [noTopic] }), { onUseSuggestion })
    fireEvent.click(screen.getByRole('button', { name: 'Use this' }))
    await waitFor(() => expect(onUseSuggestion).toHaveBeenCalledTimes(1))
    expect(await screen.findByRole('button', { name: 'Use this' })).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: 'Use this' }))
    await waitFor(() => expect(screen.queryByText('Suggestions')).not.toBeInTheDocument())
    expect(onUseSuggestion).toHaveBeenLastCalledWith(noTopic)
  })

  it('Not now hides the card, and offline turns Use this off with the reason in text', () => {
    renderView(overview({ suggestions: [noTopic, nothing] }), { online: false })
    expect(screen.getByRole('button', { name: 'Use this' })).toBeDisabled()
    expect(screen.getByText("You're offline.")).toBeInTheDocument()
    fireEvent.click(screen.getAllByRole('button', { name: 'Not now' })[1])
    expect(screen.queryByText(/nothing booked next week/)).not.toBeInTheDocument()
    expect(screen.getByText(/has no topic yet/)).toBeInTheDocument()
  })
})

describe('Sample course banner (DB-02)', () => {
  beforeEach(() => window.localStorage.clear())
  const admin = () => overview({ view: 'agency_admin', scope: 'all' })

  it('offers the sample course with the 4a wording, an Open link and Delete sample data', () => {
    renderView(admin(), { sampleCourse: { id: 'sample-1' }, onDeleteSample: vi.fn() })
    expect(screen.getByRole('heading', { name: 'Explore a sample course.' })).toBeInTheDocument()
    expect(screen.getByText('Algebra 1 Small Group is a ready-made course with a course plan, so you can see Kanvise working before your own students arrive.')).toBeInTheDocument()
    expect(screen.getByRole('link', { name: 'Open the sample course' })).toHaveAttribute('href', '/dashboard/courses/sample-1')
    expect(screen.getByRole('button', { name: 'Delete sample data' })).toBeInTheDocument()
    // Lessons and summaries ship later, so the banner does not promise them.
    expect(document.body.textContent).not.toMatch(/lessons, summaries/)
  })

  it('shows nothing without a sample, or for a tutor with no way to delete one', () => {
    renderView(admin())
    expect(screen.queryByRole('heading', { name: 'Explore a sample course.' })).not.toBeInTheDocument()
    cleanup()
    renderView(admin(), { sampleCourse: { id: 'sample-1' } })
    expect(screen.queryByRole('heading', { name: 'Explore a sample course.' })).not.toBeInTheDocument()
  })

  it('asks before deleting, deletes, and the banner shrinks away', async () => {
    const onDeleteSample = vi.fn().mockResolvedValue(undefined)
    renderView(admin(), { sampleCourse: { id: 'sample-1' }, onDeleteSample })
    fireEvent.click(screen.getByRole('button', { name: 'Delete sample data' }))
    const confirm = screen.getByRole('alertdialog', { name: 'Delete sample data?' })
    expect(confirm).toHaveTextContent('The sample course is removed and does not come back. Your own courses and students are not touched.')
    fireEvent.click(within(confirm).getByRole('button', { name: 'Cancel' }))
    expect(onDeleteSample).not.toHaveBeenCalled()
    fireEvent.click(screen.getByRole('button', { name: 'Delete sample data' }))
    fireEvent.click(within(screen.getByRole('alertdialog')).getByRole('button', { name: 'Delete sample data' }))
    await waitFor(() => expect(screen.queryByRole('heading', { name: 'Explore a sample course.' })).not.toBeInTheDocument())
    expect(onDeleteSample).toHaveBeenCalledTimes(1)
  })

  it('keeps the banner and says so when deleting fails', async () => {
    renderView(admin(), { sampleCourse: { id: 'sample-1' }, onDeleteSample: vi.fn().mockRejectedValue(new Error('boom')) })
    fireEvent.click(screen.getByRole('button', { name: 'Delete sample data' }))
    fireEvent.click(within(screen.getByRole('alertdialog')).getByRole('button', { name: 'Delete sample data' }))
    await waitFor(() => expect(screen.queryByRole('alertdialog')).toBeInTheDocument())
    expect(screen.getByRole('heading', { name: 'Explore a sample course.' })).toBeInTheDocument()
  })

  it('shows at most one banner: the sample comes before Welcome, and Welcome waits while the sample is being looked up', () => {
    renderView(overview({ view: 'agency_admin', scope: 'all', welcome: 'admin' }), { sampleCourse: { id: 'sample-1' }, onDeleteSample: vi.fn(), agencyName: 'Science Students Academy' })
    expect(screen.getByRole('heading', { name: 'Explore a sample course.' })).toBeInTheDocument()
    expect(screen.queryByRole('heading', { name: /Welcome to/ })).not.toBeInTheDocument()
    cleanup()
    renderView(overview({ view: 'agency_admin', scope: 'all', welcome: 'admin' }), { sampleLoading: true, agencyName: 'Science Students Academy' })
    expect(screen.queryByRole('heading', { name: /Welcome to/ })).not.toBeInTheDocument()
    cleanup()
    renderView(overview({ view: 'agency_admin', scope: 'all', welcome: 'admin' }), { agencyName: 'Science Students Academy' })
    expect(screen.getByRole('heading', { name: 'Welcome to Science Students Academy.' })).toBeInTheDocument()
  })

  it('does not bring Welcome back in the same visit after the sample is deleted', async () => {
    renderView(overview({ view: 'agency_admin', scope: 'all', welcome: 'admin' }), { sampleCourse: { id: 'sample-1' }, onDeleteSample: vi.fn().mockResolvedValue(undefined), agencyName: 'Science Students Academy' })
    fireEvent.click(screen.getByRole('button', { name: 'Delete sample data' }))
    fireEvent.click(within(screen.getByRole('alertdialog')).getByRole('button', { name: 'Delete sample data' }))
    await waitFor(() => expect(screen.queryByRole('heading', { name: 'Explore a sample course.' })).not.toBeInTheDocument())
    expect(screen.queryByRole('heading', { name: /Welcome to/ })).not.toBeInTheDocument()
  })
})

describe('This week day buttons (I29)', () => {
  it('are 44 px wide at least and scroll on phones instead of squeezing', () => {
    renderView(overview())
    const strip = screen.getByRole('group', { name: 'Days of the week' })
    expect(strip).toHaveClass('overflow-x-auto', 'flex')
    const buttons = within(strip).getAllByRole('button')
    expect(buttons).toHaveLength(7)
    for (const button of buttons) expect(button).toHaveClass('min-w-11', 'min-h-14', 'shrink-0')
  })
})

describe('loading', () => {
  it('renders a labelled skeleton group straight away', () => {
    render(<DashboardHomeSkeleton />)
    expect(screen.getByRole('status', { name: 'Loading your dashboard' })).toHaveAttribute('aria-busy', 'true')
    expect(screen.getByRole('heading', { level: 1, name: 'Today' })).toBeInTheDocument()
  })
})

describe('Needs attention: Students not joined yet (DB-05)', () => {
  const unjoined = (count: number, oldest: string | null) => ({ students_not_joined: { count, oldest_invited_at: oldest } })

  it('names the count and when they were invited, and opens the Invited list', () => {
    renderView(overview({ view: 'independent', needs_attention: unjoined(1, '2026-11-24T10:00:00Z') }))
    const row = screen.getByRole('link', { name: /1 student hasn't joined yet/ })
    expect(row).toHaveAttribute('href', '/dashboard/students?status=invited')
    expect(within(row).getByText('Invited 3 days ago')).toBeInTheDocument()
  })

  it('says how many when several have not joined', () => {
    renderView(overview({ view: 'agency_admin', needs_attention: unjoined(4, '2026-11-20T10:00:00Z') }))
    expect(screen.getByRole('link', { name: /4 students haven't joined yet/ })).toBeInTheDocument()
  })

  it('stays visible but quiet at zero', () => {
    renderView(overview({ view: 'independent', needs_attention: unjoined(0, null) }))
    const row = screen.getByRole('link', { name: /0 students not joined yet/ })
    expect(within(row).getByText('all caught up')).toBeInTheDocument()
  })

  it('is not drawn for an agency tutor', () => {
    renderView(overview({ needs_attention: null }))
    expect(screen.queryByText('Needs attention')).not.toBeInTheDocument()
  })
})

describe('Needs attention: Tutors not joined yet (DB-05)', () => {
  const attention = (tutors: { count: number; oldest_invited_at: string | null } | undefined) => ({
    students_not_joined: { count: 0, oldest_invited_at: null },
    ...(tutors ? { tutors_not_joined: tutors } : {}),
  })

  it('names the count, when they were invited, and opens Tutors on Invited', () => {
    renderView(overview({ view: 'agency_admin', needs_attention: attention({ count: 1, oldest_invited_at: '2026-11-21T10:00:00Z' }) }))
    const row = screen.getByRole('link', { name: /1 tutor hasn't joined yet/ })
    expect(row).toHaveAttribute('href', '/dashboard/tutors?status=invited')
    expect(within(row).getByText('Invited 6 days ago')).toBeInTheDocument()
  })

  it('says how many, and stays quiet at zero', () => {
    renderView(overview({ view: 'agency_admin', needs_attention: attention({ count: 3, oldest_invited_at: '2026-11-21T10:00:00Z' }) }))
    expect(screen.getByRole('link', { name: /3 tutors haven't joined yet/ })).toBeInTheDocument()
    cleanup()
    renderView(overview({ view: 'agency_admin', needs_attention: attention({ count: 0, oldest_invited_at: null }) }))
    expect(within(screen.getByRole('link', { name: /0 tutors not joined yet/ })).getByText('all caught up')).toBeInTheDocument()
  })

  it('is not drawn for an independent tutor', () => {
    renderView(overview({ view: 'independent', needs_attention: attention(undefined) }))
    expect(screen.queryByText(/tutors? (not joined|hasn't joined|haven't joined)/)).not.toBeInTheDocument()
  })
})

describe('Welcome banner (DB-02, D-03)', () => {
  beforeEach(() => window.localStorage.clear())

  it('welcomes an invited tutor and offers Test classroom', () => {
    renderView(overview({ welcome: 'tutor' }), { agencyName: 'Science Students Academy' })
    expect(screen.getByRole('heading', { name: 'Welcome to Science Students Academy.' })).toBeInTheDocument()
    expect(screen.getByText('Your admin has given you access to your courses. Test your classroom before your first lesson.')).toBeInTheDocument()
    expect(screen.getByRole('link', { name: 'Test classroom' })).toHaveAttribute('href', '/class/test')
  })

  it('points an invited admin to Tutors and Team', () => {
    renderView(overview({ view: 'agency_admin', scope: 'all', welcome: 'admin' }), { agencyName: 'Science Students Academy' })
    expect(screen.getByRole('link', { name: 'Open Tutors ›' })).toHaveAttribute('href', '/dashboard/tutors')
    expect(screen.getByRole('link', { name: 'Open Team ›' })).toHaveAttribute('href', '/dashboard/team')
  })

  it('goes away when dismissed and stays away on this device for that person and account', () => {
    renderView(overview({ welcome: 'tutor' }), { agencyName: 'Science Students Academy', welcomeKey: 'p-1:a-1' })
    fireEvent.click(screen.getByRole('button', { name: 'Dismiss welcome' }))
    expect(screen.queryByRole('heading', { name: /Welcome to/ })).not.toBeInTheDocument()
    cleanup()
    renderView(overview({ welcome: 'tutor' }), { agencyName: 'Science Students Academy', welcomeKey: 'p-1:a-1' })
    expect(screen.queryByRole('heading', { name: /Welcome to/ })).not.toBeInTheDocument()
    cleanup()
    renderView(overview({ welcome: 'tutor' }), { agencyName: 'Science Students Academy', welcomeKey: 'p-1:a-2' })
    expect(screen.getByRole('heading', { name: /Welcome to/ })).toBeInTheDocument()
  })

  it('shows nothing for the account owner or when the API sends none', () => {
    renderView(overview({ welcome: null }))
    expect(screen.queryByRole('heading', { name: /Welcome to/ })).not.toBeInTheDocument()
  })
})

describe('Write summary, Lesson summaries to write and Summaries overdue (DB-03, DB-05)', () => {
  it('puts Write summary on a Today row that is Awaiting summary, and nowhere else', () => {
    renderView(overview({ today: [lesson({ id: 'l-7', status: 'awaiting-summary' }), lesson({ id: 'l-8', title: 'Graphs', status: 'complete' }), lesson({ id: 'l-9', title: 'Vectors', status: 'missed' })] }))
    const links = screen.getAllByRole('link', { name: 'Write summary' })
    expect(links).toHaveLength(1)
    expect(links[0]).toHaveAttribute('href', '/dashboard/lessons/l-7/summary')
    expect(screen.getByText('Awaiting summary')).toBeInTheDocument()
    expect(screen.getByText('Missed')).toBeInTheDocument()
    expect(screen.queryByRole('link', { name: /Join classroom/ })).not.toBeInTheDocument()
  })

  it('shows Lesson summaries to write for a tutor, going to Lessons filtered to Awaiting summary', () => {
    renderView(overview({ summaries_to_write: { count: 2, lesson_id: 'l-7' } }))
    const row = screen.getByRole('link', { name: /2 lesson summaries to write/ })
    expect(row).toHaveAttribute('href', '/dashboard/lessons?tab=awaiting_summary')
    expect(within(row).getByText('From lessons that have ended')).toBeInTheDocument()
  })

  it('keeps the row, quiet, at zero', () => {
    renderView(overview({ summaries_to_write: { count: 0, lesson_id: null } }))
    const row = screen.getByRole('link', { name: /0 lesson summaries to write/ })
    expect(within(row).getByText('all caught up')).toBeInTheDocument()
  })

  it('says 1 lesson summary to write in the singular', () => {
    renderView(overview({ summaries_to_write: { count: 1, lesson_id: 'l-7' } }))
    expect(screen.getByRole('link', { name: /1 lesson summary to write/ })).toBeInTheDocument()
  })

  it('shows Summaries overdue, by tutor, to agency admins', () => {
    renderView(overview({ view: 'agency_admin', scope: 'all', summaries_overdue: { count: 3, tutors: [{ id: 't-1', name: 'Michael Chen', count: 2 }, { id: 't-2', name: 'Priya Shah', count: 1 }] }, needs_attention: { students_not_joined: { count: 0, oldest_invited_at: null } } }))
    const row = screen.getByRole('link', { name: /3 lesson summaries overdue/ })
    expect(within(row).getByText('Michael Chen 2 · Priya Shah 1')).toBeInTheDocument()
    expect(row).toHaveAttribute('href', '/dashboard/lessons?tab=awaiting_summary')
  })

  it('draws neither row for someone who does not teach and is no admin', () => {
    renderView(overview({ summaries_to_write: null, summaries_overdue: null }))
    expect(screen.queryByText(/lesson summar(y|ies)/)).not.toBeInTheDocument()
  })
})

describe('Needs work twice (DB-06)', () => {
  const twice = {
    kind: 'needs_work_twice' as const, lesson_id: 'l-5', lesson_title: 'Monday', scheduled_at: '2026-11-30T09:00:00Z', course_id: 'c-1', course_name: 'Algebra 1 Small Group',
    topic: { id: 'p-1', title: 'Factorising' }, student: { id: 's-1', first_name: 'Casey' },
    evidence: [{ lesson_id: 'l-4', scheduled_at: '2026-11-24T09:00:00Z' }, { lesson_id: 'l-3', scheduled_at: '2026-11-20T09:00:00Z' }],
  }

  it('words the card as the spec does, with the evidence link to the newest summary', () => {
    renderView(overview({ suggestions: [twice] }))
    expect(screen.getByText("Factorising has been Needs work for Casey in the last two lessons. Make it the topic of Monday's lesson?")).toBeInTheDocument()
    const evidence = screen.getByRole('link', { name: 'From the summaries of 20 and 24 Nov' })
    expect(evidence).toHaveAttribute('href', '/dashboard/lessons/l-4?tab=summary')
  })

  it('Use this sets the next lesson topic, and Not now hides the card', async () => {
    const onUseSuggestion = vi.fn().mockResolvedValue(undefined)
    renderView(overview({ suggestions: [twice] }), { onUseSuggestion })
    fireEvent.click(screen.getByRole('button', { name: 'Use this' }))
    await waitFor(() => expect(onUseSuggestion).toHaveBeenCalledWith(twice))
    cleanup()
    renderView(overview({ suggestions: [twice] }))
    fireEvent.click(screen.getByRole('button', { name: 'Not now' }))
    expect(screen.queryByText(/has been Needs work for Casey/)).not.toBeInTheDocument()
  })
})
