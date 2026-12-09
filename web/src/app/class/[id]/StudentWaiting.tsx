'use client'

import Link from 'next/link'
import { useState } from 'react'
import { ActionButton, clock, dayWord, Card, CloseTabNote, Screen, lightPrimary, lightSecondary, LessonCard, PulseDot, Spinner, SUPPORT_HREF } from './classroom-ui'

export type WaitingLesson = { title: string; startsAt: string | null; endsAt?: string | null; timezone: string | null; tutorFirstName: string | null; recorded: boolean }

export type StudentWaitingView =
  | { kind: 'loading' }
  | { kind: 'offline' }
  | { kind: 'error'; message: string; canRetry?: boolean }
  | { kind: 'sign_in'; href: string }
  | { kind: 'cancelled' }
  | { kind: 'ended' }
  | { kind: 'opens_later'; opensAt: string }
  | { kind: 'waiting'; runningLate: boolean; connecting?: boolean }
  | { kind: 'going_in' }
  | { kind: 'open_elsewhere' }
  | { kind: 'left' }
  /** `record`: the tutor chose to record, so joining needs the consent tick. */
  | { kind: 'name'; record?: boolean; onJoin: (name: string, consent: boolean) => Promise<void> }

/** An .ics file the browser can open, so "Add to calendar" needs no server. */
export function calendarHref(lesson: { title: string; startsAt: string; endsAt?: string | null }) {
  const stamp = (iso: string) => new Date(iso).toISOString().replace(/[-:]/g, '').replace(/\.\d{3}/, '')
  const end = lesson.endsAt || new Date(Date.parse(lesson.startsAt) + 3_600_000).toISOString()
  const lines = ['BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//Kanvise//Lesson//EN', 'BEGIN:VEVENT', `UID:${stamp(lesson.startsAt)}-${encodeURIComponent(lesson.title)}@kanvise`, `DTSTAMP:${stamp(new Date().toISOString())}`, `DTSTART:${stamp(lesson.startsAt)}`, `DTEND:${stamp(end)}`, `SUMMARY:${lesson.title.replace(/[\n,;]/g, ' ')}`, 'END:VEVENT', 'END:VCALENDAR']
  return `data:text/calendar;charset=utf-8,${encodeURIComponent(lines.join('\r\n'))}`
}

/** The shared link's one question. No account and no email. */
function NameForm({ record, onJoin }: { record: boolean; onJoin: (name: string, consent: boolean) => Promise<void> }) {
  const [agreed, setAgreed] = useState(false)
  const [name, setName] = useState('')
  const [error, setError] = useState<string | null>(null)
  const [joining, setJoining] = useState(false)
  return (
    <form className="mt-5 space-y-3" onSubmit={async (event) => {
      event.preventDefault()
      if (!name.trim()) { setError('Type your name to join.'); return }
      if (record && !agreed) { setError('This lesson is recorded. Tick the box to agree before you join.'); return }
      setJoining(true)
      setError(null)
      try {
        await onJoin(name.trim(), record && agreed)
      } catch (caught) {
        setError(caught instanceof Error ? caught.message : "We couldn't add you to the lesson. Try again.")
        setJoining(false)
      }
    }}>
      <label className="block text-sm font-medium text-[#474551]">Your name
        <input autoFocus autoComplete="name" maxLength={120} value={name} onChange={(event) => setName(event.target.value)} aria-invalid={error ? true : undefined} className="mt-1.5 block min-h-12 w-full rounded-lg border border-[#d8d3d0] bg-white px-3 text-base text-[#1b1c1c] outline-none transition-colors focus:border-[#312783] focus:ring-2 focus:ring-[#312783]/20" />
      </label>
      {record ? (
        <div className="animate-dashboard-status-in rounded-lg border border-[#312783]/15 bg-[#312783]/5 px-3 py-2.5">
          <p className="text-sm font-medium text-[#1b1c1c]"><span className="mr-2 inline-block h-2 w-2 rounded-full bg-[#ff6b6b]" aria-hidden="true" />This lesson will be recorded.</p>
          <label className="mt-1 flex min-h-11 cursor-pointer items-center gap-3 text-sm leading-6 text-[#474551]">
            <input type="checkbox" checked={agreed} onChange={(event) => { setAgreed(event.target.checked); setError(null) }} className="size-5 shrink-0 accent-[#312783]" />
            I agree to being recorded, or my parent does
          </label>
        </div>
      ) : null}
      {error ? <p role="alert" className="text-sm text-[#ba1a1a]">{error}</p> : null}
      <button type="submit" disabled={joining} className={`${lightPrimary} w-full disabled:opacity-70`}>{joining ? 'Joining…' : 'Join lesson'}</button>
      <p className="text-center text-sm text-[#66616c]">No account needed.</p>
    </form>
  )
}

/**
 * CR-02: the student's screen before the lesson starts. It is the same for a student who signed in and for a student on
 * a personal link. Nothing here says "waiting room": PlugNMeet's is off, and Kanvise already knows who each person is.
 */
export default function StudentWaiting({ lesson, view, dashboardHref = '/dashboard/student', onRetry, onJoinHere, onCancel }: {
  lesson: WaitingLesson | null
  view: StudentWaitingView
  dashboardHref?: string | null
  onRetry?: () => void
  onJoinHere?: () => void
  onCancel?: () => void
}) {
  const tutor = lesson?.tutorFirstName || 'Your tutor'
  const when = lesson?.startsAt ? `${dayWord(lesson.startsAt, lesson.timezone)}, ${clock(lesson.startsAt, lesson.timezone)}` : ''
  const lessonCard = lesson && when ? <div className="mt-5"><LessonCard when={when} title={lesson.title} /></div> : null
  const recording = lesson?.recorded ? <p className="mt-4 text-sm leading-6 text-[#474551]"><span className="mr-2 inline-block h-2 w-2 rounded-full bg-[#ff6b6b]" aria-hidden="true" />This lesson will be recorded.</p> : null

  let body
  switch (view.kind) {
    case 'loading':
      body = <div role="status" className="flex items-center justify-center gap-3 py-6 text-sm font-medium text-[#474551]"><Spinner /><span>Opening your lesson…</span></div>
      break
    case 'offline':
      body = <><h1 className="text-xl font-medium">You&apos;re offline</h1><p className="mt-2 text-sm leading-6 text-[#66616c]">We&apos;ll check your lesson again when your connection returns.</p>{lessonCard}</>
      break
    case 'error':
      body = <><h1 className="text-xl font-medium">{view.message}</h1>
        <div className="mt-6 flex flex-col gap-3 sm:flex-row">
          {view.canRetry ? <ActionButton className={lightPrimary} onClick={onRetry}>Try again</ActionButton> : null}
          <a href={SUPPORT_HREF} className={`${lightSecondary} w-full sm:w-auto`}>Contact support</a>
        </div></>
      break
    case 'sign_in':
      body = <><h1 className="text-xl font-medium">Sign in to join this lesson.</h1><div className="mt-6"><Link href={view.href} className={`${lightPrimary} w-full sm:w-auto`}>Sign in</Link></div></>
      break
    case 'name':
      body = <>
        <h1 className="text-xl font-medium">Join {lesson?.tutorFirstName ? `${lesson.tutorFirstName}'s` : 'the'} lesson</h1>
        {lessonCard}
        <NameForm record={Boolean(view.record)} onJoin={view.onJoin} />
      </>
      break
    case 'cancelled':
      body = <><h1 className="text-xl font-medium">This lesson was cancelled.</h1>{lessonCard}<p className="mt-4 text-sm leading-6 text-[#66616c]">{tutor} will be in touch about a new time.</p></>
      break
    case 'ended':
      body = <><h1 className="text-xl font-medium">This lesson has ended.</h1><p className="mt-2 text-sm leading-6 text-[#66616c]">{lesson?.tutorFirstName ? `${lesson.tutorFirstName} will` : 'Your tutor will'} write a lesson summary with what to work on next.</p><CloseTabNote /></>
      break
    case 'opens_later':
      body = <>
        <h1 className="text-xl font-medium">Your lesson starts at {lesson?.startsAt ? clock(lesson.startsAt, lesson.timezone) : 'its start time'}. The classroom opens at {clock(view.opensAt, lesson?.timezone)}.</h1>
        {lessonCard}
        {lesson?.startsAt ? <div className="mt-5"><a href={calendarHref({ title: lesson.title, startsAt: lesson.startsAt, endsAt: lesson.endsAt })} download="lesson.ics" className={`${lightSecondary} w-full sm:w-auto`}>Add to calendar</a></div> : null}
        {recording}
      </>
      break
    case 'waiting':
      body = <>
        <div className="flex items-center gap-3">
          <span aria-hidden="true" className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full bg-[#312783] text-base font-medium text-white">{tutor.slice(0, 1).toUpperCase()}</span>
          <h1 className="text-xl font-medium">{tutor} hasn&apos;t started yet.</h1>
        </div>
        <p className="mt-3 text-sm leading-6 text-[#66616c]">We&apos;ll bring you in as soon as the lesson starts. Keep this tab open.</p>
        {view.runningLate ? <p className="mt-3 text-sm leading-6 text-[#8a5300]">{tutor} is running late. We&apos;ve let them know you&apos;re waiting.</p> : null}
        {lessonCard}
        <p className="mt-4 flex items-center gap-2 text-sm text-[#66616c]"><PulseDot /><span role="status">{view.connecting ? 'Connecting…' : 'Checking every few seconds'}</span></p>
        <p className="mt-2">
          <a
            href="/help/classroom-help?from=student-waiting"
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex min-h-11 items-center text-sm font-medium text-[#2e2877] underline-offset-2 hover:underline"
          >
            Audio or camera help
          </a>
        </p>
        {recording}
      </>
      break
    case 'going_in':
      body = <div role="status" className="flex items-center justify-center gap-3 py-6 text-sm font-medium text-[#474551]"><Spinner /><span>Your lesson has started. Taking you in…</span></div>
      break
    case 'left':
      body = <><h1 className="text-xl font-medium">You left the lesson.</h1><div className="mt-6"><ActionButton className={lightPrimary} onClick={onRetry}>Join again</ActionButton></div><CloseTabNote>{"If you're finished, you can close this page."}</CloseTabNote></>
      break
    case 'open_elsewhere':
      body = <>
        <h1 className="text-xl font-medium">You&apos;re already in this lesson on another device.</h1>
        <div className="mt-6 flex flex-col gap-3 sm:flex-row">
          <ActionButton className={lightPrimary} onClick={onJoinHere}>Join here instead</ActionButton>
          <ActionButton className={lightSecondary} onClick={onCancel}>Cancel</ActionButton>
        </div>
      </>
      break
  }
  return (
    <Screen label="Your lesson" top={dashboardHref && (view.kind === 'waiting' || view.kind === 'ended' || view.kind === 'cancelled') ? <Link href={dashboardHref} className="inline-flex min-h-11 items-center rounded-lg px-3 text-sm font-medium text-[#66616c] hover:bg-[#f2f0f4]">Back to my dashboard</Link> : undefined}>
      <Card>{body}</Card>
    </Screen>
  )
}
