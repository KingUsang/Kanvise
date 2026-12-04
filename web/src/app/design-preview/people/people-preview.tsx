'use client'

import { useEffect, useState, type ReactNode } from 'react'
import { AskKaviAnswer } from '@/components/dashboard/students/ask-kavi-card'
import { Card } from '@/components/ui/card'
import { KaviMark } from '@/components/onboarding/kavi-line'
import { toast } from '@/lib/toast'
import { AddStudentDialog } from '@/components/dashboard/students/add-student-dialog'
import { DashboardHomeView } from '@/components/dashboard/home/dashboard-home-view'
import { EditStudentDialog, StudentConfirmDialog, type StudentConfirmation } from '@/components/dashboard/students/student-dialogs'
import { StudentNotesPanel } from '@/components/dashboard/students/student-notes-panel'
import { StudentPageView, type StudentPageActions, type StudentPageState } from '@/components/dashboard/students/student-page-view'
import { StudentsListView, type StudentsListState } from '@/components/dashboard/students/students-list-view'
import { RemoveStaffDialog } from '@/components/dashboard/tutors/remove-staff-dialog'
import { AddMeDialog, AddTutorDialog, EditTutorDialog } from '@/components/dashboard/tutors/tutor-dialogs'
import { TutorPageView, type TutorPageState } from '@/components/dashboard/tutors/tutor-page-view'
import { TutorsListView, type TutorsListState } from '@/components/dashboard/tutors/tutors-list-view'
import { AddTeamMemberDialog } from '@/components/dashboard/team/add-team-member-dialog'
import { TeamView, type TeamState } from '@/components/dashboard/team/team-view'
import type { StaffRow, TutorList } from '@/lib/team-api'
import type { DashboardOverview } from '@/lib/dashboard-overview'
import type { StudentDetail, StudentFilters, StudentList, StudentListRow, StudentNote } from '@/lib/students-api'
import type { ImportCheck } from '@/lib/students-api'
import type { ImportColumn, ImportTable } from '@/lib/student-import'
import { ShellPreview } from '../shell/shell-preview'

type Role = 'admin' | 'independent' | 'tutor'

const DAY = 86_400_000
const ago = (days: number) => new Date(Date.now() - days * DAY).toISOString()
const COURSES = [
  { id: 'course-algebra', name: 'Algebra 1 Small Group' },
  { id: 'course-bio', name: 'Biology Basics' },
  { id: 'course-physics', name: 'Physics Foundations' },
]

const row = (over: Partial<StudentListRow>): StudentListRow => ({
  id: 's-1', first_name: 'Casey', last_name: 'Davis', email: 'casey.davis@example.com', status: 'joined', invited_at: null,
  courses: [COURSES[0]], next_lesson_at: '2026-11-30T09:00:00Z', recording_consent: true, ...over,
})
const ROWS: StudentListRow[] = [
  row({}),
  row({ id: 's-2', first_name: 'Ada', last_name: 'Okonkwo', email: 'ada.okonkwo@example.com', courses: [COURSES[0], COURSES[1], COURSES[2]], next_lesson_at: '2026-12-01T10:00:00Z' }),
  row({ id: 's-3', first_name: 'Dana', last_name: 'Lee', email: 'dana.lee@example.com', status: 'invited', invited_at: ago(3), courses: [COURSES[1]], next_lesson_at: null, recording_consent: false }),
  row({ id: 's-4', first_name: 'Alex', last_name: 'Okoro', email: null, status: 'no_email', courses: [COURSES[2]], next_lesson_at: '2026-12-02T14:00:00Z', recording_consent: false }),
  row({ id: 's-5', first_name: 'Priya', last_name: 'Nair', email: 'priya.nair@example.com', courses: [], next_lesson_at: null }),
]
const list = (rows: StudentListRow[], total = rows.length, over: Partial<StudentList> = {}): StudentList => ({ rows, total, page: 1, pageCount: Math.max(1, Math.ceil(total / 25)), hasStudents: true, ...over })
const noFilters: StudentFilters = { status: 'all', q: '', course_id: '', tutor_id: '', page: 1 }

const detail = (over: Partial<StudentDetail> = {}): StudentDetail => ({
  id: 's-1', first_name: 'Casey', last_name: 'Davis', email: 'casey.davis@example.com', phone: '+2348012345678', timezone: 'Africa/Lagos', status: 'joined', invited_at: null,
  goal: 'Ready for the end-of-term test', courses: [COURSES[0], COURSES[1]],
  next_lesson: { id: 'lesson-1', title: 'Solving Systems of Linear Equations', scheduled_at: '2026-11-30T09:00:00Z' },
  recording: { consent: true, recorded_by_name: 'Michael Chen', recorded_at: '2026-11-03T09:00:00Z', can_watch: true }, can_manage: true, ...over,
})
const NOTES: StudentNote[] = [
  { id: 'n-1', body: 'Gets anxious before tests; start with an easy win.', pinned: true, edited: false, created_at: '2026-11-20T10:00:00Z', author_name: 'Michael Chen', can_change: true },
  { id: 'n-2', body: 'Prefers WhatsApp after 6 pm.', pinned: false, edited: true, created_at: '2026-11-27T10:00:00Z', author_name: 'Priya Shah', can_change: false },
]

const noop = () => undefined
const asyncNoop = async () => undefined
const pageActions: StudentPageActions = {
  onEdit: noop, onEditGoal: noop, onResend: noop, onRemove: noop, onRecordConsent: noop, onWithdrawConsent: noop,
  onToggleWatch: noop, onOpenNotes: noop, onAddCourse: noop, onRemoveCourse: noop, onRetry: noop,
}

const importTable: ImportTable = {
  headers: ['first name', 'last name', 'email', 'phone', 'timezone', 'recording consent'],
  rows: [
    ['Ada', 'Okafor', 'ada@example.com', '+2348012345678', 'Africa/Lagos', 'no'],
    ['', '', 'no.name@example.com', '', '', ''],
    ['Casey', 'Davis', 'casey.davis@example.com', '', '', 'yes'],
    ['Bo', 'Ng', 'bo.ng', '', '', ''],
  ],
}
const importMapping: ImportColumn[] = ['first_name', 'last_name', 'email', 'phone', 'timezone', 'recording_consent']
const importCheck: ImportCheck = {
  rows: [
    { row: 1, problems: [], duplicate: false },
    { row: 2, problems: ['Add a first or last name.'], duplicate: false },
    { row: 3, problems: [], duplicate: true },
    { row: 4, problems: ["That email doesn't look right."], duplicate: false },
  ],
  ready: 1, need_fixing: 2, already_added: 1,
}

const staff = (over: Partial<StaffRow>): StaffRow => ({
  id: 't-1', kind: 'person', first_name: 'Priya', last_name: 'Shah', email: 'priya.shah@example.com', timezone: 'Africa/Lagos', status: 'active',
  expired: false, is_admin: false, teaches: true, is_you: false, courses: [COURSES[0], COURSES[1]], invited_at: null, ...over,
})
const TUTORS: StaffRow[] = [
  staff({ id: 'a-1', first_name: 'Chidi', last_name: 'Okafor', email: 'chidi.okafor@example.com', is_admin: true, is_you: true, courses: [COURSES[2]] }),
  staff({}),
  staff({ id: 't-2', first_name: 'Michael', last_name: 'Chen', email: 'michael.chen@example.com', courses: [COURSES[0]] }),
  staff({ id: 'i-1', kind: 'invitation', first_name: 'Nia', last_name: 'Obi', email: 'nia.obi@example.com', status: 'invited', courses: [], invited_at: ago(6) }),
  staff({ id: 'i-2', kind: 'invitation', first_name: 'Lee', last_name: 'Late', email: 'lee.late@example.com', status: 'declined', courses: [], invited_at: ago(9) }),
  staff({ id: 't-3', first_name: 'Old', last_name: 'Tutor', email: 'old.tutor@example.com', status: 'removed', courses: [] }),
]
const tutorList = (rows: StaffRow[], over: Partial<TutorList> = {}): TutorList => ({
  rows, counts: { all: rows.length, active: rows.filter((r) => r.status === 'active').length, invited: rows.filter((r) => r.status === 'invited' || r.status === 'declined').length, removed: rows.filter((r) => r.status === 'removed').length },
  hasTutors: true, youTeach: true, ...over,
})
const TEAM: StaffRow[] = [
  staff({ id: 'a-1', first_name: 'Chidi', last_name: 'Okafor', email: 'chidi.okafor@example.com', is_admin: true, is_you: true, teaches: true }),
  staff({ id: 'a-2', first_name: 'Ada', last_name: 'Obi', email: 'ada.obi@example.com', is_admin: true, teaches: false, courses: [] }),
  staff({ id: 'i-3', kind: 'invitation', first_name: 'Tunde', last_name: 'Bello', email: 'tunde.bello@example.com', status: 'invited', is_admin: true, teaches: false, courses: [], invited_at: ago(2) }),
]

/** Tutors and team states (19), with the Welcome banner and the Tutors not joined yet row (03). */
function TeamStates({ state }: { state: string }) {
  const rowActions = { onAction: noop }
  if (state.startsWith('tm-07') || state === 'tm-08' || state === 'tm-09') {
    const teamState: TeamState = state === 'tm-07-loading' ? { kind: 'loading' } : state === 'tm-07-error' ? { kind: 'error' } : { kind: 'ready', rows: TEAM }
    return (
      <Frame role="admin" path="/dashboard/team">
        <TeamView state={teamState} agencyName="Science Students Academy" onAdd={noop} onRetry={noop} {...rowActions} />
        <AddTeamMemberDialog open={state === 'tm-08'} agencyName="Science Students Academy" onClose={noop} onAdded={noop} />
        {state === 'tm-09' ? <RemoveStaffDialog open row={TEAM[1]} mode="team" tutors={TUTORS} agencyName="Science Students Academy" onClose={noop} onDone={noop} /> : null}
      </Frame>
    )
  }
  if (state.startsWith('tm-04') || state.startsWith('tm-05')) {
    const row = state === 'tm-04-invited' || state === 'tm-05-invited' ? TUTORS[3] : state === 'tm-04-removed' ? TUTORS[5] : TUTORS[1]
    const pageState: TutorPageState = state === 'tm-04-loading' ? { kind: 'loading' } : state === 'tm-04-error' ? { kind: 'error' } : { kind: 'ready', row }
    return (
      <Frame role="admin" path={`/dashboard/tutors/${row.id}`}>
        <TutorPageView state={pageState} onAction={noop} onRetry={noop} />
        <EditTutorDialog open={state === 'tm-05' || state === 'tm-05-invited'} row={row} onClose={noop} onSaved={noop} />
      </Frame>
    )
  }
  const courseChoices = [
    { id: COURSES[0].id, name: COURSES[0].name, otherTutors: ['Priya Shah'] },
    { id: COURSES[1].id, name: COURSES[1].name, otherTutors: [] },
    { id: COURSES[2].id, name: COURSES[2].name, otherTutors: [] },
  ]
  let listState: TutorsListState = { kind: 'ready', list: tutorList(TUTORS) }
  let status: 'all' | 'active' | 'invited' | 'removed' = 'all'
  let q = ''
  if (state === 'tm-02-empty') listState = { kind: 'ready', list: tutorList([], { hasTutors: false, youTeach: false }) }
  else if (state === 'tm-02-loading') listState = { kind: 'loading' }
  else if (state === 'tm-02-error') listState = { kind: 'error' }
  else if (state === 'tm-02-no-results') { listState = { kind: 'ready', list: tutorList([]) }; q = 'mic' }
  else if (state === 'tm-01-invited') { listState = { kind: 'ready', list: tutorList(TUTORS.filter((r) => r.status === 'invited' || r.status === 'declined')) }; status = 'invited' }
  else if (state === 'tm-01-removed') { listState = { kind: 'ready', list: tutorList(TUTORS.filter((r) => r.status === 'removed')) }; status = 'removed' }
  const step2 = state === 'tm-06-step2'
  return (
    <Frame role="admin" path="/dashboard/tutors">
      <TutorsListView state={listState} status={status} q={q} onStatusChange={noop} onSearch={noop} onAdd={noop} onAddMe={noop} onRetry={noop} onClear={noop} onAction={noop} />
      <AddTutorDialog open={state === 'tm-03'} courses={courseChoices} defaultTimezone="Africa/Lagos" agencyName="Science Students Academy" onClose={noop} onAdded={noop} onOpenPerson={noop} />
      <AddMeDialog open={state === 'tm-10'} onCancel={noop} onConfirm={noop} />
      {state === 'tm-06' || step2 ? <RemoveStaffDialog open row={TUTORS[2]} mode="remove" tutors={TUTORS} agencyName="Science Students Academy" onClose={noop} onDone={noop} onAddTutor={noop} initialStep={step2 ? 2 : 1} /> : null}
      {state === 'tm-10-stop' ? <RemoveStaffDialog open row={TUTORS[0]} mode="stop" tutors={TUTORS} agencyName="Science Students Academy" onClose={noop} onDone={noop} /> : null}
    </Frame>
  )
}

function dashboardOverview(quiet: boolean, extra: Partial<DashboardOverview> = {}): DashboardOverview {
  const dates = ['2026-11-23', '2026-11-24', '2026-11-25', '2026-11-26', '2026-11-27', '2026-11-28', '2026-11-29']
  return {
    view: 'independent', teaches: true, scope: 'own', timezone: 'Africa/Lagos', classroom_opens_minutes: 15, has_any_lesson: false,
    needs_attention: { students_not_joined: quiet ? { count: 0, oldest_invited_at: null } : { count: 1, oldest_invited_at: ago(3) } },
    today: [], next_lesson: null, week: { offset: 0, today_index: 2, days: dates.map((date) => ({ date, lesson_count: 0 })), lessons: [] },
    ...extra,
  }
}

function Frame({ role, path, children }: { role: Role; path: string; children: ReactNode }) {
  return (
    <ShellPreview
      options={{ role, rail: false, long: false, read: true, pending: 0, signedOut: false, path, badge: '0' }}
      content={children}
    />
  )
}

export function PeoplePreview({ role, state }: { role: Role; state: string }) {
  const [tab, setTab] = useState<'one' | 'import'>(state.startsWith('stu-04') ? 'import' : 'one')
  // STU-08 and STU-10 end in a toast; show it so it can be captured.
  useEffect(() => {
    if (state === 'stu-08') toast.success('Invitation sent again to dana.lee@example.com.')
    if (state === 'stu-10') toast.success('Export ready.')
  }, [state])
  const canManage = role !== 'tutor'
  const independent = role === 'independent'
  const isStudentPage = state.startsWith('stu-05') || state.startsWith('stu-07') || ['stu-06', 'stu-08', 'stu-09'].includes(state)
  const isDashboard = state.startsWith('db-05') || state.startsWith('db-02')

  const listProps = (listState: StudentsListState, filters: StudentFilters = noFilters) => ({
    state: listState, filters, canManage, courses: COURSES, tutors: role === 'admin' ? [{ id: 't-1', name: 'Priya Shah' }, { id: 't-2', name: 'Michael Chen' }] : [],
    pathname: '/dashboard/students', search: '', onFiltersChange: noop, onRetry: noop, onAdd: noop, onImport: noop, onExport: noop,
  })

  if (state.startsWith('tm-')) return <TeamStates state={state} />

  if (isDashboard) {
    const agency = state === 'db-05-tutors' || state === 'db-02-admin'
    const extra: Partial<DashboardOverview> = state === 'db-02-tutor' ? { view: 'agency_tutor', scope: 'own', welcome: 'tutor', needs_attention: null }
      : state === 'db-02-admin' ? { view: 'agency_admin', scope: 'all', welcome: 'admin' }
        : agency ? { view: 'agency_admin', scope: 'all', needs_attention: { students_not_joined: { count: 1, oldest_invited_at: ago(3) }, tutors_not_joined: { count: 1, oldest_invited_at: ago(6) } } } : {}
    return <Frame role={state.startsWith('db-02-tutor') ? 'tutor' : agency ? 'admin' : role} path="/dashboard"><DashboardHomeView overview={dashboardOverview(state === 'db-05-quiet', extra)} firstName="Alex" agencyName="Science Students Academy" welcomeKey={`preview:${state}`} now={new Date('2026-11-25T10:00:00Z')} mineOnly={false} onMineOnlyChange={noop} onWeekChange={noop} /></Frame>
  }

  if (isStudentPage) {
    const tutor = role === 'tutor'
    const base = detail({ can_manage: !tutor })
    let pageState: StudentPageState = { kind: 'ready', student: base, notes: NOTES.slice(0, 1) }
    if (state === 'stu-05-invited' || state === 'stu-08') pageState = { kind: 'ready', student: detail({ status: 'invited', invited_at: ago(3), recording: { consent: false, recorded_by_name: null, recorded_at: null, can_watch: true }, can_manage: !tutor }), notes: [] }
    if (state === 'stu-05-no-email') pageState = { kind: 'ready', student: detail({ first_name: 'Alex', last_name: 'Okoro', email: null, phone: null, status: 'no_email', timezone: null, courses: [COURSES[2]], next_lesson: null, recording: { consent: false, recorded_by_name: null, recorded_at: null, can_watch: true }, can_manage: !tutor }), notes: [] }
    if (state === 'stu-05-loading') pageState = { kind: 'loading' }
    if (state === 'stu-05-error') pageState = { kind: 'error' }
    // STU-07 edit dialog: which student it opens for, and the address already typed (preview only).
    const unjoined = (over: Partial<StudentDetail> = {}) => detail({ status: 'invited', invited_at: ago(3), ...over })
    const edit: { student: StudentDetail; email?: string } | null = state === 'stu-07' ? { student: detail({ status: 'invited' }) }
      : state === 'stu-07-email' ? { student: detail({ first_name: 'Alex', last_name: 'Okoro', email: null, status: 'no_email' }) }
        : state === 'stu-07-edit-joined-locked' ? { student: detail() }
          : state === 'stu-07-edit-unjoined-email' ? { student: unjoined(), email: 'casey.davis@example.org' }
            : state === 'stu-07-edit-unjoined-email-no-line' ? { student: unjoined({ invited_at: null }), email: 'casey.davis@example.org' }
              : state === 'stu-07-edit-add-email' ? { student: detail({ first_name: 'Alex', last_name: 'Okoro', email: null, status: 'no_email' }), email: 'alex.okoro@example.com' }
                : null
    if (edit && state.startsWith('stu-07-edit')) pageState = { kind: 'ready', student: edit.student, notes: NOTES.slice(0, 1) }
    const student = pageState.kind === 'ready' ? pageState.student : base
    const confirmation: StudentConfirmation | null = state === 'stu-09' ? { kind: 'remove' } : state === 'stu-05-record' ? { kind: 'record' } : state === 'stu-05-withdraw' ? { kind: 'withdraw' } : null
    return (
      <Frame role={role} path="/dashboard/students/s-1">
        <StudentPageView
          state={pageState}
          actions={pageActions}
          resendBlockedUntil={state === 'stu-08' ? new Date(Date.now() + 30 * 60_000).toISOString() : null}
          insightsSlot={state === 'stu-05-kavi' ? <KaviAnswerPreview /> : undefined}
        />
        <StudentConfirmDialog confirmation={confirmation} student={student} pending={false} onConfirm={noop} onCancel={noop} />
        <StudentNotesPanel open={state === 'stu-06'} onClose={noop} notes={NOTES} onAdd={asyncNoop} onEdit={asyncNoop} onPin={asyncNoop} onDelete={asyncNoop} />
        <EditStudentDialog open={edit !== null} student={edit?.student ?? detail()} focusEmail={state === 'stu-07-email'} initialEmail={edit?.email} onClose={noop} onSaved={noop} />
      </Frame>
    )
  }

  let listState: StudentsListState = { kind: 'ready', list: list(ROWS, 61) }
  let filters = noFilters
  if (state === 'stu-01-loading') listState = { kind: 'loading' }
  else if (state === 'stu-01-error') listState = { kind: 'error' }
  else if (state === 'stu-01-no-results') { listState = { kind: 'ready', list: list([], 0) }; filters = { ...noFilters, q: 'kel' } }
  else if (state === 'stu-01-invited') { listState = { kind: 'ready', list: list(ROWS.filter((item) => item.status === 'invited')) }; filters = { ...noFilters, status: 'invited' } }
  else if (state === 'stu-02') listState = { kind: 'ready', list: list([], 0, { hasStudents: false }) }

  const dialogOpen = state.startsWith('stu-03') || state.startsWith('stu-04')
  const addPreview = state === 'stu-03-errors'
    ? { values: { email: 'casey@', phone: '08012345678' }, errors: { name: 'Add a first or last name.', email: "That email doesn't look right.", phone: "That phone number doesn't look right. Include the country code." } }
    : state === 'stu-03-duplicate'
      ? { values: { first_name: 'Casey', last_name: 'Davis', email: 'casey.davis@example.com' }, duplicate: { studentId: 's-1', name: 'Casey Davis' } }
      : undefined
  return (
    <Frame role={role} path="/dashboard/students">
      <StudentsListView {...listProps(listState, filters)} />
      <AddStudentDialog
        open={dialogOpen && canManage}
        tab={tab}
        onTabChange={setTab}
        onClose={noop}
        onAdded={noop}
        courses={COURSES}
        defaultTimezone="Africa/Lagos"
        defaultDialCode="+234"
        independent={independent}
        preview={addPreview}
        importPreview={state.startsWith('stu-04') ? importPreviewFor(state) : undefined}
      />
    </Frame>
  )
}

function importPreviewFor(state: string) {
  const table = importTable
  if (state === 'stu-04-match') return { step: { kind: 'match' as const }, table: { headers: ['Pupil', 'Surname', 'Email address'], rows: [['Ada', 'Okafor', 'ada@example.com']] }, mapping: ['skip', 'last_name', 'email'] as ImportColumn[] }
  if (state === 'stu-04-check') return { step: { kind: 'check' as const }, table, mapping: importMapping, check: importCheck }
  if (state === 'stu-04-importing') return { step: { kind: 'importing' as const, done: 31, total: 58 }, table, mapping: importMapping }
  if (state === 'stu-04-failed') return { step: { kind: 'failed' as const, added: 31, resumeAt: 50 }, table, mapping: importMapping }
  if (state === 'stu-04-done') return { step: { kind: 'done' as const }, table, mapping: importMapping, check: importCheck, result: { added: 58, skipped: [{ row: 2, reason: 'Add a first or last name.' }, { row: 4, reason: "That email doesn't look right." }] } }
  return undefined
}

/** Design preview only: Ask Kavi after an answer came back. */
function KaviAnswerPreview() {
  return (
    <Card>
      <div className="mb-1 flex items-center gap-2"><KaviMark /><h2 className="text-dashboard-section-title font-medium text-dashboard-foreground">Ask Kavi about Casey</h2></div>
      <p className="mb-3 text-dashboard-secondary text-dashboard-muted">Only you see Kavi&apos;s answers.</p>
      <div className="space-y-3 border-t border-dashboard-outline pt-4">
        <AskKaviAnswer
          question="How is Casey doing?"
          answer={'Casey is making **steady progress** in Algebra 1.\n\nWhat is going well:\n- Factorising monic quadratics is now secure (8/10 on the last quiz).\n- Homework handed in on time for the last three weeks.\n\n**Watch out for**\n- Sign errors when c is negative came up in two summaries.\n\nNext, a short warm-up on negative factor pairs before moving to the quadratic formula.'}
          citations={[{ source_type: 'lesson_summary', source_id: 'l-1', label: 'Lesson 24 Nov' }, { source_type: 'quiz', source_id: 'q-1', label: 'Factorising quiz' }]}
          fallbackCourseId="c-1"
        />
      </div>
    </Card>
  )
}
