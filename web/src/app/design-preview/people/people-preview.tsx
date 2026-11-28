'use client'

import { useEffect, useState, type ReactNode } from 'react'
import { toast } from '@/lib/toast'
import { AddStudentDialog } from '@/components/dashboard/students/add-student-dialog'
import { DashboardHomeView } from '@/components/dashboard/home/dashboard-home-view'
import { EditStudentDialog, StudentConfirmDialog, type StudentConfirmation } from '@/components/dashboard/students/student-dialogs'
import { StudentNotesPanel } from '@/components/dashboard/students/student-notes-panel'
import { StudentPageView, type StudentPageActions, type StudentPageState } from '@/components/dashboard/students/student-page-view'
import { StudentsListView, type StudentsListState } from '@/components/dashboard/students/students-list-view'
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

function dashboardOverview(quiet: boolean): DashboardOverview {
  const dates = ['2026-11-23', '2026-11-24', '2026-11-25', '2026-11-26', '2026-11-27', '2026-11-28', '2026-11-29']
  return {
    view: 'independent', teaches: true, scope: 'own', timezone: 'Africa/Lagos', classroom_opens_minutes: 15, has_any_lesson: false,
    needs_attention: { students_not_joined: quiet ? { count: 0, oldest_invited_at: null } : { count: 1, oldest_invited_at: ago(3) } },
    today: [], next_lesson: null, week: { offset: 0, today_index: 2, days: dates.map((date) => ({ date, lesson_count: 0 })), lessons: [] },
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
  const isStudentPage = state.startsWith('stu-05') || ['stu-06', 'stu-07', 'stu-07-email', 'stu-08', 'stu-09'].includes(state)
  const isDashboard = state.startsWith('db-05')

  const listProps = (listState: StudentsListState, filters: StudentFilters = noFilters) => ({
    state: listState, filters, canManage, courses: COURSES, tutors: role === 'admin' ? [{ id: 't-1', name: 'Priya Shah' }, { id: 't-2', name: 'Michael Chen' }] : [],
    pathname: '/dashboard/students', search: '', onFiltersChange: noop, onRetry: noop, onAdd: noop, onImport: noop, onExport: noop,
  })

  if (isDashboard) {
    return <Frame role={role} path="/dashboard"><DashboardHomeView overview={dashboardOverview(state === 'db-05-quiet')} firstName="Alex" now={new Date('2026-11-25T10:00:00Z')} mineOnly={false} onMineOnlyChange={noop} onWeekChange={noop} /></Frame>
  }

  if (isStudentPage) {
    const tutor = role === 'tutor'
    const base = detail({ can_manage: !tutor })
    let pageState: StudentPageState = { kind: 'ready', student: base, notes: NOTES.slice(0, 1) }
    if (state === 'stu-05-invited' || state === 'stu-08') pageState = { kind: 'ready', student: detail({ status: 'invited', invited_at: ago(3), recording: { consent: false, recorded_by_name: null, recorded_at: null, can_watch: true }, can_manage: !tutor }), notes: [] }
    if (state === 'stu-05-no-email') pageState = { kind: 'ready', student: detail({ first_name: 'Alex', last_name: 'Okoro', email: null, phone: null, status: 'no_email', timezone: null, courses: [COURSES[2]], next_lesson: null, recording: { consent: false, recorded_by_name: null, recorded_at: null, can_watch: true }, can_manage: !tutor }), notes: [] }
    if (state === 'stu-05-loading') pageState = { kind: 'loading' }
    if (state === 'stu-05-error') pageState = { kind: 'error' }
    const student = pageState.kind === 'ready' ? pageState.student : base
    const confirmation: StudentConfirmation | null = state === 'stu-09' ? { kind: 'remove' } : state === 'stu-05-record' ? { kind: 'record' } : state === 'stu-05-withdraw' ? { kind: 'withdraw' } : null
    return (
      <Frame role={role} path="/dashboard/students/s-1">
        <StudentPageView
          state={pageState}
          actions={pageActions}
          resendBlockedUntil={state === 'stu-08' ? new Date(Date.now() + 30 * 60_000).toISOString() : null}
        />
        <StudentConfirmDialog confirmation={confirmation} student={student} pending={false} onConfirm={noop} onCancel={noop} />
        <StudentNotesPanel open={state === 'stu-06'} onClose={noop} notes={NOTES} onAdd={asyncNoop} onEdit={asyncNoop} onPin={asyncNoop} onDelete={asyncNoop} />
        <EditStudentDialog open={state === 'stu-07' || state === 'stu-07-email'} student={state === 'stu-07-email' ? detail({ first_name: 'Alex', last_name: 'Okoro', email: null, status: 'no_email' }) : detail({ status: 'invited' })} focusEmail={state === 'stu-07-email'} onClose={noop} onSaved={noop} />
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
