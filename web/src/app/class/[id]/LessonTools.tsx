'use client'

import { useEffect, useId, useState, type ReactNode } from 'react'
import { Dialog } from '@/components/ui/dialog'
import { Tooltip } from '@/components/ui/tooltip'
import { enableBrowserPush } from '@/lib/push-notifications'
import { createClient } from '@/lib/supabase/client'
import type { LessonToolsModel } from './useLessonTools'
import { useToolsLayout } from './ClassroomLayout'
import ReportConcern from './ReportConcern'
import { buttonBase, clock, dayWord, lightPrimary, lightSecondary } from './classroom-ui'

const WELCOME_KEY = 'kanvise.classroom.welcomed'
const ALERTS_KEY = 'kanvise.classroom.alerts'

function stored(key: string) {
  try { return window.localStorage.getItem(key) } catch { return null }
}
function store(key: string, value: string) {
  try { window.localStorage.setItem(key, value) } catch { /* private mode: it will ask again next visit */ }
}

/** "Casey", "Casey and Sam", "Casey, Sam and Ola" (the API's own wording for consent). */
export function nameList(names: string[]) {
  if (names.length <= 1) return names[0] ?? ''
  return `${names.slice(0, -1).join(', ')} and ${names[names.length - 1]}`
}

function useNow(everyMs = 30_000) {
  // Starts at 0 so the server and the first client render agree; the clock starts once mounted.
  const [now, setNow] = useState(0)
  useEffect(() => {
    setNow(Date.now())
    const timer = window.setInterval(() => setNow(Date.now()), everyMs)
    return () => window.clearInterval(timer)
  }, [everyMs])
  return now
}

const row = 'dashboard-press flex min-h-11 w-full items-center gap-3 rounded-lg px-3 text-left text-sm font-medium text-[#27242d] hover:bg-[#f2f0f4] focus-visible:outline focus-visible:outline-2 focus-visible:outline-[#312783] dark:text-[#ece9fb] dark:hover:bg-[#26225a] dark:focus-visible:outline-[#a9a2f0]'
const iconButton = 'dashboard-press inline-flex h-11 w-11 items-center justify-center rounded-lg text-[#474551] hover:bg-[#f2f0f4] focus-visible:outline focus-visible:outline-2 focus-visible:outline-[#312783] dark:text-[#cfcaf8] dark:hover:bg-[#26225a] dark:focus-visible:outline-[#a9a2f0]'
const smallAction = 'dashboard-press inline-flex min-h-11 items-center justify-center rounded-lg border border-[#d8d3d0] bg-white px-3 text-sm font-medium text-[#312783] hover:bg-[#f2f0f4] focus-visible:outline focus-visible:outline-2 focus-visible:outline-[#312783] disabled:opacity-60 dark:border-[#3a3580] dark:!bg-[#26225a] dark:text-[#ece9fb] dark:hover:!bg-[#312783]'

function Card({ title, children, id }: { title: string; children: ReactNode; id?: string }) {
  return (
    <section id={id} aria-label={title} className="rounded-xl border border-[#e5e1dd] bg-white p-4 dark:border-[#3a3580] dark:!bg-[#1b1840]">
      <h3 className="text-xs font-medium uppercase tracking-wider text-[#66616c] dark:text-[#b9b3f0]">{title}</h3>
      <div className="mt-3">{children}</div>
    </section>
  )
}

function Panel({ title, onBack, children }: { title: string; onBack: () => void; children: ReactNode }) {
  return (
    <section aria-label={title} className="animate-dashboard-step-forward pb-8">
      <div className="flex items-center gap-1">
        <button type="button" onClick={onBack} aria-label="Back to Lesson tools" className={iconButton}><span className="material-symbols-outlined" aria-hidden="true">arrow_back</span></button>
        <h2 className="text-base font-medium text-[#27242d] dark:text-white">{title}</h2>
      </div>
      <div className="mt-3">{children}</div>
    </section>
  )
}

function Welcome({ onClose }: { onClose: () => void }) {
  const titleId = useId()
  const rows: Array<[string, string, string]> = [
    ['mic', 'Allow your microphone', 'Your browser asks the first time the room opens. Choose Allow so students can hear you.'],
    ['link', 'Each student has their own link', 'Find them under Students in Lesson tools, so attendance stays accurate.'],
    ['assignment', 'Everything comes back to the lesson page', 'Attendance, your notes and the recording are there when the lesson ends.'],
  ]
  return (
    <Dialog labelledBy={titleId} onClose={onClose} className="animate-dashboard-scrim-in fixed inset-0 z-[100000] grid place-items-center bg-slate-950/60 p-4 backdrop-blur-sm" panelClassName="animate-dashboard-dialog-in w-full max-w-md outline-none">
      <div className="rounded-2xl bg-white p-6 font-sans text-[#27242d] shadow-2xl dark:border dark:border-[#3a3580] dark:!bg-[#1b1840] dark:text-[#ece9fb]">
        <h1 id={titleId} className="text-lg font-medium text-[#27242d] dark:text-white">Welcome to your classroom</h1>
        <ul className="mt-4 space-y-4">
          {rows.map(([icon, text, line]) => (
            <li key={text} className="flex items-start gap-3 text-sm">
              <span className="material-symbols-outlined flex size-8 shrink-0 items-center justify-center rounded-lg bg-[#f2f0f4] text-lg text-[#474551] dark:bg-[#26225a] dark:text-[#cfcaf8]" aria-hidden="true">{icon}</span>
              <span className="min-w-0"><span className="block font-medium">{text}</span><span className="mt-0.5 block leading-5 text-[#66616c] dark:text-[#b9b3f0]">{line}</span></span>
            </li>
          ))}
        </ul>
        <button type="button" onClick={onClose} data-autofocus className={`${lightPrimary} mt-6 w-full`}>Got it</button>
      </div>
    </Dialog>
  )
}

function AlertsTip({ onAnswered }: { onAnswered: () => void }) {
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const turnOn = async () => {
    setBusy(true)
    setError(null)
    try {
      const { data: { session } } = await createClient().auth.getSession()
      if (!session) throw new Error('Your session has expired.')
      await enableBrowserPush(session.access_token)
      store(ALERTS_KEY, 'on')
      onAnswered()
    } catch {
      setError("We couldn't turn on alerts. You can try again in Settings.")
      setBusy(false)
    }
  }
  return (
    <Card title="Alerts">
      <p className="text-sm leading-6 text-[#474551] dark:text-[#cfcaf8]">Get an alert when a student is waiting, even in another tab.</p>
      {error ? <p role="alert" className="mt-2 text-sm text-[#ba1a1a] dark:text-[#ff8a8a]">{error}</p> : null}
      <div className="mt-3 flex flex-wrap gap-2">
        <button type="button" onClick={() => void turnOn()} disabled={busy} className={lightPrimary}>{busy ? 'Turning on…' : 'Turn on alerts'}</button>
        <button type="button" onClick={() => { store(ALERTS_KEY, 'later'); onAnswered() }} className={lightSecondary}>Not now</button>
      </div>
    </Card>
  )
}

function NotesPanel({ model, onBack }: { model: LessonToolsModel; onBack: () => void }) {
  const { notes, readOnly } = model
  const line = notes.status === 'saving' ? 'Saving…' : notes.status === 'saved' ? 'Saved'
    : notes.status === 'offline' ? "You're offline. Your note will save when you're back." : notes.status === 'error' ? "We couldn't save your note." : ''
  return (
    <Panel title="Notes" onBack={onBack}>
      <p className="text-sm leading-6 text-[#474551] dark:text-[#cfcaf8]">Only you, your admins and the course&apos;s tutors can see these. Students never do.</p>
      <label className="mt-3 block">
        <span className="sr-only">Lesson notes</span>
        <textarea
          value={notes.text} onChange={(event) => notes.set(event.target.value)} readOnly={readOnly} rows={12}
          placeholder="e.g. Elimination method, Q1-6. Good on setting up equations. Mixed up signs on Q3 and Q5."
          className="w-full rounded-lg border border-[#8b8580] bg-white p-3 text-base leading-6 text-[#27242d] focus:border-[#312783] focus:outline-none read-only:bg-[#f7f5f4] dark:border-[#4a4590] dark:!bg-[#14112e] dark:text-[#ece9fb] dark:focus:border-[#a9a2f0] dark:read-only:!bg-[#1b1840]"
        />
      </label>
      {readOnly ? <p className="mt-2 text-sm text-[#66616c] dark:text-[#b9b3f0]">You&apos;re watching, so you can read the notes but not change them.</p> : null}
      <p role="status" className="mt-2 flex min-h-6 items-center gap-3 text-sm text-[#474551] dark:text-[#cfcaf8]">
        {line}
        {notes.status === 'error' ? <button type="button" onClick={() => void notes.retry()} className={smallAction}>Try again</button> : null}
      </p>
    </Panel>
  )
}

function PlanPanel({ model, onBack }: { model: LessonToolsModel; onBack: () => void }) {
  const lesson = model.lesson.data
  const href = `/dashboard/lessons/${encodeURIComponent(model.classId)}`
  return (
    <Panel title="Lesson plan" onBack={onBack}>
      {model.lesson.status === 'loading' && !lesson ? <p role="status" className="text-sm text-[#66616c] dark:text-[#b9b3f0]">Loading the plan…</p> : null}
      {model.lesson.status === 'error' && !lesson ? <ErrorLine text={model.lesson.error} onRetry={model.reload} /> : null}
      {lesson ? (
        lesson.topic || lesson.objectives.length > 0 ? (
          <div>
            {lesson.topic ? <p className="text-sm font-medium text-[#27242d] dark:text-white">{lesson.topic.title}</p> : null}
            {lesson.objectives.length > 0 ? (
              <ul className="mt-2 list-disc space-y-1 pl-5 text-sm leading-6 text-[#474551] dark:text-[#cfcaf8]">{lesson.objectives.map((objective) => <li key={objective.id}>{objective.text}</li>)}</ul>
            ) : <p className="mt-2 text-sm text-[#66616c] dark:text-[#b9b3f0]">No objectives for this lesson.</p>}
          </div>
        ) : <p className="text-sm leading-6 text-[#66616c] dark:text-[#b9b3f0]">No lesson plan for this lesson.</p>
      ) : null}
      {model.readOnly ? null : <a href={href} target="_blank" rel="noopener noreferrer" className={`${smallAction} mt-4`}>Edit<span className="sr-only"> (opens the lesson page in a new tab)</span></a>}
    </Panel>
  )
}

function LastPanel({ model, onBack }: { model: LessonToolsModel; onBack: () => void }) {
  const { lastLesson } = model
  const data = lastLesson.data
  return (
    <Panel title="Last lesson" onBack={onBack}>
      {lastLesson.status === 'loading' || lastLesson.status === 'idle' ? <p role="status" className="text-sm text-[#66616c] dark:text-[#b9b3f0]">Loading the last lesson…</p> : null}
      {lastLesson.status === 'error' ? <ErrorLine text={lastLesson.error} onRetry={model.loadLast} /> : null}
      {lastLesson.status === 'ready' && data && !data.lesson ? <p className="text-sm leading-6 text-[#66616c] dark:text-[#b9b3f0]">There is no earlier lesson on this course yet.</p> : null}
      {lastLesson.status === 'ready' && data?.lesson ? (
        <div>
          <p className="text-sm font-medium text-[#27242d] dark:text-white">{data.lesson.title}</p>
          <p className="text-sm text-[#66616c] dark:text-[#b9b3f0]">{dayWord(data.lesson.scheduled_at, data.lesson.timezone, new Date(0))}, {clock(data.lesson.scheduled_at, data.lesson.timezone)}</p>
          {data.summary ? (
            <div className="mt-3"><h3 className="text-sm font-medium text-[#27242d] dark:text-white">Summary</h3><p className="mt-1 whitespace-pre-wrap text-sm leading-6 text-[#474551] dark:text-[#cfcaf8]">{data.summary.text}</p></div>
          ) : <p className="mt-3 text-sm leading-6 text-[#66616c] dark:text-[#b9b3f0]">There is no summary for that lesson yet.</p>}
        </div>
      ) : null}
    </Panel>
  )
}

function ErrorLine({ text, onRetry }: { text: string | null; onRetry: () => void }) {
  return (
    <div role="alert" className="text-sm text-[#ba1a1a] dark:text-[#ff8a8a]">
      <p>{text || 'Something went wrong.'}</p>
      <button type="button" onClick={onRetry} className={`${smallAction} mt-2`}>Try again</button>
    </div>
  )
}

/**
 * CR-03: the Lesson tools panel. The content is the same docked or in a sheet. Nothing from the hidden list is here:
 * no Let {student} know chips, Quick check, Set homework, Add a device or Write summary.
 */
export type ToolsPreview = { view?: 'main' | 'plan' | 'last' | 'notes'; confirmEnd?: boolean; welcome?: boolean; alerts?: boolean; concern?: boolean }

export default function LessonTools({ model, preview }: { model: LessonToolsModel; /** Opens a state without the first-visit storage, for the design preview and tests. */ preview?: ToolsPreview }) {
  const { collapse } = useToolsLayout()
  const now = useNow()
  const [view, setView] = useState<'main' | 'plan' | 'last' | 'notes'>(preview?.view ?? 'main')
  const [confirmEnd, setConfirmEnd] = useState(Boolean(preview?.confirmEnd))
  const [concernOpen, setConcernOpen] = useState(Boolean(preview?.concern))
  const [welcome, setWelcome] = useState(Boolean(preview?.welcome))
  const [alertsOpen, setAlertsOpen] = useState(Boolean(preview?.alerts))

  useEffect(() => {
    if (preview) return
    if (model.role !== 'watch' && stored(WELCOME_KEY) !== '1') setWelcome(true)
    if (model.role !== 'watch' && !stored(ALERTS_KEY) && typeof Notification !== 'undefined' && Notification.permission === 'default') setAlertsOpen(true)
  }, [model.role, preview])

  const { lesson, state, attendance, links, action, readOnly } = model
  const data = lesson.data
  const running = state?.state === 'running'
  const tz = data?.timezone ?? null
  const students = data?.students.items ?? []
  const startedAt = state?.lesson_started_at ?? null
  const minutes = startedAt ? Math.max(0, Math.floor((now - Date.parse(startedAt)) / 60_000)) : 0
  const admins = (attendance?.rows ?? []).filter((item) => item.role !== 'tutor' && item.role !== 'student' && item.first_joined_at && !item.last_left_at)
  const recording = state?.recording
  const missing = recording?.decision === 'consent_missing' ? recording.missing_names : []

  const goBack = () => setView('main')
  const open = (next: 'plan' | 'last' | 'notes') => { if (next === 'last') void model.loadLast(); setView(next) }

  const statusOf = (id: string) => {
    const found = attendance?.rows.find((item) => item.person_id === id && item.role === 'student')
    if (found?.first_joined_at && !found.last_left_at) return { kind: 'in' as const, text: 'In the lesson' }
    if (state?.waiting.some((item) => item.student_id === id)) return { kind: 'waiting' as const, text: 'Waiting to join' }
    if (found?.first_joined_at && found.last_left_at) return { kind: 'left' as const, text: `Left at ${clock(found.last_left_at, tz)}` }
    return { kind: 'out' as const, text: 'Not here yet' }
  }

  if (view === 'plan') return <PlanPanel model={model} onBack={goBack} />
  if (view === 'last') return <LastPanel model={model} onBack={goBack} />
  if (view === 'notes') return <NotesPanel model={model} onBack={goBack} />

  return (
    <div className="animate-dashboard-step-back space-y-4 pb-8" data-lesson-tools={model.classId}>
      {welcome ? <Welcome onClose={() => { store(WELCOME_KEY, '1'); setWelcome(false) }} /> : null}
      {concernOpen ? <ReportConcern toAdmins={Boolean(state?.concern_to_admins)} send={model.concern} onClose={() => setConcernOpen(false)} /> : null}

      <header className="flex items-center gap-1">
        <h2 className="min-w-0 flex-1 text-base font-medium text-[#27242d] dark:text-white">Lesson tools</h2>
        {collapse ? (
          <Tooltip content="Hide Lesson tools" side="bottom" describes={false}>
            <button type="button" onClick={collapse} aria-label="Hide Lesson tools" aria-expanded={true} className={iconButton}>
              <span className="material-symbols-outlined" aria-hidden="true">chevron_left</span>
            </button>
          </Tooltip>
        ) : null}
      </header>

      {!model.online ? <p role="status" className="rounded-lg bg-[#fff4e5] px-3 py-2 text-sm text-[#7a4a00] dark:bg-[#33240d] dark:text-[#ffd28a]">You&apos;re offline. What you see here may be out of date.</p> : null}
      {model.refreshFailed && model.online ? <p role="status" className="rounded-lg bg-[#fff4e5] px-3 py-2 text-sm text-[#7a4a00] dark:bg-[#33240d] dark:text-[#ffd28a]">We couldn&apos;t refresh. <button type="button" onClick={model.reload} className="min-h-11 font-medium underline">Try again</button></p> : null}

      {admins.length > 0 ? (
        <p className="text-sm text-[#474551] dark:text-[#cfcaf8]" role="status">
          {admins.map((item) => (item.role === 'admin_watch' ? `${item.name ?? 'An admin'} is watching.` : `${item.name ?? 'An admin'} (admin) is leading.`)).join(' ')}
        </p>
      ) : null}
      {readOnly ? (
        <div className="rounded-lg bg-[#f3f1ff] p-3 text-sm text-[#27242d] dark:bg-[#26225a] dark:text-[#ece9fb]">
          <p>You&apos;re watching. You can see the plan, the notes and who is here.</p>
          <button type="button" onClick={() => void model.leadTheRoom()} disabled={action.busy === 'lead'} className={`${lightPrimary} mt-2`}>{action.busy === 'lead' ? 'Joining…' : 'Lead the room'}</button>
        </div>
      ) : null}

      <Card title="Lesson">
        {lesson.status === 'loading' && !data ? <p role="status" className="text-sm text-[#66616c] dark:text-[#b9b3f0]">Loading the lesson…</p> : null}
        {lesson.status === 'error' && !data ? <ErrorLine text={lesson.error} onRetry={model.reload} /> : null}
        {!running && state ? (
          <div>
            <p className="text-sm font-medium text-[#27242d] dark:text-white">No lesson running.</p>
            <p className="mt-1 text-sm leading-6 text-[#474551] dark:text-[#cfcaf8]">{readOnly ? 'The lesson has not started.' : 'Start the lesson to let students in.'}</p>
            {data ? (
              <div className="mt-3 flex items-center gap-3 rounded-lg bg-[#f7f5f4] p-3 dark:bg-[#14112e]">
                <div className="min-w-0 flex-1"><p className="truncate text-sm font-medium dark:text-white">{data.title}</p><p className="text-xs text-[#66616c] dark:text-[#b9b3f0]">{dayWord(data.scheduled_at, tz)}, {clock(data.scheduled_at, tz)}</p></div>
                {readOnly ? null : <button type="button" onClick={() => void model.start()} disabled={action.busy === 'start'} className={lightPrimary}>{action.busy === 'start' ? 'Starting…' : 'Start'}</button>}
              </div>
            ) : null}
          </div>
        ) : null}
        {running ? (
          <div>
            <p className="flex items-center gap-2 text-sm font-medium text-[#27242d] dark:text-white"><span className="animate-dashboard-live-pulse h-2.5 w-2.5 rounded-full bg-[#1e9e5a]" aria-hidden="true" />Running · {minutes} min</p>
            {data ? <p className="mt-1 text-sm text-[#474551] dark:text-[#cfcaf8]">{data.title}, {clock(data.scheduled_at, tz)}</p> : null}
            {recording?.decision === 'recorded' ? <p className="mt-2 flex items-center gap-2 text-sm text-[#474551] dark:text-[#cfcaf8]"><span className="animate-dashboard-live-pulse h-2.5 w-2.5 rounded-full bg-[#d93025]" aria-hidden="true" />Recording</p> : null}
            {missing.length > 0 ? <p className="mt-2 text-sm text-[#474551] dark:text-[#cfcaf8]">Not recording: {nameList(missing)} {missing.length === 1 ? "hasn't" : "haven't"} consented.</p> : null}
          </div>
        ) : null}
        {action.error ? <p role="alert" className="mt-2 text-sm text-[#ba1a1a] dark:text-[#ff8a8a]">{action.error}</p> : null}

        <div className="mt-3 space-y-1">
          <button type="button" className={row} onClick={() => open('plan')}><span className="material-symbols-outlined text-[#66616c] dark:text-[#b9b3f0]" aria-hidden="true">menu_book</span><span className="flex-1">Lesson plan</span><span className="material-symbols-outlined text-[#8b8580] dark:text-[#b9b3f0]" aria-hidden="true">chevron_right</span></button>
          <button type="button" className={row} onClick={() => open('last')}><span className="material-symbols-outlined text-[#66616c] dark:text-[#b9b3f0]" aria-hidden="true">history</span><span className="flex-1">Last lesson</span><span className="material-symbols-outlined text-[#8b8580] dark:text-[#b9b3f0]" aria-hidden="true">chevron_right</span></button>
          <button type="button" className={row} onClick={() => open('notes')}><span className="material-symbols-outlined text-[#66616c] dark:text-[#b9b3f0]" aria-hidden="true">edit_note</span><span className="flex-1">Notes</span><span className="material-symbols-outlined text-[#8b8580] dark:text-[#b9b3f0]" aria-hidden="true">chevron_right</span></button>
        </div>

        {!readOnly && running ? (
          confirmEnd ? (
            <div className="mt-3 rounded-lg border border-[#e5b4b4] bg-[#fff8f8] p-3 dark:border-[#7a2e2e] dark:bg-[#2a151b]">
              <p className="text-sm leading-6 text-[#27242d] dark:text-[#ece9fb]">End the lesson for everyone? Students leave the classroom and the recording stops.</p>
              <div className="mt-3 flex flex-wrap gap-2">
                <button type="button" onClick={() => void model.end()} disabled={action.busy === 'end'} className="inline-flex min-h-11 items-center justify-center rounded-lg bg-[#ba1a1a] px-4 text-sm font-medium text-white hover:bg-[#9d1616] disabled:opacity-60">{action.busy === 'end' ? 'Ending…' : 'End lesson'}</button>
                <button type="button" onClick={() => setConfirmEnd(false)} className={lightSecondary}>Cancel</button>
              </div>
            </div>
          ) : <button type="button" onClick={() => setConfirmEnd(true)} className={`${buttonBase} mt-3 w-full border border-[#e5b4b4] bg-transparent text-[#ba1a1a] hover:bg-[#fff3f3] dark:border-[#7a2e2e] dark:text-[#ff9c9c] dark:hover:bg-[#3a1d25]`}>End lesson</button>
        ) : null}
      </Card>

      <Card title="Today's objectives">
        {lesson.status === 'loading' && !data ? <p role="status" className="text-sm text-[#66616c] dark:text-[#b9b3f0]">Loading…</p> : null}
        {data && data.objectives.length === 0 ? (
          <p className="text-sm text-[#474551] dark:text-[#cfcaf8]">No objectives for this lesson.{readOnly ? null : <> <a href={`/dashboard/lessons/${encodeURIComponent(model.classId)}`} target="_blank" rel="noopener noreferrer" className="inline-flex min-h-11 items-center font-medium text-[#312783] underline dark:text-[#a9a2f0]">Add one</a></>}</p>
        ) : null}
        {data && data.objectives.length > 0 ? (
          <ul className="space-y-1">
            {data.objectives.map((objective) => (
              <li key={objective.id}>
                <label className="flex min-h-11 cursor-pointer items-start gap-3 py-2 text-sm leading-5 text-[#27242d] dark:text-[#ece9fb]">
                  <input type="checkbox" checked={model.ticks.has(objective.id)} disabled={readOnly} onChange={() => model.toggleTick(objective.id)} className="mt-0.5 h-5 w-5 shrink-0 accent-[#312783] dark:accent-[#a9a2f0]" />
                  <span>{objective.text}</span>
                </label>
              </li>
            ))}
          </ul>
        ) : null}
      </Card>

      <Card title="Students" id="lesson-tools-students">
        {lesson.status === 'loading' && !data ? <p role="status" className="text-sm text-[#66616c] dark:text-[#b9b3f0]">Loading the students…</p> : null}
        {data && students.length === 0 ? <p className="text-sm text-[#474551] dark:text-[#cfcaf8]">No students on this lesson yet.</p> : null}
        <ul className="space-y-4">
          {students.map((student) => {
            const status = statusOf(student.id)
            const link = links.find((item) => item.student_id === student.id)
            const name = `${student.first_name} ${student.last_name}`.trim()
            const reminded = model.reminded[student.id]
            return (
              <li key={student.id}>
                <div className="flex items-center justify-between gap-2">
                  <p className="min-w-0 truncate text-sm font-medium text-[#27242d] dark:text-white">{name}</p>
                  <p className={`shrink-0 text-xs font-medium ${status.kind === 'in' ? 'text-[#1e7d4a] dark:text-[#7be0a6]' : status.kind === 'waiting' ? 'text-[#7a4a00] dark:text-[#ffd28a]' : 'text-[#66616c] dark:text-[#b9b3f0]'}`}>{status.text}</p>
                </div>
                {status.kind !== 'in' ? (
                  <div className="mt-2 flex flex-wrap gap-2">
                    {link ? <CopyLink url={link.url} /> : null}
                    {link?.whatsapp_url ? <a href={link.whatsapp_url} target="_blank" rel="noopener noreferrer" className={smallAction}>WhatsApp<span className="sr-only"> {student.first_name}</span></a> : null}
                    {link?.email_url ? <a href={link.email_url} className={smallAction}>Email<span className="sr-only"> {student.first_name}</span></a> : null}
                    {!readOnly && running ? (
                      <button type="button" disabled={Boolean(reminded) || action.busy === `remind:${student.id}`} onClick={() => void model.remind(student.id)} className={smallAction}>
                        {reminded ? `Reminded ${clock(reminded, tz)}` : 'Remind'}<span className="sr-only"> {student.first_name}</span>
                      </button>
                    ) : null}
                  </div>
                ) : null}
                {link?.other_device_opened_at && !readOnly ? (
                  <p className="mt-2 text-sm leading-6 text-[#7a4a00] dark:text-[#ffd28a]">
                    {student.first_name}&apos;s link was just opened on another device.{' '}
                    <button type="button" onClick={() => void model.newLink(student.id)} disabled={action.busy === `link:${student.id}`} className="inline-flex min-h-11 items-center font-medium text-[#312783] underline dark:text-[#a9a2f0]">Get a new link</button>
                  </p>
                ) : null}
              </li>
            )
          })}
        </ul>
      </Card>

      {alertsOpen ? <AlertsTip onAnswered={() => setAlertsOpen(false)} /> : null}

      <p className="pt-2 text-center"><button type="button" onClick={() => setConcernOpen(true)} className="inline-flex min-h-11 items-center px-3 text-sm font-medium text-[#66616c] underline hover:text-[#27242d] dark:text-[#b9b3f0] dark:hover:text-white">Report a concern</button></p>
    </div>
  )
}

function CopyLink({ url }: { url: string }) {
  const [state, setState] = useState<'idle' | 'copied' | 'failed'>('idle')
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(url)
      setState('copied')
    } catch {
      setState('failed')
    }
    window.setTimeout(() => setState('idle'), 2_000)
  }
  return <button type="button" onClick={() => void copy()} className={smallAction}>{state === 'copied' ? 'Copied' : state === 'failed' ? "Couldn't copy" : 'Copy link'}</button>
}
