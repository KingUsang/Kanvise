'use client'

import Link from 'next/link'
import { useEffect, useRef, useState } from 'react'
import { Radio, Video } from 'lucide-react'
import { Avatar } from '@/components/ui/avatar'
import { LinkButton } from '@/components/ui/button'
import { CourseSwatch, courseColorFor } from '@/components/ui/course-swatch'
import { PageHeader } from '@/components/ui/page-header'
import { Skeleton, SkeletonGroup } from '@/components/ui/skeleton'
import { StatusChip } from '@/components/ui/status-chip'
import { ErrorState, StaleDataNotice } from '@/components/dashboard/async-states'
import type { LiveLesson } from '@/lib/classroom-api'
import { formatClock } from '@/lib/lessons-format'

export type LiveLessonsState =
  | { kind: 'loading' }
  | { kind: 'error' }
  | { kind: 'ready'; items: LiveLesson[]; updatedAt: string; refreshFailed?: boolean }

export const LIVE_REFRESH_SECONDS = 15
const OFFLINE_REASON = "You're offline."

const runningText = (count: number) => (count === 1 ? '1 lesson running' : `${count} lessons running`)

export function LiveLessonsSkeleton() {
  return (
    <>
      <h1 className="sr-only">Live lessons</h1>
      <SkeletonGroup label="Loading live lessons" className="space-y-6">
        <div className="space-y-2">
          <Skeleton className="h-8 w-48 max-w-full" />
          <Skeleton className="h-5 w-72 max-w-full" />
        </div>
        {[0, 1].map((row) => <Skeleton key={row} className="h-32 w-full rounded-dashboard-panel" />)}
      </SkeletonGroup>
    </>
  )
}

function LiveRow({ lesson, zone, online }: { lesson: LiveLesson; zone: string; online: boolean }) {
  const people = lesson.people.filter((person) => person.role === 'student')
  const joined = people.filter((person) => person.joined).length
  return (
    <li className="rounded-dashboard-panel border border-dashboard-outline bg-dashboard-surface p-4">
      <div className="flex flex-wrap items-start gap-3">
        <CourseSwatch color={courseColorFor(lesson.course_id ?? lesson.lesson_id)} size="lg" />
        <div className="min-w-0 flex-1">
          <p className="flex flex-wrap items-center gap-2">
            <Link href={`/dashboard/lessons/${lesson.lesson_id}`} className="inline-flex min-h-11 min-w-0 max-w-full items-center font-semibold text-dashboard-foreground hover:underline focus-visible:outline-2 focus-visible:outline-dashboard-focus"><span className="truncate">{lesson.title}</span></Link>
            <StatusChip status="live" />
          </p>
          <p className="truncate text-dashboard-small text-dashboard-muted">
            {[lesson.course_name, lesson.tutor_name ? `with ${lesson.tutor_name}` : null, lesson.started_at ? `Started ${formatClock(lesson.started_at, zone)}` : null].filter(Boolean).join(' · ')}
          </p>
        </div>
        <div className="max-md:w-full">
          <LinkButton
            href={`/class/${lesson.lesson_id}`}
            variant="primary"
            aria-label={`Join classroom for ${lesson.title}`}
            aria-disabled={!online}
            tabIndex={online ? undefined : -1}
            onClick={(event) => { if (!online) event.preventDefault() }}
            className={`${online ? '' : 'pointer-events-none opacity-50'} max-md:w-full`}
          >
            <Video aria-hidden="true" className="size-4" />Join
          </LinkButton>
          {online ? null : <p className="mt-1 text-dashboard-secondary text-dashboard-muted">{OFFLINE_REASON}</p>}
        </div>
      </div>
      <div className="mt-3">
        <p className="text-dashboard-secondary font-semibold text-dashboard-muted">{people.length === 0 ? 'No students on this lesson' : `${joined} of ${people.length} joined`}</p>
        <ul aria-label="Who has joined" className="mt-1.5 flex flex-wrap gap-2">
          {people.map((person, index) => (
            <li key={`${person.name}-${index}`} className={`inline-flex min-h-8 items-center gap-1.5 rounded-full border border-dashboard-outline px-2 py-0.5 text-dashboard-secondary ${person.joined ? 'bg-dashboard-surface text-dashboard-foreground' : 'bg-dashboard-surface-subtle text-dashboard-muted'}`}>
              <span className={person.joined ? '' : 'opacity-60'}><Avatar name={person.deleted ? '?' : person.name ?? '?'} size="sm" /></span>
              <span>{person.deleted ? 'Deleted student' : person.name}</span>
              <span className="sr-only">{person.joined ? ', joined' : ', not here yet'}</span>
            </li>
          ))}
        </ul>
      </div>
    </li>
  )
}

/**
 * Live lessons (03 DB-09), admins only: the lessons running now and who has joined each. The page refreshes by itself;
 * a refresh never moves focus or the scroll position, and a change in the count is announced politely.
 */
export function LiveLessonsView({ state, zone, online = true, onRetry }: { state: LiveLessonsState; zone: string; online?: boolean; onRetry: () => void }) {
  const items = state.kind === 'ready' ? state.items : null
  const count = items?.length ?? null
  const [announcement, setAnnouncement] = useState('')
  const last = useRef<number | null>(null)
  useEffect(() => {
    if (count === null) return
    if (last.current !== null && last.current !== count) setAnnouncement(count === 0 ? 'No lessons are running' : runningText(count))
    last.current = count
  }, [count])

  const updated = state.kind === 'ready'
    ? online
      ? `Updated ${formatClock(state.updatedAt, zone)}, refreshes every ${LIVE_REFRESH_SECONDS} seconds.`
      : `You're offline. Showing the update from ${formatClock(state.updatedAt, zone)}.`
    : `Refreshes every ${LIVE_REFRESH_SECONDS} seconds.`

  return (
    <div className="space-y-4">
      <PageHeader
        title="Live lessons"
        description={updated}
        primaryAction={<LinkButton href="/dashboard" variant="outline">Dashboard ›</LinkButton>}
        phonePrimary="full-width"
      />
      <p role="status" aria-live="polite" className="sr-only">{announcement}</p>
      {state.kind === 'loading' ? (
        <SkeletonGroup label="Loading live lessons" className="space-y-3">
          {[0, 1].map((row) => <Skeleton key={row} className="h-32 w-full rounded-dashboard-panel" />)}
        </SkeletonGroup>
      ) : state.kind === 'error' ? (
        <ErrorState message={online ? "We couldn't load the live lessons." : "You're offline. Reconnect to see the live lessons."} onRetry={onRetry} />
      ) : (
        <>
          {state.refreshFailed ? <StaleDataNotice message="We couldn't refresh the live lessons. You're seeing the last update." onRetry={onRetry} /> : null}
          {state.items.length === 0 ? (
            <section className="flex min-h-[250px] flex-col items-center justify-center rounded-dashboard-panel border border-dashed border-dashboard-outline bg-dashboard-surface px-5 py-10 text-center">
              <span aria-hidden="true" className="flex size-14 items-center justify-center rounded-full bg-dashboard-status-live/10 text-dashboard-status-live"><Radio className="size-7" /></span>
              <h2 className="mt-4 text-base font-bold text-dashboard-foreground">No lessons are running right now</h2>
              <p className="mt-1 max-w-sm text-sm leading-6 text-dashboard-muted">Lessons show here while they are in progress, with who has joined each one. This page refreshes on its own.</p>
              <LinkButton className="mt-5" href="/dashboard/schedule" variant="secondary">Open calendar</LinkButton>
            </section>
          ) : (
            <ul aria-label="Lessons running now" className="space-y-3">
              {state.items.map((lesson) => <LiveRow key={lesson.lesson_id} lesson={lesson} zone={zone} online={online} />)}
            </ul>
          )}
        </>
      )}
    </div>
  )
}
