'use client'

import Link from 'next/link'
import { useState } from 'react'
import type { RecordingLine } from '@/lib/classroom-api'
import { ActionButton, clock, dayWord, DarkCard, DarkScreen, darkPrimary, darkSecondary, LessonCard, Spinner, SUPPORT_HREF } from './classroom-ui'

export type PreEntryLesson = { title: string; startsAt: string; endsAt: string | null; timezone: string | null }

export type PreEntryView =
  | { kind: 'loading' }
  | { kind: 'offline' }
  | { kind: 'unavailable'; message?: string }
  | { kind: 'not_found' }
  | { kind: 'cancelled' }
  | { kind: 'ended' }
  | { kind: 'ended_automatically'; endedAt: string | null }
  | { kind: 'ready'; joinFrom: string | null; recording: RecordingLine | null; canStart: boolean }

/**
 * CR-01: the tutor's card before the room. There is no waking state because the classroom server runs all the time.
 * An admin who leads sees the same choices as the tutor (CR-09).
 */
export default function PreEntry({ lessonId, lesson, view, busy = null, error = null, onStart, onEnter, onRestart, onRetry, initialWhy = false }: {
  lessonId: string
  lesson: PreEntryLesson | null
  view: PreEntryView
  busy?: 'start' | 'enter' | 'restart' | null
  error?: string | null
  onStart?: () => void
  onEnter?: () => void
  onRestart?: () => void
  onRetry?: () => void
  /** Opens the Why? line at first, for the design preview. */
  initialWhy?: boolean
}) {
  const [why, setWhy] = useState(initialWhy)
  const lessonPage = `/dashboard/lessons/${encodeURIComponent(lessonId)}`
  const range = lesson ? `${dayWord(lesson.startsAt, lesson.timezone)}, ${clock(lesson.startsAt, lesson.timezone)}${lesson.endsAt ? ` - ${clock(lesson.endsAt, lesson.timezone)}` : ''}` : ''

  if (view.kind === 'loading') {
    return <DarkScreen label="Classroom"><DarkCard><div role="status" className="flex items-center justify-center gap-3 py-6 text-sm font-medium text-[#e4e1fb]"><Spinner /><span>Loading the classroom…</span></div></DarkCard></DarkScreen>
  }
  if (view.kind === 'offline') {
    return <DarkScreen label="Classroom"><DarkCard>
      <h1 className="text-xl font-medium">You&apos;re offline</h1>
      <p className="mt-2 text-sm leading-6 text-[#cfcaf8]">We&apos;ll open the classroom when your connection returns.</p>
    </DarkCard></DarkScreen>
  }
  if (view.kind === 'unavailable') {
    return <DarkScreen label="Classroom"><DarkCard>
      <h1 className="text-xl font-medium">We can&apos;t open the classroom right now.</h1>
      <p className="mt-2 text-sm leading-6 text-[#cfcaf8]">{view.message || "Our classroom server isn't responding. Try again in a minute."}</p>
      <div className="mt-6 flex flex-col gap-3 sm:flex-row">
        <ActionButton className={darkPrimary} onClick={onRetry}>Try again</ActionButton>
        <a href={SUPPORT_HREF} className={`${darkSecondary} w-full sm:w-auto`}>Contact support</a>
      </div>
    </DarkCard></DarkScreen>
  }
  if (view.kind === 'not_found' || view.kind === 'cancelled' || view.kind === 'ended') {
    const text = view.kind === 'not_found' ? "We can't find this lesson." : view.kind === 'cancelled' ? 'This lesson was cancelled.' : 'This lesson has ended.'
    return <DarkScreen label="Classroom"><DarkCard>
      <h1 className="text-xl font-medium">{text}</h1>
      <div className="mt-6"><Link href={view.kind === 'not_found' ? '/dashboard' : lessonPage} className={`${darkPrimary} w-full sm:w-auto`}>{view.kind === 'not_found' ? 'Back to dashboard' : 'Open the lesson'}</Link></div>
    </DarkCard></DarkScreen>
  }
  if (view.kind === 'ended_automatically') {
    return <DarkScreen label="Classroom"><DarkCard>
      <h1 className="text-xl font-medium">This lesson ended{view.endedAt ? ` at ${clock(view.endedAt, lesson?.timezone)}` : ''} because everyone had left.</h1>
      <div className="mt-6 flex flex-col gap-3 sm:flex-row">
        <ActionButton className={darkPrimary} onClick={onRestart} disabled={busy === 'restart'}>{busy === 'restart' ? 'Restarting…' : 'Restart this lesson'}</ActionButton>
        <Link href={lessonPage} className={`${darkSecondary} w-full sm:w-auto`}>Open the lesson</Link>
      </div>
      <p className="mt-4 text-sm leading-6 text-[#b9b3f0]">Restarting carries on the same lesson. Attendance and the recording continue.</p>
      {error ? <p role="alert" className="mt-4 text-sm text-[#ffb4b4]">{error}</p> : null}
    </DarkCard></DarkScreen>
  }

  const recording = view.recording
  return (
    <DarkScreen label="Classroom">
      <DarkCard>
        <h1 className="text-xl font-medium">{lesson ? `Start your ${clock(lesson.startsAt, lesson.timezone)} lesson` : 'Start your lesson'}</h1>
        {lesson ? (
          <div className="mt-5">
            <LessonCard when={range} title={lesson.title}>
              {view.canStart ? <ActionButton className={darkPrimary} onClick={onStart} disabled={busy !== null}>{busy === 'start' ? 'Starting…' : 'Start lesson'}</ActionButton> : null}
            </LessonCard>
          </div>
        ) : null}
        {view.canStart ? <div className="mt-3"><ActionButton className={`${darkSecondary} w-full`} onClick={onEnter} disabled={busy !== null}>{busy === 'enter' ? 'Opening…' : 'Enter without starting a lesson'}</ActionButton></div> : null}
        <p className="mt-4 text-sm leading-6 text-[#cfcaf8]">
          {view.joinFrom ? `Students can join from ${clock(view.joinFrom, lesson?.timezone)}, or as soon as you start.` : 'Students can join once you start.'}
        </p>
        {recording?.message ? (
          <div className="mt-3 text-sm leading-6 text-[#e4e1fb]">
            <div className="flex items-start gap-2">
              <span className={`mt-2 inline-block h-2 w-2 shrink-0 rounded-full ${recording.decision === 'recorded' ? 'bg-[#ff6b6b]' : 'bg-[#8d88b8]'}`} aria-hidden="true" />
              <p className="min-w-0">
                {recording.message}
                {recording.decision === 'consent_missing' ? (
                  <>{' '}<button type="button" onClick={() => setWhy((value) => !value)} aria-expanded={why} className="-my-3 inline-flex min-h-11 items-center px-1 align-middle font-medium text-[#cfcaf8] underline underline-offset-2 hover:text-white">Why?</button></>
                ) : null}
              </p>
            </div>
            {why ? (
              <p className="mt-1 text-[#b9b3f0]">
                Lessons are recorded only when every student has recording consent. You can record consent on the student&apos;s page: open them from the{' '}
                <Link href={lessonPage} className="font-medium text-[#cfcaf8] underline underline-offset-2 hover:text-white">lesson page</Link>, then choose <span className="font-medium text-[#e4e1fb]">Record consent</span>.
              </p>
            ) : null}
          </div>
        ) : null}
        {error ? <p role="alert" className="mt-4 text-sm text-[#ffb4b4]">{error}</p> : null}
      </DarkCard>
    </DarkScreen>
  )
}
