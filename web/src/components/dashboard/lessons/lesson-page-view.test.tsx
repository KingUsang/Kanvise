import { act, cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
const viewer = vi.hoisted(() => ({ zone: 'Africa/Lagos' }))
vi.mock('@/lib/time-zone', async (importOriginal) => ({ ...(await importOriginal<typeof import('@/lib/time-zone')>()), viewerZone: () => viewer.zone, browserZone: () => viewer.zone }))

const mocks = vi.hoisted(() => ({ online: true }))
vi.mock('@/lib/offline/use-online', () => ({ useOnline: () => mocks.online }))

import type { LessonDetail, LessonPlanOptions } from '@/lib/lessons-api'
import { fixtureDetail } from './lesson-fixtures'
import { defaultLessonTab, LessonNotes, LessonPageSkeleton, LessonPageView, lessonPageTabs, parseLessonTab, type LessonPageActions, type LessonPageState, type LessonTabId } from './lesson-page-view'

afterEach(cleanup)
beforeEach(() => { mocks.online = true })

function actions(over: Partial<LessonPageActions> = {}): LessonPageActions {
  return { onReschedule: vi.fn(), onCancel: vi.fn(), onDuplicate: vi.fn(), onUndo: vi.fn(), onEditStudents: vi.fn(), onChangeTutor: vi.fn(), onLinkTopic: vi.fn().mockResolvedValue(undefined), onRetry: vi.fn(), ...over }
}

function setup(state: LessonPageState, props: { tab?: LessonTabId; plan?: LessonPlanOptions | null; viewerIsAdmin?: boolean; actions?: LessonPageActions } = {}) {
  const handlers = props.actions ?? actions()
  const onTab = vi.fn()
  render(<LessonPageView state={state} actions={handlers} tab={props.tab ?? 'plan'} onTab={onTab} plan={props.plan ?? null} viewerIsAdmin={props.viewerIsAdmin ?? true} zone="Africa/Lagos" />)
  return { handlers, onTab }
}

const ready = (over: Partial<LessonDetail> = {}): LessonPageState => ({ kind: 'ready', lesson: fixtureDetail(over) })

describe('Lesson page, planned (LP-01)', () => {
  it('has the topic, the status chip and the facts strip', () => {
    setup(ready())
    expect(screen.getByRole('heading', { level: 1, name: 'Quadratic equations' })).toBeInTheDocument()
    expect(screen.getAllByText('Planned').length).toBeGreaterThan(0)
    const facts = screen.getByRole('list', { name: 'Details' })
    expect(within(facts).getByText('2 Mar 2037')).toBeInTheDocument()
    expect(within(facts).getByText('4:00 to 5:00 PM')).toBeInTheDocument()
    expect(within(facts).getByRole('link', { name: 'Algebra 1' })).toHaveAttribute('href', '/dashboard/courses/c-1')
  })

  it("shows the time in the viewer's browser zone with no zone label, and the series position", () => {
    render(<LessonPageView state={ready({ series: { id: 'sr', position: 3, total: 10, following: 7 } })} actions={actions()} tab="plan" onTab={vi.fn()} plan={null} viewerIsAdmin zone="Europe/London" />)
    expect(screen.getByText('3:00 to 4:00 PM')).toBeInTheDocument()
    expect(screen.queryByText(/your time|Lagos/)).not.toBeInTheDocument()
    expect(screen.getByText('Lesson 3 of 10')).toBeInTheDocument()
  })

  it('has the Lesson plan and Notes tabs before the lesson starts (Summary and Session come with the lesson)', () => {
    const { onTab } = setup(ready())
    const tabs = within(screen.getByRole('tablist', { name: 'Lesson' })).getAllByRole('tab')
    expect(tabs.map((tab) => tab.textContent)).toEqual(['Lesson plan', 'Notes'])
    fireEvent.click(tabs[1])
    expect(onTab).toHaveBeenCalledWith('notes')
    expect(parseLessonTab('notes')).toBe('notes')
    expect(parseLessonTab('summary')).toBe('summary')
    expect(parseLessonTab('nonsense')).toBeNull()
    expect(parseLessonTab(null)).toBeNull()
  })

  it('has Join classroom as the primary action, Reschedule beside it and Cancel lesson in the menu', () => {
    const { handlers } = setup(ready())
    expect(screen.getAllByRole('link', { name: 'Join classroom' })[0]).toHaveAttribute('href', '/class/l-1')
    fireEvent.click(screen.getAllByRole('button', { name: 'Reschedule' })[0])
    expect(handlers.onReschedule).toHaveBeenCalled()
    fireEvent.click(screen.getAllByRole('button', { name: 'More actions' })[0])
    fireEvent.click(screen.getByRole('menuitem', { name: 'Cancel lesson' }))
    expect(handlers.onCancel).toHaveBeenCalled()
  })

  it('leaves out Reschedule and Cancel when the person cannot do them', () => {
    setup(ready({ permissions: { can_reschedule: false, can_cancel: false, can_edit_students: false, can_change_tutor: false, can_undo: false } }))
    expect(screen.queryByRole('button', { name: 'Reschedule' })).not.toBeInTheDocument()
    // Duplicate is still there; Cancel lesson is not.
    fireEvent.click(screen.getAllByRole('button', { name: 'More actions' })[0])
    expect(screen.getAllByRole('menuitem').map((item) => item.textContent)).toEqual(['Duplicate'])
    expect(screen.queryByRole('button', { name: 'Edit students' })).not.toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Change' })).not.toBeInTheDocument()
  })

  it('offers homework and a quiz for this lesson, one-off lessons included, only while the lesson can change', () => {
    const onSetHomework = vi.fn()
    const onMakeQuiz = vi.fn()
    setup(ready({ course: null }), { actions: actions({ onSetHomework, onMakeQuiz }) })
    fireEvent.click(screen.getByRole('button', { name: 'Set homework' }))
    fireEvent.click(screen.getByRole('button', { name: 'Make a quiz' }))
    expect(onSetHomework).toHaveBeenCalled()
    expect(onMakeQuiz).toHaveBeenCalled()
    cleanup()
    const closed = fixtureDetail()
    setup({ kind: 'ready', lesson: { ...closed, permissions: { ...closed.permissions, can_reschedule: false } } }, { actions: actions({ onSetHomework, onMakeQuiz }) })
    expect(screen.queryByRole('button', { name: 'Set homework' })).toBeNull()
  })

  it('shows the tutor with Change for an admin, and the students with Edit', () => {
    const { handlers } = setup(ready())
    expect(screen.getByText('Priya Shah')).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: 'Change' }))
    expect(handlers.onChangeTutor).toHaveBeenCalled()
    fireEvent.click(screen.getByRole('button', { name: 'Edit students' }))
    expect(handlers.onEditStudents).toHaveBeenCalled()
    const students = screen.getByRole('heading', { name: 'Students' }).closest('section, div') as HTMLElement
    expect(within(students.parentElement as HTMLElement).getByRole('link', { name: 'Alex Thompson' })).toHaveAttribute('href', '/dashboard/students/s-1')
  })

  it('hides Change tutor from an agency tutor', () => {
    setup(ready(), { viewerIsAdmin: false })
    expect(screen.queryByRole('button', { name: 'Change' })).not.toBeInTheDocument()
  })

  it("does not label a student's own zone (Phase 3)", () => {
    setup(ready())
    expect(screen.queryByText(/London time/)).not.toBeInTheDocument()
  })

  it('lists activity oldest first, with the person, and collapses a long history', () => {
    const many = Array.from({ length: 9 }, (_, index) => ({
      id: `a-${index}`, event: index === 0 ? 'created' : 'students_changed', at: `2037-02-${String(20 + index).padStart(2, '0')}T09:00:00.000Z`, actor: null, details: { added: 1 },
    }))
    setup(ready({ activity: [...many].reverse() }))
    expect(screen.getAllByText(/Students changed|Lesson created/)).toHaveLength(5)
    fireEvent.click(screen.getByRole('button', { name: 'Show 4 more' }))
    expect(screen.getAllByText(/Students changed|Lesson created/)).toHaveLength(9)
    expect(screen.getAllByText(/Students changed|Lesson created/)[0]).toHaveTextContent('Lesson created')
  })

  it('shows the reason a cancel was given, quoted', () => {
    setup(ready({ activity: [{ id: 'a', event: 'cancelled', at: '2037-02-21T09:00:00.000Z', actor: null, details: { reason: 'Tutor unwell' } }] }))
    expect(screen.getByText('“Tutor unwell”')).toBeInTheDocument()
  })
})

describe('tap targets (R-10)', () => {
  it('gives every small control on the page a 44 px target', () => {
    setup(ready())
    for (const name of ['Change', 'Edit students']) expect(screen.getByRole('button', { name })).toHaveClass('min-h-11')
    expect(screen.getByRole('link', { name: 'Alex Thompson' })).toHaveClass('min-h-11')
    expect(screen.getByRole('link', { name: 'Algebra 1' })).toHaveClass('min-h-11')
    for (const tab of screen.getAllByRole('tab')) expect(tab).toHaveClass('min-h-11')
  })
})

describe('Lesson plan tab', () => {
  const plan: LessonPlanOptions = { course_id: 'c-1', status: 'active', topics: [{ id: 'p-1', title: 'Factorising', module_title: 'Algebra' }], next: [] }

  it('says the course has no plan, with a link to add one', () => {
    setup(ready())
    expect(screen.getByText(/This course has no plan yet/)).toBeInTheDocument()
    expect(screen.getByRole('link', { name: 'Add a course plan ›' })).toHaveAttribute('href', '/dashboard/courses/c-1?tab=plan')
  })

  it('shows the learning objectives from the linked topic', () => {
    setup(ready({ topic: { id: 'p-1', title: 'Factorising' }, objectives: [{ id: 'o-1', text: 'Factorise a quadratic' }] }), { plan })
    expect(screen.getByRole('list', { name: 'Learning objectives for this lesson' })).toBeInTheDocument()
    expect(screen.getByText('Factorise a quadratic')).toBeInTheDocument()
  })

  it('says a linked topic has no objectives, and offers Unlink', async () => {
    const { handlers } = setup(ready({ topic: { id: 'p-1', title: 'Factorising' } }), { plan })
    expect(screen.getByText('This topic has no objectives yet.')).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: 'Unlink this topic' }))
    await waitFor(() => expect(handlers.onLinkTopic).toHaveBeenCalledWith(null))
  })

  it('offers to link a topic when the plan is active, and says when saving failed', async () => {
    const onLinkTopic = vi.fn().mockRejectedValue(new Error('x'))
    setup(ready(), { plan, actions: actions({ onLinkTopic }) })
    expect(screen.getByText("This lesson isn't linked to a topic in the course plan.")).toBeInTheDocument()
    fireEvent.change(screen.getByLabelText('Link a topic'), { target: { value: 'p-1' } })
    await waitFor(() => expect(onLinkTopic).toHaveBeenCalledWith('p-1'))
    expect(await screen.findByText(/couldn't save that/)).toBeInTheDocument()
  })

  it('does not offer linking on a lesson that can no longer change', () => {
    setup(ready({ status: 'complete', permissions: { can_reschedule: false, can_cancel: false, can_edit_students: false, can_change_tutor: false, can_undo: false } }), { plan })
    expect(screen.queryByLabelText('Link a topic')).not.toBeInTheDocument()
  })
})

describe('Lesson notes tab', () => {
  it('shows the privacy line, the placeholder and the saved text', () => {
    setup(ready({ notes: { body: 'Revise indices', updated_at: '2037-02-21T09:00:00.000Z', updated_by: null } }), { tab: 'notes' })
    expect(screen.getByText('Only you, your admins and the course\'s tutors can see these. Students never do.')).toBeInTheDocument()
    expect(screen.getByRole('textbox', { name: 'Lesson notes' })).toHaveValue('Revise indices')
  })

  it('saves as you type, after a pause, once for a burst of typing', async () => {
    vi.useFakeTimers()
    try {
      const save = vi.fn().mockResolvedValue({})
      render(<LessonNotes lessonId="l-1" initial="" save={save} delayMs={500} />)
      const box = screen.getByRole('textbox', { name: 'Lesson notes' })
      expect(box).toHaveAttribute('placeholder', 'No notes yet. Jot down anything to remember for this lesson.')
      fireEvent.change(box, { target: { value: 'Hel' } })
      fireEvent.change(box, { target: { value: 'Hello' } })
      expect(save).not.toHaveBeenCalled()
      await act(async () => { await vi.advanceTimersByTimeAsync(600) })
      expect(save).toHaveBeenCalledTimes(1)
      expect(save).toHaveBeenCalledWith('l-1', 'Hello')
      expect(screen.getByRole('button', { name: /Saved/ })).toBeInTheDocument()
    } finally {
      vi.useRealTimers()
    }
  })

  it('says it could not save, and Retry tries again', async () => {
    vi.useFakeTimers()
    try {
      const save = vi.fn().mockRejectedValueOnce(new Error('x')).mockResolvedValue({})
      render(<LessonNotes lessonId="l-1" initial="" save={save} delayMs={100} />)
      fireEvent.change(screen.getByRole('textbox', { name: 'Lesson notes' }), { target: { value: 'A' } })
      await act(async () => { await vi.advanceTimersByTimeAsync(200) })
      expect(screen.getAllByText("Couldn't save.").length).toBeGreaterThan(0)
      fireEvent.click(screen.getByRole('button', { name: 'Retry' }))
      await act(async () => { await vi.advanceTimersByTimeAsync(10) })
      expect(save).toHaveBeenCalledTimes(2)
      expect(screen.getByRole('button', { name: /Saved/ })).toBeInTheDocument()
    } finally {
      vi.useRealTimers()
    }
  })

  it('does not call save when offline, and says so', async () => {
    vi.useFakeTimers()
    try {
      mocks.online = false
      const save = vi.fn().mockResolvedValue({})
      render(<LessonNotes lessonId="l-1" initial="" save={save} delayMs={100} />)
      fireEvent.change(screen.getByRole('textbox', { name: 'Lesson notes' }), { target: { value: 'A' } })
      await act(async () => { await vi.advanceTimersByTimeAsync(300) })
      expect(save).not.toHaveBeenCalled()
      expect(screen.getAllByText("Couldn't save.").length).toBeGreaterThan(0)
      expect(screen.getByText(/You're offline/)).toBeInTheDocument()
    } finally {
      vi.useRealTimers()
    }
  })
})

describe('Lesson page in other statuses (LP-02)', () => {
  it('Not held: the grey banner with Reschedule', () => {
    const { handlers } = setup(ready({ status: 'not_held' }))
    expect(screen.getByText("This lesson didn't take place. It was due at 4:00 PM and wasn't started.")).toBeInTheDocument()
    const banner = screen.getByText(/didn't take place/).closest('div') as HTMLElement
    fireEvent.click(within(banner).getByRole('button', { name: 'Reschedule' }))
    expect(handlers.onReschedule).toHaveBeenCalled()
  })

  it('Not held: Mark as cancelled in the banner and the menu, no Cancel lesson wording, no Undo', () => {
    const { handlers } = setup(ready({ status: 'not_held', permissions: { can_reschedule: true, can_cancel: true, can_edit_students: false, can_change_tutor: false, can_undo: false } }))
    const banner = screen.getByText(/didn't take place/).closest('div') as HTMLElement
    fireEvent.click(within(banner).getByRole('button', { name: 'Mark as cancelled' }))
    expect(handlers.onCancel).toHaveBeenCalledTimes(1)
    fireEvent.click(screen.getAllByRole('button', { name: 'More actions' })[0])
    expect(screen.queryByRole('menuitem', { name: 'Cancel lesson' })).not.toBeInTheDocument()
    fireEvent.click(screen.getByRole('menuitem', { name: 'Mark as cancelled' }))
    expect(handlers.onCancel).toHaveBeenCalledTimes(2)
    expect(screen.queryByRole('button', { name: 'Undo cancel' })).not.toBeInTheDocument()
  })

  it('Mark as cancelled is only on a Not held lesson', () => {
    setup(ready())
    expect(screen.queryByRole('button', { name: 'Mark as cancelled' })).not.toBeInTheDocument()
    fireEvent.click(screen.getAllByRole('button', { name: 'More actions' })[0])
    expect(screen.queryByRole('menuitem', { name: 'Mark as cancelled' })).not.toBeInTheDocument()
  })

  it('Duplicate is in the menu and opens the prefilled wizard', () => {
    const { handlers } = setup(ready())
    fireEvent.click(screen.getAllByRole('button', { name: 'More actions' })[0])
    fireEvent.click(screen.getByRole('menuitem', { name: 'Duplicate' }))
    expect(handlers.onDuplicate).toHaveBeenCalled()
  })

  it('a lesson that runs past midnight reads with both days in the facts strip', () => {
    setup(ready({ scheduled_at: '2037-03-02T22:00:00.000Z', ends_at: '2037-03-03T00:00:00.000Z', duration_minutes: 120 }))
    expect(screen.getByText('Mon 11:00 PM to Tue 1:00 AM')).toBeInTheDocument()
  })

  it('Awaiting summary: shows the banner and the Summary tab the page gives it, opened first', () => {
    render(<LessonPageView state={ready({ status: 'awaiting_summary' })} actions={actions()} tab={null} onTab={vi.fn()} plan={null} viewerIsAdmin zone="Africa/Lagos" banner={<p>Banner here</p>} summary={<p>Summary here</p>} />)
    expect(screen.getByText('Banner here')).toBeInTheDocument()
    expect(screen.getAllByText('Awaiting summary').length).toBeGreaterThan(0)
    expect(screen.getByRole('tab', { name: 'Summary' })).toHaveAttribute('aria-selected', 'true')
    expect(screen.getByText('Summary here')).toBeVisible()
  })

  it('Complete opens on Summary too, and Missed has no Summary tab', () => {
    render(<LessonPageView state={ready({ status: 'complete' })} actions={actions()} tab={null} onTab={vi.fn()} plan={null} viewerIsAdmin zone="Africa/Lagos" summary={<p>Summary here</p>} />)
    expect(screen.getByRole('tab', { name: 'Summary' })).toHaveAttribute('aria-selected', 'true')
    cleanup()
    render(<LessonPageView state={ready({ status: 'missed' })} actions={actions()} tab={null} onTab={vi.fn()} plan={null} viewerIsAdmin zone="Africa/Lagos" />)
    expect(screen.queryByRole('tab', { name: 'Summary' })).not.toBeInTheDocument()
    expect(screen.getByRole('tab', { name: 'Lesson plan' })).toHaveAttribute('aria-selected', 'true')
  })

  it('names the tabs of each ended status', () => {
    for (const [status, names] of [['awaiting_summary', ['Summary', 'Session', 'Lesson plan', 'Notes']], ['complete', ['Summary', 'Session', 'Lesson plan', 'Notes']], ['missed', ['Session', 'Lesson plan', 'Notes']], ['live', ['Session', 'Lesson plan', 'Notes']]] as const) {
      expect(lessonPageTabs(status).map((tab) => tab.label)).toEqual(names)
    }
    expect(defaultLessonTab('complete')).toBe('summary')
    expect(defaultLessonTab('planned')).toBe('plan')
  })

  it('Cancelled: says when, offers Undo while allowed and Schedule a replacement', () => {
    const { handlers } = setup(ready({ status: 'cancelled', cancelled_at: '2037-02-25T10:00:00.000Z', permissions: { can_reschedule: false, can_cancel: false, can_edit_students: false, can_change_tutor: false, can_undo: true } }))
    expect(screen.getByText('This lesson was cancelled on Wed 25 Feb.')).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: 'Undo cancel' }))
    expect(handlers.onUndo).toHaveBeenCalled()
    expect(screen.getByRole('link', { name: 'Schedule a replacement' })).toHaveAttribute('href', '/dashboard/lessons?new=1&course=c-1')
  })

  it('Cancelled with the undo window closed: no Undo', () => {
    setup(ready({ status: 'cancelled', cancelled_at: '2037-02-25T10:00:00.000Z', permissions: { can_reschedule: false, can_cancel: false, can_edit_students: false, can_change_tutor: false, can_undo: false } }))
    expect(screen.queryByRole('button', { name: 'Undo cancel' })).not.toBeInTheDocument()
  })

  it('Live and Starting soon show their chip words', () => {
    setup(ready({ status: 'live' }))
    expect(screen.getAllByText('Live').length).toBeGreaterThan(0)
    cleanup()
    setup(ready({ starting_soon: true }))
    expect(screen.getAllByText('Starting soon').length).toBeGreaterThan(0)
  })
})

describe('Lesson page states', () => {
  it('has a loading skeleton', () => {
    setup({ kind: 'loading' })
    expect(screen.getByRole('status', { name: 'Loading lesson' })).toBeInTheDocument()
    cleanup()
    render(<LessonPageSkeleton />)
    expect(screen.getByRole('status', { name: 'Loading lesson' })).toBeInTheDocument()
    expect(screen.getByRole('heading', { level: 1, name: 'Lesson' })).toBeInTheDocument()
  })

  it('has an error state with Try again, and says so when offline', () => {
    const { handlers } = setup({ kind: 'error' })
    expect(screen.getByText("We couldn't load this lesson.")).toBeInTheDocument()
    expect(screen.getByRole('heading', { level: 1, name: 'Lesson' })).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: /Try again|Retry/ }))
    expect(handlers.onRetry).toHaveBeenCalled()
    cleanup()
    mocks.online = false
    setup({ kind: 'error' })
    expect(screen.getByText("You're offline. Reconnect to load this lesson.")).toBeInTheDocument()
  })

  it('has a not-found state that links back to the list', () => {
    setup({ kind: 'notFound' })
    expect(screen.getByText("We couldn't find this lesson.")).toBeInTheDocument()
    expect(screen.getByRole('link', { name: 'Back to lessons' })).toHaveAttribute('href', '/dashboard/lessons')
  })
})

/*
 * Hidden, not disabled (HANDOFF build order). The Step 7 homework seam is now
 * present; later classroom, summary and Kavi controls remain hidden until
 * their steps ship. If this test fails, a later-step control has appeared.
 */
describe('later steps remain hidden while the homework seam is present', () => {
  // Write summary, No summary needed, Mark as missed, Share and Export now come from the summary banner and tab the page gives the view (summary-panels.test.tsx).
  const HIDDEN = /Restart this lesson|Start anyway|Kavi|Draft lesson plan|Write my own|Session transcript|Let .* know/

  const states: Array<[string, Partial<LessonDetail>]> = [
    ['planned', {}],
    ['starting soon', { starting_soon: true }],
    ['live', { status: 'live' }],
    ['not held', { status: 'not_held' }],
    ['awaiting summary', { status: 'awaiting_summary' }],
    ['missed', { status: 'missed' }],
    ['complete', { status: 'complete' }],
    ['cancelled', { status: 'cancelled', cancelled_at: '2037-02-25T10:00:00.000Z', permissions: { can_reschedule: false, can_cancel: false, can_edit_students: false, can_change_tutor: false, can_undo: true } }],
  ]

  for (const [name, over] of states) {
    for (const tab of ['plan', 'notes'] as const) {
      it(`${name}, ${tab} tab: keeps later controls hidden and shows homework`, () => {
        setup(ready(over), { tab, plan: { course_id: 'c-1', status: 'active', topics: [{ id: 'p-1', title: 'T', module_title: '' }], next: [] } })
        expect(screen.getByText('Before this lesson · Homework')).toBeInTheDocument()
        expect(document.body.textContent).not.toMatch(HIDDEN)
        for (const control of screen.queryAllByRole('button')) expect(control.getAttribute('aria-label') ?? control.textContent ?? '').not.toMatch(HIDDEN)
        for (const link of screen.queryAllByRole('link')) {
          expect(link.textContent ?? '').not.toMatch(HIDDEN)
          expect(link.getAttribute('href') ?? '').not.toMatch(/summary|kavi/i)
        }
      })
    }
  }

  it('names no join data when the page has no links to show', () => {
    setup(ready())
    expect(document.body.textContent).not.toMatch(/https?:\/\//)
    expect(document.body.textContent).not.toMatch(/No email/i)
  })
})


import type { LinkItem } from '@/lib/classroom-api'
import { StudentLinkBlock, type StudentLinksState } from './student-links'

const LINK: LinkItem = { student_id: 's-1', name: 'Alex Thompson', url: 'https://app.example/join/lesson/abc', message: "Hi Alex, here's your lesson link.", whatsapp_url: 'https://wa.me/2348012345678?text=hi', email_url: 'mailto:alex@example.com', other_device_opened_at: null, shared_at: null }
function linksState(over: Partial<StudentLinksState> = {}, item: Partial<LinkItem> = {}): StudentLinksState {
  return { kind: 'ready', items: { 's-1': { ...LINK, ...item } }, online: true, onRetry: vi.fn(), onShared: vi.fn(), onNewLink: vi.fn().mockResolvedValue(undefined), onRemove: vi.fn(), ...over }
}

describe('Join links on the lesson page (LP-05)', () => {
  it('shows each student their link with Copy, WhatsApp and Email, and the honest line', () => {
    render(<LessonPageView state={ready()} actions={actions()} tab="plan" onTab={vi.fn()} plan={null} viewerIsAdmin zone="Africa/Lagos" links={linksState()} />)
    expect(screen.getByLabelText('Join link for Alex')).toHaveValue('https://app.example/join/lesson/abc')
    expect(screen.getByRole('button', { name: 'Copy' })).toBeInTheDocument()
    expect(screen.getByRole('link', { name: 'WhatsApp' })).toHaveAttribute('href', 'https://wa.me/2348012345678?text=hi')
    expect(screen.getByRole('link', { name: 'Email' })).toHaveAttribute('href', 'mailto:alex@example.com')
    expect(screen.getByText('Anyone with this link joins as Alex, so send it only to Alex.')).toBeInTheDocument()
  })

  it("gives a student with no email Copy message and WhatsApp's share screen, and no Email (Phase 3)", () => {
    render(<StudentLinkBlock studentId="s-1" firstName="Alex" links={linksState({}, { message: "Hi Alex, here's your lesson link.", whatsapp_url: null, email_url: null })} />)
    expect(screen.getByRole('link', { name: 'WhatsApp' })).toHaveAttribute('href', `https://wa.me/?text=${encodeURIComponent("Hi Alex, here's your lesson link.")}`)
    expect(screen.queryByRole('link', { name: 'Email' })).not.toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Copy message' })).toBeInTheDocument()
  })

  it('shows no WhatsApp share for a student with an email and no phone number', () => {
    render(<StudentLinkBlock studentId="s-1" firstName="Alex" links={linksState({}, { whatsapp_url: null })} />)
    expect(screen.queryByRole('link', { name: 'WhatsApp' })).not.toBeInTheDocument()
    expect(screen.getByRole('link', { name: 'Email' })).toBeInTheDocument()
  })

  it('copies the prepared message for a no-email Student', async () => {
    const writeText = vi.fn().mockResolvedValue(undefined)
    Object.assign(navigator, { clipboard: { writeText } })
    render(<StudentLinkBlock studentId="s-1" firstName="Alex" links={linksState({}, { message: "Hi Alex, here's your lesson link.", whatsapp_url: null, email_url: null })} />)
    fireEvent.click(screen.getByRole('button', { name: 'Copy message' }))
    await waitFor(() => expect(writeText).toHaveBeenCalledWith("Hi Alex, here's your lesson link."))
  })

  it('counts Copy, WhatsApp and Email as sent', async () => {
    const links = linksState()
    const writeText = vi.fn().mockResolvedValue(undefined)
    Object.assign(navigator, { clipboard: { writeText } })
    render(<StudentLinkBlock studentId="s-1" firstName="Alex" links={links} />)
    fireEvent.click(screen.getByRole('button', { name: 'Copy' }))
    await waitFor(() => expect(links.onShared).toHaveBeenCalledWith('s-1'))
    expect(writeText).toHaveBeenCalledWith('https://app.example/join/lesson/abc')
    fireEvent.click(screen.getByRole('link', { name: 'Email' }))
    expect(links.onShared).toHaveBeenCalledTimes(2)
  })

  it('asks before Get a new link and says the old one stops working', async () => {
    const links = linksState()
    render(<StudentLinkBlock studentId="s-1" firstName="Alex" links={links} />)
    fireEvent.click(screen.getByRole('button', { name: "More for Alex's link" }))
    fireEvent.click(screen.getByRole('menuitem', { name: 'Get a new link' }))
    expect(screen.getByText('The old link stops working at once. Send Alex the new one.')).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: 'Get a new link' }))
    await waitFor(() => expect(links.onNewLink).toHaveBeenCalledWith('s-1'))
  })

  it('opens Edit students from Remove from this lesson', () => {
    const links = linksState()
    render(<StudentLinkBlock studentId="s-1" firstName="Alex" links={links} />)
    fireEvent.click(screen.getByRole('button', { name: "More for Alex's link" }))
    fireEvent.click(screen.getByRole('menuitem', { name: 'Remove from this lesson' }))
    expect(links.onRemove).toHaveBeenCalled()
  })

  it('tells the tutor when the link was opened on another device', () => {
    render(<StudentLinkBlock studentId="s-1" firstName="Alex" links={linksState({}, { other_device_opened_at: '2037-03-02T15:00:00Z' })} />)
    expect(screen.getByRole('status')).toHaveTextContent("Alex's link was just opened on another device.")
  })

  it('has loading, error and offline states', () => {
    const { rerender } = render(<StudentLinkBlock studentId="s-1" firstName="Alex" links={linksState({ kind: 'loading', items: {} })} />)
    expect(screen.getByRole('status', { name: "Loading Alex's link" })).toBeInTheDocument()
    const links = linksState({ kind: 'error', items: {} })
    rerender(<StudentLinkBlock studentId="s-1" firstName="Alex" links={links} />)
    fireEvent.click(screen.getByRole('button', { name: 'Try again' }))
    expect(links.onRetry).toHaveBeenCalled()
    rerender(<StudentLinkBlock studentId="s-1" firstName="Alex" links={linksState({ online: false })} />)
    fireEvent.click(screen.getByRole('button', { name: "More for Alex's link" }))
    expect(screen.getByRole('menuitem', { name: /Get a new link/ })).toHaveAttribute('aria-disabled', 'true')
  })

  it('shows links only while a lesson is coming, running or not held', () => {
    for (const [status, shown] of [['planned', true], ['live', true], ['not_held', true], ['awaiting_summary', false], ['complete', false], ['cancelled', false]] as const) {
      cleanup()
      render(<LessonPageView state={ready({ status })} actions={actions()} tab="plan" onTab={vi.fn()} plan={null} viewerIsAdmin zone="Africa/Lagos" links={linksState()} />)
      expect(Boolean(screen.queryByLabelText('Join link for Alex'))).toBe(shown)
    }
  })
})

describe('Join classroom and the Session tab (LP-01, LP-02)', () => {
  it('says Rejoin classroom while the lesson is live, and has no Join once it ended or was cancelled', () => {
    setup(ready({ status: 'live' }))
    expect(screen.getAllByRole('link', { name: 'Rejoin classroom' })[0]).toHaveAttribute('href', '/class/l-1')
    cleanup()
    for (const status of ['awaiting_summary', 'complete', 'not_held', 'cancelled'] as const) {
      setup(ready({ status }))
      expect(screen.queryByRole('link', { name: /Join classroom|Rejoin classroom/ })).not.toBeInTheDocument()
      cleanup()
    }
  })

  it('adds a Session tab once the lesson has started, and shows what the page gives it', () => {
    for (const status of ['live', 'awaiting_summary', 'missed', 'complete'] as const) {
      cleanup()
      render(<LessonPageView state={ready({ status })} actions={actions()} tab="session" onTab={vi.fn()} plan={null} viewerIsAdmin zone="Africa/Lagos" session={<p>Who came</p>} />)
      const summary = status === 'awaiting_summary' || status === 'complete' ? ['Summary'] : []
      expect(within(screen.getByRole('tablist', { name: 'Lesson' })).getAllByRole('tab').map((tab) => tab.textContent)).toEqual([...summary, 'Session', 'Lesson plan', 'Notes'])
      expect(screen.getByText('Who came')).toBeVisible()
    }
  })

  it('has no Session tab before the lesson, and falls back to the plan if the URL asks for it', () => {
    render(<LessonPageView state={ready()} actions={actions()} tab="session" onTab={vi.fn()} plan={null} viewerIsAdmin zone="Africa/Lagos" session={<p>Who came</p>} />)
    expect(screen.queryByRole('tab', { name: 'Session' })).not.toBeInTheDocument()
    expect(screen.getByRole('tab', { name: 'Lesson plan' })).toHaveAttribute('aria-selected', 'true')
  })
})
