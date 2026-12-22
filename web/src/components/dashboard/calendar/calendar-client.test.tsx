import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

const mocks = vi.hoisted(() => ({
  search: '',
  replace: vi.fn(),
  push: vi.fn(),
  session: {} as unknown,
  fetchCalendar: vi.fn(),
  fetchLesson: vi.fn(),
  fetchLessonOptions: vi.fn(),
  rescheduleLesson: vi.fn(),
  undo: vi.fn(),
  info: vi.fn(),
  tier: 'desktop' as 'phone' | 'tablet' | 'desktop',
  online: true,
}))

vi.mock('next/navigation', () => ({
  usePathname: () => '/dashboard/schedule',
  useRouter: () => ({ replace: mocks.replace, push: mocks.push }),
  useSearchParams: () => new URLSearchParams(mocks.search),
}))
vi.mock('@/lib/dashboard-session', () => ({ useDashboardSession: () => mocks.session }))
vi.mock('@/lib/account-preference', () => ({ useActiveAccountId: () => 'account-1' }))
vi.mock('@/lib/offline/use-online', () => ({ useOnline: () => mocks.online }))
vi.mock('@/lib/lessons-format', async (importOriginal) => ({ ...(await importOriginal<typeof import('@/lib/lessons-format')>()), viewerZone: () => 'UTC' }))
vi.mock('@/lib/lessons-api', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/lib/lessons-api')>()),
  fetchCalendar: mocks.fetchCalendar,
  fetchLesson: mocks.fetchLesson,
  fetchLessonOptions: mocks.fetchLessonOptions,
  rescheduleLesson: mocks.rescheduleLesson,
}))
vi.mock('@/lib/toast', () => ({ toast: { undo: mocks.undo, info: mocks.info, success: vi.fn() } }))
vi.mock('@/components/dashboard/lessons/lesson-dialogs', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/components/dashboard/lessons/lesson-dialogs')>()),
  RescheduleDialog: ({ lesson, initial, onClose, onMoved }: { lesson: { id: string }; initial?: { start: string; end: string }; onClose: () => void; onMoved: (lesson: null, scope: 'this' | 'following', skipped: number) => void }) => (
    <div role="dialog" aria-label="Reschedule lesson" data-lesson={lesson.id} data-start={initial?.start ?? ''} data-end={initial?.end ?? ''}>
      <button onClick={onClose}>Keep as it is</button>
      <button onClick={() => { onMoved(null, 'this', 0); onClose() }}>Reschedule</button>
    </div>
  ),
}))
vi.mock('@/components/dashboard/lessons/new-lesson-wizard-container', () => ({
  NewLessonWizardContainer: ({ open, slot, onClose, onCreated }: { open: boolean; slot?: { date: string; start: string }; onClose: () => void; onCreated: (result: { first_lesson_id: string | null; count: number }) => void }) => (
    open ? <div role="dialog" aria-label="New lesson" data-date={slot?.date ?? ''} data-start={slot?.start ?? ''}><button onClick={onClose}>Close wizard</button><button onClick={() => onCreated({ first_lesson_id: 'l-new', count: 1 })}>Finish wizard</button></div> : null
  ),
}))

import { fixtureDetail, fixtureLesson } from '@/components/dashboard/lessons/lesson-fixtures'
import { CalendarClient } from './calendar-client'

const session = { isPending: false, isSuccess: true, data: { user: { id: 't-1' }, capabilities: { isAdmin: false, organisationType: 'individual' }, view: { active: 'tutor' } } }
const empty = (day: string) => ({ timezone: 'UTC', lessons: [], days: {}, selectedDay: { date: day, lessons: [] }, truncated: false })

function mount() {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } })
  return render(<QueryClientProvider client={client}><CalendarClient /></QueryClientProvider>)
}

beforeEach(() => {
  vi.clearAllMocks()
  vi.useFakeTimers({ toFake: ['Date'] })
  vi.setSystemTime(new Date('2037-03-04T10:00:00Z'))
  mocks.search = ''
  mocks.online = true
  mocks.session = session
  mocks.tier = 'desktop'
  window.localStorage.clear()
  window.matchMedia = ((query: string) => ({
    matches: query.includes('1024') ? mocks.tier === 'desktop' : query.includes('768') ? mocks.tier !== 'phone' : false,
    media: query, addEventListener: () => undefined, removeEventListener: () => undefined,
  })) as unknown as typeof window.matchMedia
  mocks.fetchCalendar.mockImplementation(async ({ day }: { day: string }) => empty(day))
  mocks.fetchLessonOptions.mockResolvedValue({ courses: [{ id: 'c-1', name: 'Algebra 1', subject: null, colour: null, is_trial: false, tutors: [{ id: 't-1', first_name: 'Priya', last_name: 'Shah' }], students: [{ id: 's-1', first_name: 'Alex', last_name: 'Thompson', state: 'enrolled' }] }], defaults: { timezone: 'UTC', duration_minutes: 60, tutor_id: 't-1', independent: true }, plan: null })
})
afterEach(() => { cleanup(); vi.useRealTimers() })

describe('CalendarClient', () => {
  it('opens on this month with today selected and asks for the whole grid', async () => {
    mount()
    await waitFor(() => expect(mocks.fetchCalendar).toHaveBeenCalled())
    // March 2037 starts on a Sunday: the grid runs 23 Feb to 4 Apr.
    expect(mocks.fetchCalendar).toHaveBeenCalledWith({ from: '2037-02-23', to: '2037-04-05', day: '2037-03-04' })
    expect(await screen.findByText('No lessons on this day.')).toBeInTheDocument()
  })

  it('keeps the month and day in the URL', async () => {
    mount()
    fireEvent.click(await screen.findByRole('button', { name: 'Next month' }))
    expect(mocks.replace).toHaveBeenLastCalledWith('/dashboard/schedule?month=2037-04&day=2037-04-01', { scroll: false })
    fireEvent.click(screen.getByRole('button', { name: /Friday 6 March/ }))
    expect(mocks.replace).toHaveBeenLastCalledWith('/dashboard/schedule?month=2037-03&day=2037-03-06', { scroll: false })
  })

  it('reads the month and day from the URL, and ignores a bad one', async () => {
    mocks.search = 'month=2037-06&day=2037-06-10'
    mount()
    await waitFor(() => expect(mocks.fetchCalendar).toHaveBeenCalledWith({ from: '2037-06-01', to: '2037-07-05', day: '2037-06-10' }))
    cleanup()
    mocks.search = 'month=nonsense&day=2037-99-99'
    mount()
    await waitFor(() => expect(mocks.fetchCalendar).toHaveBeenLastCalledWith({ from: '2037-02-23', to: '2037-04-05', day: '2037-03-04' }))
  })

  it('fills the clicked day into the wizard, and goes to the new lesson when it is made', async () => {
    mount()
    fireEvent.click(await screen.findByRole('button', { name: 'Schedule a lesson on this day' }))
    const dialog = screen.getByRole('dialog', { name: 'New lesson' })
    expect(dialog).toHaveAttribute('data-date', '2037-03-04')
    expect(dialog).toHaveAttribute('data-start', '11:00')
    fireEvent.click(screen.getByRole('button', { name: 'Finish wizard' }))
    expect(mocks.push).toHaveBeenCalledWith('/dashboard/lessons/l-new')
  })

  it('opens the wizard with no slot from New lesson', async () => {
    mount()
    await screen.findByText('No lessons on this day.')
    fireEvent.click(screen.getAllByRole('button', { name: 'New lesson' })[0])
    expect(screen.getByRole('dialog', { name: 'New lesson' })).toHaveAttribute('data-date', '')
  })

  it('shows the error state and retries', async () => {
    mocks.fetchCalendar.mockRejectedValueOnce(new Error('no'))
    mount()
    expect(await screen.findByRole('alert')).toHaveTextContent("We couldn't load your lessons.")
    fireEvent.click(screen.getByRole('button', { name: 'Try again' }))
    expect(await screen.findByText('No lessons on this day.')).toBeInTheDocument()
  })

  it('disables New lesson offline', async () => {
    mocks.online = false
    mount()
    await screen.findByText('No lessons on this day.')
    expect(screen.getAllByRole('button', { name: 'New lesson' })[0]).toBeDisabled()
  })

  describe('views, filters, memory and moving', () => {
    const lessonOn = (over = {}) => ({ ...fixtureLesson({ id: 'l-9', title: 'Indices', scheduled_at: '2037-03-04T09:00:00.000Z', ends_at: '2037-03-04T10:00:00.000Z', timezone: 'UTC', ...over }), day: '2037-03-04' })
    const withLesson = (lesson = lessonOn()) => mocks.fetchCalendar.mockImplementation(async ({ day }: { day: string }) => ({ timezone: 'UTC', lessons: [lesson], days: {}, selectedDay: { date: day, lessons: [lesson] }, truncated: false }))

    it('opens on Month on a desktop, Week on a tablet and Agenda on a phone', async () => {
      mount()
      expect(await screen.findByRole('button', { name: 'Month' })).toHaveAttribute('aria-pressed', 'true')
      cleanup()
      mocks.tier = 'tablet'
      mount()
      expect(await screen.findByRole('button', { name: 'Week' })).toHaveAttribute('aria-pressed', 'true')
      cleanup()
      mocks.tier = 'phone'
      mount()
      expect(await screen.findByRole('button', { name: 'Agenda' })).toHaveAttribute('aria-pressed', 'true')
      expect(screen.queryByRole('button', { name: 'Month' })).not.toBeInTheDocument()
      expect(screen.queryByRole('button', { name: 'Week' })).not.toBeInTheDocument()
      expect(screen.getByRole('button', { name: 'Day' })).toBeInTheDocument()
      // Agenda starts today and shows two weeks.
      await waitFor(() => expect(mocks.fetchCalendar).toHaveBeenCalledWith({ from: '2037-03-04', to: '2037-03-17', day: '2037-03-04' }))
    })

    it('asks for a day earlier in Week and Day, so a lesson running in from the evening before is found', async () => {
      mocks.search = 'view=week&day=2037-03-04'
      mount()
      await waitFor(() => expect(mocks.fetchCalendar).toHaveBeenCalledWith({ from: '2037-03-01', to: '2037-03-08', day: '2037-03-04' }))
      cleanup()
      mocks.search = 'view=day&day=2037-03-04'
      mount()
      await waitFor(() => expect(mocks.fetchCalendar).toHaveBeenCalledWith({ from: '2037-03-03', to: '2037-03-04', day: '2037-03-04' }))
    })

    it('remembers the view used last for each person, and a link beats it', async () => {
      mount()
      fireEvent.click(await screen.findByRole('button', { name: 'Week' }))
      expect(mocks.replace).toHaveBeenLastCalledWith('/dashboard/schedule?view=week', { scroll: false })
      expect(window.localStorage.getItem('kanvise:calendar-view:t-1')).toBe('week')
      cleanup()
      mount()
      expect(await screen.findByRole('button', { name: 'Week' })).toHaveAttribute('aria-pressed', 'true')
      cleanup()
      mocks.session = { ...session, data: { ...session.data, user: { id: 't-2' } } }
      mount()
      expect(await screen.findByRole('button', { name: 'Month' })).toHaveAttribute('aria-pressed', 'true')
      cleanup()
      mocks.session = session
      mocks.search = 'view=day'
      mount()
      expect(await screen.findByRole('button', { name: 'Day' })).toHaveAttribute('aria-pressed', 'true')
    })

    it('does not open a view the screen does not offer, even if it was remembered', async () => {
      window.localStorage.setItem('kanvise:calendar-view:t-1', 'month')
      mocks.tier = 'phone'
      mount()
      expect(await screen.findByRole('button', { name: 'Agenda' })).toHaveAttribute('aria-pressed', 'true')
    })

    it('sends the filters to the API, and keeps them in the URL', async () => {
      mocks.search = 'course=c-1&student=s-1'
      mount()
      await waitFor(() => expect(mocks.fetchCalendar).toHaveBeenCalledWith({ from: '2037-02-23', to: '2037-04-05', day: '2037-03-04', course_id: 'c-1', student_id: 's-1' }))
      expect(await screen.findByRole('button', { name: /Filter\s*·?\s*2/ })).toBeInTheDocument()
      fireEvent.click(screen.getByRole('button', { name: 'Remove filter: Course: Algebra 1' }))
      expect(mocks.replace).toHaveBeenLastCalledWith('/dashboard/schedule?student=s-1', { scroll: false })
    })

    it('changes the time zone of the view only, through the URL', async () => {
      mocks.search = 'tz=Europe%2FLondon'
      mount()
      await waitFor(() => expect(mocks.fetchCalendar).toHaveBeenCalledWith(expect.objectContaining({ tz: 'Europe/London' })))
    })

    it('steps by the view: a week in Week, a day in Day', async () => {
      mocks.search = 'view=week&day=2037-03-04'
      mount()
      fireEvent.click(await screen.findByRole('button', { name: 'Next week' }))
      expect(mocks.replace).toHaveBeenLastCalledWith('/dashboard/schedule?view=week&day=2037-03-11&month=2037-03', { scroll: false })
      cleanup()
      mocks.search = 'view=day&day=2037-03-04'
      mount()
      fireEvent.click(await screen.findByRole('button', { name: 'Previous day' }))
      expect(mocks.replace).toHaveBeenLastCalledWith('/dashboard/schedule?view=day&day=2037-03-03&month=2037-03', { scroll: false })
    })

    it('opens Day from a day header or +N more', async () => {
      mocks.search = 'view=week&day=2037-03-04'
      mount()
      fireEvent.click(await screen.findByRole('button', { name: 'Thursday 5 March' }))
      expect(mocks.replace).toHaveBeenLastCalledWith('/dashboard/schedule?view=day&day=2037-03-05&month=2037-03', { scroll: false })
    })

    it('opens a lesson from its cell with the popover, then moves it by keyboard into Reschedule with the new time filled in', async () => {
      mocks.search = 'view=week&day=2037-03-04'
      withLesson()
      mocks.fetchLesson.mockResolvedValue(fixtureDetail({ id: 'l-9', title: 'Indices', timezone: 'UTC', scheduled_at: '2037-03-04T09:00:00.000Z', ends_at: '2037-03-04T10:00:00.000Z', duration_minutes: 60 }))
      mount()
      const chip = await screen.findByRole('button', { name: /Indices/ })
      chip.focus()
      fireEvent.keyDown(chip, { key: 'm' })
      fireEvent.keyDown(chip, { key: 'ArrowDown' })
      fireEvent.keyDown(chip, { key: 'ArrowDown' })
      fireEvent.keyDown(chip, { key: 'ArrowRight' })
      fireEvent.keyDown(chip, { key: 'Enter' })
      const dialog = await screen.findByRole('dialog', { name: 'Reschedule lesson' })
      // 9:00 AM on the 4th, moved 30 minutes and a day, still one hour long.
      expect(dialog).toHaveAttribute('data-lesson', 'l-9')
      expect(dialog).toHaveAttribute('data-start', '2037-03-05T09:30')
      expect(dialog).toHaveAttribute('data-end', '2037-03-05T10:30')
      expect(mocks.rescheduleLesson).not.toHaveBeenCalled()
    })

    it('keeps the real length when a lesson is moved across a London clock change', async () => {
      mocks.search = 'view=week&day=2037-03-29&tz=Europe/London'
      // 00:00 to 02:00 on the wall on Sun 29 Mar is one real hour: the clocks go forward at 01:00.
      const lesson = { ...fixtureLesson({ id: 'l-9', title: 'Indices', scheduled_at: '2037-03-29T00:00:00.000Z', ends_at: '2037-03-29T01:00:00.000Z', duration_minutes: 60, timezone: 'Europe/London' }), day: '2037-03-29' }
      mocks.fetchCalendar.mockImplementation(async ({ day }: { day: string }) => ({ timezone: 'Europe/London', lessons: [lesson], days: {}, selectedDay: { date: day, lessons: [lesson] }, truncated: false }))
      mount()
      const chip = await screen.findByRole('button', { name: /Indices/ })
      chip.focus()
      fireEvent.keyDown(chip, { key: 'm' })
      fireEvent.keyDown(chip, { key: 'ArrowRight' })
      fireEvent.keyDown(chip, { key: 'Enter' })
      const dialog = await screen.findByRole('dialog', { name: 'Reschedule lesson' })
      // Moved a day to Mon 30 Mar 00:00, still one hour long. Subtracting wall times would give two.
      expect(dialog).toHaveAttribute('data-start', '2037-03-30T00:00')
      expect(dialog).toHaveAttribute('data-end', '2037-03-30T01:00')
    })

    it('fills Reschedule in the zone the calendar is drawn in', async () => {
      mocks.search = 'view=week&day=2037-03-04&tz=Europe%2FLondon'
      const lesson = lessonOn({ timezone: 'Africa/Lagos' })
      mocks.fetchCalendar.mockImplementation(async ({ day }: { day: string }) => ({ timezone: 'Europe/London', lessons: [lesson], days: {}, selectedDay: { date: day, lessons: [lesson] }, truncated: false }))
      mocks.fetchLesson.mockResolvedValue(fixtureDetail({ id: 'l-9', timezone: 'Africa/Lagos', scheduled_at: '2037-03-04T09:00:00.000Z', ends_at: '2037-03-04T10:00:00.000Z', duration_minutes: 60 }))
      mount()
      const chip = await screen.findByRole('button', { name: /Indices/ })
      chip.focus()
      fireEvent.keyDown(chip, { key: 'm' })
      fireEvent.keyDown(chip, { key: 'ArrowDown' })
      fireEvent.keyDown(chip, { key: 'Enter' })
      // The lesson is at 09:00 London; one step down is 9:15 London, and the boxes are in London time too.
      expect(await screen.findByRole('dialog', { name: 'Reschedule lesson' })).toHaveAttribute('data-start', '2037-03-04T09:15')
    })

    it('opens Reschedule from the popover with the lesson as it is', async () => {
      mocks.search = 'view=week&day=2037-03-04'
      withLesson()
      mocks.fetchLesson.mockResolvedValue(fixtureDetail({ id: 'l-9' }))
      mount()
      fireEvent.click(await screen.findByRole('button', { name: /Indices/ }))
      fireEvent.click(screen.getByRole('button', { name: 'Reschedule' }))
      expect(await screen.findByRole('dialog', { name: 'Reschedule lesson' })).toHaveAttribute('data-start', '')
    })

    it('gives an Undo toast after a lesson is moved', async () => {
      mocks.search = 'view=week&day=2037-03-04'
      withLesson()
      mocks.fetchLesson.mockResolvedValue(fixtureDetail({ id: 'l-9' }))
      mount()
      fireEvent.click(await screen.findByRole('button', { name: /Indices/ }))
      fireEvent.click(screen.getByRole('button', { name: 'Reschedule' }))
      fireEvent.click(await screen.findByRole('button', { name: 'Reschedule' }))
      expect(mocks.undo).toHaveBeenCalledTimes(1)
      // Undo moves it back to where it was: 4:00 PM Lagos time on 2 March.
      mocks.rescheduleLesson.mockResolvedValue({ lesson: null, lesson_ids: ['l-9'] })
      mocks.undo.mock.calls[0][0].onUndo()
      expect(mocks.rescheduleLesson).toHaveBeenCalledWith('l-9', { starts_at_local: '2037-03-02T16:00', duration_minutes: 60, scope: 'this' })
    })

    it('does not let a tutor move a lesson that belongs to another tutor, but an admin can', async () => {
      mocks.search = 'view=week&day=2037-03-04'
      withLesson(lessonOn({ tutor: { id: 't-9', first_name: 'Sam', last_name: 'Lee' } }))
      mount()
      fireEvent.click(await screen.findByRole('button', { name: /Indices/ }))
      expect(screen.queryByRole('button', { name: 'Reschedule' })).not.toBeInTheDocument()
      cleanup()
      mocks.session = { ...session, data: { ...session.data, capabilities: { isAdmin: true, organisationType: 'centre' }, view: { active: 'admin' } } }
      mount()
      fireEvent.click(await screen.findByRole('button', { name: /Indices/ }))
      expect(screen.getByRole('button', { name: 'Reschedule' })).toBeInTheDocument()
    })

    it('says so and closes when the lesson cannot be loaded for a move', async () => {
      mocks.search = 'view=week&day=2037-03-04'
      withLesson()
      mocks.fetchLesson.mockRejectedValue(new Error('no'))
      mount()
      fireEvent.click(await screen.findByRole('button', { name: /Indices/ }))
      fireEvent.click(screen.getByRole('button', { name: 'Reschedule' }))
      await waitFor(() => expect(mocks.info).toHaveBeenCalledWith("We couldn't open that lesson. Try again."))
    })

    it('opens the wizard with the time of an empty slot', async () => {
      mocks.search = 'view=week&day=2037-03-04'
      mount()
      const column = await screen.findByTestId('column-2037-03-05')
      vi.spyOn(column, 'getBoundingClientRect').mockReturnValue({ top: 0, left: 0, right: 100, bottom: 1152, width: 100, height: 1152, x: 0, y: 0, toJSON: () => ({}) })
      fireEvent.click(column, { clientY: 15 * 48 + 30 })
      const dialog = screen.getByRole('dialog', { name: 'New lesson' })
      expect(dialog).toHaveAttribute('data-date', '2037-03-05')
      expect(dialog).toHaveAttribute('data-start', '15:30')
    })
  })
})
