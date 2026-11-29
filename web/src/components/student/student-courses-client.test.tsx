import { act, render, screen, waitFor } from '@testing-library/react'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { ApiRequestError } from '@/lib/api-request'
import { STUDENT_COURSE_PAGE, STUDENT_COURSES } from './student-courses-fixtures'

const api = vi.hoisted(() => ({ list: vi.fn(), detail: vi.fn(), open: vi.fn() }))
const nav = vi.hoisted(() => ({ replace: vi.fn(), search: '' }))

vi.mock('next/navigation', () => ({
  useRouter: () => ({ replace: nav.replace }),
  usePathname: () => '/dashboard/student/courses/c1',
  useSearchParams: () => new URLSearchParams(nav.search),
}))
vi.mock('@/lib/student-courses', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/lib/student-courses')>()),
  fetchStudentCourses: api.list,
  fetchStudentCourse: api.detail,
  openStudentFile: api.open,
}))

import { writeTutorFilter } from '@/lib/student-app-api'
import { StudentCourseClient, StudentCoursesClient } from './student-courses-client'

function wrap(node: React.ReactNode) {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } })
  return render(<QueryClientProvider client={client}>{node}</QueryClientProvider>)
}

describe('student courses client', () => {
  beforeEach(() => {
    window.localStorage.clear()
    api.list.mockReset().mockResolvedValue(STUDENT_COURSES)
    api.detail.mockReset().mockResolvedValue(STUDENT_COURSE_PAGE)
    nav.search = ''
    nav.replace.mockReset()
  })

  it('shows a skeleton first, then the courses', async () => {
    wrap(<StudentCoursesClient />)
    expect(screen.getByRole('status', { name: 'Loading courses' })).toBeInTheDocument()
    expect(await screen.findByRole('link', { name: /Algebra 1 Small Group/ })).toBeInTheDocument()
  })

  it('applies the tutor chosen in Me, and All tutors clears it', async () => {
    window.localStorage.setItem('kanvise-student-tutor-filter', 's2')
    wrap(<StudentCoursesClient />)
    expect(await screen.findByRole('link', { name: /Physics: Forces/ })).toBeInTheDocument()
    expect(screen.queryByRole('link', { name: /Algebra 1/ })).not.toBeInTheDocument()
    act(() => writeTutorFilter(null))
    expect(await screen.findByRole('link', { name: /Algebra 1/ })).toBeInTheDocument()
    act(() => writeTutorFilter('s1'))
    await waitFor(() => expect(screen.queryByRole('link', { name: /Physics/ })).not.toBeInTheDocument())
  })

  it('shows an error when the list fails', async () => {
    api.list.mockRejectedValue(new Error('x'))
    wrap(<StudentCoursesClient />)
    expect(await screen.findByText("We couldn't load your courses.")).toBeInTheDocument()
  })

  it('loads a course, opens a file and keeps the tab in the URL', async () => {
    nav.search = 'tab=resources'
    wrap(<StudentCourseClient courseId="c1" />)
    const open = await screen.findByRole('button', { name: 'Open Algebra revision notes' })
    open.click()
    expect(api.open).toHaveBeenCalledWith('c1', expect.objectContaining({ id: 'f1' }), false)
    screen.getByRole('tab', { name: 'Plan' }).click()
    expect(nav.replace).toHaveBeenCalledWith('/dashboard/student/courses/c1', { scroll: false })
  })

  it('shows not found for a course that is not theirs, without retrying', async () => {
    api.detail.mockRejectedValue(new ApiRequestError(404, 'Course not found'))
    wrap(<StudentCourseClient courseId="c9" />)
    expect(await screen.findByText("We couldn't find that course.")).toBeInTheDocument()
    expect(api.detail).toHaveBeenCalledTimes(1)
  })
})
