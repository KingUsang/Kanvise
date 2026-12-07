import { findPickers, openPickers } from '@/test/open-pickers'
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { ApiRequestError } from '@/lib/api-request'
import type { CourseDetail } from '@/lib/courses-api'

const mocks = vi.hoisted(() => ({
  search: '',
  replace: vi.fn(),
  session: {} as unknown,
  success: vi.fn(),
  info: vi.fn(),
  api: {
    fetchCourse: vi.fn(), archiveCourse: vi.fn(), restoreCourse: vi.fn(), deleteCourse: vi.fn(), deleteSampleCourse: vi.fn(),
    removeCourseStudent: vi.fn(), removeCourseTutor: vi.fn(), addCourseStudents: vi.fn(), addCourseTutors: vi.fn(),
  },
  fetchAllStudents: vi.fn(),
  fetchTutors: vi.fn(),
  fetchCourseChoices: vi.fn(),
  fetchLessons: vi.fn(),
  changeLessonsTutor: vi.fn(),
}))

vi.mock('next/navigation', () => ({
  usePathname: () => '/dashboard/courses/c-1',
  useRouter: () => ({ replace: mocks.replace, push: vi.fn() }),
  useSearchParams: () => new URLSearchParams(mocks.search),
}))
vi.mock('@/lib/dashboard-session', () => ({ useDashboardSession: () => mocks.session }))
vi.mock('@/lib/account-preference', () => ({ useActiveAccountId: () => 'account-1' }))
vi.mock('@/lib/toast', () => ({ toast: { success: mocks.success, info: mocks.info } }))
vi.mock('@/lib/offline/use-online', () => ({ useOnline: () => true }))
vi.mock('@/lib/onboarding-api', () => ({ onboardingQueryKeys: { setup: ['s'] }, useOnboardingState: () => ({ data: { answers: { subjects: ['Physics'] } } }) }))
vi.mock('@/lib/courses-api', async (importOriginal) => ({ ...(await importOriginal<typeof import('@/lib/courses-api')>()), ...mocks.api }))
vi.mock('@/lib/students-api', async (importOriginal) => ({ ...(await importOriginal<typeof import('@/lib/students-api')>()), fetchAllStudents: mocks.fetchAllStudents }))
vi.mock('@/lib/team-api', async (importOriginal) => ({ ...(await importOriginal<typeof import('@/lib/team-api')>()), fetchTutors: mocks.fetchTutors, fetchCourseChoices: mocks.fetchCourseChoices }))

vi.mock('@/lib/lessons-api', async (importOriginal) => ({ ...(await importOriginal<typeof import('@/lib/lessons-api')>()), fetchLessons: mocks.fetchLessons, changeLessonsTutor: mocks.changeLessonsTutor }))

import { CoursePageClient } from './course-page-client'

const person = (id: string, first: string, last: string, state: 'enrolled' | 'invite_not_accepted' = 'enrolled') => ({ id, first_name: first, last_name: last, has_email: true, state })
const detail = (over: Partial<CourseDetail> = {}): CourseDetail => ({
  id: 'c-1', name: 'Algebra 1', subject: 'Mathematics', level: null, colour: 'cyan', description: 'Weekly sessions.', is_trial: false, is_sample: false,
  status: 'active', archived_at: null, created_at: '2026-11-01T00:00:00Z',
  students: [person('s-1', 'Alex', 'Thompson'), person('s-2', 'Casey', 'Davis', 'invite_not_accepted')],
  tutors: [{ id: 't-1', first_name: 'Priya', last_name: 'Shah' }, { id: 't-2', first_name: 'Sam', last_name: 'Lee' }],
  counts: { students: 2, tutors: 2 }, plan_outline: null, future_lessons: 0, has_taught_lessons: false,
  permissions: { can_edit: true, can_manage_students: true, can_manage_tutors: true, can_archive: true, can_restore: false, can_delete: true }, ...over,
})
const adminSession = (organisationType = 'centre') => ({ isPending: false, isSuccess: true, data: { capabilities: { isAdmin: true, isTutor: false, organisationType }, view: { active: 'admin' }, account: { name: 'Science Academy' } } })

beforeEach(() => {
  vi.clearAllMocks()
  mocks.search = ''
  mocks.session = adminSession()
  mocks.api.fetchCourse.mockResolvedValue(detail())
  mocks.fetchAllStudents.mockResolvedValue([
    { id: 's-1', first_name: 'Alex', last_name: 'Thompson', email: 'a@example.com' },
    { id: 's-3', first_name: 'Dana', last_name: 'Lee', email: 'd@example.com' },
  ])
  mocks.fetchTutors.mockResolvedValue({ rows: [
    { id: 't-1', kind: 'person', status: 'active', first_name: 'Priya', last_name: 'Shah', email: 'p@example.com' },
    { id: 't-3', kind: 'person', status: 'active', first_name: 'Nia', last_name: 'Okoro', email: 'n@example.com' },
    { id: 'i-1', kind: 'invitation', status: 'invited', first_name: 'Not', last_name: 'Joined', email: 'x@example.com' },
  ] })
  mocks.fetchCourseChoices.mockResolvedValue([])
})
afterEach(cleanup)

function renderClient() {
  render(<QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}><CoursePageClient courseId="c-1" /></QueryClientProvider>)
}
const openAction = async (name: string) => {
  fireEvent.click((await screen.findAllByRole('button', { name: 'Actions' }))[0])
  fireEvent.click(screen.getByRole('menuitem', { name: new RegExp(name) }))
}

describe('Course page client', () => {
  it('loads the course and shows it', async () => {
    renderClient()
    expect(await screen.findByRole('heading', { level: 1, name: 'Algebra 1' })).toBeInTheDocument()
    expect(mocks.api.fetchCourse).toHaveBeenCalledWith('c-1')
  })

  it('shows skeleton cards while it loads (01 SH-09)', () => {
    mocks.api.fetchCourse.mockReturnValue(new Promise(() => undefined))
    renderClient()
    expect(screen.getByRole('status', { name: 'Loading course' })).toHaveAttribute('aria-busy', 'true')
  })

  it('says not found for a 404, and shows the error for any other refusal', async () => {
    mocks.api.fetchCourse.mockRejectedValue(new ApiRequestError(404, 'Course not found', { code: 'NOT_FOUND' }))
    renderClient()
    expect(await screen.findByRole('heading', { name: "We couldn't find this course." })).toBeInTheDocument()
    cleanup()
    mocks.api.fetchCourse.mockRejectedValue(new ApiRequestError(403, 'x'))
    renderClient()
    expect(await screen.findByText("We couldn't load this course.")).toBeInTheDocument()
  })

  it('opens the tab from the URL and writes it back when it changes', async () => {
    mocks.search = 'tab=plan'
    renderClient()
    expect(await screen.findByRole('tab', { name: 'Course plan', selected: true })).toBeInTheDocument()
    fireEvent.click(screen.getByRole('tab', { name: 'Summary' }))
    expect(mocks.replace).toHaveBeenCalledWith('/dashboard/courses/c-1', { scroll: false })
    fireEvent.click(screen.getByRole('tab', { name: 'Course plan' }))
    expect(mocks.replace).toHaveBeenCalledWith('/dashboard/courses/c-1?tab=plan', { scroll: false })
  })

  describe('Archive course', () => {
    it('asks first, archives, and says so', async () => {
      mocks.api.archiveCourse.mockResolvedValue(detail({ status: 'archived' }))
      renderClient()
      await openAction('Archive course')
      fireEvent.click(within(screen.getByRole('alertdialog', { name: 'Archive this course?' })).getByRole('button', { name: 'Archive course' }))
      await waitFor(() => expect(mocks.api.archiveCourse).toHaveBeenCalledWith('c-1', { cancelLessons: false }))
      await waitFor(() => expect(mocks.success).toHaveBeenCalledWith('Course archived.'))
      expect(await screen.findByText('This course is archived. An admin can restore it.')).toBeInTheDocument()
    })

    it('turns the question into Cancel them and archive when lessons are still scheduled, and does it on the second yes', async () => {
      mocks.api.archiveCourse.mockRejectedValueOnce(new ApiRequestError(409, 'x', { code: 'FUTURE_LESSONS', details: { count: 3 } }))
      mocks.api.archiveCourse.mockResolvedValueOnce(detail({ status: 'archived' }))
      renderClient()
      await openAction('Archive course')
      fireEvent.click(within(screen.getByRole('alertdialog')).getByRole('button', { name: 'Archive course' }))
      const question = await screen.findByRole('alertdialog', { name: 'Cancel lessons and archive?' })
      expect(question).toHaveTextContent('Algebra 1 still has 3 lessons to come. They are cancelled, then the course is archived. Students get a cancellation notice.')
      expect(mocks.success).not.toHaveBeenCalled()
      fireEvent.click(within(question).getByRole('button', { name: 'Cancel them and archive' }))
      await waitFor(() => expect(mocks.api.archiveCourse).toHaveBeenLastCalledWith('c-1', { cancelLessons: true }))
      await waitFor(() => expect(mocks.success).toHaveBeenCalledWith('Lessons cancelled and course archived.'))
      expect(screen.queryByRole('alertdialog')).not.toBeInTheDocument()
    })

    it('goes back to the plain question after Keep, so the next archive does not cancel anything', async () => {
      mocks.api.archiveCourse.mockRejectedValueOnce(new ApiRequestError(409, 'x', { code: 'FUTURE_LESSONS', details: { count: 1 } }))
      renderClient()
      await openAction('Archive course')
      fireEvent.click(within(screen.getByRole('alertdialog')).getByRole('button', { name: 'Archive course' }))
      fireEvent.click(within(await screen.findByRole('alertdialog', { name: 'Cancel lessons and archive?' })).getByRole('button', { name: 'Cancel' }))
      expect(screen.queryByRole('alertdialog')).not.toBeInTheDocument()
      mocks.api.archiveCourse.mockResolvedValueOnce(detail({ status: 'archived' }))
      await openAction('Archive course')
      expect(screen.getByRole('alertdialog', { name: 'Archive this course?' })).toBeInTheDocument()
    })

    it('Cancel closes the question without archiving', async () => {
      renderClient()
      await openAction('Archive course')
      fireEvent.click(within(screen.getByRole('alertdialog')).getByRole('button', { name: 'Cancel' }))
      expect(screen.queryByRole('alertdialog')).not.toBeInTheDocument()
      expect(mocks.api.archiveCourse).not.toHaveBeenCalled()
    })
  })

  describe('Restore course', () => {
    it('restores an archived course at once and says so', async () => {
      mocks.api.fetchCourse.mockResolvedValue(detail({ status: 'archived', permissions: { ...detail().permissions, can_edit: false, can_archive: false, can_restore: true } }))
      mocks.api.restoreCourse.mockResolvedValue(detail())
      renderClient()
      await openAction('Restore course')
      await waitFor(() => expect(mocks.api.restoreCourse).toHaveBeenCalledWith('c-1'))
      await waitFor(() => expect(mocks.success).toHaveBeenCalledWith('Course restored.'))
    })

    it('says so when restoring fails', async () => {
      mocks.api.fetchCourse.mockResolvedValue(detail({ status: 'archived', permissions: { ...detail().permissions, can_restore: true } }))
      mocks.api.restoreCourse.mockRejectedValue(new Error("We couldn't restore this course. Try again."))
      renderClient()
      await openAction('Restore course')
      await waitFor(() => expect(mocks.info).toHaveBeenCalledWith("We couldn't restore this course. Try again."))
    })
  })

  describe('Delete course', () => {
    it('deletes after the confirmation and goes back to the list', async () => {
      mocks.api.deleteCourse.mockResolvedValue(undefined)
      renderClient()
      await openAction('Delete course')
      fireEvent.click(within(screen.getByRole('alertdialog', { name: 'Delete course?' })).getByRole('button', { name: 'Delete course' }))
      await waitFor(() => expect(mocks.api.deleteCourse).toHaveBeenCalledWith('c-1'))
      expect(mocks.success).toHaveBeenCalledWith('Course deleted.')
      expect(mocks.replace).toHaveBeenCalledWith('/dashboard/courses')
    })

    it('shows the reason and reloads when a lesson was taught meanwhile', async () => {
      mocks.api.deleteCourse.mockRejectedValue(new ApiRequestError(409, 'Archive it instead. Lessons on this course have been taught.', { code: 'COURSE_HAS_TAUGHT_LESSONS' }))
      renderClient()
      await openAction('Delete course')
      fireEvent.click(within(screen.getByRole('alertdialog')).getByRole('button', { name: 'Delete course' }))
      expect(await screen.findByText('Archive it instead. Lessons on this course have been taught.')).toBeInTheDocument()
      await waitFor(() => expect(mocks.api.fetchCourse).toHaveBeenCalledTimes(2))
      expect(mocks.replace).not.toHaveBeenCalled()
    })
  })

  describe('Students card', () => {
    it('removes a student after the confirmation', async () => {
      mocks.api.removeCourseStudent.mockResolvedValue(detail({ students: [person('s-2', 'Casey', 'Davis', 'invite_not_accepted')], counts: { students: 1, tutors: 2 } }))
      renderClient()
      fireEvent.click(await screen.findByRole('button', { name: 'Remove Alex Thompson from this course' }))
      fireEvent.click(within(screen.getByRole('alertdialog', { name: 'Remove Alex from Algebra 1?' })).getByRole('button', { name: 'Remove from course' }))
      await waitFor(() => expect(mocks.api.removeCourseStudent).toHaveBeenCalledWith('c-1', 's-1'))
      await waitFor(() => expect(mocks.success).toHaveBeenCalledWith('Alex removed from Algebra 1.'))
      expect(screen.queryByRole('link', { name: 'Alex Thompson' })).not.toBeInTheDocument()
    })

    it('adds students from the picker, listing only people who are not on the course', async () => {
      mocks.api.addCourseStudents.mockResolvedValue(detail())
      renderClient()
      fireEvent.click(await screen.findByRole('button', { name: 'Add students' }))
      const dialog = await screen.findByRole('dialog', { name: 'Add students' })
      await findPickers()
      expect(await within(dialog).findByRole('checkbox', { name: /Dana Lee/ })).toBeInTheDocument()
      expect(within(dialog).queryByRole('checkbox', { name: /Alex Thompson/ })).not.toBeInTheDocument()
      fireEvent.click(within(dialog).getByRole('checkbox', { name: /Dana Lee/ }))
      fireEvent.click(within(dialog).getByRole('button', { name: 'Add students' }))
      await waitFor(() => expect(mocks.api.addCourseStudents).toHaveBeenCalledWith('c-1', ['s-3']))
      expect(mocks.success).toHaveBeenCalledWith('Student added.')
    })
  })

  describe('Tutor card', () => {
    it('adds tutors from the picker, listing only agency tutors who joined and are not on the course', async () => {
      mocks.api.addCourseTutors.mockResolvedValue(detail())
      renderClient()
      fireEvent.click(await screen.findByRole('button', { name: 'Add tutors' }))
      const dialog = await screen.findByRole('dialog', { name: 'Add tutors' })
      await findPickers()
      expect(await within(dialog).findByRole('checkbox', { name: 'Nia Okoro' })).toBeInTheDocument()
      expect(within(dialog).queryByRole('checkbox', { name: 'Priya Shah' })).not.toBeInTheDocument()
      expect(within(dialog).queryByRole('checkbox', { name: /Not Joined/ })).not.toBeInTheDocument()
      fireEvent.click(within(dialog).getByRole('checkbox', { name: 'Nia Okoro' }))
      fireEvent.click(within(dialog).getByRole('button', { name: 'Add tutors' }))
      await waitFor(() => expect(mocks.api.addCourseTutors).toHaveBeenCalledWith('c-1', ['t-3']))
      expect(mocks.success).toHaveBeenCalledWith('Tutor added.')
    })

    it('opens the Add tutor dialog over the picker from + Add a tutor', async () => {
      renderClient()
      fireEvent.click(await screen.findByRole('button', { name: 'Add tutors' }))
      fireEvent.click(await screen.findByRole('button', { name: 'Add a tutor' }))
      expect(await screen.findByRole('dialog', { name: 'Add tutor' })).toBeInTheDocument()
    })

    it('removes a tutor after the confirmation', async () => {
      mocks.api.removeCourseTutor.mockResolvedValue(detail({ tutors: [{ id: 't-1', first_name: 'Priya', last_name: 'Shah' }] }))
      renderClient()
      fireEvent.click(await screen.findByRole('button', { name: 'Remove Sam Lee from this course' }))
      fireEvent.click(within(screen.getByRole('alertdialog')).getByRole('button', { name: 'Remove from course' }))
      await waitFor(() => expect(mocks.api.removeCourseTutor).toHaveBeenCalledWith('c-1', 't-2'))
    })

    it('hands a tutor\'s lessons to another tutor, then removes them (I6)', async () => {
      mocks.api.removeCourseTutor.mockRejectedValueOnce(new ApiRequestError(409, 'This tutor has lessons still to teach on this course. Move or cancel them first.', { code: 'TUTOR_HAS_LESSONS' }))
      mocks.api.removeCourseTutor.mockResolvedValueOnce(detail({ tutors: [{ id: 't-1', first_name: 'Priya', last_name: 'Shah' }] }))
      mocks.fetchLessons.mockResolvedValue({ rows: [{ id: 'l-1' }, { id: 'l-2' }], pageCount: 1 })
      mocks.changeLessonsTutor.mockResolvedValue({ lesson_ids: ['l-1', 'l-2'] })
      renderClient()
      fireEvent.click(await screen.findByRole('button', { name: 'Remove Sam Lee from this course' }))
      fireEvent.click(within(screen.getByRole('alertdialog')).getByRole('button', { name: 'Remove from course' }))
      const dialog = await screen.findByRole('dialog', { name: "Move Sam's lessons first" })
      expect(await within(dialog).findByText(/2 lessons go to the tutor you choose/)).toBeInTheDocument()
      expect(mocks.fetchLessons).toHaveBeenCalledWith({ tab: 'upcoming', course_id: 'c-1', tutor_id: 't-2', page: 1 })
      fireEvent.change(within(dialog).getByLabelText('New tutor'), { target: { value: 't-1' } })
      fireEvent.click(within(dialog).getByRole('button', { name: 'Move lessons and remove' }))
      await waitFor(() => expect(mocks.changeLessonsTutor).toHaveBeenCalledWith(['l-1', 'l-2'], 't-1'))
      await waitFor(() => expect(mocks.api.removeCourseTutor).toHaveBeenCalledTimes(2))
      await waitFor(() => expect(mocks.success).toHaveBeenCalledWith('Sam removed from Algebra 1.'))
      expect(screen.queryByRole('dialog', { name: "Move Sam's lessons first" })).not.toBeInTheDocument()
    })

    it('has no tutor controls for an independent tutor', async () => {
      mocks.session = adminSession('independent')
      renderClient()
      await screen.findByRole('heading', { level: 1, name: 'Algebra 1' })
      expect(screen.queryByRole('button', { name: 'Add tutors' })).not.toBeInTheDocument()
      expect(screen.getByRole('button', { name: 'Add students' })).toBeInTheDocument()
    })
  })

  describe('Edit course and the sample', () => {
    it('opens Edit course from the About pencil, with the account subjects', async () => {
      renderClient()
      fireEvent.click(await screen.findByRole('button', { name: 'Edit about' }))
      const dialog = await screen.findByRole('dialog', { name: 'Edit course' })
      expect(within(within(dialog).getByLabelText('Subject')).getAllByRole('option').map((option) => option.textContent)).toContain('Physics')
    })

    it('deletes the sample data after the confirmation and returns to the list', async () => {
      mocks.api.fetchCourse.mockResolvedValue(detail({ is_sample: true, permissions: { ...detail().permissions, can_edit: false, can_manage_students: false, can_manage_tutors: false, can_archive: false } }))
      mocks.api.deleteSampleCourse.mockResolvedValue(undefined)
      renderClient()
      await openAction('Delete sample data')
      fireEvent.click(within(screen.getByRole('alertdialog', { name: 'Delete sample data?' })).getByRole('button', { name: 'Delete sample data' }))
      await waitFor(() => expect(mocks.api.deleteSampleCourse).toHaveBeenCalled())
      expect(mocks.replace).toHaveBeenCalledWith('/dashboard/courses')
      expect(mocks.api.deleteCourse).not.toHaveBeenCalled()
    })
  })
})
