'use client'

import Link from 'next/link'
import { CourseSwatch, courseColorOf } from '@/components/ui/course-swatch'
import { ChevronRight } from 'lucide-react'
import { PageTitle } from '@/components/ui/page-title'
import { Pagination } from '@/components/ui/pagination'
import { Skeleton, SkeletonGroup } from '@/components/ui/skeleton'
import { TabPanel, UnderlineTabs } from '@/components/ui/tabs'
import { EmptyState, ErrorState, StaleDataNotice } from '@/components/dashboard/async-states'
import {
  emptyLessonsBody, groupByDay, NO_LESSONS_TITLE, NO_PAST_TITLE, NO_UPCOMING_TITLE, OFFLINE_LESSONS, pastLabel,
  studentTimeRange, tutorFirst, tutorFullName, upcomingLabel, type StudentLesson, type StudentLessonList, type StudentLessonTab,
} from '@/lib/student-lessons'

export type StudentLessonsState =
  | { kind: 'loading' }
  | { kind: 'error' }
  | { kind: 'ready'; list: StudentLessonList; refreshFailed?: boolean }

export const STUDENT_LESSON_TABS = [{ id: 'upcoming', label: 'Upcoming' }, { id: 'past', label: 'Past' }]
export const parseStudentLessonTab = (value: string | null): StudentLessonTab => (value === 'past' ? 'past' : 'upcoming')

/** Skeleton from the first paint (SH-09). */
export function StudentLessonsSkeleton() {
  return (
    <SkeletonGroup label="Loading lessons" className="space-y-4">
      <Skeleton className="h-8 w-40 max-w-full" />
      <Skeleton className="h-11 w-full" />
      {[0, 1, 2].map((n) => <Skeleton key={n} className="h-20 w-full rounded-dashboard-panel" />)}
    </SkeletonGroup>
  )
}

const focusRing = 'focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-dashboard-focus'

/** One lesson as a tappable card. No Join button: joining is not part of the app yet. */
function DateTile({ instant, zone }: { instant: string; zone?: string }) {
  const at = new Date(instant)
  const part = (options: Intl.DateTimeFormatOptions) => new Intl.DateTimeFormat('en-GB', { timeZone: zone, ...options }).format(at)
  return (
    <span aria-hidden="true" className="flex w-12 shrink-0 flex-col items-center rounded-dashboard-control bg-dashboard-surface-subtle py-1.5 text-center">
      <span className="text-[10px] font-medium uppercase tracking-[0.08em] text-dashboard-muted">{part({ weekday: 'short' })}</span>
      <span className="text-lg font-medium leading-tight text-dashboard-foreground">{part({ day: 'numeric' })}</span>
    </span>
  )
}

/** One lesson as a card. `dateTile` adds the day on the left, for lists not grouped by day (Home). */
export function StudentLessonCard({ lesson, past, zone, dateTile = false }: { lesson: StudentLesson; past: boolean; zone?: string; dateTile?: boolean }) {
  const word = past ? pastLabel(lesson) : upcomingLabel(lesson)
  const struck = lesson.status === 'cancelled'
  const tutor = tutorFullName(lesson.tutor)
  const when = past ? pastDay(lesson, zone) : studentTimeRange(lesson, zone)
  return (
    <li>
      <Link href={`/dashboard/student/lessons/${lesson.id}`} className={`flex min-h-11 items-center gap-3 rounded-dashboard-panel border border-dashboard-outline bg-dashboard-surface p-4 shadow-dashboard-card hover:bg-dashboard-surface-hover ${focusRing}`}>
        {dateTile ? <DateTile instant={lesson.scheduled_at} zone={zone} /> : null}
        <span className="min-w-0 flex-1">
          <span className={`block break-words font-medium text-dashboard-foreground ${struck ? 'line-through' : ''}`}>{lesson.topic?.title ?? lesson.title}</span>
          <span className="block text-dashboard-small text-dashboard-foreground sm:hidden">{when}</span>
          <span className="flex min-w-0 items-center gap-1.5 text-dashboard-secondary text-dashboard-muted">
            {lesson.course ? <CourseSwatch color={courseColorOf(lesson.course)} size="sm" /> : null}
            <span className="truncate">{[lesson.course?.name, tutor].filter(Boolean).join(' · ')}</span>
          </span>
          {word ? <span className={`mt-1 inline-block rounded-full border border-dashboard-outline px-2.5 py-0.5 text-dashboard-secondary font-medium ${past && lesson.status !== 'complete' ? 'text-dashboard-muted' : 'text-dashboard-foreground'}`}>{word}</span> : null}
        </span>
        <span className="hidden shrink-0 text-right text-dashboard-small tabular-nums text-dashboard-foreground sm:block">{when}</span>
        <ChevronRight aria-hidden="true" className="size-5 shrink-0 text-dashboard-muted" />
      </Link>
    </li>
  )
}

function pastDay(lesson: StudentLesson, zone?: string) {
  const day = new Intl.DateTimeFormat('en-GB', { timeZone: zone, weekday: 'short', day: 'numeric', month: 'short', year: 'numeric' }).format(new Date(lesson.scheduled_at)).replace(',', '')
  return `${day} · ${studentTimeRange(lesson, zone)}`
}

function Rows({ rows, tab, now, zone }: { rows: StudentLesson[]; tab: StudentLessonTab; now: Date; zone?: string }) {
  if (tab === 'past') return <ul className="space-y-3">{rows.map((row) => <StudentLessonCard key={row.id} lesson={row} past zone={zone} />)}</ul>
  return (
    <div className="space-y-5">
      {groupByDay(rows, now, zone).map((group) => (
        <section key={group.key} aria-label={group.heading} className="space-y-2">
          <h2 className="text-dashboard-small font-medium text-dashboard-muted">{group.heading}</h2>
          <ul className="space-y-3">{group.rows.map((row) => <StudentLessonCard key={row.id} lesson={row} past={false} zone={zone} />)}</ul>
        </section>
      ))}
    </div>
  )
}

/** SA-04: Upcoming grouped by day, Past newest first. */
export function StudentLessonsView({ state, tab, onTab, onRetry, online = true, now, zone, tutor = 'Your tutor', pathname = '/dashboard/student/lessons', search = '' }: {
  state: StudentLessonsState
  tab: StudentLessonTab
  onTab: (tab: StudentLessonTab) => void
  onRetry: () => void
  online?: boolean
  now: Date
  zone?: string
  /** The tutor's first name, for the empty lines. */
  tutor?: string
  pathname?: string
  search?: string
}) {
  const shell = (children: React.ReactNode) => <div className="w-full max-w-6xl space-y-5 px-dashboard-gutter py-6 sm:py-8">{children}</div>
  if (state.kind === 'loading') return shell(<><h1 className="sr-only">Lessons</h1><StudentLessonsSkeleton /></>)
  if (state.kind === 'error') {
    return shell(<><PageTitle>Lessons</PageTitle><ErrorState message={online ? "We couldn't load your lessons." : OFFLINE_LESSONS} onRetry={onRetry} /></>)
  }
  const { list } = state
  const none = list.counts.upcoming + list.counts.past === 0
  const panel = (id: StudentLessonTab) => (
    <TabPanel idPrefix="student-lessons" id={id} active={tab === id}>
      {none ? <EmptyState entity="lesson" title={NO_LESSONS_TITLE} body={emptyLessonsBody(tutor)} />
        : list.rows.length === 0 ? <EmptyState entity="lesson" title={id === 'upcoming' ? NO_UPCOMING_TITLE : NO_PAST_TITLE} body={id === 'upcoming' ? `When ${tutor} books your next lesson, it'll show up here.` : 'Lessons you have had show up here.'} />
          : <><Rows rows={list.rows} tab={id} now={now} zone={zone} /><Pagination page={list.page} pageCount={list.pageCount} pathname={pathname} search={search} label="Lessons pages" /></>}
    </TabPanel>
  )
  return shell(
    <>
      <PageTitle>Lessons</PageTitle>
      {!online ? <p role="status" className="text-dashboard-secondary text-dashboard-warning">You&apos;re offline. You&apos;re seeing what was loaded before.</p> : null}
      {state.refreshFailed && online ? <StaleDataNotice onRetry={onRetry} /> : null}
      <UnderlineTabs label="Lessons" idPrefix="student-lessons" items={STUDENT_LESSON_TABS} value={tab} onChange={(id) => onTab(id as StudentLessonTab)} />
      {panel('upcoming')}
      {panel('past')}
    </>,
  )
}

export { tutorFirst }
