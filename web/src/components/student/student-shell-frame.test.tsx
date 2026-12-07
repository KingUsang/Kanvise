import { render, screen, within } from '@testing-library/react'
import { describe, expect, it } from 'vitest'
import { StudentShellFrame, STUDENT_TABS, isStudentTabActive } from './student-shell-frame'

function frame(pathname: string, unread = 0) {
  return render(<StudentShellFrame accountName="Chen Maths" personName="Casey Davis" unread={unread} pathname={pathname}><p>Content</p></StudentShellFrame>)
}

describe('StudentShellFrame (SA-03)', () => {
  it('has tabs for the shipped student pages: Home, Lessons, Homework, Courses and Me', () => {
    frame('/dashboard/student')
    expect(STUDENT_TABS.map((tab) => tab.label)).toEqual(['Home', 'Lessons', 'Homework', 'Courses', 'Me'])
    const bottom = screen.getByRole('navigation', { name: 'Student bottom bar' })
    expect(within(bottom).getAllByRole('link').map((link) => link.textContent)).toEqual(['Home', 'Lessons', 'Homework', 'Courses', 'Me'])
    for (const hidden of ['Calendar', 'Quizzes']) {
      expect(screen.queryByText(hidden)).not.toBeInTheDocument()
    }
  })

  it('shows the Kanvise logo and name at the top left on phones, not a page name', () => {
    frame('/dashboard/student/lessons')
    const brand = screen.getAllByRole('link').find((link) => link.textContent === 'Kanvise' && link.closest('header'))
    expect(brand).toHaveAttribute('href', '/dashboard/student')
    expect(brand?.closest('header')).toHaveClass('md:hidden')
    expect(brand?.querySelector('img')).not.toBeNull()
    expect(within(screen.getByRole('banner')).queryByText('Lessons')).toBeNull()
  })

  it('shows the account switcher in the top bar when one is given, and not otherwise', () => {
    const { unmount } = frame('/dashboard/student')
    expect(screen.queryByRole('button', { name: 'Choose tutoring account' })).not.toBeInTheDocument()
    unmount()
    render(<StudentShellFrame accountName="Chen Maths" personName="Casey Davis" unread={0} pathname="/dashboard/student" accountSwitcher={<button type="button">Choose tutoring account</button>}><p>Content</p></StudentShellFrame>)
    expect(screen.getAllByRole('button', { name: 'Choose tutoring account' }).length).toBeGreaterThan(0)
  })

  it('links to Home, Lessons, Homework, Courses, Me and notifications', () => {
    frame('/dashboard/student')
    const hrefs = screen.getAllByRole('link').map((link) => link.getAttribute('href'))
    expect(new Set(hrefs)).toEqual(new Set(['#main-content', '/dashboard/student', '/dashboard/student/lessons', '/dashboard/student/homework', '/dashboard/student/courses', '/dashboard/student/me', '/dashboard/student/notifications']))
  })

  it('shows the tutor name, the bell with its count and the avatar that opens Me', () => {
    frame('/dashboard/student', 3)
    expect(screen.getByText('Chen Maths')).toBeInTheDocument()
    const bell = screen.getByRole('link', { name: 'Notifications, 3 new' })
    expect(bell).toHaveAttribute('href', '/dashboard/student/notifications')
    expect(screen.getByRole('link', { name: 'Open Me' })).toHaveAttribute('href', '/dashboard/student/me')
  })

  it('shows one sidebar on desktop and no second header there', () => {
    frame('/dashboard/student')
    expect(screen.getByRole('banner')).toHaveClass('md:hidden')
    expect(screen.getByRole('link', { name: /Casey Davis/ })).toHaveAttribute('href', '/dashboard/student/me')
  })

  it('names the bell plainly when nothing is new, and caps the count', () => {
    const { unmount } = frame('/dashboard/student', 0)
    expect(screen.getAllByRole('link', { name: 'Notifications' }).length).toBeGreaterThan(0)
    unmount()
    frame('/dashboard/student', 25)
    expect(screen.getAllByText('9+').length).toBeGreaterThan(0)
  })

  it('marks the current tab and has one main landmark', () => {
    frame('/dashboard/student/me')
    const bottom = screen.getByRole('navigation', { name: 'Student bottom bar' })
    expect(within(bottom).getByRole('link', { name: 'Me' })).toHaveAttribute('aria-current', 'page')
    expect(within(bottom).getByRole('link', { name: 'Home' })).not.toHaveAttribute('aria-current')
    expect(screen.getAllByRole('main')).toHaveLength(1)
  })

  it('keeps Courses active on a course page', () => {
    frame('/dashboard/student/courses/abc')
    const bottom = screen.getByRole('navigation', { name: 'Student bottom bar' })
    expect(within(bottom).getByRole('link', { name: 'Courses' })).toHaveAttribute('aria-current', 'page')
    expect(within(bottom).getByRole('link', { name: 'Home' })).not.toHaveAttribute('aria-current')
  })

  it('keeps Home active only on Home itself', () => {
    expect(isStudentTabActive('/dashboard/student', '/dashboard/student')).toBe(true)
    expect(isStudentTabActive('/dashboard/student', '/dashboard/student/me')).toBe(false)
    expect(isStudentTabActive('/dashboard/student/me', '/dashboard/student/me')).toBe(true)
  })
})
