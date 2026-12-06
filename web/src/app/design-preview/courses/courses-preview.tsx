'use client'

import { useState, type ReactNode } from 'react'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { AddStudentsDialog, AddTutorsDialog, CourseConfirmDialog, EditCourseDialog, type CourseConfirmation } from '@/components/dashboard/courses/course-dialogs'
import { CoursePageView, type CoursePageActions, type CoursePageState, type CourseTab } from '@/components/dashboard/courses/course-page-view'
import { CoursesListView, type CoursesListState } from '@/components/dashboard/courses/courses-list-view'
import { NewCourseWizard, type NewCourseWizardProps, type WizardData } from '@/components/dashboard/courses/new-course-wizard'
import { DashboardHomeView } from '@/components/dashboard/home/dashboard-home-view'
import type { CourseDetail, CourseFilters, CourseList, CourseListRow, CourseStudent } from '@/lib/courses-api'
import { emptyCourseFilters } from '@/lib/courses-api'
import type { DashboardOverview } from '@/lib/dashboard-overview'
import { ShellPreview } from '../shell/shell-preview'
import { PlanPreview } from './plan-preview'

type Role = 'admin' | 'independent' | 'tutor'

const noop = () => undefined
const asyncNoop = async () => undefined

const person = (id: string, first: string, last: string, state: CourseStudent['state'] = 'enrolled'): CourseStudent => ({ id, first_name: first, last_name: last, has_email: true, state })
const ALEX = person('s-1', 'Alex', 'Thompson')
const CASEY = person('s-2', 'Casey', 'Davis')
const DANA = person('s-3', 'Dana', 'Lee', 'invite_not_accepted')
const TUTOR_PRIYA = { id: 't-1', first_name: 'Priya', last_name: 'Shah' }
const TUTOR_SAM = { id: 't-2', first_name: 'Sam', last_name: 'Lee' }

const course = (over: Partial<CourseListRow>): CourseListRow => ({
  id: 'c-1', name: 'Algebra 1 Small Group', subject: 'Mathematics', level: null, colour: 'teal', description: null, is_trial: false, is_sample: false,
  status: 'active', archived_at: null, created_at: '2026-11-01T00:00:00Z', tutors: [TUTOR_PRIYA], students: [ALEX, CASEY], student_count: 2, plan: null, next_lesson: null, ...over,
})
const ROWS: CourseListRow[] = [
  course({}),
  course({ id: 'c-2', name: 'Physics Foundations', subject: 'Physics', colour: 'rose', tutors: [TUTOR_SAM], students: [DANA], student_count: 1 }),
  course({ id: 'c-3', name: 'Biology Basics', subject: 'Biology', colour: 'lime', tutors: [TUTOR_PRIYA, TUTOR_SAM], students: [ALEX, CASEY, DANA, person('s-4', 'Eli', 'Park')], student_count: 6 }),
  course({ id: 'c-4', name: 'Trial: Casey Davis', subject: 'English', colour: 'cyan', is_trial: true, tutors: [TUTOR_PRIYA], students: [CASEY], student_count: 1 }),
]
const list = (rows: CourseListRow[], over: Partial<CourseList> = {}): CourseList => ({ rows, total: rows.length, page: 1, pageCount: 1, hasCourses: true, subjects: ['Biology', 'English', 'Mathematics', 'Physics'], sampleCourseId: null, ...over })

const STUDENTS = [
  { id: 's-1', name: 'Alex Thompson', hasEmail: true },
  { id: 's-2', name: 'Casey Davis', hasEmail: false },
  { id: 's-3', name: 'Dana Lee', hasEmail: true },
  { id: 's-4', name: 'Eli Park', hasEmail: true },
]
const MANY = [...STUDENTS, ...['Fay Okoro', 'Gus Bello', 'Hana Ito', 'Ivan Cole', 'Jo Marsh', 'Kai Dunn', 'Lena Voss'].map((name, index) => ({ id: `s-${10 + index}`, name, hasEmail: index !== 2 }))]
const TUTORS = [{ id: 't-1', name: 'Priya Shah' }, { id: 't-2', name: 'Sam Lee' }, { id: 't-3', name: 'Nia Okoro' }]

const wizardData = (over: Partial<WizardData> = {}): WizardData => ({
  students: STUDENTS, studentsState: 'ready', tutors: TUTORS, subjects: ['Mathematics', 'Physics', 'English', 'Biology', 'Chemistry'],
  usedColours: ['indigo', 'teal', 'purple', 'pink', 'amber', 'green', 'blue', 'slate'], oneToOne: false, ...over,
})

const detail = (over: Partial<CourseDetail> = {}): CourseDetail => ({
  id: 'c-1', name: 'Algebra 1 Small Group', subject: 'Mathematics', level: null, colour: 'teal',
  description: 'Weekly paired algebra sessions for two grade 9 students, building from linear equations to quadratics.',
  is_trial: false, is_sample: false, status: 'active', archived_at: null, created_at: '2026-11-01T00:00:00Z',
  students: [ALEX, CASEY, DANA], tutors: [TUTOR_PRIYA, TUTOR_SAM], counts: { students: 3, tutors: 2 }, plan_outline: null, future_lessons: 0, has_taught_lessons: false,
  permissions: { can_edit: true, can_manage_students: true, can_manage_tutors: true, can_archive: true, can_restore: false, can_delete: true }, ...over,
})
const TUTOR_PERMISSIONS = { can_edit: true, can_manage_students: false, can_manage_tutors: false, can_archive: false, can_restore: false, can_delete: false }

const pageActions: CoursePageActions = {
  onEdit: noop, onArchive: noop, onRestore: noop, onDelete: noop, onDeleteSample: noop, onAddTutors: noop, onAddStudents: noop,
  onRemoveStudent: noop, onRemoveTutor: noop, onRetry: noop,
}

function Frame({ role, path, connection, children }: { role: Role; path: string; connection?: string; children: ReactNode }) {
  return (
    <ShellPreview
      options={{ role, rail: false, long: false, read: true, pending: 0, signedOut: false, path, badge: '0', connection }}
      content={children}
    />
  )
}

function dashboardOverview(): DashboardOverview {
  const dates = ['2026-11-23', '2026-11-24', '2026-11-25', '2026-11-26', '2026-11-27', '2026-11-28', '2026-11-29']
  return {
    view: 'independent', teaches: true, scope: 'own', timezone: 'Africa/Lagos', classroom_opens_minutes: 15, has_any_lesson: false,
    needs_attention: { students_not_joined: { count: 0, oldest_invited_at: null } }, today: [], next_lesson: null,
    week: { offset: 0, today_index: 2, days: dates.map((date) => ({ date, lesson_count: 0 })), lessons: [] },
  }
}

const WIZARD_STATES: Record<string, { props: Partial<NewCourseWizardProps>; data?: Partial<WizardData>; independentData?: boolean }> = {
  'cw-1': { props: {} },
  'cw-1-errors': { props: { preview: { step: 0, errors: { name: 'Add a course name.', subject: 'Choose a subject.' } } } },
  'cw-1-trial': { props: { preview: { step: 0, values: { isTrial: true, subject: 'Physics' } } } },
  'cw-2': { props: { preview: { step: 1, values: { name: 'Algebra 1', subject: 'Mathematics' } } } },
  'cw-2-errors': { props: { preview: { step: 1, values: { name: 'Algebra 1', subject: 'Mathematics' }, errors: { students: 'Choose at least one student.', tutors: 'Choose at least one tutor.' } } } },
  'cw-2-search': { props: { preview: { step: 1, values: { name: 'Algebra 1', subject: 'Mathematics', studentIds: ['s-1', 's-3'], tutorIds: ['t-1'] } } }, data: { students: MANY } },
  'cw-2-add-student': { props: { preview: { step: 1, values: { name: 'Algebra 1', subject: 'Mathematics' }, addingStudent: true } } },
  'cw-2-loading': { props: { preview: { step: 1, values: { name: 'Algebra 1', subject: 'Mathematics' } } }, data: { studentsState: 'loading', students: [] } },
  'cw-2-error': { props: { preview: { step: 1, values: { name: 'Algebra 1', subject: 'Mathematics' } } }, data: { studentsState: 'error', students: [] } },
  'cw-2-one-to-one': { props: { preview: { step: 1, values: { name: 'Algebra 1', subject: 'Mathematics', studentIds: ['s-1'] } } }, data: { oneToOne: true } },
  'cw-2-group': { props: { preview: { step: 1, values: { name: 'Algebra 1', subject: 'Mathematics', studentIds: ['s-1', 's-3'] } } }, data: { oneToOne: true } },
  'cw-3': { props: { preview: { step: 3, values: { name: 'Algebra 1', subject: 'Mathematics', description: 'Weekly paired algebra sessions.', colour: 'teal', studentIds: ['s-1', 's-3'], tutorIds: ['t-1'] } } } },
  'cw-3-trial': { props: { preview: { step: 3, values: { name: '', subject: 'English', isTrial: true, colour: 'cyan', studentIds: ['s-2'], tutorIds: ['t-1'] } } } },
  'cw-3-failed': { props: { preview: { step: 3, failure: true, values: { name: 'Algebra 1', subject: 'Mathematics', colour: 'teal', studentIds: ['s-1', 's-3'], tutorIds: ['t-1'] } } } },
  'cw-3-offline': { props: { preview: { step: 3, offline: true, values: { name: 'Algebra 1', subject: 'Mathematics', colour: 'teal', studentIds: ['s-1', 's-3'], tutorIds: ['t-1'] } } } },
  'cw-discard': { props: { preview: { step: 0, values: { name: 'Algebra' }, discard: true } } },
}

function Wizard({ role, state, connection }: { role: Role; state: string; connection?: string }) {
  const config = WIZARD_STATES[state] ?? WIZARD_STATES['cw-1']
  const independent = role !== 'admin'
  const [client] = useState(() => new QueryClient({ defaultOptions: { queries: { retry: false } } }))
  return (
    <QueryClientProvider client={client}>
    <Frame role={role} path="/dashboard/courses" connection={connection}>
      <CoursesListView
        state={{ kind: 'ready', list: list(ROWS) }} filters={emptyCourseFilters} canCreate showTutors={!independent}
        tutors={TUTORS} students={STUDENTS} pathname="/dashboard/courses" search="" onFiltersChange={noop} onRetry={noop} onNew={noop}
      />
      <NewCourseWizard
        open
        independent={independent}
        data={wizardData(config.data)}
        defaultTimezone="Africa/Lagos"
        defaultDialCode="+234"
        onClose={noop}
        onCreated={noop}
        onRetryStudents={noop}
        onStudentAdded={noop}
        onAddTutor={noop}
        saveStudent={async () => ({ id: 's-new' })}
        {...config.props}
      />
    </Frame>
    </QueryClientProvider>
  )
}

function Dialogs({ role, state, course: shown }: { role: Role; state: string; course: CourseDetail }) {
  const confirmation: CourseConfirmation | null = state === 'crs-archive' || state === 'crs-archive-blocked' ? { kind: 'archive' }
    : state === 'crs-delete' ? { kind: 'delete' }
      : state === 'crs-delete-sample' ? { kind: 'deleteSample' }
        : state === 'crs-remove-student' ? { kind: 'removeStudent', student: ALEX }
          : state === 'crs-remove-tutor' ? { kind: 'removeTutor', tutor: TUTOR_SAM }
            : null
  return (
    <>
      <EditCourseDialog open={state === 'crs-edit' || state === 'crs-edit-trial'} course={shown} subjects={['Mathematics', 'Physics', 'English', 'Biology']} onClose={noop} onSaved={noop} />
      <CourseConfirmDialog
        confirmation={confirmation}
        course={shown}
        pending={false}
        failure={state === 'crs-archive-blocked' ? '3 lessons are still scheduled. Cancel them first, then archive.' : null}
        onConfirm={noop}
        onCancel={noop}
      />
      <AddTutorsDialog open={state === 'crs-add-tutors' || state === 'crs-add-tutors-empty'} tutors={state === 'crs-add-tutors-empty' ? [] : TUTORS.slice(2).concat([{ id: 't-4', name: 'Tunde Bello' }, { id: 't-5', name: 'Ada Obi' }])} onClose={noop} onAddTutor={noop} onAdd={asyncNoop} />
      <AddStudentsDialog
        open={state === 'crs-add-students' || state === 'crs-add-students-empty'}
        students={state === 'crs-add-students-empty' ? [] : STUDENTS.slice(3).concat(MANY.slice(4, 9))}
        state="ready"
        onRetry={noop}
        onClose={noop}
        onAdd={asyncNoop}
        defaultTimezone="Africa/Lagos"
        defaultDialCode="+234"
        independent={role !== 'admin'}
        onStudentCreated={noop}
      />
    </>
  )
}

export function CoursesPreview({ role, state, connection }: { role: Role; state: string; connection?: string }) {
  const [tab, setTab] = useState<CourseTab>(state === 'crs-03-plan' ? 'plan' : 'summary')

  if (/^crs-0[468]/.test(state)) return <PlanPreview role={role} state={state} connection={connection} />

  if (state.startsWith('cw-')) return <Wizard role={role} state={state} connection={connection} />

  if (state === 'db-02-sample') {
    return (
      <Frame role={role} path="/dashboard" connection={connection}>
        <DashboardHomeView
          overview={dashboardOverview()} firstName="Alex" now={new Date('2026-11-25T10:00:00Z')} mineOnly={false} onMineOnlyChange={noop} onWeekChange={noop}
          sampleCourse={{ id: 'sample-course' }} onDeleteSample={asyncNoop}
        />
      </Frame>
    )
  }

  const isPage = state.startsWith('crs-03') || /^crs-(edit|archive|delete|remove|add)/.test(state)
  if (isPage) {
    const tutor = role === 'tutor'
    let shown = detail(tutor ? { permissions: TUTOR_PERMISSIONS } : {})
    if (state === 'crs-03-trial' || state === 'crs-edit-trial') shown = detail({ name: 'Trial: Casey Davis', is_trial: true, students: [CASEY], tutors: [TUTOR_PRIYA], counts: { students: 1, tutors: 1 }, ...(tutor ? { permissions: TUTOR_PERMISSIONS } : {}) })
    if (state === 'crs-03-archived') shown = detail({ status: 'archived', archived_at: '2026-11-20T09:00:00Z', permissions: { can_edit: false, can_manage_students: false, can_manage_tutors: false, can_archive: false, can_restore: !tutor, can_delete: !tutor } })
    if (state === 'crs-03-bare') shown = detail({ description: null, students: [], tutors: [], counts: { students: 0, tutors: 0 } })
    if (state === 'crs-03-actions-blocked') shown = detail({ has_taught_lessons: true })
    if (state === 'crs-03-sample' || state === 'crs-delete-sample') {
      shown = detail({
        id: 'sample-course', name: 'Algebra 1 Small Group', level: 'High School', is_sample: true,
        students: [{ ...ALEX, id: 'sample-alex', is_demo: true }, { ...CASEY, id: 'sample-casey', is_demo: true }],
        tutors: [{ id: 'sample-tutor', first_name: 'Michael', last_name: 'Chen', is_demo: true }], counts: { students: 2, tutors: 1 },
        plan_outline: { modules: 8, topics: 32, objectives: 96, covered: 12 },
        permissions: { can_edit: false, can_manage_students: false, can_manage_tutors: false, can_archive: false, can_restore: false, can_delete: true },
      })
    }
    const pageState: CoursePageState = state === 'crs-03-loading' || state === 'crs-03-spinner' ? { kind: 'loading' } : state === 'crs-03-error' ? { kind: 'error' } : state === 'crs-03-not-found' ? { kind: 'notFound' } : { kind: 'ready', course: shown }
    return (
      <Frame role={role} path="/dashboard/courses/c-1" connection={connection}>
        <CoursePageView
          state={pageState}
          actions={pageActions}
          tab={tab}
          onTab={setTab}
          viewerIsAdmin={!tutor}
          independent={role === 'independent'}
          actionsOpen={state === 'crs-03-actions' || state === 'crs-03-actions-blocked'}
          // The first 300 ms of loading are the spinner line; any later moment is the skeleton cards.
          loadingDelayMs={state === 'crs-03-spinner' ? 3_600_000 : state === 'crs-03-loading' ? 0 : undefined}
        />
        <Dialogs role={role} state={state} course={shown} />
      </Frame>
    )
  }

  // Lists.
  let listState: CoursesListState = { kind: 'ready', list: list(ROWS) }
  let filters: CourseFilters = emptyCourseFilters
  if (state === 'crs-01-loading') listState = { kind: 'loading' }
  else if (state === 'crs-01-error') listState = { kind: 'error' }
  else if (state === 'crs-01-no-results') { listState = { kind: 'ready', list: list([]) }; filters = { ...emptyCourseFilters, q: 'chem' } }
  else if (state === 'crs-01-stale') listState = { kind: 'ready', list: list(ROWS), refreshFailed: true }
  else if (state === 'crs-01-sample') listState = { kind: 'ready', list: list(ROWS, { sampleCourseId: 'sample-course' }) }
  else if (state === 'crs-01-archived') { listState = { kind: 'ready', list: list([course({ id: 'c-9', name: 'Chemistry Revision', subject: 'Chemistry', colour: 'amber', status: 'archived', archived_at: '2026-10-01T00:00:00Z' })]) }; filters = { ...emptyCourseFilters, status: 'archived' } }
  else if (state === 'crs-01-sorted') { listState = { kind: 'ready', list: list([...ROWS].sort((a, b) => a.name.localeCompare(b.name))) }; filters = { ...emptyCourseFilters, sort: 'course' } }
  else if (state === 'crs-02') listState = { kind: 'ready', list: list([], { hasCourses: false }) }
  else if (state === 'crs-02-sample') listState = { kind: 'ready', list: list([], { hasCourses: false, sampleCourseId: 'sample-course' }) }
  return (
    <Frame role={role} path="/dashboard/courses" connection={connection}>
      <CoursesListView
        state={role === 'tutor' && state === 'crs-01-sample' ? { kind: 'ready', list: list(ROWS) } : listState}
        filters={filters}
        canCreate={role !== 'tutor'}
        showTutors={role === 'admin'}
        tutors={TUTORS}
        students={STUDENTS}
        pathname="/dashboard/courses"
        search=""
        onFiltersChange={noop}
        onRetry={noop}
        onNew={noop}
      />
    </Frame>
  )
}
