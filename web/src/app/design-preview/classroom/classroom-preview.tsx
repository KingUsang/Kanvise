'use client'

import { useEffect, useState } from 'react'
import { fixtureDetail } from '@/components/dashboard/lessons/lesson-fixtures'
import type { LessonAttendance, LinkItem, StaffClassroomState } from '@/lib/classroom-api'
import type { LessonDetail } from '@/lib/lessons-api'
import AdminJoinDialog from '@/app/class/[id]/AdminJoinDialog'
import ClassroomLayout from '@/app/class/[id]/ClassroomLayout'
import LessonTools, { type ToolsPreview } from '@/app/class/[id]/LessonTools'
import { NoSummaryDialog, StudentLessonEnded, TutorLessonEnded, type TutorEndedView } from '@/app/class/[id]/LessonEnded'
import PreEntry, { type PreEntryView } from '@/app/class/[id]/PreEntry'
import ReportConcern from '@/app/class/[id]/ReportConcern'
import StudentBar from '@/app/class/[id]/StudentBar'
import StudentWaiting, { type StudentWaitingView } from '@/app/class/[id]/StudentWaiting'
import type { LessonToolsModel, Load, ToolsRole } from '@/app/class/[id]/useLessonTools'

type Role = 'independent' | 'admin' | 'tutor' | 'student'

const noop = () => undefined
const asyncNoop = async () => undefined
const STARTS = '2037-03-02T16:00:00.000Z'
const ENDS = '2037-03-02T17:00:00.000Z'
const TZ = 'Africa/Lagos'
const LESSON = { title: 'Quadratic equations', startsAt: STARTS, endsAt: ENDS, timezone: TZ }
const WAITING_LESSON = { title: 'Quadratic equations', startsAt: STARTS, endsAt: ENDS, timezone: TZ, tutorFirstName: 'Michael', recorded: true }
const RECORDED = { decision: 'recorded' as const, missing_names: [], message: 'This lesson will be recorded.' }
const MISSING = { decision: 'consent_missing' as const, missing_names: ['Casey'], message: "This lesson won't be recorded: Casey hasn't consented." }

const person = (id: string, first: string, last: string) => ({ id, first_name: first, last_name: last })
const detail = (over: Partial<LessonDetail> = {}): LessonDetail => fixtureDetail({
  id: 'l-1', title: 'Quadratic equations', scheduled_at: STARTS, ends_at: ENDS, timezone: TZ, topic: { id: 'p-1', title: 'Factorising quadratics' },
  tutor: person('t-1', 'Michael', 'Chen'),
  students: { count: 2, items: [{ ...person('s-1', 'Alex', 'Thompson'), has_email: true, timezone: null }, { ...person('s-2', 'Casey', 'Davis'), has_email: true, timezone: null }] },
  objectives: [{ id: 'o-1', text: 'Factorise a quadratic with a leading 1' }, { id: 'o-2', text: 'Solve by factorising' }, { id: 'o-3', text: 'Check solutions by substitution' }],
  ...over,
})
const links = (over: Partial<LinkItem> = {}): LinkItem[] => [
  { student_id: 's-1', name: 'Alex Thompson', url: 'https://app.example/join/lesson/aaa', whatsapp_url: 'https://wa.me/2348012345678', email_url: 'mailto:alex@example.com', other_device_opened_at: null },
  { student_id: 's-2', name: 'Casey Davis', url: 'https://app.example/join/lesson/bbb', whatsapp_url: null, email_url: 'mailto:casey@example.com', other_device_opened_at: null, ...over },
]
const stateOf = (over: Record<string, unknown> = {}, toAdmins = true): StaffClassroomState => ({
  state: 'ready', students_can_join_from: null, recording: RECORDED, waiting: [], admin_mode: null, viewer: 'tutor', concern_to_admins: toAdmins, lesson_started_at: null, lesson_ended_at: null, ...over,
}) as StaffClassroomState
const attendance = (rows: LessonAttendance['rows'] = []): LessonAttendance => ({ rows, people: { kind: 'all_joined', count: 2 }, missing_consent: null })
const row = (over: Partial<LessonAttendance['rows'][number]>): LessonAttendance['rows'][number] => ({
  person_id: 's-1', name: 'Alex', role: 'student', deleted: false, status: 'attended', first_joined_at: '2037-03-02T16:01:00.000Z', last_left_at: null, seconds_connected: 600, ...over,
})
const ready = <T,>(data: T): Load<T> => ({ status: 'ready', data, error: null })

function model(over: Partial<LessonToolsModel> & { role?: ToolsRole } = {}): LessonToolsModel {
  const role = over.role ?? 'tutor'
  return {
    classId: 'l-1', role, readOnly: role === 'watch', online: true,
    lesson: ready(detail()), state: stateOf(), attendance: attendance(), links: links(), refreshFailed: false,
    lastLesson: { status: 'idle', data: null, error: null }, loadLast: asyncNoop, action: { busy: null, error: null }, reminded: {},
    notes: { text: '', status: 'idle', set: noop, retry: asyncNoop },
    ticks: new Set<string>(), toggleTick: noop, start: async () => true, end: asyncNoop, remind: async () => true, newLink: async () => true, leadTheRoom: asyncNoop,
    concern: asyncNoop, reload: noop,
    ...over,
  } as LessonToolsModel
}

const running = (over: Record<string, unknown> = {}, toAdmins = true) => stateOf({ state: 'running', lesson_started_at: new Date(Date.now() - 12 * 60_000).toISOString(), ...over }, toAdmins)

type ToolsCase = { model: LessonToolsModel; preview?: ToolsPreview }

function toolsCase(id: string, role: Role): ToolsCase | null {
  const toAdmins = role !== 'independent'
  const base = (over: Partial<LessonToolsModel> = {}) => model({ state: stateOf({}, toAdmins), ...over })
  const live = (over: Partial<LessonToolsModel> = {}, stateOver: Record<string, unknown> = {}) => base({
    state: running(stateOver, toAdmins),
    attendance: attendance([row({ person_id: 's-1', name: 'Alex' }), row({ person_id: 't-1', name: 'Michael', role: 'tutor' })]),
    ...over,
  })
  switch (id) {
    case 'cr-03': return { model: base() }
    case 'cr-03-running': return { model: live() }
    case 'cr-03-welcome': return { model: base(), preview: { welcome: true } }
    case 'cr-03-end-confirm': return { model: live(), preview: { confirmEnd: true } }
    case 'cr-03-notes': return { model: live({ notes: { text: 'Elimination method, Q1-6. Good on setting up equations.', status: 'idle', set: noop, retry: asyncNoop } }), preview: { view: 'notes' } }
    case 'cr-03-notes-saved': return { model: live({ notes: { text: 'Elimination method, Q1-6.', status: 'saved', set: noop, retry: asyncNoop } }), preview: { view: 'notes' } }
    case 'cr-03-notes-offline': return { model: live({ online: false, notes: { text: 'Elimination method, Q1-6.', status: 'offline', set: noop, retry: asyncNoop } }), preview: { view: 'notes' } }
    case 'cr-03-notes-error': return { model: live({ notes: { text: 'Elimination method, Q1-6.', status: 'error', set: noop, retry: asyncNoop } }), preview: { view: 'notes' } }
    case 'cr-03-plan': return { model: live(), preview: { view: 'plan' } }
    case 'cr-03-plan-empty': return { model: live({ lesson: ready(detail({ topic: null, objectives: [] })) }), preview: { view: 'plan' } }
    case 'cr-03-last': return { model: live({ lastLesson: ready({ lesson: { id: 'l-0', title: 'Factorising', scheduled_at: '2037-02-24T16:00:00.000Z', timezone: TZ }, summary: { text: 'Good on factors of 6 and 12.\nStill mixing up signs when the middle term is negative.' } }) }), preview: { view: 'last' } }
    case 'cr-03-last-empty': return { model: live({ lastLesson: ready({ lesson: null, summary: null }) }), preview: { view: 'last' } }
    case 'cr-03-last-no-summary': return { model: live({ lastLesson: ready({ lesson: { id: 'l-0', title: 'Factorising', scheduled_at: '2037-02-24T16:00:00.000Z', timezone: TZ }, summary: null }) }), preview: { view: 'last' } }
    case 'cr-03-last-loading': return { model: live({ lastLesson: { status: 'loading', data: null, error: null } }), preview: { view: 'last' } }
    case 'cr-03-last-error': return { model: live({ lastLesson: { status: 'error', data: null, error: "We couldn't load the last lesson." } }), preview: { view: 'last' } }
    case 'cr-03-loading': return { model: base({ lesson: { status: 'loading', data: null, error: null }, state: null }) }
    case 'cr-03-error': return { model: base({ lesson: { status: 'error', data: null, error: "We couldn't load this lesson." }, state: null }) }
    case 'cr-03-offline': return { model: live({ online: false }) }
    case 'cr-03-empty': return { model: base({ lesson: ready(detail({ objectives: [], topic: null, students: { count: 0, items: [] } })), links: [] }) }
    case 'cr-03-elsewhere': return { model: live({ links: links({ other_device_opened_at: '2037-03-02T16:05:00.000Z' }) }) }
    case 'cr-03-alerts': return { model: base(), preview: { alerts: true } }
    case 'cr-03-consent': return { model: live({}, { recording: MISSING }) }
    case 'cr-03-admin-lead': return { model: live({ role: 'lead', state: running({ viewer: 'admin', admin_mode: 'lead' }, true) }) }
    case 'cr-03-admin-watch': return { model: live({ role: 'watch', readOnly: true, state: running({ viewer: 'admin', admin_mode: 'watch' }, true), attendance: attendance([row({ person_id: 's-1', name: 'Alex' }), row({ person_id: 'a-1', name: 'Chidi', role: 'admin_watch', first_joined_at: '2037-03-02T16:02:00.000Z' })]) }) }
    case 'cr-03-admin-present': return { model: live({ attendance: attendance([row({ person_id: 's-1', name: 'Alex' }), row({ person_id: 'a-1', name: 'Chidi', role: 'admin_watch', first_joined_at: '2037-03-02T16:02:00.000Z' })]) }) }
    default: return null
  }
}

const PRE: Record<string, PreEntryView> = {
  'cr-01': { kind: 'ready', joinFrom: null, recording: RECORDED, canStart: true },
  'cr-01-loading': { kind: 'loading' },
  'cr-01-offline': { kind: 'offline' },
  'cr-01-unavailable': { kind: 'unavailable' },
  'cr-01-not-found': { kind: 'not_found' },
  'cr-01-opens-later': { kind: 'ready', joinFrom: '2037-03-02T15:45:00.000Z', recording: RECORDED, canStart: true },
  'cr-01-consent': { kind: 'ready', joinFrom: null, recording: MISSING, canStart: true },
  'cr-01-consent-why': { kind: 'ready', joinFrom: null, recording: MISSING, canStart: true },
  'cr-01-no-recording': { kind: 'ready', joinFrom: null, recording: { decision: 'recording_off', missing_names: [], message: null }, canStart: true },
  'cr-01-ended': { kind: 'ended' },
  'cr-01-cancelled': { kind: 'cancelled' },
  'cr-01-auto-ended': { kind: 'ended_automatically', endedAt: '2037-03-02T16:42:00.000Z' },
}

const WAIT: Record<string, StudentWaitingView> = {
  'cr-02': { kind: 'waiting', runningLate: false },
  'cr-02-late': { kind: 'waiting', runningLate: true },
  'cr-02-opens-later': { kind: 'opens_later', opensAt: '2037-03-02T15:45:00.000Z' },
  'cr-02-loading': { kind: 'loading' },
  'cr-02-offline': { kind: 'offline' },
  'cr-02-error': { kind: 'error', message: "We can't open your lesson right now. Try again in a minute.", canRetry: true },
  'cr-02-link-replaced': { kind: 'error', message: 'This link was replaced. Ask your tutor for the new one.' },
  'cr-02-elsewhere': { kind: 'open_elsewhere' },
  'cr-02-going-in': { kind: 'going_in' },
  'cr-02-left': { kind: 'left' },
  'cr-02-ended': { kind: 'ended' },
  'cr-02-cancelled': { kind: 'cancelled' },
  'cr-02-sign-in': { kind: 'sign_in', href: '/auth/login' },
}

const ENDED_ROWS = [row({ person_id: 's-1', name: 'Casey', seconds_connected: 56 * 60 }), row({ person_id: 's-2', name: 'Sam', status: 'late', seconds_connected: 41 * 60 })]
const ENDED: Record<string, TutorEndedView> = {
  'cr-07': { kind: 'ready', attendance: attendance(ENDED_ROWS), durationSeconds: 58 * 60, closed: false, recorded: true },
  'cr-07-late': { kind: 'ready', attendance: attendance(ENDED_ROWS), durationSeconds: 58 * 60, closed: false, recorded: false },
  'cr-07-nobody': { kind: 'ready', attendance: attendance([]), durationSeconds: 3 * 60, closed: false, recorded: false },
  'cr-07-loading': { kind: 'loading' },
  'cr-07-error': { kind: 'error', message: "We couldn't load who came." },
  'cr-07-complete': { kind: 'ready', attendance: attendance(ENDED_ROWS), durationSeconds: 58 * 60, closed: true, recorded: false },
}

function RoomStub({ label }: { label: string }) {
  return <div className="flex h-full min-h-[240px] items-center justify-center bg-[#0f0d26] font-sans text-sm text-[#8d88b8]">{label}</div>
}

function Layout({ tools, open }: { tools: ToolsCase; open: boolean }) {
  // Opened after mount: a sheet that is open in the server HTML would not match the client.
  const [toolsOpen, setToolsOpen] = useState(false)
  useEffect(() => { if (open) setToolsOpen(true) }, [open])
  return (
    <ClassroomLayout tools={<LessonTools model={tools.model} preview={tools.preview ?? {}} />} toolsOpen={toolsOpen} onToolsOpenChange={setToolsOpen}>
      <RoomStub label="PlugNMeet room (preview)" />
    </ClassroomLayout>
  )
}

function StudentRoom({ admin, consent }: { admin: boolean; consent: boolean }) {
  return (
    <ClassroomLayout tools={null} toolsOpen={false} onToolsOpenChange={noop} bar={
      <StudentBar title="Quadratic equations" recorded={!consent} adminLine={admin ? 'Chidi (admin) is watching' : null} onReportConcern={noop} onLeave={noop} />
    }>
      <RoomStub label="PlugNMeet room (preview)" />
    </ClassroomLayout>
  )
}

export function ClassroomPreview({ role, state, open = false }: { role: Role; state: string; open?: boolean }) {
  const toAdmins = role !== 'independent'
  const asyncOk = async () => undefined
  if (state in PRE) return <PreEntryCase view={PRE[state]} why={state === 'cr-01-consent-why'} />
  if (state in WAIT) return <StudentWaiting lesson={WAITING_LESSON} view={WAIT[state]} onRetry={noop} onJoinHere={noop} onCancel={noop} />
  if (state in ENDED) return <TutorLessonEnded lessonId="l-1" view={ENDED[state]} onRetry={noop} onClose={asyncOk} />
  if (state === 'cr-07-no-summary') return <><TutorLessonEnded lessonId="l-1" view={ENDED['cr-07']} onClose={asyncOk} /><NoSummaryDialog onCancel={noop} onConfirm={asyncOk} /></>
  if (state === 'cr-08') return <StudentLessonEnded tutorName="Michael" />
  if (state === 'cr-04' || state === 'cr-04-admin' || state === 'cr-04-consent') return <StudentRoom admin={state === 'cr-04-admin'} consent={state === 'cr-04-consent'} />
  if (state === 'cr-05' || state === 'cr-05-back') {
    const bannerText = state === 'cr-05' ? 'Reconnecting…' : "You're back."
    return <div className="relative h-[100dvh]"><RoomStub label="PlugNMeet room (preview)" /><div role="status" className="absolute inset-x-0 top-0 flex justify-center px-3 pt-2 font-sans"><p className={`rounded-lg px-4 py-2 text-sm font-semibold text-white shadow-lg ${state === 'cr-05' ? 'bg-[#1b1840]' : 'bg-[#1e5d3a]'}`}>{bannerText}</p></div></div>
  }
  if (state === 'cr-09' || state === 'cr-09-no-watch') {
    return <><PreEntry lessonId="l-1" lesson={LESSON} view={{ kind: 'loading' }} /><AdminJoinDialog tutorName="Michael" tutorInRoom={state === 'cr-09'} onJoin={noop} onCancel={noop} /></>
  }
  if (state === 'cr-13') {
    return <><RoomStub label="PlugNMeet room (preview)" /><ReportConcern toAdmins={toAdmins} send={asyncOk} onClose={noop} /></>
  }
  const tools = toolsCase(state, role)
  if (tools) return <Layout tools={tools} open={open} />
  return <main className="p-6 font-sans text-sm">Unknown state: {state}</main>
}

function PreEntryCase({ view, why }: { view: PreEntryView; why: boolean }) {
  return <PreEntry lessonId="l-1" lesson={LESSON} view={view} onStart={noop} onEnter={noop} onRestart={noop} onRetry={noop} initialWhy={why} />
}
