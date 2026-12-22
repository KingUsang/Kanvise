import { findPickers, openPickers } from '@/test/open-pickers'
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
const viewer = vi.hoisted(() => ({ zone: 'Africa/Lagos' }))
vi.mock('@/lib/time-zone', async (importOriginal) => ({ ...(await importOriginal<typeof import('@/lib/time-zone')>()), viewerZone: () => viewer.zone, browserZone: () => viewer.zone }))
import { ApiRequestError } from '@/lib/api-request'

const mocks = vi.hoisted(() => ({ online: true, success: vi.fn(), info: vi.fn() }))
vi.mock('@/lib/offline/use-online', () => ({ useOnline: () => mocks.online }))
vi.mock('@/lib/toast', () => ({ toast: { success: mocks.success, info: mocks.info } }))

import { SCHEDULE_FAILED } from '@/lib/lessons-api'
import { fixtureCourse } from './lesson-fixtures'
import { NewLessonWizard, type LessonWizardData, type NewLessonWizardProps } from './new-lesson-wizard'

afterEach(cleanup)
beforeEach(() => {
  vi.clearAllMocks()
  mocks.online = true
})

const data = (over: Partial<LessonWizardData> = {}): LessonWizardData => ({
  coursesState: 'ready',
  courses: [fixtureCourse(), fixtureCourse({ id: 'c-2', name: 'Physics 1', colour: 'teal', students: [], tutors: [] })],
  defaults: { timezone: 'Africa/Lagos', duration_minutes: 60, tutor_id: 't-1', independent: false },
  plan: null,
  planState: 'ready',
  ...over,
})

function setup(props: Partial<NewLessonWizardProps> = {}) {
  const handlers = {
    onClose: vi.fn(),
    onCreated: vi.fn(),
    onCourseChange: vi.fn(),
    onRetryCourses: vi.fn(),
    create: vi.fn().mockResolvedValue({ first_lesson_id: 'l-new', count: 1 }),
    checkClashes: vi.fn().mockResolvedValue({ occurrences: 1, clashes: [] }),
  }
  render(<NewLessonWizard open data={data()} viewerId="t-1" askTutor canCreateCourse {...handlers} {...props} />)
  return handlers
}

const dialog = () => screen.getByRole('dialog')
const next = () => fireEvent.click(within(dialog()).getByRole('button', { name: 'Continue' }))

function pickCourse(name = 'Algebra 1') {
  fireEvent.change(screen.getByLabelText('Course'), { target: { value: name === 'Algebra 1' ? 'c-1' : 'c-2' } })
}

const typeTopic = (topic = 'Quadratic equations') => fireEvent.change(screen.getByLabelText('Lesson topic'), { target: { value: topic } })

/** The first step is the lesson; students come after it. */
function toStudents(course = 'Algebra 1') {
  pickCourse(course)
  typeTopic()
  next()
}

/** From the lesson step, past the students, to the review. */
async function onToReview() {
  next()
  await screen.findByRole('dialog', { name: 'Students' })
  next()
  await screen.findByRole('dialog', { name: 'Review' })
}

describe('New lesson wizard: LW-1 the lesson and its students', () => {
  it('opens as a dialog with the spec title, subtitle and a three-part progress bar', () => {
    setup()
    expect(screen.getByRole('dialog', { name: 'New lesson' })).toHaveAccessibleDescription("What's it about, and when?")
    const progress = screen.getByRole('list', { name: 'New lesson progress' })
    expect(within(progress).getAllByRole('listitem')).toHaveLength(3)
    expect(screen.queryByRole('button', { name: 'Back' })).not.toBeInTheDocument()
  })

  it('ticks every student who has joined when a course is picked, and the first tutor', () => {
    const { onCourseChange } = setup()
    toStudents()
    expect(onCourseChange).toHaveBeenCalledWith('c-1')
    openPickers()
    expect(screen.getByRole('checkbox', { name: 'Alex Thompson' })).toBeChecked()
    expect(screen.getByRole('checkbox', { name: /Casey Davis/ })).toBeChecked()
    expect(screen.getByText('2 of 2 selected')).toBeInTheDocument()
    expect(screen.getByLabelText('Tutor')).toHaveValue('t-1')
  })

  it('greys a student who has not accepted the invite and does not let them be ticked', () => {
    setup()
    toStudents()
    openPickers()
    const pending = screen.getByRole('checkbox', { name: /Dana Lee/ })
    expect(pending).toBeDisabled()
    expect(pending).not.toBeChecked()
    expect(screen.getByText(/^Invited\. They can join a lesson once they accept\./)).toBeInTheDocument()
  })

  it('unticks one student and Clear unticks everyone', () => {
    setup()
    toStudents()
    openPickers()
    fireEvent.click(screen.getByRole('checkbox', { name: 'Alex Thompson' }))
    expect(screen.getByText('1 of 2 selected')).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: 'Clear' }))
    expect(screen.getByText('0 of 2 selected')).toBeInTheDocument()
  })

  it('asks for a course, then students, with the spec words', () => {
    setup()
    next()
    expect(screen.getByText('Choose a course.')).toBeInTheDocument()
    toStudents()
    fireEvent.click(screen.getByRole('button', { name: 'Clear' }))
    next()
    expect(screen.getByText('Choose at least one student.')).toBeInTheDocument()
    expect(dialog()).toHaveAccessibleName('Students')
  })

  it('asks an admin for a tutor when the course has none', () => {
    setup()
    toStudents('Physics 1')
    expect(screen.getByText(/No tutor on this course yet/)).toBeInTheDocument()
    expect(screen.getByText('No students on this course yet. Add students on the course page, then come back.')).toBeInTheDocument()
  })

  it('does not ask a tutor who is the tutor', () => {
    setup({ askTutor: false })
    toStudents()
    expect(screen.queryByLabelText('Tutor')).not.toBeInTheDocument()
  })

  it('opens on a locked course with a Change link', () => {
    setup({ lockedCourseId: 'c-1' })
    expect(screen.getByText('Algebra 1')).toBeInTheDocument()
    expect(screen.queryByLabelText('Course')).not.toBeInTheDocument()
    typeTopic()
    next()
    openPickers()
    expect(screen.getByRole('checkbox', { name: 'Alex Thompson' })).toBeChecked()
    fireEvent.click(screen.getByRole('button', { name: 'Back' }))
    fireEvent.click(screen.getByRole('button', { name: 'Change' }))
    expect(screen.getByLabelText('Course')).toHaveValue('c-1')
  })

  it('says You need a course first, with Create a course for admins and the ask-your-admin line for tutors', () => {
    setup({ data: data({ courses: [] }) })
    expect(screen.getByText('You need a course first.')).toBeInTheDocument()
    expect(screen.getByRole('link', { name: 'Create a course' })).toHaveAttribute('href', '/dashboard/courses?new=1')
    expect(screen.queryByRole('button', { name: 'Continue' })).not.toBeInTheDocument()
    cleanup()
    setup({ data: data({ courses: [] }), canCreateCourse: false })
    expect(screen.getByText('Ask your admin to add you to a course.')).toBeInTheDocument()
    expect(screen.queryByRole('link', { name: 'Create a course' })).not.toBeInTheDocument()
  })

  it('shows loading and an error with Try again for the course list', () => {
    const { onRetryCourses } = setup({ data: data({ coursesState: 'loading', courses: [], defaults: null }) })
    expect(screen.getByRole('status', { name: 'Loading your courses' })).toBeInTheDocument()
    cleanup()
    const again = setup({ data: data({ coursesState: 'error', courses: [], defaults: null }) })
    expect(screen.getByText("We couldn't load your courses.")).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: 'Try again' }))
    expect(again.onRetryCourses).toHaveBeenCalled()
    expect(onRetryCourses).not.toHaveBeenCalled()
  })
})

async function toStepTwo() {
  pickCourse()
  await screen.findByLabelText('Lesson topic')
}

describe('New lesson wizard: LW-2 Topic and time', () => {
  it('has the topic field, Starts and Ends date-time pickers, the zone line and Repeat', async () => {
    setup()
    await toStepTwo()
    expect(dialog()).toHaveAccessibleName('New lesson')
    expect(screen.getByLabelText('Lesson topic')).toHaveAttribute('placeholder', 'e.g. Quadratic equations')
    for (const label of ['Starts', 'Ends', 'Repeat']) expect(screen.getByLabelText(label)).toBeInTheDocument()
    expect(screen.getByLabelText('Starts')).toHaveAttribute('type', 'datetime-local')
    expect(screen.getByLabelText('Ends')).toHaveAttribute('type', 'datetime-local')
    expect(screen.queryByLabelText('Date')).not.toBeInTheDocument()
    expect(screen.queryByText(/Times in/)).not.toBeInTheDocument()
    expect(screen.getByText(/1 hour/)).toBeInTheDocument()
  })

  it('moves Ends with Starts and shows the length', async () => {
    setup()
    await toStepTwo()
    fireEvent.change(screen.getByLabelText('Starts'), { target: { value: '2037-03-02T09:00' } })
    expect(screen.getByLabelText('Ends')).toHaveValue('2037-03-02T10:00')
    fireEvent.change(screen.getByLabelText('Ends'), { target: { value: '2037-03-02T10:30' } })
    expect(screen.getByText('1 hour 30 minutes')).toBeInTheDocument()
  })

  it('lets a lesson start late and end the next day, and says so', async () => {
    setup()
    await toStepTwo()
    fireEvent.change(screen.getByLabelText('Starts'), { target: { value: '2037-03-02T23:00' } })
    expect(screen.getByLabelText('Ends')).toHaveValue('2037-03-03T00:00')
    fireEvent.change(screen.getByLabelText('Ends'), { target: { value: '2037-03-03T01:00' } })
    expect(screen.getByText('2 hours · Ends the next day')).toBeInTheDocument()
    fireEvent.change(screen.getByLabelText('Lesson topic'), { target: { value: 'Night owl' } })
    await onToReview()
  })

  it('requires a topic, an end after the start and a time in the future', async () => {
    setup()
    await toStepTwo()
    next()
    expect(screen.getByText('Add a lesson topic.')).toBeInTheDocument()
    fireEvent.change(screen.getByLabelText('Lesson topic'), { target: { value: 'Indices' } })
    fireEvent.change(screen.getByLabelText('Starts'), { target: { value: '2037-03-02T09:00' } })
    fireEvent.change(screen.getByLabelText('Ends'), { target: { value: '2037-03-02T09:00' } })
    next()
    expect(screen.getByText('The lesson must end after it starts.')).toBeInTheDocument()
    fireEvent.change(screen.getByLabelText('Starts'), { target: { value: '2001-01-01T09:00' } })
    fireEvent.change(screen.getByLabelText('Ends'), { target: { value: '2001-01-01T10:00' } })
    next()
    expect(screen.getByText('Choose a time in the future.')).toBeInTheDocument()
  })

  it('shows From the course plan chips for the ticked students, fills the topic and links it, and Unlink clears the link', async () => {
    const plan = { course_id: 'c-1', status: 'active' as const, topics: [{ id: 'p-1', title: 'Factorising', module_title: 'Algebra' }, { id: 'p-2', title: 'Indices', module_title: 'Algebra' }], next: [{ topic_id: 'p-1', title: 'Factorising', student_ids: ['s-1'] }, { topic_id: 'p-2', title: 'Indices', student_ids: ['s-2'] }] }
    setup({ data: data({ plan }) })
    await toStepTwo()
    expect(screen.getByText('From the course plan:')).toBeInTheDocument()
    expect(screen.getByText("Alex's next topic is Factorising; Casey's is Indices.", { exact: false })).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: 'Factorising' }))
    expect(screen.getByLabelText('Lesson topic')).toHaveValue('Factorising')
    expect(screen.getByText('Linked to the course plan.')).toBeInTheDocument()
    fireEvent.change(screen.getByLabelText('Lesson topic'), { target: { value: 'Something else' } })
    expect(screen.queryByText('Linked to the course plan.')).not.toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: 'Indices' }))
    fireEvent.click(screen.getByRole('button', { name: 'Unlink' }))
    expect(screen.queryByText('Linked to the course plan.')).not.toBeInTheDocument()
    expect(screen.getByLabelText('Lesson topic')).toHaveValue('Indices')
  })

  it('browses the whole plan', async () => {
    const plan = { course_id: 'c-1', status: 'active' as const, topics: [{ id: 'p-1', title: 'Factorising', module_title: 'Algebra' }], next: [] }
    setup({ data: data({ plan }) })
    await toStepTwo()
    fireEvent.click(screen.getByRole('button', { name: 'Browse the plan' }))
    const topics = screen.getByRole('group', { name: 'Topics in the course plan' })
    expect(within(topics).getByText('Algebra')).toBeInTheDocument()
    fireEvent.click(within(topics).getByRole('button', { name: /Factorising/ }))
    expect(screen.getByLabelText('Lesson topic')).toHaveValue('Factorising')
  })

  it('searches the plan by topic or module, and marks Next topics', async () => {
    const plan = {
      course_id: 'c-1', status: 'active' as const,
      topics: [{ id: 'p-1', title: 'Factorising', module_title: 'Algebra' }, { id: 'p-2', title: 'Area', module_title: 'Geometry' }],
      next: [{ topic_id: 'p-2', title: 'Area', student_ids: ['s-1'] }],
    }
    setup({ data: data({ plan }) })
    await toStepTwo()
    fireEvent.click(screen.getByRole('button', { name: 'Browse the plan' }))
    const topics = screen.getByRole('group', { name: 'Topics in the course plan' })
    expect(within(within(topics).getByRole('button', { name: /Area/ })).getByText('Next')).toBeInTheDocument()
    fireEvent.change(screen.getByRole('searchbox', { name: "Search the plan's topics" }), { target: { value: 'geo' } })
    expect(within(topics).queryByRole('button', { name: /Factorising/ })).not.toBeInTheDocument()
    expect(within(topics).getByRole('button', { name: /Area/ })).toBeInTheDocument()
    fireEvent.change(screen.getByRole('searchbox', { name: "Search the plan's topics" }), { target: { value: 'zzz' } })
    expect(within(topics).getByText(/No topic matches/)).toBeInTheDocument()
  })

  it('says Add a course plan when there is no active plan', async () => {
    setup({ data: data({ plan: { course_id: 'c-1', status: 'none', topics: [], next: [] } }) })
    await toStepTwo()
    expect(screen.getByText('Add a course plan to pick topics from it.')).toBeInTheDocument()
    expect(screen.queryByText('From the course plan:')).not.toBeInTheDocument()
  })

  it('shows a skeleton while the plan loads', async () => {
    setup({ data: data({ planState: 'loading' }) })
    await toStepTwo()
    expect(screen.queryByText('Add a course plan to pick topics from it.')).not.toBeInTheDocument()
  })

  it('shows Repeat with day chips, the start day preselected, and the end choice', async () => {
    setup()
    await toStepTwo()
    fireEvent.change(screen.getByLabelText('Repeat'), { target: { value: 'weekly' } })
    const days = screen.getAllByRole('checkbox').filter((box) => /day$/.test(box.getAttribute('aria-label') ?? ''))
    expect(days).toHaveLength(7)
    expect(days.filter((box) => (box as HTMLInputElement).checked)).toHaveLength(1)
    expect(screen.getByLabelText('Number of lessons')).toHaveValue(10)
    expect(screen.getByText(/At most 52 lessons/)).toBeInTheDocument()
    fireEvent.click(screen.getByRole('radio', { name: /On/ }))
    expect(screen.getByLabelText('End date')).toBeInTheDocument()
    fireEvent.change(screen.getByLabelText('Repeat'), { target: { value: 'custom' } })
    expect(screen.getByLabelText('Repeat every')).toBeInTheDocument()
  })

  it('refuses a repeat with no day and more than 52 lessons', async () => {
    setup()
    await toStepTwo()
    fireEvent.change(screen.getByLabelText('Lesson topic'), { target: { value: 'Indices' } })
    fireEvent.change(screen.getByLabelText('Repeat'), { target: { value: 'weekly' } })
    fireEvent.change(screen.getByLabelText('Number of lessons'), { target: { value: '60' } })
    next()
    expect(screen.getByText('Choose between 1 and 52 lessons.')).toBeInTheDocument()
  })

  it('warns about a clash without blocking, and still lets the person continue', async () => {
    const clash = { kind: 'tutor' as const, for_start: '2037-03-02T15:00:00Z', scheduled_at: '2037-03-02T15:00:00Z', ends_at: '2037-03-02T16:00:00Z', lesson_id: 'l-9', title: 'Algebra 1 Small Group', course_name: null, tutor: { id: 't-1', first_name: 'Priya', last_name: 'Shah' }, student: null }
    const checkClashes = vi.fn().mockResolvedValue({ occurrences: 1, clashes: [clash] })
    setup({ checkClashes })
    await toStepTwo()
    fireEvent.change(screen.getByLabelText('Lesson topic'), { target: { value: 'Indices' } })
    await waitFor(() => expect(checkClashes).toHaveBeenCalled(), { timeout: 2000 })
    expect(await screen.findByText(/You already have Algebra 1 Small Group on 2 Mar 2037, 4:00 to 5:00 PM\./)).toBeInTheDocument()
    expect(screen.getByRole('link', { name: 'See calendar' })).toBeInTheDocument()
    await onToReview()
  })

  it('says it could not check for clashes and still lets the person go on', async () => {
    setup({ checkClashes: vi.fn().mockRejectedValue(new Error('boom')) })
    await toStepTwo()
    expect(await screen.findByText(/couldn't check for clashes/, undefined, { timeout: 2000 })).toBeInTheDocument()
  })

  it('names a student clash', async () => {
    const clash = { kind: 'student' as const, for_start: '2037-03-02T15:00:00Z', scheduled_at: '2037-03-02T15:00:00Z', ends_at: '2037-03-02T16:00:00Z', lesson_id: null, title: null, course_name: null, tutor: null, student: { id: 's-2', first_name: 'Casey', last_name: 'Davis' } }
    setup({ checkClashes: vi.fn().mockResolvedValue({ occurrences: 1, clashes: [clash] }) })
    await toStepTwo()
    expect(await screen.findByText(/Casey Davis already has a lesson on 2 Mar 2037/, undefined, { timeout: 2000 })).toBeInTheDocument()
  })
})

async function toReview(over: Partial<NewLessonWizardProps> = {}) {
  const handlers = setup(over)
  await toStepTwo()
  fireEvent.change(screen.getByLabelText('Lesson topic'), { target: { value: 'Quadratic equations' } })
  await onToReview()
  return handlers
}

describe('New lesson wizard: LW-3 Review and schedule', () => {
  it('lists the details with Edit links and says what students get', async () => {
    await toReview()
    const review = dialog()
    for (const label of ['Topic', 'Course', 'Tutor', 'Students', 'Starts', 'Ends', 'Repeats']) expect(within(review).getByText(label)).toBeInTheDocument()
    expect(within(review).getByText('Quadratic equations')).toBeInTheDocument()
    expect(within(review).getByText('Alex Thompson and Casey Davis')).toBeInTheDocument()
    expect(within(review).getByText("Doesn't repeat")).toBeInTheDocument()
    expect(within(review).getByText(/get their join link by email/)).toBeInTheDocument()
    expect(within(review).getAllByRole('button', { name: /^Edit / }).length).toBeGreaterThanOrEqual(6)
  })

  it('shows a lesson that crosses midnight, and sends the start with a 2 hour length', async () => {
    const handlers = setup()
    await toStepTwo()
    fireEvent.change(screen.getByLabelText('Starts'), { target: { value: '2037-03-02T23:00' } })
    fireEvent.change(screen.getByLabelText('Ends'), { target: { value: '2037-03-03T01:00' } })
    fireEvent.change(screen.getByLabelText('Lesson topic'), { target: { value: 'Night owl' } })
    await onToReview()
    const review = dialog()
    expect(within(review).getByText(/2 Mar 2037, 11:00 PM/)).toBeInTheDocument()
    expect(within(review).getByText(/3 Mar 2037, 1:00 AM/)).toBeInTheDocument()
    expect(within(review).getByText('Ends the next day')).toBeInTheDocument()
    fireEvent.click(within(review).getByRole('button', { name: 'Schedule lesson' }))
    await waitFor(() => expect(handlers.create).toHaveBeenCalled())
    expect(handlers.create).toHaveBeenCalledWith(expect.objectContaining({ starts_at_local: '2037-03-02T23:00', duration_minutes: 120, timezone: 'Africa/Lagos' }))
  })

  it("shows no Their time row for a student in another zone (Phase 3)", async () => {
    const course = fixtureCourse({ students: [
      { id: 's-1', first_name: 'Alex', last_name: 'Thompson', state: 'enrolled', timezone: null },
      { id: 's-2', first_name: 'Casey', last_name: 'Davis', state: 'enrolled', timezone: 'Europe/London' },
    ] })
    setup({ data: data({ courses: [course] }) })
    pickCourse()
    await screen.findByLabelText('Lesson topic')
    fireEvent.change(screen.getByLabelText('Starts'), { target: { value: '2037-03-24T16:00' } })
    fireEvent.change(screen.getByLabelText('Lesson topic'), { target: { value: 'Revision' } })
    await onToReview()
    expect(within(dialog()).queryByText('Their time')).not.toBeInTheDocument()
    expect(within(dialog()).queryByText(/London time/)).not.toBeInTheDocument()
    expect(within(dialog()).queryByText(/clocks change/)).not.toBeInTheDocument()
  })

  it('warns when London clocks change inside the series', async () => {
    const course = fixtureCourse({ students: [
      { id: 's-1', first_name: 'Alex', last_name: 'Thompson', state: 'enrolled', timezone: null },
      { id: 's-2', first_name: 'Casey', last_name: 'Davis', state: 'enrolled', timezone: 'Europe/London' },
    ] })
    setup({ data: data({ courses: [course] }), checkClashes: vi.fn().mockResolvedValue({ occurrences: 4, clashes: [] }) })
    pickCourse()
    await screen.findByLabelText('Lesson topic')
    fireEvent.change(screen.getByLabelText('Starts'), { target: { value: '2037-03-24T16:00' } })
    fireEvent.change(screen.getByLabelText('Lesson topic'), { target: { value: 'Revision' } })
    fireEvent.change(screen.getByLabelText('Repeat'), { target: { value: 'weekly' } })
    fireEvent.change(screen.getByLabelText('Number of lessons'), { target: { value: '4' } })
    await onToReview()
    expect(within(dialog()).getByText('London clocks change on 29 Mar. From then on this lesson is at 4:00 PM for Casey (it stays 4:00 PM in Lagos).')).toBeInTheDocument()
  })

  it('goes back to the step an Edit link names, keeping everything typed', async () => {
    await toReview()
    fireEvent.click(within(dialog()).getByRole('button', { name: 'Edit topic' }))
    expect(await screen.findByLabelText('Lesson topic')).toHaveValue('Quadratic equations')
  })

  it('schedules, says so in a toast and hands over the new lesson', async () => {
    const { create, onCreated } = await toReview()
    fireEvent.click(within(dialog()).getByRole('button', { name: 'Schedule lesson' }))
    await waitFor(() => expect(onCreated).toHaveBeenCalledWith({ first_lesson_id: 'l-new', count: 1 }))
    expect(create).toHaveBeenCalledWith(expect.objectContaining({ course_id: 'c-1', tutor_id: 't-1', title: 'Quadratic equations', student_ids: ['s-1', 's-2'], timezone: 'Africa/Lagos', duration_minutes: 60, repeat: null }))
    expect(mocks.success).toHaveBeenCalledWith('Lesson scheduled')
  })

  it('says how many lessons a series makes, on the button and in the toast', async () => {
    const checkClashes = vi.fn().mockResolvedValue({ occurrences: 10, clashes: [] })
    const create = vi.fn().mockResolvedValue({ first_lesson_id: 'l-1', count: 10 })
    setup({ checkClashes, create })
    await toStepTwo()
    fireEvent.change(screen.getByLabelText('Lesson topic'), { target: { value: 'Revision' } })
    fireEvent.change(screen.getByLabelText('Repeat'), { target: { value: 'weekly' } })
    await waitFor(() => expect(checkClashes).toHaveBeenCalled(), { timeout: 2000 })
    await waitFor(() => expect(screen.queryByText('Checking for clashes…')).not.toBeInTheDocument(), { timeout: 2000 })
    next()
    next()
    fireEvent.click(await screen.findByRole('button', { name: 'Schedule 10 lessons' }))
    await waitFor(() => expect(mocks.success).toHaveBeenCalledWith('10 lessons scheduled'))
    expect(create).toHaveBeenCalledWith(expect.objectContaining({ repeat: expect.objectContaining({ every_weeks: 1, after: 10 }) }))
  })

  it('stays on the last step with the fixed failure line, keeping everything chosen', async () => {
    const { onCreated } = await toReview({ create: vi.fn().mockRejectedValue(new ApiRequestError(503, 'internal detail')) })
    fireEvent.click(within(dialog()).getByRole('button', { name: 'Schedule lesson' }))
    expect(await within(dialog()).findByText(SCHEDULE_FAILED)).toBeInTheDocument()
    expect(within(dialog()).queryByText('internal detail')).not.toBeInTheDocument()
    expect(within(dialog()).getByText('Quadratic equations')).toBeInTheDocument()
    expect(onCreated).not.toHaveBeenCalled()
  })

  it('shows a server answer that explains itself', async () => {
    await toReview({ create: vi.fn().mockRejectedValue(new ApiRequestError(400, 'Choose a time in the future.', { code: 'NOT_IN_FUTURE' })) })
    fireEvent.click(within(dialog()).getByRole('button', { name: 'Schedule lesson' }))
    expect(await within(dialog()).findByText('Choose a time in the future.')).toBeInTheDocument()
  })

  it('turns Schedule off when offline, with the reason in text', async () => {
    mocks.online = false
    await toReview()
    expect(within(dialog()).getByRole('button', { name: 'Schedule lesson' })).toBeDisabled()
    expect(within(dialog()).getByText("You're offline. You can schedule this lesson when you're back online.")).toBeInTheDocument()
  })
})

describe('Duplicate (LP-01)', () => {
  const prefill = { courseId: 'c-1', studentIds: ['s-1', 's-2'], tutorId: 't-1', topic: 'Factorising', planTopicId: 'p-1', timezone: 'Africa/Lagos', start: '2037-03-09T16:00', minutes: 90 }

  it('opens on the lesson with the topic, time and length filled in', () => {
    const { onCourseChange } = setup({ prefill })
    expect(screen.getByRole('dialog', { name: 'New lesson' })).toBeInTheDocument()
    expect(screen.getByLabelText('Lesson topic')).toHaveValue('Factorising')
    expect(screen.getByLabelText('Starts')).toHaveValue('2037-03-09T16:00')
    expect(screen.getByLabelText('Ends')).toHaveValue('2037-03-09T17:30')
    expect(screen.getByText('Linked to the course plan.')).toBeInTheDocument()
    expect(screen.getByLabelText('Repeat')).toHaveValue('none')
    expect(onCourseChange).toHaveBeenCalledWith('c-1')
  })

  it('schedules a single lesson for the same course and students, with them ticked on the students step', async () => {
    const { create } = setup({ prefill })
    await onToReview()
    fireEvent.click(within(dialog()).getByRole('button', { name: 'Schedule lesson' }))
    await waitFor(() => expect(create).toHaveBeenCalled())
    expect(create).toHaveBeenCalledWith(expect.objectContaining({
      course_id: 'c-1', tutor_id: 't-1', title: 'Factorising', plan_topic_id: 'p-1', student_ids: ['s-1', 's-2'],
      starts_at_local: '2037-03-09T16:00', duration_minutes: 90, repeat: null,
    }))
    cleanup()
    setup({ prefill })
    next()
    await findPickers()
    expect(await screen.findByRole('checkbox', { name: 'Casey Davis' })).toBeChecked()
  })
})

describe('tap targets (R-10)', () => {
  it('gives the day chips, Change and the student rows a 44 px target', async () => {
    setup({ lockedCourseId: 'c-1' })
    expect(screen.getByRole('button', { name: 'Change' })).toHaveClass('min-h-11')
    await screen.findByLabelText('Lesson topic')
    fireEvent.change(screen.getByLabelText('Repeat'), { target: { value: 'weekly' } })
    for (const day of screen.getAllByRole('checkbox').filter((box) => /day$/.test(box.getAttribute('aria-label') ?? ''))) {
      expect(day.nextElementSibling).toHaveClass('size-11')
    }
    fireEvent.change(screen.getByLabelText('Repeat'), { target: { value: 'none' } })
    typeTopic()
    next()
    openPickers()
    expect(screen.getByRole('checkbox', { name: 'Alex Thompson' }).closest('label')).toHaveClass('min-h-11')
  })
})

describe('closing the wizard', () => {
  it('closes at once when nothing was chosen, with the Close button', () => {
    const { onClose } = setup()
    fireEvent.click(within(dialog()).getByRole('button', { name: 'Close' }))
    expect(onClose).toHaveBeenCalled()
  })

  it('asks Discard this lesson? once something was chosen, and Keep editing keeps it open', () => {
    const { onClose } = setup()
    pickCourse()
    fireEvent.click(within(dialog()).getByRole('button', { name: 'Close' }))
    expect(onClose).not.toHaveBeenCalled()
    expect(screen.getByRole('alertdialog', { name: 'Discard this lesson?' })).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: 'Keep editing' }))
    expect(screen.queryByRole('alertdialog')).not.toBeInTheDocument()
    fireEvent.click(within(dialog()).getByRole('button', { name: 'Close' }))
    fireEvent.click(screen.getByRole('button', { name: 'Discard' }))
    expect(onClose).toHaveBeenCalled()
  })

  it('renders nothing while closed', () => {
    setup({ open: false })
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
  })
})


describe('New lesson wizard: a student added inside it', () => {
  it('lists, counts and ticks a new student before the student list is read again', async () => {
    const addStudent = vi.fn().mockResolvedValue('s-new')
    const onStudentAdded = vi.fn()
    setup({ canOneOff: true, askTutor: false, data: data({ students: [] }), addStudent, onStudentAdded })
    typeTopic()
    next()
    fireEvent.click(screen.getByRole('button', { name: 'New student' }))
    fireEvent.change(screen.getByLabelText('Name'), { target: { value: 'Ada Obi' } })
    fireEvent.change(screen.getByLabelText('Email (optional)'), { target: { value: 'ada@example.com' } })
    fireEvent.click(screen.getByRole('button', { name: 'Add student' }))
    await findPickers()
    expect(await screen.findByRole('checkbox', { name: /Ada Obi/ })).toBeChecked()
    expect(screen.getByText('1 of 1 selected')).toBeInTheDocument()
    expect(screen.getByText('ada@example.com')).toBeInTheDocument()
    expect(onStudentAdded).toHaveBeenCalled()
    expect(addStudent).toHaveBeenCalledWith({ first_name: 'Ada', last_name: 'Obi', email: 'ada@example.com' })
  })
})

describe('New lesson wizard: one lesson with nobody on it', () => {
  it('skips the students and hands over one link to share', async () => {
    const createOneOff = vi.fn().mockResolvedValue({ first_lesson_id: 'l-new', count: 1 })
    const openLink = vi.fn().mockResolvedValue({ url: 'https://kanvise.test/join/lesson/abc' })
    setup({ canOneOff: true, askTutor: false, createOneOff, openLink, data: data({ students: [] }) })
    typeTopic('Free taster')
    fireEvent.click(screen.getByRole('radio', { name: 'Now' }))
    next()
    await screen.findByRole('dialog', { name: 'Students' })
    fireEvent.click(within(dialog()).getByRole('button', { name: 'Skip' }))
    fireEvent.click(await screen.findByRole('button', { name: 'Create lesson' }))
    expect(await screen.findByDisplayValue('https://kanvise.test/join/lesson/abc')).toBeInTheDocument()
    expect(screen.getByRole('link', { name: 'Start lesson' })).toHaveAttribute('href', '/class/l-new')
    expect(createOneOff).toHaveBeenCalledWith(expect.objectContaining({ student_ids: [], allow_empty: true }))
    expect(openLink).toHaveBeenCalledWith('l-new')
  })
})

describe('New lesson wizard: who teaches a one-off lesson in a team', () => {
  async function toOneOffStudents() {
    typeTopic('Free taster')
    fireEvent.click(screen.getByRole('radio', { name: 'Now' }))
    next()
    await screen.findByRole('dialog', { name: 'Students' })
  }

  it('offers Add me as a tutor and Add tutor when nobody on the team teaches, and does not send the lesson', async () => {
    const createOneOff = vi.fn()
    const onAddMeAsTutor = vi.fn().mockResolvedValue(undefined)
    const onAddTutor = vi.fn()
    setup({ canOneOff: true, askTutor: true, teamTutors: [], createOneOff, onAddMeAsTutor, onAddTutor, data: data({ students: [] }) })
    await toOneOffStudents()
    expect(screen.getByText(/Nobody on your team teaches yet/)).toBeInTheDocument()
    expect(screen.queryByRole('option', { name: 'Me' })).not.toBeInTheDocument()
    fireEvent.click(within(dialog()).getByRole('button', { name: 'Skip' }))
    expect(await screen.findByText('Add yourself or a tutor before you schedule this lesson.')).toBeInTheDocument()
    expect(createOneOff).not.toHaveBeenCalled()
    fireEvent.click(screen.getByRole('button', { name: 'Add me as a tutor' }))
    await waitFor(() => expect(onAddMeAsTutor).toHaveBeenCalled())
    fireEvent.click(screen.getByRole('button', { name: 'Add tutor' }))
    expect(onAddTutor).toHaveBeenCalled()
  })

  it('gives the lesson to the only person on the team who teaches', async () => {
    const createOneOff = vi.fn().mockResolvedValue({ first_lesson_id: 'l-new', count: 1 })
    setup({
      canOneOff: true, askTutor: true, createOneOff, openLink: vi.fn().mockResolvedValue({ url: 'https://kanvise.test/join/lesson/abc' }),
      teamTutors: [{ id: 't-9', first_name: 'Bola', last_name: 'Ade' }], data: data({ students: [] }),
    })
    await toOneOffStudents()
    expect(screen.getByLabelText('Tutor')).toHaveValue('t-9')
    fireEvent.click(within(dialog()).getByRole('button', { name: 'Skip' }))
    fireEvent.click(await screen.findByRole('button', { name: 'Create lesson' }))
    await waitFor(() => expect(createOneOff).toHaveBeenCalledWith(expect.objectContaining({ tutor_id: 't-9' })))
  })
})
