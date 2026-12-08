'use client'

import Link from 'next/link'
import { useEffect, useId, useState } from 'react'
import { Dialog } from '@/components/ui/dialog'
import type { LessonAttendance, NoSummaryReason } from '@/lib/classroom-api'
import { toast } from '@/lib/toast'
import { track } from '@/lib/analytics/posthog-client'
import { CloseTabNote, lightPrimary, lightSecondary, minutesWords, Spinner } from './classroom-ui'

const REASONS: Array<[NoSummaryReason, string]> = [
  ['trial', 'Trial lesson'],
  ['cut_short', 'Cut short'],
  ['covered', 'Covered in another summary'],
  ['other', 'Other'],
]

function Page({ children, label }: { children: React.ReactNode; label: string }) {
  // The lesson is over for this person, so the after-lesson survey can ask.
  useEffect(() => {
    if (label === 'Lesson ended') track('classroom_left', {})
  }, [label])
  return (
    <main aria-label={label} className="flex min-h-[100dvh] items-center justify-center bg-[#fbf9f8] px-4 py-10 font-sans text-[#27242d]">
      <section aria-live="polite" className="w-full max-w-md rounded-2xl border border-[#e5e1dd] bg-white p-6 shadow-sm sm:p-8">{children}</section>
    </main>
  )
}

/** CR-08: what a student sees when the lesson is over. The homework line waits for Set homework, which is not built yet. */
export function StudentLessonEnded({ tutorName, dashboardHref = '/dashboard/student' }: { tutorName: string | null; dashboardHref?: string | null }) {
  return (
    <Page label="Lesson ended">
      <h1 className="text-xl font-medium text-[#27242d]">That&apos;s the end of the lesson.</h1>
      <p className="mt-2 text-sm leading-6 text-[#474551]">{tutorName || 'Your tutor'} will write a lesson summary with what to work on next. You&apos;ll find it in your lessons.</p>
      {dashboardHref ? <div className="mt-6"><Link href={dashboardHref} className={`${lightPrimary} w-full sm:w-auto`}>Back to my dashboard</Link></div> : null}
      <CloseTabNote />
    </Page>
  )
}

export type TutorEndedView =
  | { kind: 'loading' }
  | { kind: 'error'; message: string }
  | { kind: 'ready'; attendance: LessonAttendance; durationSeconds: number | null; closed: boolean; recorded: boolean }

/**
 * CR-07: the tutor's card after End lesson. Write lesson summary opens the summary editor (08), where the objectives
 * ticked in the lesson are already ticked. When nobody came the card offers SM-06's three choices instead.
 */
export function TutorLessonEnded({ lessonId, view, onRetry, onClose, onMissed }: {
  lessonId: string
  view: TutorEndedView
  onRetry?: () => void
  /** Closes the lesson without a summary (SM-07). Rejects with a message that is safe to show. */
  onClose: (input: { reason: NoSummaryReason | null; note: string | null }) => Promise<void>
  /** Marks the lesson missed (SM-06). Rejects with a message that is safe to show. */
  onMissed?: (letKnow: boolean) => Promise<void>
}) {
  const [dialog, setDialog] = useState(false)
  const [missing, setMissing] = useState(false)
  const [closed, setClosed] = useState(false)
  const [missed, setMissed] = useState(false)
  const students = view.kind === 'ready' ? view.attendance.rows.filter((row) => row.role === 'student' && row.first_joined_at) : []
  const everyone = view.kind === 'ready' ? view.attendance.rows.filter((row) => row.role === 'student') : []
  const names = everyone.map((row) => (row.name ?? '').split(' ')[0]).filter(Boolean)
  const who = names.length === 0 ? 'your student' : names.length === 1 ? names[0] : `${names.slice(0, -1).join(', ')} and ${names[names.length - 1]}`
  const summaryHref = `/dashboard/lessons/${encodeURIComponent(lessonId)}/summary`
  const isClosed = closed || (view.kind === 'ready' && view.closed)
  return (
    <Page label="Lesson ended">
      {view.kind === 'loading' ? <div role="status" className="flex items-center justify-center gap-3 py-6 text-sm text-[#474551]"><Spinner /><span>Loading…</span></div> : null}
      {view.kind === 'error' ? (
        <div role="alert"><h1 className="text-xl font-medium text-[#27242d]">Lesson ended.</h1><p className="mt-2 text-sm text-[#ba1a1a]">{view.message}</p><button type="button" onClick={onRetry} className={`${lightSecondary} mt-4`}>Try again</button></div>
      ) : null}
      {view.kind === 'ready' ? (
        <>
          <h1 className="text-xl font-medium text-[#27242d]">Lesson ended{view.durationSeconds !== null ? ` · ${minutesWords(view.durationSeconds)}` : ''}.</h1>
          <h2 className="mt-5 text-xs font-medium uppercase tracking-wider text-[#66616c]">Who came</h2>
          {students.length === 0 ? <p className="mt-1 text-sm text-[#474551]">Nobody came to this lesson.</p> : (
            <ul className="mt-1 space-y-1 text-sm text-[#27242d]">
              {students.map((row) => <li key={row.person_id ?? row.name} className="min-h-6">{row.name ?? 'A student'} · {Math.max(1, Math.round(row.seconds_connected / 60))} min{row.status === 'late' ? ' (joined late)' : ''}</li>)}
            </ul>
          )}
          {view.recorded ? <p className="mt-4 text-sm text-[#474551]">This lesson was recorded.</p> : null}
          {isClosed ? <p role="status" className="mt-4 rounded-lg bg-[#eef7f1] p-3 text-sm font-medium text-[#1e5d3a]">Complete. This lesson was closed without a summary.</p> : null}
          {missed ? <p role="status" className="mt-4 rounded-lg bg-[#f4f2f1] p-3 text-sm font-medium text-[#27242d]">Marked as missed. It has no summary.</p> : null}
          {!isClosed && !missed && students.length === 0 ? <p className="mt-4 text-sm font-medium text-[#27242d]">{who === 'your student' ? 'Nobody' : who} didn&apos;t join this lesson.</p> : null}
          {!isClosed && !missed && students.length > 0 ? <p className="mt-4 text-sm text-[#474551]">Write your lesson summary so {who} {names.length > 1 ? 'know' : 'knows'} what to work on.</p> : null}
          <div className="mt-6 flex flex-col gap-3 sm:flex-row sm:flex-wrap">
            {isClosed || missed ? (
              <>
                <Link href={`/dashboard/lessons/${encodeURIComponent(lessonId)}`} className={`${lightPrimary} w-full sm:w-auto`}>Open the lesson</Link>
                <Link href="/dashboard" className={`${lightSecondary} w-full sm:w-auto`}>Back to dashboard</Link>
              </>
            ) : students.length === 0 ? (
              <>
                {onMissed ? <button type="button" onClick={() => setMissing(true)} className={`${lightPrimary} w-full sm:w-auto`}>Mark as missed</button> : null}
                <Link href="/dashboard/lessons?new=1" className={`${lightSecondary} w-full sm:w-auto`}>Schedule a replacement</Link>
                <Link href={summaryHref} className={`${lightSecondary} w-full sm:w-auto`}>Write a summary anyway</Link>
                <Link href="/dashboard" className={`${lightSecondary} w-full sm:w-auto`}>Back to dashboard</Link>
                <button type="button" onClick={() => setDialog(true)} className={`${lightSecondary} w-full sm:w-auto`}>No summary needed</button>
              </>
            ) : (
              <>
                <Link href={summaryHref} className={`${lightPrimary} w-full sm:w-auto`}>Write lesson summary</Link>
                <Link href="/dashboard" className={`${lightSecondary} w-full sm:w-auto`}>Back to dashboard</Link>
                <button type="button" onClick={() => setDialog(true)} className={`${lightSecondary} w-full sm:w-auto`}>No summary needed</button>
              </>
            )}
          </div>
          <CloseTabNote>{"When you're done here, you can close this page."}</CloseTabNote>
        </>
      ) : null}
      {missing && onMissed ? <MarkMissedDialog who={who} onCancel={() => setMissing(false)} onConfirm={async (letKnow) => { await onMissed(letKnow); setMissed(true); setMissing(false); toast.success('Lesson marked as missed.') }} /> : null}
      {dialog ? <NoSummaryDialog onCancel={() => setDialog(false)} onConfirm={async (input) => { await onClose(input); setClosed(true); setDialog(false); toast.success('Lesson closed.') }} /> : null}
    </Page>
  )
}

/** SM-07: Close this lesson without a summary? Reason chips are optional. */
export function NoSummaryDialog({ onCancel, onConfirm }: { onCancel: () => void; onConfirm: (input: { reason: NoSummaryReason | null; note: string | null }) => Promise<void> }) {
  const titleId = useId()
  const [reason, setReason] = useState<NoSummaryReason | null>(null)
  const [note, setNote] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const submit = async () => {
    setBusy(true)
    setError(null)
    try {
      await onConfirm({ reason, note: reason === 'other' && note.trim() ? note.trim() : null })
    } catch (cause) {
      setError(cause instanceof Error && cause.message ? cause.message : "We couldn't close this lesson. Try again.")
      setBusy(false)
    }
  }
  return (
    <Dialog labelledBy={titleId} onClose={onCancel} closeOnBack className="fixed inset-0 z-[100000] grid place-items-center bg-slate-950/60 p-4" panelClassName="w-full max-w-sm max-h-[92dvh] overflow-y-auto rounded-2xl outline-none">
      <div className="rounded-2xl bg-white p-6 text-[#27242d] shadow-2xl">
        <h1 id={titleId} className="text-lg font-medium text-[#27242d]">Close this lesson without a summary?</h1>
        <div className="mt-4 flex flex-wrap gap-2" role="group" aria-label="Reason (optional)">
          {REASONS.map(([value, label]) => (
            <button key={value} type="button" aria-pressed={reason === value} onClick={() => setReason(reason === value ? null : value)}
              className={`inline-flex min-h-11 items-center rounded-full border px-4 text-sm font-medium ${reason === value ? 'border-[#312783] bg-[#f3f1ff] text-[#27242d]' : 'border-[#d8d3d0] bg-white text-[#27242d]'}`}>{label}</button>
          ))}
        </div>
        {reason === 'other' ? (
          <label className="mt-3 block text-sm font-medium">Reason
            <input value={note} onChange={(event) => setNote(event.target.value.slice(0, 200))} maxLength={200} className="mt-1 min-h-11 w-full rounded-lg border border-[#8b8580] px-3 font-normal focus:border-[#312783] focus:outline-none" />
          </label>
        ) : null}
        {error ? <p role="alert" className="mt-3 text-sm text-[#ba1a1a]">{error}</p> : null}
        <div className="mt-6 flex flex-col-reverse gap-3 sm:flex-row sm:justify-end">
          <button type="button" onClick={onCancel} className={lightSecondary}>Cancel</button>
          <button type="button" onClick={() => void submit()} disabled={busy} className={lightPrimary}>{busy ? 'Closing…' : 'Close lesson'}</button>
        </div>
      </div>
    </Dialog>
  )
}

/** SM-06: Mark as missed. Let Casey know is unticked, so nothing is sent unless the tutor ticks it. */
export function MarkMissedDialog({ who, onCancel, onConfirm }: { who: string; onCancel: () => void; onConfirm: (letKnow: boolean) => Promise<void> }) {
  const titleId = useId()
  const [letKnow, setLetKnow] = useState(false)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const submit = async () => {
    setBusy(true)
    setError(null)
    try {
      await onConfirm(letKnow)
    } catch (cause) {
      setError(cause instanceof Error && cause.message ? cause.message : "We couldn't mark the lesson as missed. Try again.")
      setBusy(false)
    }
  }
  return (
    <Dialog labelledBy={titleId} onClose={onCancel} closeOnBack className="fixed inset-0 z-[100000] grid place-items-center bg-slate-950/60 p-4" panelClassName="w-full max-w-sm max-h-[92dvh] overflow-y-auto rounded-2xl outline-none">
      <div className="rounded-2xl bg-white p-6 text-[#27242d] shadow-2xl">
        <h1 id={titleId} className="text-lg font-medium text-[#27242d]">Mark this lesson as missed?</h1>
        <p className="mt-2 text-sm text-[#474551]">It gets no summary and counts on attendance.</p>
        <label className="mt-4 flex min-h-11 cursor-pointer items-center gap-3 text-sm font-medium">
          <input type="checkbox" checked={letKnow} onChange={(event) => setLetKnow(event.target.checked)} className="h-5 w-5 shrink-0 accent-[#312783]" />
          Let {who} know
        </label>
        {error ? <p role="alert" className="mt-3 text-sm text-[#ba1a1a]">{error}</p> : null}
        <div className="mt-6 flex flex-col-reverse gap-3 sm:flex-row sm:justify-end">
          <button type="button" onClick={onCancel} className={lightSecondary}>Cancel</button>
          <button type="button" onClick={() => void submit()} disabled={busy} className={lightPrimary}>{busy ? 'Saving…' : 'Mark as missed'}</button>
        </div>
      </div>
    </Dialog>
  )
}
