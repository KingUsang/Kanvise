import { fireEvent, render, screen, waitFor } from '@testing-library/react'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { StudentNotificationsView, studentNotificationHref } from './student-notifications-view'

const api = vi.hoisted(() => ({ fetch: vi.fn(), read: vi.fn() }))
vi.mock('@/lib/student-app-api', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/lib/student-app-api')>()),
  fetchStudentNotifications: api.fetch,
  markStudentNotificationsRead: api.read,
}))

import { StudentNotifications } from './student-notifications'

const now = new Date('2026-12-02T12:00:00Z')
const items = [
  { id: 'a', type: 'class_cancelled', related_entity_id: 'class/1', title: 'Your lesson on Mon was cancelled.', body: 'Physics', is_read: false, created_at: '2026-12-02T09:02:00Z' },
  { id: 'b', type: 'mock_published', related_entity_id: 'b', title: 'New quiz: Simultaneous equations check.', body: '', is_read: true, created_at: '2026-12-01T09:00:00Z' },
]

describe('StudentNotificationsView (SA-09)', () => {
  it('lists the events newest first with when they happened and links known events', () => {
    render(<StudentNotificationsView items={items} now={now} />)
    expect(screen.getByRole('heading', { name: 'Notifications' })).toBeInTheDocument()
    const rows = screen.getAllByRole('listitem')
    expect(rows[0]).toHaveTextContent('Your lesson on Mon was cancelled.')
    expect(rows[0]).toHaveAttribute('data-unread', 'true')
    expect(rows[1]).toHaveTextContent('Yesterday')
    expect(rows[1]).not.toHaveAttribute('data-unread')
    expect(screen.getAllByRole('link', { name: 'Open' })).toHaveLength(2)
    expect(screen.getAllByRole('link', { name: 'Open' })[0]).toHaveAttribute('href', '/dashboard/student/lessons/class%2F1')
    expect(screen.getAllByRole('link', { name: 'Open' })[1]).toHaveAttribute('href', '/dashboard/student/mocks/b')
  })

  it('has an empty state, a loading state and a failed state with Try again', () => {
    const { rerender } = render(<StudentNotificationsView items={[]} />)
    expect(screen.getByText("You're all caught up.")).toBeInTheDocument()
    rerender(<StudentNotificationsView items={[]} loading />)
    expect(screen.getByRole('status', { name: 'Loading notifications' })).toBeInTheDocument()
    const retry = vi.fn()
    rerender(<StudentNotificationsView items={[]} error onRetry={retry} />)
    expect(screen.getByText("We couldn't load your notifications.")).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Try again' })).toBeInTheDocument()
  })

  it('links known notifications to their destination and leaves unknown legacy types readable', () => {
    expect(studentNotificationHref({ type: 'class_cancelled', related_entity_id: 'class/1' })).toBe('/dashboard/student/lessons/class%2F1')
    expect(studentNotificationHref({ type: 'class_recap_ready', related_entity_id: 'class-1' })).toBe('/dashboard/student/classes/class-1/recording')
    expect(studentNotificationHref({ type: 'starting_check_sent', related_entity_id: 'check-1' })).toBe('/dashboard/student/starting-check/check-1')
    expect(studentNotificationHref({ type: 'homework_set', related_entity_id: 'hw-1' })).toBe('/dashboard/student/homework/hw-1')
    expect(studentNotificationHref({ type: 'homework_marked', related_entity_id: 'hw-1' })).toBe('/dashboard/student/homework/hw-1')
    expect(studentNotificationHref({ type: 'quiz_set', related_entity_id: 'quiz-1' })).toBe('/dashboard/student/quizzes/quiz-1')
    expect(studentNotificationHref({ type: 'lesson_summary_completed', related_entity_id: 'lesson-1' })).toBe('/dashboard/student/lessons/lesson-1')
    expect(studentNotificationHref({ type: 'recording_ready', related_entity_id: 'lesson-1' })).toBe('/dashboard/student/lessons/lesson-1')
    expect(studentNotificationHref({ type: 'old_event', related_entity_id: 'x' })).toBeNull()
  })
})

describe('StudentNotifications', () => {
  beforeEach(() => { vi.clearAllMocks(); api.read.mockResolvedValue(undefined) })

  function mount() {
    const client = new QueryClient({ defaultOptions: { queries: { retry: false } } })
    return render(<QueryClientProvider client={client}><StudentNotifications /></QueryClientProvider>)
  }

  it('marks the list as read once when there is something new', async () => {
    api.fetch.mockResolvedValue({ items, unread_count: 1 })
    mount()
    expect(await screen.findByText('Your lesson on Mon was cancelled.')).toBeInTheDocument()
    await waitFor(() => expect(api.read).toHaveBeenCalledTimes(1))
  })

  it('does not mark anything when nothing is new', async () => {
    api.fetch.mockResolvedValue({ items: [], unread_count: 0 })
    mount()
    expect(await screen.findByText("You're all caught up.")).toBeInTheDocument()
    expect(api.read).not.toHaveBeenCalled()
  })

  it('keeps the list visible and offers a retry when marking it read fails', async () => {
    api.fetch.mockResolvedValue({ items, unread_count: 1 })
    api.read.mockRejectedValueOnce(new Error('offline')).mockResolvedValueOnce(undefined)
    mount()
    expect(await screen.findByText('Your lesson on Mon was cancelled.')).toBeInTheDocument()
    expect(await screen.findByRole('alert')).toHaveTextContent("Couldn't mark your notifications as read. Try again.")
    fireEvent.click(screen.getByRole('alert').querySelector('button') as HTMLButtonElement)
    await waitFor(() => expect(api.read).toHaveBeenCalledTimes(2))
    expect(screen.queryByRole('alert')).not.toBeInTheDocument()
  })
})
