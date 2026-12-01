import { render, screen } from '@testing-library/react'
import { describe, expect, it } from 'vitest'
import { StudentHomeworkCard, STUDENT_HOMEWORK_TABS, parseStudentHomeworkTab } from './student-homework-list-client'

describe('StudentHomeworkList (SA-06)', () => {
  it('defines To do, Handed in and Marked tabs and parses tab query values', () => {
    expect(STUDENT_HOMEWORK_TABS.map((t) => t.id)).toEqual(['to_do', 'handed_in', 'marked'])
    expect(parseStudentHomeworkTab(null)).toBe('to_do')
    expect(parseStudentHomeworkTab('handed_in')).toBe('handed_in')
    expect(parseStudentHomeworkTab('marked')).toBe('marked')
    expect(parseStudentHomeworkTab('unknown')).toBe('to_do')
  })

  it('renders homework card with marked score badge and course name', () => {
    render(
      <ul>
        <StudentHomeworkCard
          item={{
            id: 'hw-1',
            course_id: 'course-1',
            course_name: 'Physics',
            course_colour: null,
            title: 'Kinematics worksheet',
            deadline_at: new Date(Date.now() + 86_400_000 * 2).toISOString(),
            status: 'open',
            submission_status: 'marked',
            is_late: false,
            score: 8,
            max_mark: 10,
            marking_mode: 'mark',
            submitted_at: '2026-11-30T10:00:00Z',
            reviewed_at: '2026-11-30T12:00:00Z',
            redo_asked_at: null,
          }}
        />
      </ul>,
    )
    expect(screen.getByText('Kinematics worksheet')).toBeInTheDocument()
    expect(screen.getByText(/Physics/)).toBeInTheDocument()
    expect(screen.getByText('Marked · 8/10')).toBeInTheDocument()
    expect(screen.getByRole('link')).toHaveAttribute('href', '/dashboard/student/homework/hw-1')
  })
})
