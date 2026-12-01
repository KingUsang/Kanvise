import Link from 'next/link'
import { BellRing, CalendarDays, ChevronRight, ClipboardCheck } from 'lucide-react'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Card, Panel } from '@/components/ui/card'
import { CourseSwatch, courseColorOf } from '@/components/ui/course-swatch'
import { EntityIcon } from '@/components/ui/entity-icon'
import { Skeleton, SkeletonGroup } from '@/components/ui/skeleton'
import { ErrorState } from '@/components/dashboard/async-states'
import { nextLessonWhen, tutorFullName, upcomingLabel, type StudentLesson } from '@/lib/student-lessons'
import { StudentLessonCard } from './student-lessons-view'
import { firstDayCard, formatHomeDate, NO_LESSON_TITLE, NOTHING_DUE, noLessonLine, REMINDER_CARD_TITLE, studentGreeting } from '@/lib/student-home'

/**
 * Home for a student with nothing scheduled (09 SA-03 and Empty first day).
 * Lesson, homework and summary rows arrive with steps 4 and 5; until then the
 * cards below are all a student can have.
 */
export type StudentHomeLessons =
  | { kind: 'loading' }
  | { kind: 'error'; onRetry: () => void }
  | { kind: 'ready'; next: StudentLesson | null; more: StudentLesson[] }

/** The Next lesson card. There is no Join button yet: joining arrives with the classroom. */
function NextLesson({ lessons, tutor, today, timeZone }: { lessons: StudentHomeLessons; tutor: string; today: Date; timeZone?: string | null }) {
  if (lessons.kind === 'loading') return <SkeletonGroup label="Loading your next lesson"><Skeleton className="h-16 w-full" /></SkeletonGroup>
  if (lessons.kind === 'error') return <ErrorState size="card" message="We couldn't load your next lesson." onRetry={lessons.onRetry} />
  const next = lessons.next
  if (!next) {
    return (
      <div className="flex items-start gap-3">
        <EntityIcon entity="lesson" size="lg" />
        <div className="min-w-0">
          <p className="font-semibold text-dashboard-foreground">{NO_LESSON_TITLE}</p>
          <p className="mt-0.5 text-dashboard-small text-dashboard-muted">{noLessonLine(tutor)}</p>
        </div>
      </div>
    )
  }
  const word = upcomingLabel(next)
  return (
    <Link href={`/dashboard/student/lessons/${next.id}`} className="flex min-h-11 items-center gap-3 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-dashboard-focus">
      <CourseSwatch color={courseColorOf({ id: next.course?.id ?? next.id, colour: next.course?.colour ?? null })} size="lg" />
      <span className="min-w-0 flex-1">
        <span className="block break-words font-semibold text-dashboard-foreground">{next.topic?.title ?? next.title}</span>
        <span className="block text-dashboard-small text-dashboard-foreground">{nextLessonWhen(next, today, timeZone ?? undefined)}</span>
        <span className="block truncate text-dashboard-secondary text-dashboard-muted">{[next.course?.name, tutorFullName(next.tutor)].filter(Boolean).join(' · ')}</span>
        {word ? <span className="mt-1 inline-block rounded-full border border-dashboard-outline px-2.5 py-0.5 text-dashboard-secondary font-semibold text-dashboard-foreground">{word}</span> : null}
      </span>
    </Link>
  )
}

export type StudentHomeTodoItem = {
  kind: 'homework' | 'quiz'
  id: string
  courseId: string
  courseName: string
  courseColour: string | null
  title: string
  meta: string
  href: string
  urgent?: boolean
}

export type StudentHomeTodos =
  | { kind: 'loading' }
  | { kind: 'error'; onRetry: () => void }
  | { kind: 'ready'; items: StudentHomeTodoItem[] }

export function StudentHomeView({ firstName, tutor, today, timeZone, reminder, lessons = { kind: 'ready', next: null, more: [] }, todos = { kind: 'ready', items: [] } }: {
  firstName: string
  /** The tutor's or agency's name, as the student knows them. */
  tutor: string
  today: Date
  timeZone?: string | null
  /** The one-time reminder card; left out once the student has answered it. */
  /** Upcoming lessons. Without them the card says none is booked. */
  lessons?: StudentHomeLessons
  todos?: StudentHomeTodos
  reminder?: { onTurnOn: () => void; onNotNow: () => void; pending?: boolean; error?: string | null } | null
}) {
  return (
    <div className="mx-auto w-full max-w-3xl space-y-6 px-dashboard-gutter py-6 sm:py-8">
      <header>
        <h1 className="text-dashboard-page-title font-medium text-dashboard-foreground md:text-dashboard-page-title-desktop">{studentGreeting(firstName)}</h1>
        <p className="mt-1 text-dashboard-small text-dashboard-muted">{formatHomeDate(today, timeZone)}</p>
      </header>

      {reminder ? (
        <Card aria-label={REMINDER_CARD_TITLE} className="flex flex-col gap-4 sm:flex-row sm:items-center">
          <span aria-hidden="true" className="flex size-10 shrink-0 items-center justify-center rounded-full bg-dashboard-highlight text-dashboard-primary"><BellRing className="size-5" /></span>
          <div className="min-w-0 flex-1">
            <p className="font-semibold text-dashboard-foreground">{REMINDER_CARD_TITLE}</p>
            {reminder.error ? <p role="alert" className="mt-1 text-dashboard-small text-dashboard-danger">{reminder.error}</p> : null}
          </div>
          <div className="flex flex-wrap gap-2">
            <Button onClick={reminder.onTurnOn} pending={reminder.pending}>Turn on notifications</Button>
            <Button variant="quiet" onClick={reminder.onNotNow} disabled={reminder.pending}>Not now</Button>
          </div>
        </Card>
      ) : null}

      <Panel title="Next lesson" aria-label="Next lesson">
        <NextLesson lessons={lessons} tutor={tutor} today={today} timeZone={timeZone} />
      </Panel>

      {lessons.kind === 'ready' && lessons.more.length > 0 ? (
        <section aria-label="Coming up" className="space-y-3">
          <h2 className="text-dashboard-section-title font-semibold text-dashboard-foreground">Coming up</h2>
          <ul className="space-y-3">{lessons.more.map((lesson) => <StudentLessonCard key={lesson.id} lesson={lesson} past={false} zone={timeZone ?? undefined} />)}</ul>
        </section>
      ) : null}
      {lessons.kind === 'ready' && lessons.next ? (
        <Link href="/dashboard/student/lessons" className="inline-flex min-h-11 items-center text-dashboard-small font-semibold text-dashboard-primary hover:underline focus-visible:outline-2 focus-visible:outline-dashboard-focus">All lessons</Link>
      ) : null}

      <Panel title="To do" aria-label="To do">
        {todos.kind === 'loading' ? (
          <SkeletonGroup label="Loading your to do list"><Skeleton className="h-14 w-full" /></SkeletonGroup>
        ) : todos.kind === 'error' ? (
          <ErrorState size="card" message="We couldn't load your to do list." onRetry={todos.onRetry} />
        ) : todos.items.length === 0 ? (
          <div className="flex items-center gap-3 text-dashboard-muted">
            <ClipboardCheck aria-hidden="true" className="size-5 shrink-0" />
            <p className="text-sm">{NOTHING_DUE}</p>
          </div>
        ) : (
          <ul className="divide-y divide-dashboard-outline">
            {todos.items.map((item) => (
              <li key={`${item.kind}-${item.id}`} className="py-2 first:pt-0 last:pb-0">
                <Link
                  href={item.href}
                  className="flex min-h-11 items-center gap-3 rounded-dashboard-control px-1 py-1 hover:bg-dashboard-surface-hover focus-visible:outline-2 focus-visible:outline-dashboard-focus"
                >
                  <CourseSwatch color={courseColorOf({ id: item.courseId, colour: item.courseColour })} size="sm" />
                  <span className="min-w-0 flex-1">
                    <span className="block truncate font-semibold text-dashboard-foreground">{item.title}</span>
                    <span className="block truncate text-dashboard-secondary text-dashboard-muted">
                      {[item.courseName, item.meta].filter(Boolean).join(' · ')}
                    </span>
                  </span>
                  {item.urgent ? <Badge tone="danger">Overdue</Badge> : null}
                  <ChevronRight aria-hidden="true" className="size-4 shrink-0 text-dashboard-muted" />
                </Link>
              </li>
            ))}
          </ul>
        )}
      </Panel>

      {lessons.kind === 'ready' && !lessons.next ? <Card className="flex items-start gap-3 bg-dashboard-surface-subtle">
        <CalendarDays aria-hidden="true" className="mt-0.5 size-5 shrink-0 text-dashboard-primary" />
        <p className="text-sm leading-6 text-dashboard-foreground">{firstDayCard(tutor)}</p>
      </Card> : null}
    </div>
  )
}
