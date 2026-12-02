import { cleanup, fireEvent, render, screen, within } from '@testing-library/react'
import { useRef, useState } from 'react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { fixtureDetail } from '../lesson-fixtures'
import type { StaffSummary } from '@/lib/lesson-summary-api'
import { fixtureComplete, fixtureSummary } from './summary-fixtures'
import { SummaryEditorView, type EditorState, type SummaryEditorProps } from './summary-editor-view'
import { COMPLETE_PROBLEM, draftFrom, summaryProblem, type Draft } from './summary-model'

afterEach(cleanup)

const lesson = fixtureDetail({ status: 'awaiting_summary', topic: { id: 'p-1', title: 'Factorising' } })

function Harness({ data, onChange, state, ...rest }: { data: StaffSummary; onChange?: (draft: Draft) => void; state?: EditorState } & Partial<SummaryEditorProps>) {
  const [draft, setDraft] = useState(draftFrom(data))
  const draftRef = useRef(draft)
  const [problem, setProblem] = useState<SummaryEditorProps['problem']>(null)
  const applyDraft = (update: Parameters<SummaryEditorProps['onDraft']>[0]) => {
    const next = typeof update === 'function' ? update(draftRef.current) : update
    draftRef.current = next
    setDraft(next)
    onChange?.(next)
    setProblem(null)
  }
  return (
    <SummaryEditorView
      state={state ?? { kind: 'ready', data, lesson }}
      draft={draft}
      onDraft={applyDraft}
      saveState="idle"
      savedAt={null}
      online
      onRetrySave={vi.fn()}
      onRetry={vi.fn()}
      problem={problem}
      completing={false}
      onComplete={() => setProblem(summaryProblem(draft))}
      onNoSummary={vi.fn()}
      notes={<p>NOTES EDITOR</p>}
      {...rest}
    />
  )
}

const oneToOne = () => fixtureSummary({ students: [{ id: 's-1', first_name: 'Alex', last_name: 'Thompson', joined: true, included: true }] })

describe('states', () => {
  it('shows a skeleton while loading, and an error with Try again', () => {
    const { rerender } = render(<Harness data={fixtureSummary()} state={{ kind: 'loading' }} />)
    expect(screen.getByRole('status', { name: 'Loading the summary' })).toBeInTheDocument()
    const onRetry = vi.fn()
    rerender(<Harness data={fixtureSummary()} state={{ kind: 'error' }} onRetry={onRetry} />)
    fireEvent.click(screen.getByRole('button', { name: 'Try again' }))
    expect(onRetry).toHaveBeenCalled()
  })

  it('says when offline that the summary cannot load, and when the lesson is not found', () => {
    render(<Harness data={fixtureSummary()} state={{ kind: 'error' }} online={false} />)
    expect(screen.getByText(/You're offline\. Reconnect to load the summary\./)).toBeInTheDocument()
    cleanup()
    render(<Harness data={fixtureSummary()} state={{ kind: 'notFound' }} />)
    expect(screen.getByText("We couldn't find this lesson.")).toBeInTheDocument()
  })

  it('does not offer the editor for a lesson that has not ended or was marked missed', () => {
    render(<Harness data={fixtureSummary({ state: 'unavailable' })} />)
    expect(screen.getByText(/hasn't ended yet/)).toBeInTheDocument()
    cleanup()
    render(<Harness data={fixtureSummary({ state: 'missed', missed: { let_know: false } })} />)
    expect(screen.getByText(/marked missed, so it has no summary/)).toBeInTheDocument()
    expect(screen.queryByRole('textbox')).not.toBeInTheDocument()
  })
})

describe('the sections (08 SM-01)', () => {
  it('has the header, the four sections, the placeholders and the examples line', () => {
    render(<Harness data={oneToOne()} />)
    expect(screen.getByRole('heading', { level: 1, name: 'Lesson summary' })).toBeInTheDocument()
    for (const name of ['What we covered', 'What went well', 'What to work on', 'Lesson notes']) expect(screen.getByRole('heading', { name })).toBeInTheDocument()
    expect(screen.getByPlaceholderText(/Casey set up both equations without help/)).toBeInTheDocument()
    expect(screen.getByPlaceholderText(/Mixing up signs when subtracting/)).toBeInTheDocument()
    expect(screen.getByText('Specific examples help most.')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: /Add something else we covered/ })).toBeInTheDocument()
  })

  it('renders the Step 7 Homework slot when supplied', () => {
    render(<Harness data={oneToOne()} homeworkSlot={<p>HOMEWORK SLOT</p>} />)
    expect(screen.getByRole('heading', { name: 'Homework' })).toBeInTheDocument()
    expect(screen.getByText('HOMEWORK SLOT')).toBeInTheDocument()
  })

  it('shows the lesson notes collapsed when empty and open when they have text', () => {
    render(<Harness data={oneToOne()} />)
    expect(screen.queryByText('NOTES EDITOR')).not.toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: 'Add lesson notes' }))
    expect(screen.getByText('NOTES EDITOR')).toBeInTheDocument()
    cleanup()
    render(<Harness data={{ ...oneToOne(), notes: { body: 'Rush at the sign step', updated_at: null } }} />)
    expect(screen.getByText('NOTES EDITOR')).toBeInTheDocument()
  })

  it('starts with only the classroom ticks ticked, labelled Ticked in the lesson, and nothing else', () => {
    render(<Harness data={{ ...oneToOne(), ticked_in_lesson_topic_ids: ['p-1'], topics: fixtureSummary().topics.map((topic) => (topic.id === 'p-1' ? { ...topic, objectives: [{ id: 'o-1', text: 'Take out a common factor', ticked_in_lesson: true }] } : topic)) }} />)
    expect(screen.getByRole('checkbox', { name: /Factorising/ })).toBeChecked()
    expect(screen.getByText('Ticked in the lesson')).toBeInTheDocument()
    expect(screen.getByText(/Take out a common factor/)).toBeInTheDocument()
    expect(screen.queryByRole('checkbox', { name: /Graphs/ })).not.toBeInTheDocument()
  })

  it('shows the lesson topic unticked when nothing was ticked, so it can be ticked', () => {
    const onChange = vi.fn()
    render(<Harness data={oneToOne()} onChange={onChange} />)
    const box = screen.getByRole('checkbox', { name: /Factorising/ })
    expect(box).not.toBeChecked()
    fireEvent.click(box)
    expect(onChange.mock.lastCall?.[0].topicIds).toEqual(['p-1'])
  })

  it('offers Got it and Needs more work under a ticked topic, with nothing chosen, and a second press clears it', () => {
    const onChange = vi.fn()
    render(<Harness data={{ ...oneToOne(), ticked_in_lesson_topic_ids: ['p-1'] }} onChange={onChange} />)
    const got = screen.getByRole('button', { name: 'Got it' })
    const more = screen.getByRole('button', { name: 'Needs more work' })
    expect(got).toHaveAttribute('aria-pressed', 'false')
    expect(more).toHaveAttribute('aria-pressed', 'false')
    fireEvent.click(more)
    expect(screen.getByRole('button', { name: 'Needs more work' })).toHaveAttribute('aria-pressed', 'true')
    expect(onChange.mock.lastCall?.[0].marks).toEqual({ 'p-1:s-1': 'needs_more_work' })
    fireEvent.click(screen.getByRole('button', { name: 'Needs more work' }))
    expect(screen.getByRole('button', { name: 'Needs more work' })).toHaveAttribute('aria-pressed', 'false')
    expect(onChange.mock.lastCall?.[0].marks).toEqual({})
  })

  it('adds a plan topic or a free-text line from the picker, and removes the line', () => {
    const onChange = vi.fn()
    render(<Harness data={oneToOne()} onChange={onChange} />)
    fireEvent.click(screen.getByRole('button', { name: /Add something else we covered/ }))
    const dialog = screen.getByRole('dialog', { name: 'Add something else we covered' })
    fireEvent.change(within(dialog).getByLabelText('Search the course plan'), { target: { value: 'gra' } })
    expect(within(dialog).queryByText('Factorising')).not.toBeInTheDocument()
    fireEvent.click(within(dialog).getByRole('button', { name: /Graphs/ }))
    expect(onChange.mock.lastCall?.[0].topicIds).toEqual(['p-2'])
    fireEvent.change(within(dialog).getByLabelText('Something not on the plan'), { target: { value: 'Checking by substitution' } })
    fireEvent.click(within(dialog).getByRole('button', { name: 'Add' }))
    expect(onChange.mock.lastCall?.[0].extra).toEqual(['Checking by substitution'])
    fireEvent.click(within(dialog).getByRole('button', { name: 'Done' }))
    expect(screen.getByRole('button', { name: 'Remove Checking by substitution' })).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: 'Remove Checking by substitution' }))
    expect(onChange.mock.lastCall?.[0].extra).toEqual([])
  })
})

describe('Complete', () => {
  it('shows the message and highlights the empty section when something is missing', () => {
    render(<Harness data={oneToOne()} />)
    fireEvent.click(screen.getAllByRole('button', { name: 'Complete' })[0])
    expect(screen.getByRole('alert')).toHaveTextContent(COMPLETE_PROBLEM)
    expect(screen.getByRole('region', { name: 'What we covered' }).getAttribute('data-invalid')).toBe('true')
    expect(screen.getByRole('region', { name: 'What went well' }).getAttribute('data-invalid')).toBe('true')
    fireEvent.change(screen.getByRole('textbox', { name: 'What went well' }), { target: { value: 'Good' } })
    expect(screen.queryByRole('alert')).not.toBeInTheDocument()
  })

  it('is off with the reason when offline', () => {
    render(<Harness data={oneToOne()} online={false} />)
    expect(screen.getAllByRole('button', { name: 'Complete' })[0]).toHaveAccessibleDescription(/You're offline\. You can complete the summary when you're back online\./)
  })

  it('has Preview and Complete in a bottom bar for phones', () => {
    render(<Harness data={oneToOne()} />)
    const bar = screen.getByTestId('summary-bottom-bar')
    expect(within(bar).getByRole('button', { name: 'Preview' })).toBeInTheDocument()
    expect(within(bar).getByRole('button', { name: 'Complete' })).toBeInTheDocument()
  })
})

describe('Preview (08 SM-04)', () => {
  it('shows what the student sees, never the lesson notes, with Back to editing and Complete', () => {
    const onComplete = vi.fn()
    render(<Harness data={{ ...oneToOne(), notes: { body: 'PRIVATE rush', updated_at: null }, ticked_in_lesson_topic_ids: ['p-1'] }} onComplete={onComplete} />)
    fireEvent.change(screen.getByRole('textbox', { name: 'What went well' }), { target: { value: 'Set up both equations.' } })
    fireEvent.click(screen.getAllByRole('button', { name: 'Preview' })[0])
    const dialog = screen.getByRole('dialog', { name: 'What your student will see' })
    expect(within(dialog).getByText('Factorising')).toBeInTheDocument()
    expect(within(dialog).getByText('Set up both equations.')).toBeInTheDocument()
    expect(dialog.textContent).not.toContain('PRIVATE')
    expect(within(dialog).queryByText(/Homework/)).not.toBeInTheDocument()
    fireEvent.click(within(dialog).getByRole('button', { name: 'Complete' }))
    expect(onComplete).toHaveBeenCalled()
  })
})

describe('a group (SM-01 Who it is for)', () => {
  const group = () => fixtureSummary({ ticked_in_lesson_topic_ids: ['p-1'] })

  it('writes one summary for everyone, with a mark row per student', () => {
    render(<Harness data={group()} />)
    expect(screen.getByRole('checkbox', { name: 'Same summary for everyone' })).toBeChecked()
    expect(screen.getByRole('group', { name: 'Factorising, Alex Thompson' })).toBeInTheDocument()
    expect(screen.getByRole('group', { name: 'Factorising, Casey Davis' })).toBeInTheDocument()
    expect(screen.queryByRole('tablist', { name: 'Students' })).not.toBeInTheDocument()
  })

  it('writes per student with tabs and a dot once a tab has text', () => {
    const onChange = vi.fn()
    render(<Harness data={group()} onChange={onChange} />)
    fireEvent.click(screen.getByRole('checkbox', { name: 'Same summary for everyone' }))
    const tabs = screen.getByRole('tablist', { name: 'Students' })
    expect(within(tabs).getAllByRole('tab').map((tab) => tab.textContent)).toEqual(['Alex Thompson', 'Casey Davis'])
    fireEvent.change(screen.getByRole('textbox', { name: /What went well for Alex Thompson/ }), { target: { value: 'Alex did well' } })
    expect(onChange.mock.lastCall?.[0].students['s-1'].went_well).toBe('Alex did well')
    expect(within(within(tabs).getByRole('tab', { name: /Alex Thompson/ })).getByRole('img', { name: 'done' })).toBeInTheDocument()
    expect(within(within(tabs).getByRole('tab', { name: /Casey Davis/ })).queryByRole('img', { name: 'done' })).not.toBeInTheDocument()
    fireEvent.click(within(tabs).getByRole('tab', { name: /Casey Davis/ }))
    expect(screen.getByRole('textbox', { name: /What went well for Casey Davis/ })).toHaveValue('')
  })

  it('lets What to work on differ per student even with the shared summary', () => {
    const onChange = vi.fn()
    render(<Harness data={group()} onChange={onChange} />)
    fireEvent.click(screen.getByRole('button', { name: 'Different for each student' }))
    fireEvent.change(screen.getByLabelText('Casey Davis'), { target: { value: 'Casey: fractions' } })
    expect(onChange.mock.lastCall?.[0].students['s-2'].work_on).toBe('Casey: fractions')
    expect(onChange.mock.lastCall?.[0].perStudent).toBe(false)
  })

  it('greys a student who did not join and includes them on request', () => {
    const onChange = vi.fn()
    render(<Harness data={fixtureSummary({ students: [{ id: 's-1', first_name: 'Alex', last_name: 'Thompson', joined: true, included: true }, { id: 's-2', first_name: 'Casey', last_name: 'Davis', joined: false, included: false }] })} onChange={onChange} />)
    expect(screen.getByText(/Casey Davis/).textContent).toContain("Didn't join")
    const include = screen.getByRole('checkbox', { name: 'Include Casey anyway' })
    expect(include).not.toBeChecked()
    fireEvent.click(include)
    expect(onChange.mock.lastCall?.[0].students['s-2'].include_anyway).toBe(true)
  })
})

describe('after Complete and for a closed lesson', () => {
  it('says changes save as you type and links back to the lesson', () => {
    render(<Harness data={fixtureComplete()} />)
    expect(screen.getByText(/This summary is complete\. Changes save as you type/)).toBeInTheDocument()
    expect(screen.getAllByRole('link', { name: 'Back to the lesson' })[0]).toHaveAttribute('href', '/dashboard/lessons/l-1?tab=summary')
    expect(screen.queryByRole('button', { name: 'Complete' })).not.toBeInTheDocument()
  })

  it('lets a lesson closed without a summary be written (Write a summary anyway)', () => {
    render(<Harness data={fixtureSummary({ state: 'closed', closed: { reason: 'trial', note: null } })} />)
    expect(screen.getByText(/closed without a summary\. Saving a summary here reopens it/)).toBeInTheDocument()
    expect(screen.getByRole('textbox', { name: 'What went well' })).toBeInTheDocument()
  })

  it('has No summary needed in the menu while it is being written', () => {
    const onNoSummary = vi.fn()
    render(<Harness data={oneToOne()} onNoSummary={onNoSummary} />)
    fireEvent.click(screen.getAllByRole('button', { name: 'More actions' })[0])
    fireEvent.click(screen.getByRole('menuitem', { name: 'No summary needed' }))
    expect(onNoSummary).toHaveBeenCalled()
  })

  it('shows the save state and the offline note', () => {
    render(<Harness data={oneToOne()} saveState="couldnt-save" online={false} />)
    expect(screen.getByText(/You're offline\. Keep this page open and it saves when you're back online\./)).toBeInTheDocument()
  })
})

describe('Kavi summary integration in editor view', () => {
  it('renders Kavi picks unticked so Complete stays blocked until tutor ticks them, and exposes Kavi suggests + Use this', () => {
    const onUseWentWell = vi.fn()
    const onUseHw = vi.fn()
    render(
      <Harness
        data={oneToOne()}
        kaviCoveredPicks={[{ topic_id: 'p-2', label: 'Graphs', evidence: 'Plotted two lines' }]}
        kaviWentWellSuggestion={{ text: 'Student checked solutions carefully.', onUse: onUseWentWell }}
        kaviHomeworkSuggestion={{ title: '5 graphing problems', instructions: 'Plot y = 2x + 1', onUse: onUseHw }}
      />,
    )

    const pickBox = screen.getByRole('checkbox', { name: /Graphs/ })
    expect(pickBox).not.toBeChecked()
    expect(screen.getByText("Kavi's pick")).toBeInTheDocument()
    expect(screen.getByText('Plotted two lines')).toBeInTheDocument()

    // Unticked pick does not satisfy Complete validation
    fireEvent.click(screen.getAllByRole('button', { name: 'Complete' })[0])
    expect(screen.getByRole('alert')).toHaveTextContent(COMPLETE_PROBLEM)

    // Kavi suggests section and homework suggestion
    expect(screen.getByText('Student checked solutions carefully.')).toBeInTheDocument()
    expect(screen.getByText('5 graphing problems')).toBeInTheDocument()
    const useButtons = screen.getAllByRole('button', { name: 'Use this' })
    fireEvent.click(useButtons[0])
    expect(onUseWentWell).toHaveBeenCalledOnce()
    fireEvent.click(useButtons[1])
    expect(onUseHw).toHaveBeenCalledOnce()

    // Ticking the pick adds it to covered topics
    fireEvent.click(pickBox)
    expect(screen.queryByText("Kavi's pick")).not.toBeInTheDocument()
  })
})
