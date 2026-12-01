import { fireEvent, render, screen, within } from '@testing-library/react'
import { describe, expect, it, vi } from 'vitest'
import { filterByTutor, groupByAccount, progressLine, tutorNames, type StudentCoursePage } from '@/lib/student-courses'
import { STUDENT_COURSE_NO_FILES, STUDENT_COURSE_NO_PLAN, STUDENT_COURSE_PAGE, STUDENT_COURSES, STUDENT_COURSES_ONE_TUTOR } from './student-courses-fixtures'
import { StudentCoursesView } from './student-courses-view'
import { StudentCourseView } from './student-course-view'

const noop = () => undefined

describe('student course helpers', () => {
  it('words the progress line', () => {
    expect(progressLine({ covered: 12, total: 32 })).toBe('12 of 32 topics covered')
    expect(progressLine({ covered: 0, total: 1 })).toBe('0 of 1 topic covered')
    expect(tutorNames([{ first_name: 'Bea', last_name: 'Bright' }, { first_name: 'Sam', last_name: '' }])).toBe('Bea Bright, Sam')
  })

  it('filters by tutor, All tutors clears, and a stale choice shows everything', () => {
    expect(filterByTutor(STUDENT_COURSES, 's2').map((course) => course.id)).toEqual(['c3'])
    expect(filterByTutor(STUDENT_COURSES, null)).toHaveLength(3)
    expect(filterByTutor(STUDENT_COURSES, 'gone')).toHaveLength(3)
    expect(groupByAccount(STUDENT_COURSES).map((group) => [group.account.name, group.courses.length])).toEqual([['Chen Maths', 2], ['Bright Minds Academy', 1]])
  })
})

describe('StudentCoursesView (SA-07)', () => {
  const view = (props: Partial<React.ComponentProps<typeof StudentCoursesView>> = {}) => render(
    <StudentCoursesView state={{ kind: 'ready', courses: STUDENT_COURSES }} selectedTutor={null} onSelectTutor={noop} onRetry={noop} {...props} />,
  )

  it('shows a card per course with tutor, progress and Next, grouped under each tutor', () => {
    view()
    const card = screen.getByRole('link', { name: /Algebra 1 Small Group/ })
    expect(card).toHaveAttribute('href', '/dashboard/student/courses/c1')
    expect(within(card).getByText('12 of 32 topics covered')).toBeInTheDocument()
    expect(within(card).getByText('Next: Factorising')).toBeInTheDocument()
    expect(within(card).getByText('Michael Chen')).toBeInTheDocument()
    expect(screen.getByRole('heading', { name: 'Chen Maths' })).toBeInTheDocument()
    expect(screen.getByRole('heading', { name: 'Bright Minds Academy' })).toBeInTheDocument()
    expect(screen.getByRole('link', { name: /GCSE Geometry/ })).toHaveTextContent('No plan yet')
  })

  it('has the tutor filter with All tutors first, and reports a choice', () => {
    const onSelectTutor = vi.fn()
    view({ onSelectTutor })
    const select = screen.getByRole('combobox', { name: 'Tutor' })
    expect(within(select).getAllByRole('option').map((option) => option.textContent)).toEqual(['All tutors', 'Chen Maths', 'Bright Minds Academy'])
    fireEvent.change(select, { target: { value: 's2' } })
    expect(onSelectTutor).toHaveBeenCalledWith('s2')
  })

  it('shows only the chosen tutor\'s courses', () => {
    view({ selectedTutor: 's2' })
    expect(screen.getByRole('link', { name: /Physics: Forces/ })).toBeInTheDocument()
    expect(screen.queryByRole('link', { name: /Algebra 1/ })).not.toBeInTheDocument()
    expect(screen.getByRole('combobox', { name: 'Tutor' })).toHaveValue('s2')
  })

  it('has no filter or group headings with one tutor', () => {
    view({ state: { kind: 'ready', courses: STUDENT_COURSES_ONE_TUTOR } })
    expect(screen.queryByRole('combobox')).not.toBeInTheDocument()
    expect(screen.queryByRole('heading', { name: 'Chen Maths' })).not.toBeInTheDocument()
  })

  it('has an empty state, a loading skeleton, an error with retry and offline wording', () => {
    const { unmount } = view({ state: { kind: 'ready', courses: [] } })
    expect(screen.getByText('No courses yet')).toBeInTheDocument()
    unmount()
    const loading = view({ state: { kind: 'loading' } })
    expect(screen.getByRole('status', { name: 'Loading courses' })).toBeInTheDocument()
    loading.unmount()
    const onRetry = vi.fn()
    const failed = view({ state: { kind: 'error' }, onRetry })
    fireEvent.click(screen.getByRole('button', { name: 'Try again' }))
    expect(onRetry).toHaveBeenCalled()
    failed.unmount()
    view({ state: { kind: 'error' }, online: false })
    expect(screen.getByText("You're offline. Connect to see your courses.")).toBeInTheDocument()
  })

  it('keeps courses on screen with a notice when offline or a refresh failed', () => {
    const { unmount } = view({ online: false })
    expect(screen.getByText("You're offline. You're seeing what was loaded before.")).toBeInTheDocument()
    expect(screen.getByRole('link', { name: /Algebra 1/ })).toBeInTheDocument()
    unmount()
    view({ state: { kind: 'ready', courses: STUDENT_COURSES, refreshFailed: true } })
    expect(screen.getByText(/We couldn't refresh this/)).toBeInTheDocument()
  })

  it('never offers lessons, homework, quizzes or joining', () => {
    view()
    expect(screen.queryByText(/lesson|homework|quiz|join|kavi/i)).not.toBeInTheDocument()
  })
})

describe('StudentCourseView (SA-08)', () => {
  const view = (props: Partial<React.ComponentProps<typeof StudentCourseView>> = {}) => render(
    <StudentCourseView state={{ kind: 'ready', data: STUDENT_COURSE_PAGE }} onOpenFile={noop} onRetry={noop} {...props} />,
  )

  it('has the header, tutors, a Courses link back and the Plan, Quizzes and Resources tabs', () => {
    view()
    expect(screen.getByRole('heading', { level: 1, name: 'Algebra 1 Small Group' })).toBeInTheDocument()
    expect(screen.getByText('Michael Chen')).toBeInTheDocument()
    expect(screen.getByRole('link', { name: /Courses/ })).toHaveAttribute('href', '/dashboard/student/courses')
    expect(screen.getAllByRole('tab').map((tab) => tab.textContent)).toEqual(['Plan', 'Quizzes', 'Resources'])
  })

  it('shows the progress line and Taught, Knows it and Next with words, and nothing for not yet', () => {
    view()
    expect(screen.getByText('12 of 32 topics covered.')).toBeInTheDocument()
    expect(screen.getByRole('progressbar', { name: 'Topics covered' })).toHaveAttribute('aria-valuetext', '12 of 32 topics covered')
    const topic = (name: string) => screen.getByText(name).closest('li') as HTMLElement
    expect(within(topic('Simplifying expressions')).getByText('Knows it')).toBeInTheDocument()
    expect(within(topic('Expanding brackets')).getByText('Taught')).toBeInTheDocument()
    expect(within(topic('Factorising')).getByText('Next')).toBeInTheDocument()
    expect(topic('Substitution').textContent).toBe('Substitution')
    expect(screen.queryByText('Not yet')).not.toBeInTheDocument()
  })

  it('never renders Needs work, even if a payload carried it', () => {
    const leaky = structuredClone(STUDENT_COURSE_PAGE) as StudentCoursePage
    ;(leaky.plan!.modules[0].topics[3] as { status: string }).status = 'needs_work'
    view({ state: { kind: 'ready', data: leaky } })
    expect(screen.queryByText(/needs work/i)).not.toBeInTheDocument()
    expect(screen.getByText('Substitution').closest('li')?.textContent).toBe('Substitution')
  })

  it('shows a calm line when there is no plan yet', () => {
    view({ state: { kind: 'ready', data: STUDENT_COURSE_NO_PLAN } })
    expect(screen.getByText('No plan yet.')).toBeInTheDocument()
    expect(screen.getByText("Michael hasn't added a plan for this course yet.")).toBeInTheDocument()
  })

  it('lists shared files and folders read-only with Open and Download', () => {
    const onOpenFile = vi.fn()
    view({ tab: 'resources', onOpenFile })
    expect(screen.getByText('Algebra revision notes')).toBeInTheDocument()
    expect(screen.getByText('Worksheets')).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: /remove|delete|upload|add/i })).not.toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: 'Open Algebra revision notes' }))
    expect(onOpenFile).toHaveBeenLastCalledWith(expect.objectContaining({ id: 'f1' }), false)
    fireEvent.click(screen.getByRole('button', { name: 'Download Algebra revision notes' }))
    expect(onOpenFile).toHaveBeenLastCalledWith(expect.objectContaining({ id: 'f1' }), true)
    fireEvent.click(screen.getByText('Worksheets'))
    expect(screen.getByText('Factorising practice')).toBeInTheDocument()
  })

  it('says the tutor has not shared files when there are none', () => {
    view({ tab: 'resources', state: { kind: 'ready', data: STUDENT_COURSE_NO_FILES } })
    expect(screen.getByText("Michael hasn't shared any files yet.")).toBeInTheDocument()
  })

  it('switches tabs and reports the change', () => {
    const onTab = vi.fn()
    view({ onTab })
    fireEvent.click(screen.getByRole('tab', { name: 'Resources' }))
    expect(onTab).toHaveBeenCalledWith('resources')
  })

  it('has loading, error, offline and not found states', () => {
    const states: Array<[React.ComponentProps<typeof StudentCourseView>['state'], string | RegExp, boolean?]> = [
      [{ kind: 'loading' }, 'Loading course'],
      [{ kind: 'error' }, "We couldn't load this course."],
      [{ kind: 'error' }, "You're offline. Connect to see this course.", false],
      [{ kind: 'notFound' }, "We couldn't find that course."],
    ]
    for (const [state, text, online] of states) {
      const { unmount } = view({ state, online })
      expect(document.body.textContent + [...document.querySelectorAll('[aria-label]')].map((node) => node.getAttribute('aria-label')).join('|')).toContain(text as string)
      unmount()
    }
  })

  it('never offers lessons, homework, joining or Kavi inside the course tabs', () => {
    view()
    expect(screen.queryByText(/lesson|homework|join|kavi/i)).not.toBeInTheDocument()
  })
})
