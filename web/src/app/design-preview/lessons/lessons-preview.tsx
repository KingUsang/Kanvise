'use client'

import { useState, type ReactNode } from 'react'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { KaviLessonPlanPanel } from '@/components/dashboard/lessons/kavi-lesson-plan-panel'
import { getActiveAccountId } from '@/lib/account-preference'
import { kaviQueryKeys } from '@/lib/kavi/query-keys'
import { HandOffLessonsDialog } from '@/components/dashboard/lessons/hand-off-lessons-dialog'
import { fixtureCourse, fixtureDetail, fixtureLesson, fixtureList } from '@/components/dashboard/lessons/lesson-fixtures'
import { CancelLessonDialog, RescheduleDialog } from '@/components/dashboard/lessons/lesson-dialogs'
import { LessonPageView, type LessonPageActions, type LessonPageState, type LessonTabId } from '@/components/dashboard/lessons/lesson-page-view'
import { MarkMissedDialog, SummaryBanner, SummaryTabContent, type SummaryQuery } from '@/components/dashboard/lessons/summary/summary-panels'
import { SummaryEditorView } from '@/components/dashboard/lessons/summary/summary-editor-view'
import { fixtureComplete, fixtureSummary } from '@/components/dashboard/lessons/summary/summary-fixtures'
import { SummaryPreviewDialog } from '@/components/dashboard/lessons/summary/summary-preview'
import { draftFrom, viewFor, type Draft } from '@/components/dashboard/lessons/summary/summary-model'
import { ChangeLessonTutorDialog, EditLessonStudentsDialog } from '@/components/dashboard/lessons/lesson-people-dialogs'
import type { StudentLinksState } from '@/components/dashboard/lessons/student-links'
import { fixtureDetail as recordingDetail } from '@/components/dashboard/recordings/recordings-fixtures'
import { SessionTabView, type SessionTabState } from '@/components/dashboard/recordings/session-tab'
import { StudentLessonView } from '@/components/student/student-lesson-view'
import { StudentShellFrame } from '@/components/student/student-shell-frame'
import { detailOf as studentDetailOf, PAST as STUDENT_PAST } from '@/components/student/student-lessons-fixtures'
import type { LinkItem } from '@/lib/classroom-api'
import { LessonsListView, type LessonsListState } from '@/components/dashboard/lessons/lessons-list-view'
import { NewLessonWizard, type LessonWizardData, type NewLessonWizardProps } from '@/components/dashboard/lessons/new-lesson-wizard'
import { emptyLessonFilters, type LessonDetail, type LessonFilters, type LessonList, type LessonPlanOptions, type LessonRow } from '@/lib/lessons-api'
import { ShellPreview } from '../shell/shell-preview'

type Role = 'admin' | 'independent' | 'tutor'

const noop = () => undefined
const asyncNoop = async () => undefined

const PRIYA = { id: 't-1', first_name: 'Priya', last_name: 'Shah' }
const SAM = { id: 't-2', first_name: 'Sam', last_name: 'Lee' }
const ALEX = { id: 's-1', first_name: 'Alex', last_name: 'Thompson' }
const CASEY = { id: 's-2', first_name: 'Casey', last_name: 'Davis' }

/** A day in 2037 keeps the previews fixed: every lesson is in the future, so Reschedule always validates. */
const at = (day: number, hour: number) => new Date(Date.UTC(2037, 2, day, hour, 0, 0)).toISOString()
const lesson = (over: Partial<LessonRow>): LessonRow => {
  const start = over.scheduled_at ?? at(2, 15)
  const end = new Date(new Date(start).getTime() + (over.duration_minutes ?? 60) * 60_000).toISOString()
  return fixtureLesson({ scheduled_at: start, ends_at: end, ...over })
}
const ROWS: LessonRow[] = [
  lesson({ id: 'l-1', title: 'Quadratic equations', scheduled_at: at(2, 15), students: { count: 1, items: [ALEX] } }),
  lesson({ id: 'l-2', title: 'Indices and surds', scheduled_at: at(3, 9), starting_soon: true, course: { id: 'c-2', name: 'Physics Foundations', subject: 'Physics', colour: 'rose' }, tutor: SAM, students: { count: 3, items: [ALEX, CASEY, { id: 's-3', first_name: 'Dana', last_name: 'Lee' }] } }),
  lesson({ id: 'l-3', title: 'Forces and motion', scheduled_at: at(1, 10), status: 'awaiting_summary', course: { id: 'c-2', name: 'Physics Foundations', subject: 'Physics', colour: 'rose' }, tutor: SAM, students: { count: 1, items: [CASEY] } }),
  lesson({ id: 'l-4', title: 'Cell structure', scheduled_at: at(1, 8), status: 'not_held', course: { id: 'c-3', name: 'Biology Basics', subject: 'Biology', colour: 'lime' }, students: { count: 2, items: [ALEX, CASEY] } }),
  lesson({ id: 'l-5', title: 'Essay planning', scheduled_at: at(4, 13), status: 'cancelled', cancelled_at: at(1, 9), course: { id: 'c-4', name: 'Trial: Casey Davis', subject: 'English', colour: 'cyan' }, students: { count: 1, items: [CASEY] } }),
]
const COUNTS = { all: 5, upcoming: 2, awaiting_summary: 1, not_held: 1, missed: 0, complete: 0, cancelled: 1 }
const list = (rows: LessonRow[], over: Partial<LessonList> = {}): LessonList => fixtureList(rows, { counts: COUNTS, ...over })

const STUDENTS = [{ id: 's-1', name: 'Alex Thompson' }, { id: 's-2', name: 'Casey Davis' }]
const COURSES = [{ id: 'c-1', name: 'Algebra 1' }, { id: 'c-2', name: 'Physics Foundations' }, { id: 'c-3', name: 'Biology Basics' }]
const TUTORS = [{ id: 't-1', name: 'Priya Shah' }, { id: 't-2', name: 'Sam Lee' }]

const PLAN: LessonPlanOptions = {
  course_id: 'c-1', status: 'active',
  topics: [{ id: 'p-1', title: 'Factorising', module_title: 'Algebra' }, { id: 'p-2', title: 'Indices', module_title: 'Algebra' }, { id: 'p-3', title: 'Surds', module_title: 'Number' }],
  next: [{ topic_id: 'p-1', title: 'Factorising', student_ids: ['s-1'] }, { topic_id: 'p-2', title: 'Indices', student_ids: ['s-2'] }],
}
const PLAN_NONE: LessonPlanOptions = { course_id: 'c-1', status: 'none', topics: [], next: [] }

const wizardData = (over: Partial<LessonWizardData> = {}): LessonWizardData => ({
  coursesState: 'ready',
  courses: [fixtureCourse(), fixtureCourse({ id: 'c-2', name: 'Physics Foundations', colour: 'rose', tutors: [SAM], students: [{ ...CASEY, state: 'enrolled' }] })],
  defaults: { timezone: 'Africa/Lagos', duration_minutes: 60, tutor_id: 't-1', independent: false },
  plan: PLAN,
  planState: 'ready',
  ...over,
})

const FILLED = { courseId: 'c-1', studentIds: ['s-1', 's-2'], tutorId: 't-1', topic: 'Quadratic equations', start: '2037-03-02T16:00', end: '2037-03-02T17:00' }
const ZONE_COURSE = fixtureCourse({
  students: [
    { ...ALEX, state: 'enrolled', timezone: null },
    { ...CASEY, state: 'enrolled', timezone: 'Europe/London' },
    { id: 's-3', first_name: 'Dana', last_name: 'Lee', state: 'invite_not_accepted', timezone: null },
  ],
})
const CLASH = {
  kind: 'tutor' as const, for_start: at(2, 15), scheduled_at: at(2, 15), ends_at: at(2, 16), lesson_id: 'l-9', title: 'Algebra 1 Small Group',
  course_name: null, tutor: PRIYA, student: null,
}

const WIZARD_STATES: Record<string, { props: Partial<NewLessonWizardProps>; data?: Partial<LessonWizardData> }> = {
  'lw-1': { props: {} },
  'lw-who-picks': { props: { canBook: true, canOneOff: true, canPrice: true, canChargeBooking: true, startWho: 'me', bookingHours: 'own' } },
  'lw-booking-student': { props: { canBook: true, canOneOff: true, canPrice: true, canChargeBooking: true, startWho: 'student', bookingHours: 'own', bookingTutors: TUTORS, payout: { state: 'ready', label: 'Ada Okafor Tutoring ••••4821' } } },
  'lw-1-errors': { props: { preview: { step: 0, errors: { course: 'Choose a course.' } } } },
  'lw-1-locked': { props: { lockedCourseId: 'c-1', preview: { step: 0, values: { courseId: 'c-1', studentIds: ['s-1', 's-2'], tutorId: 't-1' } } } },
  'lw-1-loading': { props: {}, data: { coursesState: 'loading', courses: [], defaults: null } },
  'lw-1-error': { props: {}, data: { coursesState: 'error', courses: [], defaults: null } },
  'lw-1-no-courses': { props: {}, data: { courses: [] } },
  'lw-2': { props: { preview: { step: 0, values: { ...FILLED, topic: '' } } } },
  'lw-2-errors': { props: { preview: { step: 0, values: { ...FILLED, topic: '' }, errors: { topic: 'Add a lesson topic.', time: 'The lesson must end after it starts.' } } } },
  'lw-2-plan': { props: { preview: { step: 0, values: { ...FILLED, topic: 'Factorising', planTopicId: 'p-1', planTopicTitle: 'Factorising' } } } },
  'lw-2-no-plan': { props: { preview: { step: 0, values: { ...FILLED, topic: '' } } }, data: { plan: PLAN_NONE } },
  'lw-2-repeat': { props: { preview: { step: 0, values: { ...FILLED, repeat: 'weekly', weekdays: [1, 4], after: 10 } } } },
  'lw-2-clash': { props: { preview: { step: 0, values: FILLED, clash: { kind: 'ready', clashes: [CLASH], occurrences: 1 } } } },
  'lw-2-clash-checking': { props: { preview: { step: 0, values: FILLED, clash: { kind: 'checking' } } } },
  'lw-2-overnight': { props: { preview: { step: 0, values: { ...FILLED, start: '2037-03-02T23:00', end: '2037-03-03T01:00' } } } },
  'lw-3': { props: { preview: { step: 2, values: FILLED, clash: { kind: 'ready', clashes: [], occurrences: 1 } } } },
  'lw-3-series': { props: { preview: { step: 2, values: { ...FILLED, repeat: 'weekly', weekdays: [1], after: 10 }, clash: { kind: 'ready', clashes: [], occurrences: 10 } } } },
  'lw-3-overnight': { props: { preview: { step: 2, values: { ...FILLED, start: '2037-03-02T23:00', end: '2037-03-03T01:00' }, clash: { kind: 'ready', clashes: [], occurrences: 1 } } } },
  'lw-3-zones': { props: { preview: { step: 2, values: { ...FILLED, start: '2037-03-24T16:00', end: '2037-03-24T17:00' }, clash: { kind: 'ready', clashes: [], occurrences: 1 } } }, data: { courses: [ZONE_COURSE] } },
  'lw-3-clocks': { props: { preview: { step: 2, values: { ...FILLED, start: '2037-03-24T16:00', end: '2037-03-24T17:00', repeat: 'weekly', weekdays: [2], after: 4 }, clash: { kind: 'ready', clashes: [], occurrences: 4 } } }, data: { courses: [ZONE_COURSE] } },
  'lw-duplicate': { props: { prefill: { courseId: 'c-1', studentIds: ['s-1', 's-2'], tutorId: 't-1', topic: 'Quadratic equations', planTopicId: null, timezone: 'Africa/Lagos', start: '2037-03-09T16:00', minutes: 60 } } },
  'lw-3-failed': { props: { preview: { step: 2, values: FILLED, failure: true } } },
  'lw-3-offline': { props: { preview: { step: 2, values: FILLED, offline: true } } },
  'lw-discard': { props: { preview: { step: 0, values: { courseId: 'c-1' }, discard: true } } },
}

function Frame({ role, path, connection, children }: { role: Role; path: string; connection?: string; children: ReactNode }) {
  return (
    <ShellPreview
      options={{ role, rail: false, long: false, read: true, pending: 0, signedOut: false, path, badge: '0', connection }}
      content={children}
    />
  )
}

const actions: LessonPageActions = {
  onReschedule: noop, onCancel: noop, onDuplicate: noop, onUndo: noop, onEditStudents: noop, onChangeTutor: noop, onLinkTopic: asyncNoop, onRetry: noop,
}
const LOCKED = { can_reschedule: false, can_cancel: false, can_edit_students: false, can_change_tutor: false, can_undo: false }

function Wizard({ role, state, connection }: { role: Role; state: string; connection?: string }) {
  const config = WIZARD_STATES[state] ?? WIZARD_STATES['lw-1']
  return (
    <Frame role={role} path="/dashboard/lessons" connection={connection}>
      <LessonsListView
        state={{ kind: 'ready', list: list(ROWS) }} filters={emptyLessonFilters} canSchedule canCreateCourse showTutors={role === 'admin'}
        tutors={TUTORS} students={STUDENTS} courses={COURSES} pathname="/dashboard/lessons" search="" onFiltersChange={noop} onRetry={noop} onNew={noop}
      />
      <NewLessonWizard
        open
        data={wizardData(config.data)}
        viewerId="t-1"
        askTutor={role === 'admin'}
        canCreateCourse={role !== 'tutor'}
        onClose={noop}
        onCreated={noop}
        onCourseChange={noop}
        onRetryCourses={noop}
        create={async () => ({ first_lesson_id: 'l-new', count: 1 })}
        checkClashes={async () => ({ occurrences: 1, clashes: [] })}
        {...config.props}
      />
    </Frame>
  )
}

const detail = (over: Partial<LessonDetail> = {}): LessonDetail => fixtureDetail({
  id: 'l-1',
  students: { count: 2, items: [{ ...ALEX, has_email: true, timezone: null }, { ...CASEY, has_email: false, timezone: null }] },
  activity: [{ id: 'a-1', event: 'created', at: at(1, 9), actor: PRIYA, details: {} }],
  ...over,
})

function pageDetail(state: string): LessonDetail {
  switch (state) {
    case 'lp-01-plan': case 'lp-01-plan-empty': case 'lp-01-objectives': return detail({ topic: { id: 'p-1', title: 'Factorising' }, objectives: [{ id: 'o-1', text: 'Factorise a quadratic with a leading coefficient of 1' }, { id: 'o-2', text: 'Check the factors by expanding' }] })
    case 'lp-01-series': return detail({ series: { id: 'sr-1', position: 3, total: 10, following: 7 }, occurrence_date: '2037-03-02' })
    case 'lp-01-zones': return detail({ students: { count: 2, items: [{ ...ALEX, has_email: true, timezone: null }, { ...CASEY, has_email: false, timezone: 'Europe/London' }] } })
    case 'lp-01-notes': return detail({ notes: { body: 'Start with the homework from last week.\nCasey finds factorising hard.', updated_at: at(1, 11), updated_by: PRIYA } })
    case 'lp-02-starting': return detail({ starting_soon: true })
    case 'lp-02-live': return detail({ status: 'live', permissions: { ...LOCKED, can_edit_students: true } })
    case 'lp-04-not-held': return detail({ status: 'not_held' })
    case 'lp-03-overnight': return detail({ scheduled_at: at(2, 22), ends_at: at(3, 0), duration_minutes: 120 })
    case 'lp-02-not-held': return detail({ status: 'not_held', activity: [{ id: 'a-1', event: 'created', at: at(1, 9), actor: PRIYA, details: {} }] })
    case 'lp-02-awaiting': case 'lp-02-awaiting-nobody': case 'lp-02-awaiting-loading': case 'lp-02-awaiting-error': case 'lp-02-missed-dialog':
      return detail({ status: 'awaiting_summary', permissions: LOCKED })
    case 'lp-02-missed': return detail({ status: 'missed', permissions: LOCKED })
    case 'lp-02-closed': return detail({ status: 'complete', permissions: LOCKED })
    case 'lp-02-cancelled': return detail({ status: 'cancelled', cancelled_at: at(1, 9), permissions: LOCKED, activity: [{ id: 'a-2', event: 'cancelled', at: at(1, 9), actor: PRIYA, details: { reason: 'Tutor unwell' } }, { id: 'a-1', event: 'created', at: at(1, 8), actor: PRIYA, details: {} }] })
    case 'lp-02-cancelled-undo': return detail({ status: 'cancelled', cancelled_at: at(1, 9), permissions: { ...LOCKED, can_undo: true } })
    case 'lp-02-complete': return detail({ status: 'complete', permissions: LOCKED })
    case 'lp-02-session': case 'lp-02-session-loading': case 'lp-02-session-error': case 'lp-02-session-not-recorded':
      return detail({ status: 'complete', permissions: LOCKED })
    default: return detail()
  }
}

/** Each student's personal link (05 LP-05). Casey has no email, so only Copy and WhatsApp. */
const LINKS: Record<string, LinkItem> = {
  's-1': { student_id: 's-1', name: 'Alex Thompson', url: 'https://kanvise.com/l/7Kp2mQ9x', whatsapp_url: null, email_url: 'mailto:?subject=Your%20lesson%20link', other_device_opened_at: null, shared_at: at(1, 9) },
  's-2': { student_id: 's-2', name: 'Casey Davis', url: 'https://kanvise.com/l/Qw4n8Rz1', whatsapp_url: 'https://wa.me/?text=Your%20lesson%20link', email_url: null, other_device_opened_at: null, shared_at: null },
}

function linksFor(state: string): StudentLinksState | undefined {
  if (!state.startsWith('lp-05') && state !== 'lp-01' && state !== 'lp-02-live') return undefined
  const kind = state === 'lp-05-loading' ? 'loading' : state === 'lp-05-error' ? 'error' : 'ready'
  const items = state === 'lp-05-other-device' ? { ...LINKS, 's-1': { ...LINKS['s-1'], other_device_opened_at: at(2, 15) } } : LINKS
  return { kind, items, online: state !== 'lp-05-offline', onRetry: noop, onShared: noop, onNewLink: asyncNoop, onRemove: noop }
}

/** The Summary tab and banner (08 SM-05, SM-06, SM-07). */
function summaryFor(state: string): SummaryQuery {
  if (state === 'lp-02-awaiting-loading') return { kind: 'loading' }
  if (state === 'lp-02-awaiting-error') return { kind: 'error' }
  if (state === 'lp-02-awaiting-nobody' || state === 'lp-02-missed-dialog') return { kind: 'ready', data: fixtureSummary({ nobody_came: true }) }
  if (state === 'lp-02-closed') return { kind: 'ready', data: fixtureSummary({ state: 'closed', closed: { reason: 'trial', note: null } }) }
  if (state === 'lp-02-missed') return { kind: 'ready', data: fixtureSummary({ state: 'missed', missed: { let_know: false } }) }
  if (state === 'lp-02-complete') return { kind: 'ready', data: fixtureComplete() }
  return { kind: 'ready', data: fixtureSummary() }
}

function sessionFor(state: string): SessionTabState | null {
  if (!state.startsWith('lp-02-session')) return null
  if (state === 'lp-02-session-loading') return { kind: 'loading' }
  if (state === 'lp-02-session-error') return { kind: 'error' }
  if (state === 'lp-02-session-not-recorded') return { kind: 'ready', detail: recordingDetail({ state: { kind: 'not_recorded_consent', missing_names: ['Casey Davis'] }, missing_students: [{ id: 's-2', name: 'Casey Davis' }] }) }
  return { kind: 'ready', detail: recordingDetail() }
}

const SUMMARY_LESSON = detail({ status: 'awaiting_summary', topic: { id: 'p-1', title: 'Factorising' }, permissions: LOCKED })

function summaryDraft(data: ReturnType<typeof fixtureSummary>): Draft {
  return {
    ...draftFrom(data),
    topicIds: ['p-1', 'p-2'],
    wentWell: 'Set up both equations without help.',
    workOn: 'Slow down on the subtracting step.',
    marks: { 'p-1:s-1': 'needs_more_work' },
  }
}

function SummaryPreview({ state }: { state: string }) {
  const complete = state === 'sm-04-complete'
  const data = complete ? fixtureComplete() : fixtureSummary()
  const lesson = complete ? detail({ status: 'complete', topic: { id: 'p-1', title: 'Factorising' }, permissions: LOCKED }) : SUMMARY_LESSON
  const draft = summaryDraft(data)
  const view = viewFor(draft, data, 's-1', lesson.topic?.title ?? lesson.title, 'Mon 2 Mar')
  const editorState = state === 'sm-01-loading' ? { kind: 'loading' as const }
    : state === 'sm-01-error' ? { kind: 'error' as const }
      : { kind: 'ready' as const, data, lesson }
  return (
    <Frame role="admin" path="/dashboard/lessons/l-1/summary">
      <SummaryEditorView
        state={editorState}
        draft={draft}
        onDraft={() => undefined}
        saveState="saved"
        savedAt={new Date('2037-03-02T17:00:00Z')}
        online
        onRetrySave={noop}
        onRetry={noop}
        problem={null}
        completing={false}
        onComplete={noop}
        onNoSummary={noop}
        notes={<p className="whitespace-pre-wrap text-dashboard-foreground">Start with the homework from last week.
Casey finds factorising hard.</p>}
      />
      {state === 'sm-04-preview' ? <SummaryPreviewDialog open onClose={noop} view={view} onComplete={noop} complete={false} /> : null}
    </Frame>
  )
}

function StudentSummaryPreview() {
  const lesson = studentDetailOf(STUDENT_PAST[0], {
    status: 'complete',
    topic: { id: 'p-1', title: 'Factorising' },
    summary: {
      completed_at: '2037-03-02T17:00:00Z',
      edited_at: null,
      went_well: 'You set up both equations without help.',
      work_on: 'Slow down on the subtracting step.',
      covered: [
        { topic_id: 'p-1', title: 'Factorising', mark: 'needs_more_work' },
        { topic_id: 'p-2', title: 'Graphs', mark: null },
      ],
      extra_covered: ['Checking by substitution'],
      homework: [],
    },
  })
  return (
    <StudentShellFrame accountName="Chen Maths" personName="Casey Davis" unread={0} pathname="/dashboard/student/lessons/l-1">
      <StudentLessonView state={{ kind: 'ready', lesson }} onRetry={noop} zone="Africa/Lagos" />
    </StudentShellFrame>
  )
}

function Page({ role, state, connection }: { role: Role; state: string; connection?: string }) {
  const session = sessionFor(state)
  const [tab, setTab] = useState<LessonTabId | null>(state === 'lp-01-notes' ? 'notes' : state.startsWith('lp-01-plan') ? 'plan' : session ? 'session' : null)
  const summary = summaryFor(state)
  const shown = pageDetail(state)
  const pageState: LessonPageState = state === 'lp-loading' ? { kind: 'loading' } : state === 'lp-error' || state === 'lp-offline' ? { kind: 'error' } : state === 'lp-not-found' ? { kind: 'notFound' } : { kind: 'ready', lesson: shown }
  const course = fixtureCourse()
  return (
    <Frame role={role} path="/dashboard/lessons/l-1" connection={state === 'lp-offline' ? 'offline' : connection}>
      <LessonPageView
        state={pageState}
        actions={actions}
        tab={tab}
        onTab={setTab}
        plan={state === 'lp-01-objectives' || state === 'lp-01' || state.startsWith('lp-01-plan') ? PLAN : null}
        lessonPlanSlot={state.startsWith('lp-01-plan') ? <PlanPreview empty={state === 'lp-01-plan-empty'} /> : undefined}
        viewerIsAdmin={role !== 'tutor'}
        zone="Europe/London"
        links={linksFor(state)}
        banner={shown.status === 'awaiting_summary' || shown.status === 'missed' ? <SummaryBanner lesson={shown} summary={summary} replacementHref="/dashboard/lessons?new=1&course=c-1" onMarkMissed={noop} onNoSummary={noop} /> : undefined}
        summary={<SummaryTabContent lesson={shown} summary={summary} replacementHref="/dashboard/lessons?new=1&course=c-1" onRetry={noop} onReview={noop} onCopy={noop} onExportPdf={noop} topicHref={(id) => `/dashboard/courses/c-1?tab=plan#topic-${id}`} />}
        session={session ? <SessionTabView state={session} zone="Europe/London" onRetry={noop} onWatch={noop} onDelete={role === 'tutor' ? undefined : noop} online={state !== 'lp-02-session-offline'} /> : undefined}
      />
      <RescheduleDialog
        open={state.startsWith('lp-03')}
        lesson={state === 'lp-03-series' ? detail({ series: { id: 'sr-1', position: 3, total: 10, following: 7 } }) : shown}
        viewerId="t-1"
        onClose={noop}
        onMoved={noop}
        preview={{
          clash: state === 'lp-03-clash' ? { kind: 'ready', clashes: [CLASH], occurrences: 1 } : { kind: 'ready', clashes: [], occurrences: 1 },
          failure: state === 'lp-03-failed',
          offline: state === 'lp-03-offline',
        }}
      />
      <CancelLessonDialog
        open={state.startsWith('lp-04')}
        lesson={state === 'lp-04-series' ? detail({ series: { id: 'sr-1', position: 3, total: 10, following: 7 } }) : shown}
        onClose={noop}
        onCancelled={noop}
        preview={{ failure: state === 'lp-04-failed' }}
      />
      <MarkMissedDialog open={state === 'lp-02-missed-dialog'} names="Alex and Casey" tutorName="Priya" onClose={noop} onConfirm={asyncNoop} />
      <EditLessonStudentsDialog open={state === 'lp-students'} lesson={shown} course={course} state="ready" onRetry={noop} onClose={noop} onSaved={noop} />
      <ChangeLessonTutorDialog open={state === 'lp-tutor'} lesson={shown} course={course} state="ready" onRetry={noop} onClose={noop} onSaved={noop} />
      <HandOffLessonsDialog
        open={state === 'lp-handoff'}
        course={{ id: 'c-1', name: 'Algebra 1' }}
        tutor={SAM}
        otherTutors={[{ id: 't-1', name: 'Priya Shah' }]}
        onClose={noop}
        onMoved={asyncNoop}
        read={async () => ({ ...list([ROWS[0], ROWS[1], ROWS[4]]), pageCount: 1 })}
        change={async () => ({ lesson_ids: [] })}
      />
    </Frame>
  )
}

export function LessonsPreview({ role, state, connection }: { role: Role; state: string; connection?: string }) {
  if (state === 'sm-05') return <StudentSummaryPreview />
  if (state.startsWith('sm-')) return <SummaryPreview state={state} />
  if (state.startsWith('lw-')) return <Wizard role={role} state={state} connection={connection} />
  if (state.startsWith('lp-')) return <Page role={role} state={state} connection={connection} />

  let listState: LessonsListState = { kind: 'ready', list: list(ROWS) }
  let filters: LessonFilters = emptyLessonFilters
  let canCreateCourse = role !== 'tutor'
  if (state === 'll-01-loading') listState = { kind: 'loading' }
  else if (state === 'll-01-error') listState = { kind: 'error' }
  else if (state === 'll-01-no-results') { listState = { kind: 'ready', list: list([]) }; filters = { ...emptyLessonFilters, q: 'chem' } }
  else if (state === 'll-01-stale') listState = { kind: 'ready', list: list(ROWS), refreshFailed: true }
  else if (state === 'll-01-truncated') listState = { kind: 'ready', list: list(ROWS, { truncated: true }) }
  else if (state === 'll-01-sorted') { listState = { kind: 'ready', list: list([...ROWS].sort((a, b) => a.title.localeCompare(b.title))) }; filters = { ...emptyLessonFilters, sort: 'lesson' } }
  else if (state === 'll-01-tab-awaiting') { listState = { kind: 'ready', list: list([], { counts: { ...COUNTS, awaiting_summary: 0 } }) }; filters = { ...emptyLessonFilters, tab: 'awaiting_summary' } }
  else if (state === 'll-01-tab-not-held') { listState = { kind: 'ready', list: list([], { counts: { ...COUNTS, not_held: 0 } }) }; filters = { ...emptyLessonFilters, tab: 'not_held' } }
  else if (state === 'll-01-empty') listState = { kind: 'ready', list: list([], { hasLessons: false, counts: { ...COUNTS, all: 0, upcoming: 0, awaiting_summary: 0, not_held: 0, cancelled: 0 } }) }
  else if (state === 'll-01-empty-no-course') listState = { kind: 'ready', list: list([], { hasLessons: false, hasCourses: false }) }
  if (state === 'll-01-empty-no-course' && role === 'tutor') canCreateCourse = false
  return (
    <Frame role={role} path="/dashboard/lessons" connection={connection}>
      <LessonsListView
        state={listState}
        filters={filters}
        canSchedule={state !== 'll-01-empty-no-course'}
        canCreateCourse={canCreateCourse}
        showTutors={role === 'admin'}
        tutors={TUTORS}
        students={STUDENTS}
        courses={COURSES}
        pathname="/dashboard/lessons"
        search=""
        onFiltersChange={noop}
        onRetry={noop}
        onNew={noop}
      />
    </Frame>
  )
}

const PREVIEW_PLAN = {
  objectives: ['Factorise quadratics of the form x² + bx + c', 'Check factors by expanding the brackets', 'Spot when a quadratic does not factorise over the integers'],
  timed_structure: [
    { title: 'Warm-up', minutes: 10, details: 'Times tables for factor pairs; two quick expand-the-brackets questions.' },
    { title: 'Worked examples', minutes: 15, details: 'Three examples, building from b and c both positive to a negative c.' },
    { title: 'Guided practice', minutes: 20, details: 'Students work through six questions; tutor checks after every two.' },
    { title: 'Exit check', minutes: 15, details: 'Two questions on their own, then pick next topic together.' },
  ],
  activities: ['Factor-pair matching cards', 'Error spotting: find the wrong factorisation'],
  check_for_understanding: ['Factorise x² + 5x + 6', 'Why does x² + x + 1 not factorise?'],
}

/** Design preview only: the lesson plan panel with Kavi on and a kept plan in this browser. */
function PlanPreview({ empty }: { empty: boolean }) {
  const [client] = useState(() => {
    const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } })
    queryClient.setQueryData(kaviQueryKeys.availability(getActiveAccountId()), { configured: true, features: { lesson_plan: true } })
    queryClient.setQueryData(['lesson-plan', getActiveAccountId() ?? null, 'l-1'], empty ? null : { plan: PREVIEW_PLAN, source: 'kavi', kavi_draft_id: 'd-1', edited: false, updated_at: '2037-03-01T10:00:00Z' })
    return queryClient
  })
  return <QueryClientProvider client={client}><KaviLessonPlanPanel lessonId="l-1" canEdit hasLinkedTopic /></QueryClientProvider>
}
