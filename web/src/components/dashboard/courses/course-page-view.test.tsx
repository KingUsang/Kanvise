import { cleanup, fireEvent, render, screen, within } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
const viewer = vi.hoisted(() => ({ zone: 'Africa/Lagos' }))
vi.mock('@/lib/time-zone', async (importOriginal) => ({ ...(await importOriginal<typeof import('@/lib/time-zone')>()), viewerZone: () => viewer.zone, browserZone: () => viewer.zone }))
import { courseActionItems, CoursePageLoading, CoursePageView, DELETE_BLOCKED_REASON, parseCourseTab, type CoursePageActions, type CourseTab } from './course-page-view'
import type { CourseDetail } from '@/lib/courses-api'

afterEach(() => { cleanup(); vi.useRealTimers() })

const alex = { id: 's-1', first_name: 'Alex', last_name: 'Thompson', has_email: true, state: 'enrolled' as const }
const casey = { id: 's-2', first_name: 'Casey', last_name: 'Davis', has_email: true, state: 'invite_not_accepted' as const }
const course = (over: Partial<CourseDetail> = {}): CourseDetail => ({
  id: 'c-1', name: 'Algebra 1', subject: 'Mathematics', level: null, colour: 'cyan', description: 'Weekly sessions.', is_trial: false, is_sample: false,
  status: 'active', archived_at: null, created_at: '2026-11-01T00:00:00Z',
  students: [alex, casey], tutors: [{ id: 't-1', first_name: 'Priya', last_name: 'Shah' }, { id: 't-2', first_name: 'Sam', last_name: 'Lee' }],
  counts: { students: 2, tutors: 2 }, plan_outline: null, future_lessons: 0, has_taught_lessons: false,
  permissions: { can_edit: true, can_manage_students: true, can_manage_tutors: true, can_archive: true, can_restore: false, can_delete: true },
  ...over,
})
const tutorPermissions = { can_edit: true, can_manage_students: false, can_manage_tutors: false, can_archive: false, can_restore: false, can_delete: false }

function setup(detail: CourseDetail = course(), options: { tab?: CourseTab; viewerIsAdmin?: boolean } = {}) {
  const actions: CoursePageActions = {
    onEdit: vi.fn(), onArchive: vi.fn(), onRestore: vi.fn(), onDelete: vi.fn(), onDeleteSample: vi.fn(), onAddTutors: vi.fn(),
    onAddStudents: vi.fn(), onRemoveStudent: vi.fn(), onRemoveTutor: vi.fn(), onRetry: vi.fn(), onNewLesson: vi.fn(),
  }
  const onTab = vi.fn()
  render(<CoursePageView state={{ kind: 'ready', course: detail }} actions={actions} tab={options.tab ?? 'summary'} onTab={onTab} viewerIsAdmin={options.viewerIsAdmin ?? true} />)
  return { actions, onTab }
}
// The header draws its primary action twice, once for desktop and once for phones, and CSS shows one.
const openActions = () => fireEvent.click(screen.getAllByRole('button', { name: 'Actions' })[0])

describe('Course page header (04)', () => {
  it('shows the swatch, the name, the facts strip and New lesson beside Actions', () => {
    setup()
    expect(screen.getByRole('heading', { level: 1, name: 'Algebra 1' })).toBeInTheDocument()
    expect(document.querySelector('[data-course-color="cyan"]')).toBeInTheDocument()
    expect(within(screen.getByRole('list', { name: 'Details' })).getAllByRole('listitem').map((item) => item.textContent?.replace(/·/g, '').trim())).toEqual(['Mathematics', 'Priya Shah +1'])
    expect(screen.getAllByRole('button', { name: /New lesson/ }).length).toBeGreaterThan(0)
    expect(screen.queryByText(/Next lesson/)).not.toBeInTheDocument()
  })

  it('shows a Trial chip, an Archived chip and a Sample chip when they apply', () => {
    setup(course({ is_trial: true }))
    expect(screen.getByText('Trial')).toBeInTheDocument()
    cleanup()
    setup(course({ status: 'archived', archived_at: '2026-11-10T00:00:00Z', permissions: { ...course().permissions, can_edit: false, can_restore: true } }))
    expect(screen.getByText('Archived')).toBeInTheDocument()
    expect(screen.getByText('This course is archived. Restore it from Actions to change it.')).toBeInTheDocument()
  })

  it('has the Step 7 tabs: Summary, Course plan, Homework, Quizzes and Resources', () => {
    const { onTab } = setup()
    expect(screen.getAllByRole('tab').map((tab) => tab.textContent)).toEqual(['Summary', 'Course plan', 'Homework', 'Quizzes', 'Resources'])
    fireEvent.click(screen.getByRole('tab', { name: 'Course plan' }))
    expect(onTab).toHaveBeenCalledWith('plan')
    fireEvent.click(screen.getByRole('tab', { name: 'Resources' }))
    expect(onTab).toHaveBeenCalledWith('resources')
  })

  it('reads the tab from the URL, and an unknown or later tab falls back to Summary', () => {
    expect(parseCourseTab('plan')).toBe('plan')
    expect(parseCourseTab('resources')).toBe('resources')
    expect(parseCourseTab('homework')).toBe('homework')
    expect(parseCourseTab('quizzes')).toBe('quizzes')
    for (const other of [null, '', 'lessons']) expect(parseCourseTab(other)).toBe('summary')
  })
})

describe('Actions menu', () => {
  it('has Edit course, Archive course and Delete course for an admin, in that order', () => {
    const { actions } = setup()
    openActions()
    expect(within(screen.getByRole('menu', { name: 'Actions' })).getAllByRole('menuitem').map((item) => item.textContent)).toEqual(['Edit course', 'Archive course', 'Delete course'])
    fireEvent.click(screen.getByRole('menuitem', { name: 'Archive course' }))
    expect(actions.onArchive).toHaveBeenCalled()
  })

  it('opens Edit course and Delete course', () => {
    const { actions } = setup()
    openActions()
    fireEvent.click(screen.getByRole('menuitem', { name: 'Edit course' }))
    expect(actions.onEdit).toHaveBeenCalled()
    openActions()
    fireEvent.click(screen.getByRole('menuitem', { name: 'Delete course' }))
    expect(actions.onDelete).toHaveBeenCalled()
  })

  it('disables Delete course once lessons were taught, with the reason as text', () => {
    const { actions } = setup(course({ has_taught_lessons: true }))
    openActions()
    const item = screen.getByRole('menuitem', { name: /Delete course/ })
    expect(item).toHaveAttribute('aria-disabled', 'true')
    expect(item).toHaveTextContent('Archive it instead. Lessons on this course have been taught.')
    expect(DELETE_BLOCKED_REASON).toBe('Archive it instead. Lessons on this course have been taught.')
    fireEvent.click(item)
    expect(actions.onDelete).not.toHaveBeenCalled()
  })

  it('offers Restore course, and not Archive or Edit, on an archived course', () => {
    const archived = course({ status: 'archived', archived_at: '2026-11-10T00:00:00Z', permissions: { ...course().permissions, can_edit: false, can_archive: false, can_restore: true } })
    const { actions } = setup(archived)
    openActions()
    expect(within(screen.getByRole('menu', { name: 'Actions' })).getAllByRole('menuitem').map((item) => item.textContent)).toEqual(['Restore course', 'Delete course'])
    fireEvent.click(screen.getByRole('menuitem', { name: 'Restore course' }))
    expect(actions.onRestore).toHaveBeenCalled()
  })

  it('gives an agency tutor Edit course alone, and nothing for a course they cannot change', () => {
    setup(course({ permissions: tutorPermissions }), { viewerIsAdmin: false })
    openActions()
    expect(within(screen.getByRole('menu', { name: 'Actions' })).getAllByRole('menuitem').map((item) => item.textContent)).toEqual(['Edit course'])
    cleanup()
    setup(course({ permissions: { ...tutorPermissions, can_edit: false } }), { viewerIsAdmin: false })
    expect(screen.queryByRole('button', { name: 'Actions' })).not.toBeInTheDocument()
  })

  it('builds the same list for any caller', () => {
    const noop = { onEdit: vi.fn(), onArchive: vi.fn(), onRestore: vi.fn(), onDelete: vi.fn(), onDeleteSample: vi.fn() }
    expect(courseActionItems(course(), noop).map((item) => ('label' in item ? item.label : ''))).toEqual(['Edit course', 'Archive course', 'Delete course'])
  })
})

describe('Summary tab (CRS-03)', () => {
  it('shows About with its pencil, and the empty line when there is no description', () => {
    const { actions } = setup()
    expect(screen.getByText('Weekly sessions.')).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: 'Edit about' }))
    expect(actions.onEdit).toHaveBeenCalled()
    cleanup()
    setup(course({ description: null }))
    expect(screen.getByText('Add a short description so students know what this course is for.')).toBeInTheDocument()
  })

  it('shows At a glance with Students and Tutors only, no Total lessons', () => {
    setup()
    const glance = screen.getByRole('heading', { name: 'At a glance' }).closest('div')!.parentElement!
    expect(within(glance).getByText('Students').nextSibling).toHaveTextContent('2')
    expect(within(glance).getByText('Tutors').nextSibling).toHaveTextContent('2')
    expect(screen.queryByText('Total lessons')).not.toBeInTheDocument()
    expect(screen.queryByRole('heading', { name: /Latest lessons/ })).not.toBeInTheDocument()
  })

  it('lists tutors with + Add for an admin, and removes one when there is more than one', () => {
    const { actions } = setup()
    const card = screen.getByRole('heading', { name: 'Tutor' }).closest('section, div[aria-labelledby]') as HTMLElement
    fireEvent.click(within(card).getByRole('button', { name: 'Add tutors' }))
    expect(actions.onAddTutors).toHaveBeenCalled()
    fireEvent.click(within(card).getByRole('button', { name: 'Remove Sam Lee from this course' }))
    expect(actions.onRemoveTutor).toHaveBeenCalledWith(expect.objectContaining({ id: 't-2' }))
  })

  it('gives an independent tutor no Add or remove on the Tutor card, because they are the tutor', () => {
    const detail = course()
    render(<CoursePageView state={{ kind: 'ready', course: detail }} actions={{ onEdit: vi.fn(), onArchive: vi.fn(), onRestore: vi.fn(), onDelete: vi.fn(), onDeleteSample: vi.fn(), onAddTutors: vi.fn(), onAddStudents: vi.fn(), onRemoveStudent: vi.fn(), onRemoveTutor: vi.fn(), onRetry: vi.fn() }} tab="summary" onTab={vi.fn()} viewerIsAdmin independent />)
    expect(screen.queryByRole('button', { name: 'Add tutors' })).not.toBeInTheDocument()
    expect(screen.queryByRole('button', { name: /Remove (Priya|Sam)/ })).not.toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Add students' })).toBeInTheDocument()
  })

  it('does not offer to remove the only tutor', () => {
    setup(course({ tutors: [{ id: 't-1', first_name: 'Priya', last_name: 'Shah' }], counts: { students: 2, tutors: 1 } }))
    expect(screen.queryByRole('button', { name: /Remove Priya Shah/ })).not.toBeInTheDocument()
  })

  it('lists students with a status line only for Invite not accepted, + Add and a remove button for an admin', () => {
    const { actions } = setup()
    const card = screen.getByRole('heading', { name: 'Students' }).closest('[aria-labelledby]') as HTMLElement
    expect(within(card).getAllByRole('listitem')).toHaveLength(2)
    expect(within(card).getAllByText('Invite not accepted')).toHaveLength(1)
    expect(within(card).queryByText(/Starting check/)).not.toBeInTheDocument()
    fireEvent.click(within(card).getByRole('button', { name: 'Add students' }))
    expect(actions.onAddStudents).toHaveBeenCalled()
    fireEvent.click(within(card).getByRole('button', { name: 'Remove Alex Thompson from this course' }))
    expect(actions.onRemoveStudent).toHaveBeenCalledWith(expect.objectContaining({ id: 's-1' }))
  })

  it('links a joined student, and links someone who has not accepted for an admin only', () => {
    setup(course(), { viewerIsAdmin: true })
    expect(screen.getByRole('link', { name: 'Alex Thompson' })).toHaveAttribute('href', '/dashboard/students/s-1')
    expect(screen.getByRole('link', { name: 'Casey Davis' })).toHaveAttribute('href', '/dashboard/students/s-2')
    cleanup()
    setup(course({ permissions: tutorPermissions }), { viewerIsAdmin: false })
    expect(screen.getByRole('link', { name: 'Alex Thompson' })).toBeInTheDocument()
    // An agency tutor cannot open a student who has not joined, so the name is text.
    expect(screen.queryByRole('link', { name: 'Casey Davis' })).not.toBeInTheDocument()
    expect(screen.getByText('Casey Davis')).toBeInTheDocument()
    expect(screen.getByText('Invite not accepted')).toBeInTheDocument()
  })

  it('shows no add or remove controls to someone who cannot manage people', () => {
    setup(course({ permissions: tutorPermissions }), { viewerIsAdmin: false })
    expect(screen.queryByRole('button', { name: 'Add students' })).not.toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Add tutors' })).not.toBeInTheDocument()
    expect(screen.queryByRole('button', { name: /Remove .* from this course/ })).not.toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Edit about' })).toBeInTheDocument()
  })

  it('says when there are no students or no tutor yet', () => {
    setup(course({ students: [], tutors: [], counts: { students: 0, tutors: 0 } }))
    expect(screen.getByText('No students yet.')).toBeInTheDocument()
    expect(screen.getByText('No tutor yet.')).toBeInTheDocument()
  })
})

describe('what stays hidden until later steps', () => {
  // Lessons ship in step 4b, so the Lessons card and its two links are real. Everything else on the list is still hidden.
  const hidden = /mock|assignment|join|kavi|starting check|classroom/i

  function expectNoLaterLinks() {
    for (const link of Array.from(document.querySelectorAll('a'))) {
      expect(link.getAttribute('href') ?? '', link.textContent ?? '').not.toMatch(/assignment|mock|schedule|join|classes|kavi|classroom/i)
    }
    for (const control of screen.queryAllByRole('link').concat(screen.queryAllByRole('tab'), screen.queryAllByRole('button'), screen.queryAllByRole('menuitem'))) {
      expect(control.textContent ?? '', control.getAttribute('aria-label') ?? '').not.toMatch(hidden)
    }
  }

  it('has no link or button for joining or Kavi on either tab', () => {
    for (const tab of ['summary', 'plan'] as const) {
      setup(course(), { tab })
      openActions()
      expectNoLaterLinks()
      cleanup()
    }
  })

  it('has none on a trial, an archived course or the sample', () => {
    for (const detail of [
      course({ is_trial: true }),
      course({ status: 'archived', permissions: { ...course().permissions, can_restore: true } }),
      course({ is_sample: true, plan_outline: { modules: 8, topics: 32, objectives: 96, covered: 12 } }),
    ]) {
      setup(detail)
      expectNoLaterLinks()
      expect(document.body.textContent).not.toMatch(/Schedule the trial lesson|Turn this into a full course|Archive trial|Draft with Kavi|Find out what they know/)
      cleanup()
    }
  })

  it('leaves the tab panels for later tabs out of the page entirely', () => {
    setup()
    expect(screen.queryByRole('tab', { name: 'Lessons' })).not.toBeInTheDocument()
    expect(screen.getByRole('tab', { name: 'Homework' })).toBeInTheDocument()
    expect(screen.getByRole('tab', { name: 'Quizzes' })).toBeInTheDocument()
    expect(document.querySelectorAll('[role="tabpanel"]')).toHaveLength(5)
    expect(screen.getByRole('tab', { name: 'Resources' })).toBeInTheDocument()
  })
})

describe('Lessons card (4b)', () => {
  it('shows No lesson scheduled with New lesson and All lessons for the course', () => {
    const { actions } = setup()
    const card = screen.getByRole('heading', { name: 'Lessons' }).closest('section, div') as HTMLElement
    expect(within(card.parentElement as HTMLElement).getByText('No lesson scheduled.')).toBeInTheDocument()
    // New lesson opens the wizard here, on the course page (05 LW), not on Lessons.
    expect(screen.queryByRole('link', { name: 'New lesson' })).not.toBeInTheDocument()
    fireEvent.click(within(card.parentElement as HTMLElement).getByRole('button', { name: /New lesson/ }))
    expect(actions.onNewLesson).toHaveBeenCalled()
    expect(screen.getByRole('link', { name: 'All lessons' })).toHaveAttribute('href', '/dashboard/lessons?course_id=c-1')
  })

  it('shows the next lesson in its own zone, linked to the lesson page', () => {
    setup(course({ next_lesson: { id: 'l-1', title: 'Quadratic equations', scheduled_at: '2037-03-02T15:00:00.000Z', timezone: 'Africa/Lagos' } }))
    expect(screen.getByRole('link', { name: 'Quadratic equations' })).toHaveAttribute('href', '/dashboard/lessons/l-1')
    expect(screen.getByText('Mon 2 Mar, 4:00 PM')).toBeInTheDocument()
  })

  it('offers no New lesson on an archived course or the sample', () => {
    setup(course({ status: 'archived' }))
    expect(screen.queryByRole('link', { name: 'New lesson' })).not.toBeInTheDocument()
    cleanup()
    setup(course({ is_sample: true }))
    expect(screen.queryByRole('link', { name: 'New lesson' })).not.toBeInTheDocument()
    expect(screen.queryByRole('link', { name: 'All lessons' })).not.toBeInTheDocument()
  })
})

describe('Course plan slots', () => {
  it('shows Build the course plan at the top of Summary for a course with no plan, and nothing for buttons that need the plan API yet', () => {
    setup()
    const card = document.querySelector('[data-slot="build-plan-card"]') as HTMLElement
    expect(card).toBeInTheDocument()
    expect(within(card).getByRole('heading', { name: 'Build the course plan' })).toBeInTheDocument()
    expect(card).toHaveTextContent('The modules and topics this course will cover. Lessons, summaries, homework and quizzes tick them off, so you can see progress.')
    expect(within(card).queryAllByRole('button')).toHaveLength(0)
    expect(document.querySelector('[data-slot="plan-summary-card"]')).not.toBeInTheDocument()
    // It is the first card of the left column.
    expect(card.parentElement?.firstElementChild).toBe(card)
  })

  it('fills the full-width slot on the Course plan tab with the same card, and nothing else yet', () => {
    setup(course(), { tab: 'plan' })
    const tab = document.querySelector('[data-slot="plan-tab"]') as HTMLElement
    expect(within(tab).getByRole('heading', { name: 'Build the course plan' })).toBeInTheDocument()
  })

  it('shows no Build card to someone who cannot edit, or on an archived course', () => {
    setup(course({ permissions: { ...tutorPermissions, can_edit: false } }), { tab: 'plan' })
    expect(document.querySelector('[data-slot="build-plan-card"]')).not.toBeInTheDocument()
    expect(screen.getByText('This course has no plan yet.')).toBeInTheDocument()
    cleanup()
    setup(course({ status: 'archived' }))
    expect(document.querySelector('[data-slot="build-plan-card"]')).not.toBeInTheDocument()
  })

  it('shows the Course plan summary card once a plan outline exists, with progress and a link to the tab', () => {
    setup(course({ level: 'High School', plan_outline: { modules: 8, topics: 32, objectives: 96, covered: 12 } }))
    const card = document.querySelector('[data-slot="plan-summary-card"]') as HTMLElement
    expect(within(card).getByText('Course plan')).toBeInTheDocument()
    expect(within(card).getByRole('heading', { name: 'Mathematics · High School' })).toBeInTheDocument()
    expect(within(card).getByText('8 modules · 32 topics · 96 objectives')).toBeInTheDocument()
    expect(within(card).getByRole('progressbar', { name: 'Topics covered' })).toHaveAttribute('aria-valuetext', '12 of 32 topics covered')
    expect(within(card).getByText('38%')).toBeInTheDocument()
    expect(within(card).getByRole('link', { name: 'Open course plan ›' })).toHaveAttribute('href', '?tab=plan')
    expect(document.querySelector('[data-slot="build-plan-card"]')).not.toBeInTheDocument()
  })
})

describe('sample course', () => {
  const sample = course({
    is_sample: true, name: 'Algebra 1 Small Group', level: 'High School',
    students: [{ id: 'sample-alex', first_name: 'Alex', last_name: 'Thompson', has_email: true, state: 'enrolled', is_demo: true }],
    tutors: [{ id: 'sample-tutor', first_name: 'Michael', last_name: 'Chen', is_demo: true }],
    counts: { students: 1, tutors: 1 }, plan_outline: { modules: 8, topics: 32, objectives: 96, covered: 12 },
    permissions: { can_edit: false, can_manage_students: false, can_manage_tutors: false, can_archive: false, can_restore: false, can_delete: true },
  })

  it('explains itself, marks its people Demo, never links them and offers only Delete sample data', () => {
    const { actions } = setup(sample)
    expect(screen.getByText(/This is a sample course with made-up students/)).toBeInTheDocument()
    expect(screen.getAllByText('Demo')).toHaveLength(2)
    expect(screen.queryByRole('link', { name: 'Alex Thompson' })).not.toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Add students' })).not.toBeInTheDocument()
    expect(screen.queryByRole('button', { name: /^Remove / })).not.toBeInTheDocument()
    openActions()
    expect(within(screen.getByRole('menu', { name: 'Actions' })).getAllByRole('menuitem').map((item) => item.textContent)).toEqual(['Delete sample data'])
    fireEvent.click(screen.getByRole('menuitem', { name: 'Delete sample data' }))
    expect(actions.onDeleteSample).toHaveBeenCalled()
  })
})

describe('Loading, error and not found', () => {
  beforeEach(() => vi.useFakeTimers())

  it('shows skeleton cards straight away, never a lone spinner (01 SH-09)', () => {
    render(<CoursePageLoading />)
    const skeleton = screen.getByRole('status', { name: 'Loading course' })
    expect(skeleton).toHaveAttribute('aria-busy', 'true')
    expect(skeleton).not.toHaveTextContent('Loading course…')
  })

  it('shows the shared page error with Try again, and a not found page with a way back', () => {
    const onRetry = vi.fn()
    const actions = { onEdit: vi.fn(), onArchive: vi.fn(), onRestore: vi.fn(), onDelete: vi.fn(), onDeleteSample: vi.fn(), onAddTutors: vi.fn(), onAddStudents: vi.fn(), onRemoveStudent: vi.fn(), onRemoveTutor: vi.fn(), onRetry }
    const { rerender } = render(<CoursePageView state={{ kind: 'error' }} actions={actions} tab="summary" onTab={vi.fn()} viewerIsAdmin />)
    expect(screen.getByRole('alert')).toHaveTextContent("We couldn't load this course.")
    fireEvent.click(screen.getByRole('button', { name: 'Try again' }))
    expect(onRetry).toHaveBeenCalled()
    rerender(<CoursePageView state={{ kind: 'notFound' }} actions={actions} tab="summary" onTab={vi.fn()} viewerIsAdmin />)
    expect(screen.getByRole('heading', { name: "We couldn't find this course." })).toBeInTheDocument()
    expect(screen.getByRole('link', { name: 'Back to courses' })).toHaveAttribute('href', '/dashboard/courses')
  })
})
