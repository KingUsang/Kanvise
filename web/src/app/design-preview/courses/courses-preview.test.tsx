import { cleanup, render, screen } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'

vi.mock('next/navigation', () => ({ usePathname: () => '/design-preview/courses', useRouter: () => ({ push: vi.fn(), replace: vi.fn() }), useSearchParams: () => new URLSearchParams() }))

import { openPickers } from '@/test/open-pickers'
import { CoursesPreview } from './courses-preview'

afterEach(cleanup)

/** Every state ID the Courses spec defines for this step has a URL that renders (04). */
// A RegExp is looked up as text; a name is looked up as a labelled status region (skeletons have no text).
const states: Array<[string, RegExp | { status: string }]> = [
  // CRS-01 and CRS-02
  ['crs-01', /Physics Foundations/],
  ['crs-01-loading', { status: 'Loading courses' }],
  ['crs-01-error', /We couldn't load your courses\./],
  ['crs-01-no-results', /No courses match\./],
  ['crs-01-stale', /We couldn't refresh your courses\./],
  ['crs-01-sample', /A sample course shows how Kanvise works\./],
  ['crs-01-archived', /Chemistry Revision/],
  ['crs-01-sorted', /Biology Basics/],
  ['crs-02', /No courses yet/],
  ['crs-02-sample', /A sample course shows how Kanvise works\./],
  // New course wizard
  ['cw-1', /Name, subject, description and colour\./],
  ['cw-1-errors', /Add a course name\./],
  ['cw-1-trial', /A short course for a first lesson\./],
  ['cw-2', /Add students and tutors to the course\./],
  ['cw-2-errors', /Choose at least one tutor\./],
  ['cw-2-search', /9 more|Lena Voss/],
  ['cw-2-add-student', /Recording consent already given/],
  ['cw-2-loading', { status: 'Loading students' }],
  ['cw-2-error', /We couldn't load your students\./],
  ['cw-2-one-to-one', /Add another student/],
  ['cw-2-group', /This will be a group course\./],
  ['cw-3', /Check the details before creating\./],
  ['cw-3-trial', /Trial: Casey Davis/],
  ['cw-3-failed', /We couldn't create the course\. Nothing was saved\. Try again\./],
  ['cw-3-offline', /You're offline\. You can create this course when you're back online\./],
  ['cw-discard', /Discard this course\?/],
  // Course page
  ['crs-03', /Invite not accepted/],
  ['crs-03-trial', /Trial: Casey Davis/],
  ['crs-03-archived', /This course is archived\./],
  ['crs-03-sample', /This is a sample course with made-up students\./],
  ['crs-03-bare', /Add a short description so students know what this course is for\./],
  ['crs-03-loading', { status: 'Loading course' }],
  ['crs-03-error', /We couldn't load this course\./],
  ['crs-03-not-found', /We couldn't find this course\./],
  ['crs-03-plan', /Build the course plan/],
  ['crs-03-actions', /Archive course/],
  ['crs-03-actions-blocked', /Archive it instead\. Lessons on this course have been taught\./],
  // Course plan
  ['crs-04', /Linear equations/],
  ['crs-04-student', /Needs work/],
  ['crs-04-one-to-one', /Casey Davis/],
  ['crs-04-empty', /Add a module, then its topics\./],
  ['crs-04-read-only', /Linear equations/],
  ['crs-04-draft', /This plan is a draft, and students can't see it yet/],
  ['crs-04-archived', /This plan is archived\./],
  ['crs-04-loading', { status: 'Loading course plan' }],
  ['crs-04-error', /We couldn't load this course plan\./],
  ['crs-04-removal', /Remove Two-step equations\?/],
  ['crs-04-review', /3 changes to review/],
  ['crs-04-summary', /Open course plan ›/],
  ['crs-06', /Build the course plan/],
  ['crs-06-tab', /Build the course plan/],
  ['crs-06-copy', /Copy a course plan/],
  ['crs-06-copy-empty', /None of your courses has a plan yet\./],
  ['crs-06-copy-loading', { status: 'Loading plans' }],
  ['crs-06-copy-error', /We couldn't load your plans\./],
  ['crs-08', /Review changes to the course plan/],
  ['crs-08-loading', { status: 'Loading changes' }],
  ['crs-08-error', /We couldn't load the changes to review\./],
  ['crs-08-empty', /There is nothing to review\./],
  // Dialogs
  ['crs-edit', /Name, subject, description and colour\./],
  ['crs-edit-trial', /This is a trial/],
  ['crs-archive', /Archive this course\?/],
  ['crs-archive-blocked', /3 lessons are still scheduled\./],
  ['crs-delete', /Delete course\?/],
  ['crs-delete-sample', /Delete sample data\?/],
  ['crs-remove-student', /Remove Alex from Algebra 1 Small Group\?/],
  ['crs-remove-tutor', /Remove Sam from Algebra 1 Small Group\?/],
  ['crs-add-tutors', /Pick tutors from your agency to add to the course\./],
  ['crs-add-tutors-empty', /Every tutor in your agency is already on this course\./],
  ['crs-add-students', /Choose students to add to this course\./],
  ['crs-add-students-empty', /Every student you have is already on this course\./],
  // Dashboard (03)
  ['db-02-sample', /Explore a sample course\./],
]

describe('Courses design preview', () => {
  it.each(states)('renders %s', async (state, text) => {
    render(<CoursesPreview role="admin" state={state} />)
    // The long list is inside the Students drop-down.
    if (state === 'cw-2-search') openPickers()
    if (text instanceof RegExp) expect(screen.getAllByText(text).length).toBeGreaterThan(0)
    else expect(await screen.findByRole('status', { name: text.status })).toHaveAttribute('aria-busy', 'true')
  })

  it('shows the agency tutor variant of the list and the empty state, with no New course', () => {
    render(<CoursesPreview role="tutor" state="crs-01" />)
    expect(screen.queryByRole('button', { name: /New course/ })).not.toBeInTheDocument()
    cleanup()
    render(<CoursesPreview role="tutor" state="crs-02" />)
    expect(screen.getByText("Your admin adds you to courses. They'll show up here.")).toBeInTheDocument()
  })

  it('shows an independent tutor no Tutor column, no Tutors section and no tutor controls on the course page', () => {
    render(<CoursesPreview role="independent" state="crs-01" />)
    expect(screen.queryByRole('columnheader', { name: 'Tutor' })).not.toBeInTheDocument()
    cleanup()
    render(<CoursesPreview role="independent" state="cw-2" />)
    expect(screen.queryByRole('heading', { name: 'Tutors' })).not.toBeInTheDocument()
    cleanup()
    render(<CoursesPreview role="independent" state="crs-03" />)
    expect(screen.queryByRole('button', { name: 'Add tutors' })).not.toBeInTheDocument()
  })

  it('shows an agency tutor a course page without add or remove controls', () => {
    render(<CoursesPreview role="tutor" state="crs-03" />)
    expect(screen.queryByRole('button', { name: 'Add students' })).not.toBeInTheDocument()
    expect(screen.queryByRole('link', { name: 'Dana Lee' })).not.toBeInTheDocument()
  })

  it('shows the offline reason on the Course plan tab', () => {
    render(<CoursesPreview role="admin" state="crs-04" connection="offline" />)
    expect(screen.getAllByText("You're offline. You can change the plan when you're back online.").length).toBeGreaterThan(0)
  })

  it('has no Kavi control while exposing the shipped Homework and Quizzes tabs', () => {
    for (const state of ['crs-04', 'crs-06', 'crs-08', 'crs-04-draft']) {
      render(<CoursesPreview role="admin" state={state} />)
      expect(document.body.textContent).not.toMatch(/Kavi|Draft with|Regenerate/)
      expect(screen.getByRole('tab', { name: 'Homework' })).toBeInTheDocument()
      expect(screen.getByRole('tab', { name: 'Quizzes' })).toBeInTheDocument()
      cleanup()
    }
  })

  it('falls back to the list for an unknown state', () => {
    render(<CoursesPreview role="admin" state="nonsense" />)
    expect(screen.getByRole('heading', { level: 1, name: 'Courses' })).toBeInTheDocument()
  })
})
