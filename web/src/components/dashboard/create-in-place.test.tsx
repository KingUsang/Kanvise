import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { afterEach, describe, expect, it, vi } from 'vitest'
import Link from 'next/link'
import { CreateInPlace, creatingFrom } from './create-in-place'

vi.mock('next/navigation', () => ({ useRouter: () => ({ push: vi.fn() }) }))
vi.mock('@/lib/dashboard-session', () => ({ useDashboardSession: () => ({ data: undefined }) }))
vi.mock('./lessons/new-lesson-wizard-container', () => ({ NewLessonWizardContainer: ({ lockedCourseId }: { lockedCourseId?: string }) => <div>Lesson wizard {lockedCourseId}</div> }))

const at = (href: string) => creatingFrom(new URL(href, 'https://app.example.com'))

describe('CreateInPlace', () => {
  afterEach(cleanup)

  it('knows which addresses mean a new one', () => {
    expect(at('/dashboard/lessons?new=1&course=c-1')).toEqual({ kind: 'lesson', courseId: 'c-1' })
    expect(at('/dashboard/lessons?view=links&new=1&who=student')).toEqual({ kind: 'lesson', who: 'student' })
    expect(at('/dashboard/courses?new=1')).toEqual({ kind: 'course' })
    expect(at('/dashboard/students?add=import')).toEqual({ kind: 'student', tab: 'import' })
    expect(at('/dashboard/tutors?add=tutor')).toEqual({ kind: 'tutor' })
    expect(at('/dashboard/lessons')).toBeNull()
  })

  it('opens the form over the page instead of following the link', () => {
    render(
      <QueryClientProvider client={new QueryClient()}>
        <CreateInPlace enabled><Link href="/dashboard/lessons?new=1&course=c-1">Schedule lesson</Link></CreateInPlace>
      </QueryClientProvider>,
    )
    // false: the click was prevented, so nothing navigates.
    expect(fireEvent.click(screen.getByRole('link', { name: 'Schedule lesson' }))).toBe(false)
    expect(screen.getByText('Lesson wizard c-1')).toBeInTheDocument()
  })
})
