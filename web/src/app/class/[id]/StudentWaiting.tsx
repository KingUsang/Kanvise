'use client'

import Link from 'next/link'
import { ActionButton, clock, dayWord, DarkCard, DarkScreen, darkPrimary, darkSecondary, LessonCard, PulseDot, Spinner, SUPPORT_HREF } from './classroom-ui'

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

/** An .ics file the browser can open, so "Add to calendar" needs no server. */
export function calendarHref(lesson: { title: string; startsAt: string; endsAt?: string | null }) {
  const stamp = (iso: string) => new Date(iso).toISOString().replace(/[-:]/g, '').replace(/\.\d{3}/, '')
  const end = lesson.endsAt || new Date(Date.parse(lesson.startsAt) + 3_600_000).toISOString()
  const lines = ['BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//Kanvise//Lesson//EN', 'BEGIN:VEVENT', `UID:${stamp(lesson.startsAt)}-${encodeURIComponent(lesson.title)}@kanvise`, `DTSTAMP:${stamp(new Date().toISOString())}`, `DTSTART:${stamp(lesson.startsAt)}`, `DTEND:${stamp(end)}`, `SUMMARY:${lesson.title.replace(/[\n,;]/g, ' ')}`, 'END:VEVENT', 'END:VCALENDAR']
  return `data:text/calendar;charset=utf-8,${encodeURIComponent(lines.join('\r\n'))}`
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
  const recording = lesson?.recorded ? <p className="mt-4 text-sm leading-6 text-[#e4e1fb]"><span className="mr-2 inline-block h-2 w-2 rounded-full bg-[#ff6b6b]" aria-hidden="true" />This lesson will be recorded.</p> : null

  let body
  switch (view.kind) {
    case 'loading':
      body = <div role="status" className="flex items-center justify-center gap-3 py-6 text-sm font-medium text-[#e4e1fb]"><Spinner /><span>Opening your lesson…</span></div>
      break
    case 'offline':
      body = <><h1 className="text-xl font-semibold">You&apos;re offline</h1><p className="mt-2 text-sm leading-6 text-[#cfcaf8]">We&apos;ll check your lesson again when your connection returns.</p>{lessonCard}</>
      break
    case 'error':
      body = <><h1 className="text-xl font-semibold">{view.message}</h1>
        <div className="mt-6 flex flex-col gap-3 sm:flex-row">
          {view.canRetry ? <ActionButton className={darkPrimary} onClick={onRetry}>Try again</ActionButton> : null}
          <a href={SUPPORT_HREF} className={`${darkSecondary} w-full sm:w-auto`}>Contact support</a>
        </div></>
      break
    case 'sign_in':
      body = <><h1 className="text-xl font-semibold">Sign in to join this lesson.</h1><div className="mt-6"><Link href={view.href} className={`${darkPrimary} w-full sm:w-auto`}>Sign in</Link></div></>
      break
    case 'cancelled':
      body = <><h1 className="text-xl font-semibold">This lesson was cancelled.</h1>{lessonCard}<p className="mt-4 text-sm leading-6 text-[#cfcaf8]">{tutor} will be in touch about a new time.</p></>
      break
    case 'ended':
      body = <><h1 className="text-xl font-semibold">This lesson has ended.</h1><p className="mt-2 text-sm leading-6 text-[#cfcaf8]">{lesson?.tutorFirstName ? `${lesson.tutorFirstName} will` : 'Your tutor will'} write a lesson summary with what to work on next.</p></>
      break
    case 'opens_later':
      body = <>
        <h1 className="text-xl font-semibold">Your lesson starts at {lesson?.startsAt ? clock(lesson.startsAt, lesson.timezone) : 'its start time'}. The classroom opens at {clock(view.opensAt, lesson?.timezone)}.</h1>
        {lessonCard}
        {lesson?.startsAt ? <div className="mt-5"><a href={calendarHref({ title: lesson.title, startsAt: lesson.startsAt, endsAt: lesson.endsAt })} download="lesson.ics" className={`${darkSecondary} w-full sm:w-auto`}>Add to calendar</a></div> : null}
        {recording}
      </>
      break
    case 'waiting':
      body = <>
        <div className="flex items-center gap-3">
          <span aria-hidden="true" className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full bg-[#312783] text-base font-semibold">{tutor.slice(0, 1).toUpperCase()}</span>
          <h1 className="text-xl font-semibold">{tutor} hasn&apos;t started yet.</h1>
        </div>
        <p className="mt-3 text-sm leading-6 text-[#cfcaf8]">We&apos;ll bring you in as soon as the lesson starts. Keep this tab open.</p>
        {view.runningLate ? <p className="mt-3 text-sm leading-6 text-[#ffe08a]">{tutor} is running late. We&apos;ve let them know you&apos;re waiting.</p> : null}
        {lessonCard}
        <p className="mt-4 flex items-center gap-2 text-sm text-[#cfcaf8]"><PulseDot /><span role="status">{view.connecting ? 'Connecting…' : 'Checking every few seconds'}</span></p>
        {recording}
      </>
      break
    case 'going_in':
      body = <div role="status" className="flex items-center justify-center gap-3 py-6 text-sm font-medium text-[#e4e1fb]"><Spinner /><span>Your lesson has started. Taking you in…</span></div>
      break
    case 'left':
      body = <><h1 className="text-xl font-semibold">You left the lesson.</h1><div className="mt-6"><ActionButton className={darkPrimary} onClick={onRetry}>Join again</ActionButton></div></>
      break
    case 'open_elsewhere':
      body = <>
        <h1 className="text-xl font-semibold">You&apos;re already in this lesson on another device.</h1>
        <div className="mt-6 flex flex-col gap-3 sm:flex-row">
          <ActionButton className={darkPrimary} onClick={onJoinHere}>Join here instead</ActionButton>
          <ActionButton className={darkSecondary} onClick={onCancel}>Cancel</ActionButton>
        </div>
      </>
      break
  }
  return (
    <DarkScreen label="Your lesson" top={dashboardHref && (view.kind === 'waiting' || view.kind === 'ended' || view.kind === 'cancelled') ? <Link href={dashboardHref} className="inline-flex min-h-11 items-center rounded-lg px-3 text-sm font-semibold text-[#cfcaf8] hover:bg-white/10">Back to my dashboard</Link> : undefined}>
      <DarkCard>{body}</DarkCard>
    </DarkScreen>
  )
}
