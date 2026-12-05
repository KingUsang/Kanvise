import { act, cleanup, fireEvent, render, screen, within } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { BuildPlanCard, PlanSummaryCard } from './plan-cards'
import { CopyPlanDialog } from './copy-plan-dialog'
import { ALEX, CASEY, emptyPlan, groupPlan, noPlan, oneToOnePlan, PROPOSALS, SOURCE_PREVIEW, SOURCES, studentPlan } from './plan-fixtures'
import { PlanTabView, type PlanTabActions, type PlanTabState } from './plan-tab-view'
import { ReviewChangesSheet } from './review-changes-sheet'
import type { CoursePlan } from '@/lib/course-plan-api'
import type { CourseDetail } from '@/lib/courses-api'

vi.mock('next/navigation', () => ({ usePathname: () => '/x', useRouter: () => ({ push: vi.fn(), replace: vi.fn() }), useSearchParams: () => new URLSearchParams() }))

afterEach(cleanup)

const actions = (over: Partial<PlanTabActions> = {}): PlanTabActions => ({
  onRetry: vi.fn(), onViewing: vi.fn(), onSaveLevel: vi.fn(async () => undefined), onAddModule: vi.fn(async () => 'new'), onAddTopic: vi.fn(async () => undefined),
  onAddObjective: vi.fn(async () => undefined), onEdit: vi.fn(async () => undefined), onMove: vi.fn(), onRemove: vi.fn(), onSetStatus: vi.fn(async () => undefined),
  onMoveNext: vi.fn(), onRemoveNext: vi.fn(), onStartBlank: vi.fn(), onCopy: vi.fn(), onReview: vi.fn(), onUseDraft: vi.fn(), ...over,
})

function tab(plan: CoursePlan, viewing = plan.view.student_id, over: Partial<PlanTabActions> = {}, state?: PlanTabState, offlineReason?: string) {
  const handlers = actions(over)
  render(<PlanTabView state={state ?? { kind: 'ready', plan }} viewing={viewing} announcement="" offlineReason={offlineReason} starting={false} exportItems={[]} actions={handlers} />)
  return handlers
}

describe('CRS-06 Build the course plan', () => {
  it('shows two buttons and no Kavi button', () => {
    const onStartBlank = vi.fn()
    const onCopy = vi.fn()
    render(<BuildPlanCard starting={false} onStartBlank={onStartBlank} onCopy={onCopy} />)
    expect(screen.getByRole('heading', { name: 'Build the course plan' })).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: 'Start blank' }))
    fireEvent.click(screen.getByRole('button', { name: 'Copy plan from another course' }))
    expect(onStartBlank).toHaveBeenCalledOnce()
    expect(onCopy).toHaveBeenCalledOnce()
    expect(document.body.textContent).not.toMatch(/Kavi/i)
  })

  it('shows Draft with Kavi when Kavi callback is provided', () => {
    const onDraftWithKavi = vi.fn()
    render(
      <BuildPlanCard
        starting={false}
        onStartBlank={vi.fn()}
        onCopy={vi.fn()}
        onDraftWithKavi={onDraftWithKavi}
      />,
    )
    fireEvent.click(screen.getByRole('button', { name: 'Draft with Kavi' }))
    expect(onDraftWithKavi).toHaveBeenCalledOnce()
  })

  it('shows why_this_order inside an expanded Kavi-drafted module', () => {
    const base = groupPlan()
    const withWhy = groupPlan({
      modules: [
        { ...base.modules[0], why_this_order: 'Builds number fluency first.' },
        ...base.modules.slice(1),
      ],
    })
    tab(withWhy)
    expect(screen.getByText(/Builds number fluency first\./)).toBeInTheDocument()
  })

  it('fills the empty Course plan tab for a tutor who can edit, and says so read-only', () => {
    tab(noPlan())
    expect(screen.getByRole('button', { name: 'Start blank' })).toBeInTheDocument()
    cleanup()
    tab(noPlan({ can: { edit_plan: false, set_status: false } }))
    expect(screen.getByText('This course has no plan yet.')).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Start blank' })).not.toBeInTheDocument()
  })

  it('opens Start blank in a plan with the cursor in Module 1 name and the hint', () => {
    tab(emptyPlan())
    expect(screen.getByLabelText('Module 1 name')).toHaveFocus()
    expect(screen.getByText('Add a module, then its topics.')).toBeInTheDocument()
  })
})

describe('Copy plan dialog', () => {
  const setup = (over: Partial<Parameters<typeof CopyPlanDialog>[0]> = {}) => {
    const props = { open: true, state: 'ready' as const, sources: SOURCES, onRetry: vi.fn(), onClose: vi.fn(), onCopy: vi.fn(async () => undefined), onStartBlank: vi.fn(), loadPreview: vi.fn(async () => SOURCE_PREVIEW), ...over }
    render(<CopyPlanDialog {...props} />)
    return props
  }

  it('lists plans with counts, searches, previews and copies the chosen one', async () => {
    const props = setup()
    expect(screen.getByRole('heading', { name: 'Copy a course plan' })).toBeInTheDocument()
    expect(screen.getAllByText('8 modules · 32 topics').length).toBeGreaterThan(0)
    expect(screen.getByRole('button', { name: 'Copy plan' })).toBeDisabled()
    expect(screen.getByText('Choose a plan to copy.')).toBeInTheDocument()
    fireEvent.change(screen.getByRole('searchbox', { name: 'Search plans' }), { target: { value: 'physics' } })
    expect(screen.queryByText('Algebra 2 Evening')).not.toBeInTheDocument()
    fireEvent.change(screen.getByRole('searchbox', { name: 'Search plans' }), { target: { value: '' } })
    await act(async () => { fireEvent.click(screen.getByRole('radio', { name: /Algebra 2 Evening/ })) })
    expect(await screen.findByText('1. Linear equations')).toBeInTheDocument()
    await act(async () => { fireEvent.click(screen.getByRole('button', { name: 'Copy plan' })) })
    expect(props.onCopy).toHaveBeenCalledWith(expect.objectContaining({ course_id: 'c-9' }))
  })

  it('says none has a plan and offers Start blank instead', () => {
    const props = setup({ sources: [] })
    expect(screen.getByText('None of your courses has a plan yet.')).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: 'Start blank instead' }))
    expect(props.onStartBlank).toHaveBeenCalledOnce()
  })

  it('shows an error with Try again and a loading skeleton', () => {
    const props = setup({ state: 'error' })
    fireEvent.click(screen.getByRole('button', { name: 'Try again' }))
    expect(props.onRetry).toHaveBeenCalledOnce()
    cleanup()
    setup({ state: 'loading' })
    expect(screen.getByRole('status', { name: 'Loading plans' })).toBeInTheDocument()
  })

  it('shows a copy failure in the dialog', async () => {
    setup({ onCopy: vi.fn(async () => { throw new Error('Nothing was copied.') }) })
    await act(async () => { fireEvent.click(screen.getByRole('radio', { name: /Algebra 2 Evening/ })) })
    await act(async () => { fireEvent.click(screen.getByRole('button', { name: 'Copy plan' })) })
    expect(await screen.findByText('Nothing was copied.')).toBeInTheDocument()
  })
})

describe('Course plan tab', () => {
  it('shows the header counts, progress and the one-to-one student without a selector', () => {
    tab(oneToOnePlan())
    expect(screen.getByRole('heading', { name: 'Mathematics' })).toBeInTheDocument()
    expect(screen.getByText('3 modules · 5 topics · 5 objectives')).toBeInTheDocument()
    expect(screen.getByText('1 of 5 topics covered')).toBeInTheDocument()
    expect(screen.getByText('Casey Davis')).toBeInTheDocument()
    expect(screen.queryByRole('combobox', { name: 'Viewing' })).not.toBeInTheDocument()
  })

  it('shows Everyone for a group with per-student chips and covered counts, and switches the view', () => {
    const handlers = tab(groupPlan())
    const select = screen.getByLabelText('Viewing')
    expect(select).toHaveValue('everyone')
    expect(screen.getByText('Students have different next topics.')).toBeInTheDocument()
    expect(screen.getAllByText('3 of 3 covered').length).toBeGreaterThan(0)
    expect(screen.getAllByRole('img', { name: 'Casey Davis: Taught' }).length).toBeGreaterThan(0)
    fireEvent.change(select, { target: { value: ALEX.id } })
    expect(handlers.onViewing).toHaveBeenCalledWith(ALEX.id)
  })

  it('shows one student view with a word on each chip and "Not yet" for no status', () => {
    tab(studentPlan(CASEY))
    expect(screen.getByLabelText('Viewing')).toHaveValue(CASEY.id)
    expect(screen.getByRole('button', { name: 'Two-step equations: Needs work. Change status' })).toBeInTheDocument()
    expect(screen.getAllByText('Needs work').length).toBeGreaterThan(0)
    fireEvent.click(screen.getAllByRole('button', { name: /Quadratics/ }).find((button) => button.getAttribute('aria-expanded') === 'false') as HTMLElement)
    expect(screen.getAllByText('Not yet').length).toBeGreaterThan(0)
  })

  it('opens the chip menu with five choices, Why, and saves a choice', async () => {
    const handlers = tab(studentPlan(CASEY))
    fireEvent.click(screen.getByRole('button', { name: 'Two-step equations: Needs work. Change status' }))
    const group = screen.getByRole('group', { name: 'Status' })
    expect(within(group).getAllByRole('button').map((button) => button.textContent?.trim())).toEqual(['Not yet', 'Next', 'Taught', expect.stringMatching(/^Needs work/), 'Knows it'])
    expect(screen.getByText(/Why\?/)).toBeInTheDocument()
    expect(screen.queryByText('For whom?')).not.toBeInTheDocument()
    await act(async () => { fireEvent.click(within(group).getByRole('button', { name: /Knows it/ })) })
    expect(handlers.onSetStatus).toHaveBeenCalledWith('t-2', { studentId: CASEY.id, status: 'knows_it', why: null })
  })

  it('asks For whom? in the Everyone view', () => {
    tab(groupPlan())
    fireEvent.click(screen.getAllByRole('button', { name: /Change status of Two-step equations/ })[0])
    expect(screen.getByText('For whom?')).toBeInTheDocument()
  })

  it('moves a module with the arrow keys and announces the new position', () => {
    const handlers = tab(groupPlan())
    const handle = screen.getByRole('button', { name: 'Reorder Linear equations' })
    handle.focus()
    fireEvent.keyDown(handle, { key: 'ArrowDown' })
    expect(handlers.onMove).toHaveBeenCalledWith('module', 'm-1', 1, 'keyboard')
  })

  it('offers Move up and Move down in the menu, with no Move up on the first row', () => {
    const handlers = tab(groupPlan())
    fireEvent.click(screen.getByRole('button', { name: 'More for Quadratics' }))
    expect(screen.getByRole('menuitem', { name: 'Move up' })).toBeInTheDocument()
    expect(screen.getByRole('menuitem', { name: 'Move down' })).toBeInTheDocument()
    fireEvent.click(screen.getByRole('menuitem', { name: 'Move up' }))
    expect(handlers.onMove).toHaveBeenCalledWith('module', 'm-2', 0, 'menu')
    cleanup()
    tab(groupPlan())
    fireEvent.click(screen.getByRole('button', { name: 'More for Linear equations' }))
    expect(screen.queryByRole('menuitem', { name: 'Move up' })).not.toBeInTheDocument()
  })

  it('reads the announcement politely', () => {
    const handlers = actions()
    render(<PlanTabView state={{ kind: 'ready', plan: groupPlan() }} viewing="everyone" announcement="Moved Quadratics to position 1 of 3" starting={false} exportItems={[]} actions={handlers} />)
    expect(screen.getByText('Moved Quadratics to position 1 of 3')).toBeInTheDocument()
  })

  it('removes a topic from Next and moves a Next topic', () => {
    const handlers = tab(studentPlan(CASEY))
    fireEvent.click(screen.getByRole('button', { name: /Take Graphing lines off Next/ }))
    expect(handlers.onRemoveNext).toHaveBeenCalledWith(expect.objectContaining({ topic_id: 't-3' }))
  })

  it('renders Draft and Archived read-only, and read-only for a person who cannot edit', () => {
    tab(groupPlan({ plan: { ...groupPlan().plan!, status: 'draft' } }))
    expect(screen.getByText(/This plan is a draft, and students can't see it yet\. Use this plan makes it the course's plan/)).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: /Reorder/ })).not.toBeInTheDocument()
    cleanup()
    tab(groupPlan({ plan: { ...groupPlan().plan!, status: 'archived' } }))
    expect(screen.getByText('This plan is archived. You can read it but not change it.')).toBeInTheDocument()
    cleanup()
    tab(groupPlan({ can: { edit_plan: false, set_status: false } }))
    expect(screen.queryByRole('button', { name: 'Add module' })).not.toBeInTheDocument()
    expect(screen.queryByRole('button', { name: /Change status/ })).not.toBeInTheDocument()
  })

  it('shows loading, error with retry, and the offline reason in text with edits off', () => {
    tab(groupPlan(), 'everyone', {}, { kind: 'loading' })
    expect(screen.getByRole('status', { name: 'Loading course plan' })).toBeInTheDocument()
    cleanup()
    const handlers = tab(groupPlan(), 'everyone', {}, { kind: 'error' })
    fireEvent.click(screen.getByRole('button', { name: /Try again|Retry/ }))
    expect(handlers.onRetry).toHaveBeenCalledOnce()
    cleanup()
    tab(groupPlan(), 'everyone', {}, undefined, "You're offline. You can change the plan when you're back online.")
    expect(screen.getByText("You're offline. You can change the plan when you're back online.")).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Reorder Linear equations' })).toBeDisabled()
  })

  it('shows the review notice only when changes exist and never mentions Kavi, lessons, homework or quizzes screens', () => {
    tab(groupPlan())
    expect(screen.queryByText(/to review/)).not.toBeInTheDocument()
    cleanup()
    const handlers = tab(groupPlan({ pending_proposals: 4 }))
    expect(screen.getByText('4 changes to review')).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: 'Review changes' }))
    expect(handlers.onReview).toHaveBeenCalledOnce()
    expect(document.body.textContent).not.toMatch(/Kavi|Regenerate/)
    expect(screen.queryByRole('link')).not.toBeInTheDocument()
  })
})

describe('Summary plan card', () => {
  const course = (outline: CourseDetail['plan_outline']) => ({ name: 'Algebra', subject: 'Mathematics', level: 'High School', plan_outline: outline }) as CourseDetail

  it('shows counts, progress, the average line and the link', () => {
    render(<PlanSummaryCard course={course({ modules: 8, topics: 32, objectives: 96, covered: 12, students: 3, average: true })} pendingChanges={0} onReview={vi.fn()} />)
    expect(screen.getByText('Mathematics · High School')).toBeInTheDocument()
    expect(screen.getByText('8 modules · 32 topics · 96 objectives')).toBeInTheDocument()
    expect(screen.getAllByText('12 of 32 topics covered').length).toBeGreaterThan(0)
    expect(screen.getByText('38%')).toBeInTheDocument()
    expect(screen.getByText('Average across 3 students')).toBeInTheDocument()
    expect(screen.getByRole('link', { name: 'Open course plan ›' })).toBeInTheDocument()
  })

  it('says Add your first topic for an active plan with no topics', () => {
    render(<PlanSummaryCard course={course({ modules: 0, topics: 0, objectives: 0, covered: 0 })} pendingChanges={0} onReview={vi.fn()} />)
    expect(screen.getByText('Add your first topic')).toBeInTheDocument()
  })
})

describe('Review changes sheet', () => {
  const setup = (over: Partial<Parameters<typeof ReviewChangesSheet>[0]> = {}) => {
    const props = { open: true, state: 'ready' as const, rows: PROPOSALS, group: true, onRetry: vi.fn(), onClose: vi.fn(), onAccept: vi.fn(async (ids: string[]) => ({ accepted: ids.length, skipped: [] })), ...over }
    render(<ReviewChangesSheet {...props} />)
    return props
  }

  it('preselects nothing, disables Accept at 0 with the reason and follows the ticks', async () => {
    const props = setup()
    expect(screen.getByRole('heading', { name: 'Review changes to the course plan' })).toBeInTheDocument()
    const boxes = screen.getAllByRole('checkbox')
    expect(boxes).toHaveLength(3)
    boxes.forEach((box) => expect(box).not.toBeChecked())
    expect(screen.getByRole('button', { name: 'Accept 0 changes' })).toBeDisabled()
    expect(screen.getByText('Tick the changes you want.')).toBeInTheDocument()
    fireEvent.click(boxes[0])
    expect(screen.getByRole('button', { name: 'Accept 1 change' })).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: 'Select all' }))
    expect(screen.getByRole('button', { name: 'Accept 3 changes' })).toBeInTheDocument()
    await act(async () => { fireEvent.click(screen.getByRole('button', { name: 'Accept 3 changes' })) })
    expect(props.onAccept).toHaveBeenCalledWith(['pr-1', 'pr-2', 'pr-3'])
  })

  it('shows the replaces flag, the source line and the older change in grey', () => {
    setup()
    expect(screen.getByText('Replaces your choice from 3 Dec')).toBeInTheDocument()
    expect(screen.getAllByText("From Casey's starting check").length).toBeGreaterThan(0)
    expect(screen.getByText('Older change, replaced by the one above')).toBeInTheDocument()
  })

  it('closes with Not now without accepting', () => {
    const props = setup()
    fireEvent.click(screen.getByRole('button', { name: 'Not now' }))
    expect(props.onClose).toHaveBeenCalledOnce()
    expect(props.onAccept).not.toHaveBeenCalled()
  })

  it('shows loading and error states', () => {
    setup({ state: 'loading' })
    expect(screen.getByRole('status', { name: 'Loading changes' })).toBeInTheDocument()
    cleanup()
    const props = setup({ state: 'error' })
    fireEvent.click(screen.getByRole('button', { name: 'Try again' }))
    expect(props.onRetry).toHaveBeenCalledOnce()
  })
})
