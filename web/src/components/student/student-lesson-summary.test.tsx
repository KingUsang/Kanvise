import { cleanup, render, screen, within } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { StudentLessonView } from './student-lesson-view'
import { detailOf, PAST } from './student-lessons-fixtures'
import type { StudentSummary } from '@/lib/lesson-summary-api'

vi.mock('@/lib/offline/use-online', () => ({ useOnline: () => true }))
afterEach(cleanup)

const summary = (over: Partial<StudentSummary> = {}): StudentSummary => ({
  completed_at: '2026-11-30T17:00:00Z', edited_at: null, went_well: 'You set up both equations without help.', work_on: 'Slow down on the subtracting step.',
  covered: [{ topic_id: 'p-1', title: 'Factorising', mark: 'needs_more_work' }, { topic_id: 'p-2', title: 'Graphs', mark: null }], extra_covered: ['Checking by substitution'], homework: null, ...over,
})

const complete = PAST.find((row) => row.status === 'complete') ?? { ...PAST[0], status: 'complete' as const }
const view = (extra: Parameters<typeof detailOf>[1]) => render(<StudentLessonView state={{ kind: 'ready', lesson: detailOf({ ...complete, status: 'complete' }, extra) }} onRetry={vi.fn()} zone="Africa/Lagos" />)

describe('the summary on the student\'s lesson (09 SA-05)', () => {
  it('shows What we covered, What went well and What to work on, with the student\'s own choice', () => {
    view({ summary: summary() })
    const card = screen.getByRole('region', { name: 'Summary' })
    expect(within(card).getByText('Factorising')).toBeInTheDocument()
    expect(within(card).getByText('Needs more work')).toBeInTheDocument()
    expect(within(card).getByText('Checking by substitution')).toBeInTheDocument()
    expect(within(card).getByText('You set up both equations without help.')).toBeInTheDocument()
    expect(within(card).getByText('Slow down on the subtracting step.')).toBeInTheDocument()
  })

  it('shows no Homework section until step 7 and never any lesson notes', () => {
    view({ summary: summary() })
    expect(screen.queryByText('Homework')).not.toBeInTheDocument()
    expect(document.body.textContent).not.toMatch(/notes|private/i)
  })

  it('says Edited when the tutor changed it afterwards', () => {
    view({ summary: summary({ edited_at: '2026-12-01T09:10:00Z' }) })
    expect(screen.getByText('Edited 1 Dec, 10:10 AM')).toBeInTheDocument()
  })

  it('draws no summary card when there is none, or when it is not a summary object', () => {
    view({ summary: null })
    expect(screen.queryByRole('region', { name: 'Summary' })).not.toBeInTheDocument()
    cleanup()
    view({ summary: 'Secret summary text' as unknown as StudentSummary })
    expect(screen.queryByText('Secret summary text')).not.toBeInTheDocument()
  })

  it('does not show a summary on a lesson that is not complete', () => {
    render(<StudentLessonView state={{ kind: 'ready', lesson: detailOf({ ...complete, status: 'awaiting_summary' }, { summary: summary() }) }} onRetry={vi.fn()} zone="Africa/Lagos" />)
    expect(screen.queryByRole('region', { name: 'Summary' })).not.toBeInTheDocument()
    expect(screen.getByText(/hasn't added a summary yet\./)).toBeInTheDocument()
  })
})
