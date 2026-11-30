import { cleanup, render, screen } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'

vi.mock('next/navigation', () => ({ usePathname: () => '/design-preview/lessons', useRouter: () => ({ push: vi.fn(), replace: vi.fn() }), useSearchParams: () => new URLSearchParams() }))

import { LessonsPreview } from './lessons-preview'

afterEach(cleanup)

/** Every state ID the Lessons spec defines for this step has a URL that renders (05). */
// A RegExp is looked up as text; a name is looked up as a labelled status region (skeletons have no text).
const states: Array<[string, RegExp | { status: string }]> = [
  // LL-01
  ['ll-01', /Indices and surds/],
  ['ll-01-loading', { status: 'Loading lessons' }],
  ['ll-01-error', /We couldn't load your lessons\./],
  ['ll-01-no-results', /No lessons match these filters\./],
  ['ll-01-stale', /We couldn't refresh your lessons\./],
  ['ll-01-truncated', /most recent lessons/],
  ['ll-01-sorted', /Cell structure/],
  ['ll-01-tab-awaiting', /No summaries to write\./],
  ['ll-01-tab-not-held', /Every lesson went ahead\./],
  ['ll-01-empty', /No lessons yet/],
  ['ll-01-empty-no-course', /Lessons belong to a course, so create a course first\./],
  // New lesson wizard
  ['lw-1', /Pick a course and who's attending\./],
  ['lw-1-errors', /Choose a course\./],
  ['lw-1-locked', /Change/],
  ['lw-1-loading', { status: 'Loading your courses' }],
  ['lw-1-error', /We couldn't load your courses\./],
  ['lw-1-no-courses', /You need a course first\./],
  ['lw-2', /What's this lesson about, and when is it\?/],
  ['lw-2-errors', /The lesson must end after it starts\./],
  ['lw-2-plan', /Linked to the course plan\./],
  ['lw-2-no-plan', /Add a course plan to pick topics from it\./],
  ['lw-2-repeat', /At most 52 lessons in one series/],
  ['lw-2-clash', /You already have Algebra 1 Small Group/],
  ['lw-2-clash-checking', /Checking for clashes…/],
  ['lw-2-overnight', /2 hours · Ends the next day/],
  ['lw-3', /Check the details before scheduling\./],
  ['lw-3-series', /Schedule 10 lessons/],
  ['lw-3-overnight', /Ends the next day/],
  ['lw-3-zones', /Casey: 3:00 PM London time\./],
  ['lw-3-clocks', /London clocks change on 29 Mar\./],
  ['lw-duplicate', /What's this lesson about, and when is it\?/],
  ['lw-3-failed', /We couldn't schedule the lesson\. Nothing was saved\. Try again\./],
  ['lw-3-offline', /You're offline\. You can schedule this lesson when you're back online\./],
  ['lw-discard', /Discard this lesson\?/],
  // Lesson page
  ['lp-01', /This course has no plan yet|isn't linked to a topic/],
  ['lp-01-notes', /Only you, your admins and the course's tutors can see these/],
  ['lp-01-objectives', /Factorise a quadratic with a leading coefficient of 1/],
  ['lp-01-series', /Lesson 3 of 10/],
  ['lp-01-zones', /3:00 PM London time/],
  ['lp-02-starting', /Starting soon/],
  ['lp-02-live', /This lesson is on now\./],
  ['lp-02-not-held', /This lesson didn't take place\./],
  ['lp-02-awaiting', /This lesson has ended\. Write the summary so Alex and Casey know what to work on\./],
  ['lp-02-awaiting-nobody', /Alex and Casey didn't join this lesson\./],
  ['lp-02-awaiting-loading', { status: 'Loading the summary' }],
  ['lp-02-awaiting-error', /We couldn't load the summary\./],
  ['lp-02-missed', /Nobody joined this lesson\./],
  ['lp-02-missed-dialog', /Mark this lesson as missed\?/],
  ['lp-02-closed', /This lesson was closed without a summary: Trial lesson\./],
  ['lp-02-cancelled', /This lesson was cancelled on/],
  ['lp-02-cancelled-undo', /Undo cancel/],
  ['lp-02-complete', /12 of 32 on the plan/],
  ['lp-loading', { status: 'Loading lesson' }],
  ['lp-error', /We couldn't load this lesson\./],
  ['lp-not-found', /We couldn't find this lesson\./],
  ['lp-offline', /We couldn't load this lesson\.|You're offline/],
  // Session tab (LP-02, 17) and join links (LP-05), step 5
  ['lp-02-session', /Attendance/],
  ['lp-02-session-loading', { status: 'Loading the session' }],
  ['lp-02-session-error', /We couldn't load this session\./],
  ['lp-02-session-not-recorded', /Not recorded/],
  ['lp-05', /Get a new link|Copy/],
  ['lp-05-loading', { status: "Loading Alex's link" }],
  ['lp-05-error', /We couldn't load Alex's link\./],
  ['lp-05-offline', /Copy/],
  ['lp-05-other-device', /Alex's link was just opened on another device\./],
  // Dialogs
  ['lp-03', /Was Mon 2 Mar/],
  ['lp-03-overnight', /Was Mon 2 Mar, 11:00 PM to Tue 3 Mar, 1:00 AM\./],
  ['lp-03-series', /This and following lessons/],
  ['lp-03-clash', /You already have Algebra 1 Small Group/],
  ['lp-03-failed', /We couldn't move the lesson\. Nothing was changed\. Try again\./],
  ['lp-03-offline', /You're offline\. You can move this lesson when you're back online\./],
  ['lp-04', /Cancel this lesson\?/],
  ['lp-04-not-held', /This lesson didn't take place\. It will show as Cancelled in your lists/],
  ['lp-04-series', /This and following lessons/],
  ['lp-04-failed', /We couldn't cancel the lesson\. Nothing was changed\. Try again\./],
  ['lp-students', /Untick anyone who is away for this lesson\./],
  ['lp-tutor', /Choose another tutor of this course for this lesson\./],
  ['lp-handoff', /Sam's lessons first/],
  // Lesson summary (SM-01, SM-04, SM-05)
  ['sm-01', /What we covered/],
  ['sm-01-loading', { status: 'Loading the summary' }],
  ['sm-01-error', /We couldn't load the summary\./],
  ['sm-04-preview', /What your student will see/],
  ['sm-04-complete', /This summary is complete\./],
  ['sm-05', /You set up both equations without help\./],
]

describe('Lessons design preview', () => {
  for (const [state, expected] of states) {
    it(`renders ${state}`, async () => {
      render(<LessonsPreview role="admin" state={state} />)
      if (expected instanceof RegExp) expect((await screen.findAllByText(expected)).length).toBeGreaterThan(0)
      else expect(screen.getAllByRole('status', { name: expected.status }).length).toBeGreaterThan(0)
    })
  }

  it('renders the list for an independent tutor without the Tutor column, and for an agency tutor without New course', () => {
    render(<LessonsPreview role="independent" state="ll-01" />)
    expect(screen.queryAllByRole('columnheader', { name: /Tutor/ })).toHaveLength(0)
    cleanup()
    render(<LessonsPreview role="tutor" state="ll-01-empty-no-course" />)
    expect(screen.getAllByText(/Your admin hasn't added you to a course yet/).length).toBeGreaterThan(0)
  })

  it('falls back to the list for an unknown state', () => {
    render(<LessonsPreview role="admin" state="nope" />)
    expect(screen.getAllByText('Quadratic equations').length).toBeGreaterThan(0)
  })

  it('keeps the staff editor and Student summary on their intended surfaces', async () => {
    render(<LessonsPreview role="admin" state="sm-04-preview" />)
    expect(await screen.findByRole('dialog', { name: 'What your student will see' })).toBeInTheDocument()
    expect(screen.queryByRole('navigation', { name: 'Student navigation' })).not.toBeInTheDocument()
    cleanup()

    render(<LessonsPreview role="admin" state="sm-05" />)
    expect(await screen.findByRole('navigation', { name: 'Student navigation' })).toBeInTheDocument()
    expect(screen.getByRole('region', { name: 'Summary' })).toBeInTheDocument()
    expect(screen.queryByRole('heading', { name: 'Lesson summary' })).not.toBeInTheDocument()
  })
})
