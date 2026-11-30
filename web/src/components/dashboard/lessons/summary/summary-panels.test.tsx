import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { fixtureDetail } from '../lesson-fixtures'
import { CloseWithoutSummaryDialog } from './close-without-summary-dialog'
import { fixtureComplete, fixtureSummary } from './summary-fixtures'
import { MarkMissedDialog, SummaryBanner, SummaryTabContent, type SummaryQuery } from './summary-panels'

afterEach(cleanup)

const replacementHref = '/dashboard/lessons?new=1&course=c-1'
const ready = (data = fixtureSummary()): SummaryQuery => ({ kind: 'ready', data })

describe('the banner (05 LP-02, 08 SM-06)', () => {
  const banner = (status: 'awaiting_summary' | 'missed' | 'complete', summary: SummaryQuery, over = {}) => {
    const props = { onMarkMissed: vi.fn(), onNoSummary: vi.fn(), ...over }
    render(<SummaryBanner lesson={fixtureDetail({ status })} summary={summary} replacementHref={replacementHref} {...props} />)
    return props
  }

  it('Awaiting summary: names who the summary is for, with Write summary and a quiet No summary needed', () => {
    const props = banner('awaiting_summary', ready())
    expect(screen.getByText('This lesson has ended. Write the summary so Alex and Casey know what to work on.')).toBeInTheDocument()
    expect(screen.getByRole('link', { name: 'Write summary' })).toHaveAttribute('href', '/dashboard/lessons/l-1/summary')
    fireEvent.click(screen.getByRole('button', { name: 'No summary needed' }))
    expect(props.onNoSummary).toHaveBeenCalled()
    expect(screen.queryByRole('button', { name: 'Mark as missed' })).not.toBeInTheDocument()
  })

  it('says Continue summary once a draft exists, and still offers the banner while the summary loads', () => {
    banner('awaiting_summary', ready(fixtureSummary({ summary: { status: 'draft', went_well: 'x', work_on: '', per_student: false, no_homework: false, extra_covered: [], completed_at: null, edited_at: null } })))
    expect(screen.getByRole('link', { name: 'Continue summary' })).toBeInTheDocument()
    cleanup()
    banner('awaiting_summary', { kind: 'loading' })
    expect(screen.getByRole('link', { name: 'Write summary' })).toBeInTheDocument()
  })

  it('nobody came: Mark as missed, Schedule a replacement and Write a summary anyway', () => {
    const props = banner('awaiting_summary', ready(fixtureSummary({ nobody_came: true })))
    expect(screen.getByText("Alex and Casey didn't join this lesson.")).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: 'Mark as missed' }))
    expect(props.onMarkMissed).toHaveBeenCalled()
    expect(screen.getByRole('link', { name: 'Schedule a replacement' })).toHaveAttribute('href', replacementHref)
    expect(screen.getByRole('link', { name: 'Write a summary anyway' })).toHaveAttribute('href', '/dashboard/lessons/l-1/summary')
    expect(screen.queryByRole('link', { name: 'Write summary' })).not.toBeInTheDocument()
  })

  it('Missed: a grey banner with Schedule a replacement', () => {
    banner('missed', ready(fixtureSummary({ state: 'missed' })))
    expect(screen.getByText('Nobody joined this lesson.')).toBeInTheDocument()
    expect(screen.getByRole('link', { name: 'Schedule a replacement' })).toBeInTheDocument()
  })

  it('draws nothing for a Complete lesson', () => {
    banner('complete', ready(fixtureComplete()))
    expect(screen.queryByRole('alert')).not.toBeInTheDocument()
    expect(screen.queryByRole('status')).not.toBeInTheDocument()
  })
})

describe('the Summary tab (08 SM-05)', () => {
  const tab = (summary: SummaryQuery, over: Record<string, unknown> = {}) => {
    const props = { onRetry: vi.fn(), onReview: vi.fn(), onCopy: vi.fn(), onExportPdf: vi.fn(), ...over }
    render(<SummaryTabContent lesson={fixtureDetail({ status: 'complete', topic: { id: 'p-1', title: 'Factorising' } })} summary={summary} replacementHref={replacementHref} topicHref={(id) => `/dashboard/courses/c-1?tab=plan#topic-${id}`} {...props} />)
    return props
  }

  it('shows the sections, the plan line and progress bar, and a chip per topic', () => {
    tab(ready(fixtureComplete()))
    expect(screen.getByText('3 topics this lesson · 12 of 32 on the plan')).toBeInTheDocument()
    expect(screen.getByRole('progressbar', { name: 'Progress on the course plan' })).toHaveAttribute('aria-valuenow', '12')
    expect(screen.getByRole('link', { name: 'Factorising' })).toHaveAttribute('href', '/dashboard/courses/c-1?tab=plan#topic-p-1')
    const covered = screen.getByRole('region', { hidden: true, name: 'What we covered' })
    expect(within(covered).getByText('Waiting for review')).toBeInTheDocument()
    expect(within(covered).getByText('Knows it')).toBeInTheDocument()
    expect(within(covered).getByText('Needs more work')).toBeInTheDocument()
    expect(screen.getByText('Set up both equations without help.')).toBeInTheDocument()
    expect(screen.getByText('Signs when subtracting (questions 3 and 5).')).toBeInTheDocument()
    expect(screen.getByRole('link', { name: 'Edit summary' })).toHaveAttribute('href', '/dashboard/lessons/l-1/summary')
  })

  it('never shows the lesson notes, and leaves out Homework until step 7', () => {
    tab(ready(fixtureComplete()))
    expect(document.body.textContent).not.toContain('PRIVATE')
    expect(screen.queryByText('Homework')).not.toBeInTheDocument()
  })

  it('says N changes to review, with Review changes', () => {
    const props = tab(ready(fixtureComplete()))
    expect(screen.getByText('1 change to review')).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: 'Review changes' }))
    expect(props.onReview).toHaveBeenCalled()
  })

  it('shows no review line when nothing is waiting', () => {
    tab(ready(fixtureComplete({ outcomes: [] })))
    expect(screen.queryByText(/to review/)).not.toBeInTheDocument()
  })

  it('Share has Copy summary (student-facing text only) and Export as PDF', () => {
    const props = tab(ready(fixtureComplete()))
    fireEvent.click(screen.getByRole('button', { name: /Share/ }))
    fireEvent.click(screen.getByRole('menuitem', { name: 'Copy summary' }))
    const text = props.onCopy.mock.calls[0][0] as string
    expect(text).toContain('What went well\nSet up both equations without help.')
    expect(text).toContain('- Factorising (Needs more work)')
    expect(text).not.toContain('PRIVATE')
    fireEvent.click(screen.getByRole('button', { name: /Share/ }))
    fireEvent.click(screen.getByRole('menuitem', { name: 'Export as PDF' }))
    expect(props.onExportPdf).toHaveBeenCalledWith(text)
  })

  it('has student tabs when the summary differs per student', () => {
    tab(ready(fixtureComplete({
      summary: { ...fixtureComplete().summary!, per_student: true },
      students: [{ id: 's-1', first_name: 'Alex', last_name: 'Thompson', joined: true, included: true }, { id: 's-2', first_name: 'Casey', last_name: 'Davis', joined: true, included: true }],
      students_notes: [{ student_id: 's-2', went_well: null, work_on: 'Casey: fractions', include_anyway: false }],
    })))
    const tabs = screen.getByRole('tablist', { name: 'Students' })
    expect(screen.queryByText('Casey: fractions')).not.toBeInTheDocument()
    fireEvent.click(within(tabs).getByRole('tab', { name: 'Casey Davis' }))
    expect(screen.getByText('Casey: fractions')).toBeInTheDocument()
  })

  it('loading, error and the empty states', () => {
    tab({ kind: 'loading' })
    expect(screen.getByRole('status', { name: 'Loading the summary' })).toBeInTheDocument()
    cleanup()
    const props = tab({ kind: 'error' })
    fireEvent.click(screen.getByRole('button', { name: 'Try again' }))
    expect(props.onRetry).toHaveBeenCalled()
    cleanup()
    tab(ready(fixtureSummary()))
    expect(screen.getByText('No summary yet')).toBeInTheDocument()
    expect(screen.getByRole('link', { name: 'Write summary' })).toBeInTheDocument()
  })

  it('SM-07 empty state: No summary, the reason, and Write a summary anyway', () => {
    tab(ready(fixtureSummary({ state: 'closed', closed: { reason: 'trial', note: null } })))
    expect(screen.getByText('No summary')).toBeInTheDocument()
    expect(screen.getByText('This lesson was closed without a summary: Trial lesson.')).toBeInTheDocument()
    expect(screen.getByRole('link', { name: 'Write a summary anyway' })).toHaveAttribute('href', '/dashboard/lessons/l-1/summary')
    cleanup()
    tab(ready(fixtureSummary({ state: 'closed', closed: { reason: null, note: null } })))
    expect(screen.getByText('This lesson was closed without a summary.')).toBeInTheDocument()
    cleanup()
    tab(ready(fixtureSummary({ state: 'closed', closed: { reason: 'other', note: 'Fire drill' } })))
    expect(screen.getByText('This lesson was closed without a summary: Fire drill.')).toBeInTheDocument()
  })
})

describe('Mark as missed (08 SM-06)', () => {
  it('leaves Let know unticked, sends what was chosen, and says when it fails', async () => {
    const onConfirm = vi.fn().mockRejectedValueOnce(new Error('Somebody joined this lesson, so it cannot be marked missed.')).mockResolvedValue(undefined)
    render(<MarkMissedDialog open names="Casey" tutorName="Michael" onClose={vi.fn()} onConfirm={onConfirm} />)
    const box = screen.getByRole('checkbox', { name: 'Let Casey know' })
    expect(box).not.toBeChecked()
    fireEvent.click(box)
    expect(screen.getByText("They will see: You missed today's lesson. Michael will be in touch about the next one.")).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: 'Mark as missed' }))
    expect(await screen.findByRole('alert')).toHaveTextContent('Somebody joined this lesson')
    expect(onConfirm).toHaveBeenCalledWith(true)
  })
})

describe('Close this lesson without a summary? (08 SM-07)', () => {
  it('has optional reason chips and a note only for Other', async () => {
    const onConfirm = vi.fn().mockResolvedValue(undefined)
    render(<CloseWithoutSummaryDialog open onClose={vi.fn()} onConfirm={onConfirm} />)
    expect(screen.queryByLabelText('Reason')).not.toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: 'Other' }))
    fireEvent.change(screen.getByLabelText('Reason'), { target: { value: 'Fire drill' } })
    fireEvent.click(screen.getByRole('button', { name: 'Close lesson' }))
    await waitFor(() => expect(onConfirm).toHaveBeenCalledWith({ reason: 'other', note: 'Fire drill' }))
  })

  it('closes with no reason, and shows a plain error when it fails', async () => {
    const onConfirm = vi.fn().mockRejectedValue(new Error('This lesson is not ready to close.'))
    render(<CloseWithoutSummaryDialog open onClose={vi.fn()} onConfirm={onConfirm} />)
    fireEvent.click(screen.getByRole('button', { name: 'Close lesson' }))
    expect(await screen.findByRole('alert')).toHaveTextContent('This lesson is not ready to close.')
    expect(onConfirm).toHaveBeenCalledWith({ reason: null, note: null })
  })
})
