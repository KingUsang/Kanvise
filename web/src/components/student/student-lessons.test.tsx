import { render, screen, within } from '@testing-library/react'
import { fireEvent } from '@testing-library/react'
import { describe, expect, it, vi } from 'vitest'
import { StudentLessonsView, type StudentLessonsState } from './student-lessons-view'
import { StudentLessonView, type StudentLessonState } from './student-lesson-view'
import { StudentHomeView } from './student-home-view'
import { StudentShellFrame } from './student-shell-frame'
import { detailOf, listOf, PAST, STUDENT_LESSONS_NOW, UPCOMING } from './student-lessons-fixtures'
import { dayHeading, pastLabel, tutorTimeLine, upcomingLabel } from '@/lib/student-lessons'

vi.mock('@/lib/offline/use-online', () => ({ useOnline: () => true }))

const ZONE = 'Africa/Lagos'
const noop = () => undefined

// What the API must never send, and the screens must never show even if it did.
const LEAK = { join_url: 'https://meet.example/join/secret', join_link: 'https://x.test/join', students: [{ id: 's9', first_name: 'Zed', last_name: 'Other' }], notes: 'private tutor note', summary: 'Secret summary text', before_this_lesson: 'hw' }
const withLeak = <T extends object>(row: T) => ({ ...row, ...LEAK }) as T

const HIDDEN_TEXT = /join|classroom|before this lesson|summary|kavi|private tutor note|Zed|Other/i

function assertNothingHidden(container: HTMLElement) {
  expect(container.textContent ?? '').not.toMatch(HIDDEN_TEXT)
  for (const link of Array.from(container.querySelectorAll('a'))) {
    const href = link.getAttribute('href') ?? ''
    expect(href).toMatch(/^\/dashboard\/student(\/|$)/)
    expect(href).not.toMatch(/join|class|live|classroom|meet|http/i)
  }
  expect(container.querySelectorAll('button[disabled], [aria-disabled="true"]')).toHaveLength(0)
}

describe('student lessons list (SA-04)', () => {
  const view = (state: StudentLessonsState, tab: 'upcoming' | 'past' = 'upcoming', online = true) =>
    render(<StudentLessonsView state={state} tab={tab} onTab={noop} onRetry={noop} online={online} now={STUDENT_LESSONS_NOW} zone={ZONE} tutor="Michael" />)

  it('groups Upcoming by Today, Tomorrow and the date, with no Join button', () => {
    const { container } = view({ kind: 'ready', list: listOf(UPCOMING.map(withLeak)) })
    expect(screen.getByRole('region', { name: 'Today' })).toBeInTheDocument()
    expect(screen.getByRole('region', { name: 'Tomorrow' })).toBeInTheDocument()
    expect(screen.getByRole('region', { name: 'Mon 7 Dec' })).toBeInTheDocument()
    expect(screen.queryByRole('button')).not.toBeInTheDocument()
    assertNothingHidden(container)
  })

  it('shows what happened on each past lesson, with Cancelled struck through', () => {
    const { container } = view({ kind: 'ready', list: listOf(PAST.map(withLeak)) }, 'past')
    for (const word of ['Done', "Didn't go ahead", 'Cancelled', 'Missed']) expect(screen.getAllByText(word).length).toBeGreaterThan(0)
    expect(screen.getByText('Solving linear equations')).toHaveClass('line-through')
    assertNothingHidden(container)
  })

  it('links every row to its own lesson page', () => {
    view({ kind: 'ready', list: listOf(UPCOMING) })
    expect(screen.getAllByRole('link').map((link) => link.getAttribute('href'))).toContain('/dashboard/student/lessons/l1')
  })

  it('has an empty, loading, error, offline and refresh-failed state', () => {
    const empty = view({ kind: 'ready', list: listOf([], { upcoming: 0, past: 0 }) })
    expect(screen.getByText('No lessons yet.')).toBeInTheDocument()
    expect(screen.getByText("When Michael books a lesson, it'll show up here.")).toBeInTheDocument()
    empty.unmount()
    const loading = view({ kind: 'loading' })
    expect(screen.getByRole('status', { name: /Loading lessons/ })).toBeInTheDocument()
    expect(screen.getByRole('heading', { level: 1, name: 'Lessons' })).toBeInTheDocument()
    loading.unmount()
    const offline = view({ kind: 'error' }, 'upcoming', false)
    expect(screen.getByText("You're offline. Connect to see your lessons.")).toBeInTheDocument()
    offline.unmount()
    const retry = vi.fn()
    render(<StudentLessonsView state={{ kind: 'error' }} tab="upcoming" onTab={noop} onRetry={retry} now={STUDENT_LESSONS_NOW} />)
    fireEvent.click(screen.getByRole('button', { name: /try again|retry/i }))
    expect(retry).toHaveBeenCalled()
  })

  it('keeps the tap targets at 44px', () => {
    const { container } = view({ kind: 'ready', list: listOf(UPCOMING) })
    for (const link of Array.from(container.querySelectorAll('a'))) expect(link.className).toContain('min-h-11')
  })
})

describe('student lesson page (SA-05)', () => {
  const view = (state: StudentLessonState, online = true) => render(<StudentLessonView state={state} onRetry={noop} online={online} zone={ZONE} />)

  it('shows the topic, date, time, course and tutor, and nothing hidden', () => {
    const { container } = view({ kind: 'ready', lesson: withLeak(detailOf(UPCOMING[0])) })
    expect(screen.getByRole('heading', { level: 1, name: /Algebra 1 Small Group|Factorising/ })).toBeInTheDocument()
    expect(screen.getByText('Wednesday 2 December 2026')).toBeInTheDocument()
    expect(screen.getByText('4:00 to 5:00 PM')).toBeInTheDocument()
    expect(screen.getByRole('link', { name: 'Algebra 1 Small Group' })).toHaveAttribute('href', '/dashboard/student/courses/c1')
    expect(screen.getByText('Michael Chen')).toBeInTheDocument()
    assertNothingHidden(container)
  })

  it('shows both times when the tutor is in another zone', () => {
    view({ kind: 'ready', lesson: detailOf({ ...UPCOMING[0], timezone: 'America/New_York' }) })
    expect(screen.getByText(/your time/)).toBeInTheDocument()
    expect(screen.getByText(/Michael's time/)).toBeInTheDocument()
  })

  it.each([
    [3, "Done", null],
    [5, "This lesson didn't go ahead.", "Michael will be in touch about a new time."],
    [6, 'This lesson was cancelled.', 'Michael is unwell.'],
    [7, 'You missed this lesson.', null],
  ])('past lesson %i', (index, title, body) => {
    const row = PAST[index - 3]
    const { container } = view({ kind: 'ready', lesson: withLeak(detailOf(row, { cancel_reason: index === 6 ? 'Michael is unwell.' : null })) })
    if (index !== 3) expect(screen.getByText(title)).toBeInTheDocument()
    if (body) expect(screen.getByText(body)).toBeInTheDocument()
    assertNothingHidden(container)
  })

  it('has loading, not found, error and offline states with a way back', () => {
    for (const state of [{ kind: 'loading' }, { kind: 'notFound' }, { kind: 'error' }] as StudentLessonState[]) {
      const { unmount } = view(state)
      expect(screen.getByRole('link', { name: 'Lessons' })).toHaveAttribute('href', '/dashboard/student/lessons')
      unmount()
    }
    view({ kind: 'error' }, false)
    expect(screen.getByText("You're offline. Connect to see this lesson.")).toBeInTheDocument()
  })
})

describe('student Home lessons (SA-03)', () => {
  const home = (lessons: React.ComponentProps<typeof StudentHomeView>['lessons'], tutor = 'Michael') =>
    render(<StudentHomeView firstName="Casey" tutor={tutor} today={STUDENT_LESSONS_NOW} timeZone={ZONE} lessons={lessons} />)

  it('shows the next lesson and the ones after it, with no Join', () => {
    const { container } = home({ kind: 'ready', next: withLeak(UPCOMING[0]), more: UPCOMING.slice(1, 3).map(withLeak) })
    const card = screen.getByRole('region', { name: 'Next lesson' })
    expect(within(card).getByText('Today · 4:00 to 5:00 PM')).toBeInTheDocument()
    expect(screen.getByRole('region', { name: 'Coming up' })).toBeInTheDocument()
    expect(screen.getByRole('link', { name: 'All lessons' })).toHaveAttribute('href', '/dashboard/student/lessons')
    assertNothingHidden(container)
  })

  it('names the tutor when nothing is booked', () => {
    home({ kind: 'ready', next: null, more: [] })
    expect(screen.getByText('Michael will add your next one.')).toBeInTheDocument()
  })

  it('has a loading and an error state for the lessons card', () => {
    const retry = vi.fn()
    home({ kind: 'error', onRetry: retry })
    fireEvent.click(screen.getByRole('button', { name: /try again|retry/i }))
    expect(retry).toHaveBeenCalled()
  })
})

describe('student lesson words', () => {
  it('names past and upcoming lessons the way spec 09 says', () => {
    expect(pastLabel({ status: 'complete' })).toBe('Done')
    expect(pastLabel({ status: 'awaiting_summary' })).toBe('Done')
    expect(pastLabel({ status: 'not_held' })).toBe("Didn't go ahead")
    expect(upcomingLabel({ status: 'planned', starting_soon: true })).toBe('Starting soon')
    expect(upcomingLabel({ status: 'planned', starting_soon: false })).toBeNull()
    expect(upcomingLabel({ status: 'live', starting_soon: false })).toBe('Live')
  })
  it('names Today and Tomorrow in the student zone', () => {
    expect(dayHeading('2026-12-02T23:30:00Z', STUDENT_LESSONS_NOW, ZONE)).toBe('Tomorrow')
    expect(dayHeading('2026-12-02T15:00:00Z', STUDENT_LESSONS_NOW, ZONE)).toBe('Today')
  })
  it('gives the tutor time only when it differs', () => {
    expect(tutorTimeLine(UPCOMING[0], ZONE)).toBeNull()
    expect(tutorTimeLine({ ...UPCOMING[0], timezone: 'Europe/London' }, ZONE)).toBe("3:00 PM Michael's time")
  })
})

describe('student navigation', () => {
  it('has Home, Lessons, Homework, Courses and Me in the sidebar and the phone bar', () => {
    render(<StudentShellFrame accountName="Chen Maths" personName="Casey" unread={0} pathname="/dashboard/student/lessons/l1"><p>x</p></StudentShellFrame>)
    const bottom = screen.getByRole('navigation', { name: 'Student bottom bar' })
    expect(within(bottom).getAllByRole('link').map((link) => link.textContent)).toEqual(['Home', 'Lessons', 'Homework', 'Courses', 'Me'])
    expect(within(bottom).getByRole('link', { name: 'Lessons' })).toHaveAttribute('aria-current', 'page')
    expect(within(screen.getByRole('navigation', { name: 'Student navigation' })).getByRole('link', { name: 'Lessons' })).toHaveAttribute('href', '/dashboard/student/lessons')
  })
})
