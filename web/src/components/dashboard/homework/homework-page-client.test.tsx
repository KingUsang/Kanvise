import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import type { HomeworkDetail } from '@/lib/homework-api'

const mocks = vi.hoisted(() => ({ getHomework: vi.fn(), remindStudent: vi.fn(), closeHomework: vi.fn() }))

vi.mock('@/lib/account-preference', () => ({ useActiveAccountId: () => 'acc-1' }))
vi.mock('@/lib/toast', () => ({ toast: { success: vi.fn(), info: vi.fn(), error: vi.fn() } }))
vi.mock('./marking-sheet', () => ({ MarkingSheet: () => <div>Marking sheet</div> }))
vi.mock('@/lib/homework-api', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/lib/homework-api')>()),
  getHomework: mocks.getHomework,
  remindStudent: mocks.remindStudent,
  closeHomework: mocks.closeHomework,
}))

import { HomeworkPageClient } from './homework-page-client'

const student = (id: string, first: string, over: Partial<HomeworkDetail['students'][number]> = {}): HomeworkDetail['students'][number] => ({
  id, first_name: first, last_name: 'Davis', status: 'not_handed_in', is_late: false, submitted_at: null, score: null,
  feedback: null, reviewed_at: null, redo_asked_at: null, submission_id: null, ...over,
})

const homework = (students: HomeworkDetail['students']): HomeworkDetail => ({
  id: 'hw-1', course_id: 'c-1', title: 'Forces worksheet', description: 'Answer all eight questions.',
  deadline_at: '2037-03-05T17:00:00.000Z', status: 'open', hand_in_mode: 'both', marking_mode: 'mark', max_mark: 10,
  lesson_id: null, topic_ids: [], closed_at: null, students,
})

function renderPage() {
  return render(
    <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
      <HomeworkPageClient homeworkId="hw-1" />
    </QueryClientProvider>,
  )
}

describe('Homework page', () => {
  beforeEach(() => { mocks.getHomework.mockReset(); mocks.remindStudent.mockReset().mockResolvedValue(undefined) })

  it('one-to-one: names the student, shows their mark and feedback, and has no class list or counts', async () => {
    mocks.getHomework.mockResolvedValue(homework([student('s-1', 'Casey', { status: 'marked', submitted_at: '2037-03-02T18:00:00.000Z', score: 8, feedback: 'Much clearer diagrams.' })]))
    renderPage()
    expect(await screen.findByText('For Casey Davis')).toBeInTheDocument()
    expect(screen.getByRole('heading', { name: 'Casey Davis' })).toBeInTheDocument()
    expect(screen.getByText('8/10')).toBeInTheDocument()
    expect(screen.getByText('Much clearer diagrams.')).toBeInTheDocument()
    expect(screen.queryByRole('heading', { name: 'Students' })).not.toBeInTheDocument()
    expect(screen.queryByText(/handed in$/)).not.toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Mark next' })).not.toBeInTheDocument()
  })

  it('one-to-one: the main action is Remind while nothing is handed in, and Mark once it is', async () => {
    mocks.getHomework.mockResolvedValueOnce(homework([student('s-1', 'Casey')]))
    const { unmount } = renderPage()
    await userEvent.click((await screen.findAllByRole('button', { name: 'Remind Casey' }))[0])
    expect(mocks.remindStudent).toHaveBeenCalledWith('hw-1', 's-1')
    unmount()

    mocks.getHomework.mockResolvedValueOnce(homework([student('s-1', 'Casey', { status: 'handed_in', submitted_at: '2037-03-04T18:00:00.000Z', submission_id: 'sub-1' })]))
    renderPage()
    expect((await screen.findAllByRole('button', { name: 'Mark' })).length).toBeGreaterThan(0)
    expect(screen.getByRole('button', { name: 'Open hand-in' })).toBeInTheDocument()
  })

  it('group: lists students with the handed-in count and Mark next', async () => {
    mocks.getHomework.mockResolvedValue(homework([
      student('s-1', 'Casey', { status: 'handed_in', submitted_at: '2037-03-04T18:00:00.000Z', submission_id: 'sub-1' }),
      student('s-2', 'Amara', { status: 'marked', submitted_at: '2037-03-03T18:00:00.000Z', score: 9 }),
      student('s-3', 'Dana'),
    ]))
    renderPage()
    expect(await screen.findByRole('heading', { name: 'Students' })).toBeInTheDocument()
    expect(screen.getByText('2 of 3 handed in')).toBeInTheDocument()
    expect(screen.getAllByRole('button', { name: 'Mark next' }).length).toBeGreaterThan(0)
    expect(screen.getByRole('button', { name: 'Remind' })).toBeInTheDocument()
    expect(screen.queryByText(/^For /)).not.toBeInTheDocument()
  })
})
