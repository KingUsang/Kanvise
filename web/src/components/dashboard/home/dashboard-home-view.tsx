'use client'

import Link from 'next/link'
import { useState } from 'react'
import { CalendarX, ChevronLeft, ChevronRight, ClipboardPen, FileWarning, Link2, UserRoundCheck, UserRoundX, Users, Video, X } from 'lucide-react'
import { LinkButton } from '@/components/dashboard/action-controls'
import {
  KaviNotNowPrompt,
  KaviSuggestionCard,
  type KaviDismissReason,
} from '@/components/kavi/kavi-suggestion-card'
import { KaviMark } from '@/components/onboarding/kavi-line'
import { Button } from '@/components/ui/button'
import { Panel } from '@/components/ui/card'
import { AlertDialog } from '@/components/ui/dialog'
import { CourseSwatch, courseColorFor } from '@/components/ui/course-swatch'
import { PageHeader } from '@/components/ui/page-header'
import { Skeleton, SkeletonGroup } from '@/components/ui/skeleton'
import { StatusChip } from '@/components/ui/status-chip'
import type { KaviSuggestionCardDraft } from '@/lib/kavi/types'
import { dismissWelcome, isWelcomeDismissed } from '@/lib/shell-preferences'
import { toast } from '@/lib/toast'
import {
  canJoinLesson,
  dayOfMonth,
  formatDateLine,
  formatNextLesson,
  formatTime,
  greetingFor,
  lessonsNotStartedDetail,
  lessonsNotStartedLabel,
  lessonsWithoutTutorDetail,
  lessonsWithoutTutorLabel,
  lessonEnd,
  linksToSendDetail,
  linksToSendLabel,
  liveNowLabel,
  localHour,
  pluralLessons,
  pluralStudents,
  studentsNotJoinedDetail,
  studentsNotJoinedLabel,
  suggestionEvidence,
  suggestionText,
  summariesOverdueDetail,
  summariesOverdueLabel,
  summariesToWriteDetail,
  summariesToWriteLabel,
  tutorsNotJoinedDetail,
  tutorsNotJoinedLabel,
  weekdayName,
  weekRangeLabel,
  type DashboardOverview,
  type DashboardSuggestion,
  type LinksToSend,
  type SummariesOverdue,
  type SummariesToWrite,
  type OverviewLesson,
} from '@/lib/dashboard-overview'

// Links to screens from later steps (Let {student} know, Homework rows) are not
// rendered at all until those steps ship (HANDOFF, hidden-links table). Join,
// Live now and Links to send ship with the classroom (step 5). Write summary and the
// summary rows ship with the lesson summary (step 6). Lesson rows open the lesson page (4b). The
// Sample course banner ships with courses (4a) and is worded without lessons or summaries.

const NEW_LESSON_HREF = '/dashboard/lessons?new=1'

/** The cards whose Use this sets a lesson's topic. */
export type TopicSuggestion = Extract<DashboardSuggestion, { kind: 'next_lesson_no_topic' | 'needs_work_twice' }>

function LessonSecondLine({ lesson, showTutor }: { lesson: OverviewLesson; showTutor: boolean }) {
  const parts = [
    lesson.student_count === null ? null : pluralStudents(lesson.student_count),
    lesson.course_name,
  ].filter(Boolean)
  return (
    <p className="truncate text-dashboard-small text-dashboard-muted">
      {parts.join(' · ')}
      {showTutor && lesson.tutor_name ? ` · with ${lesson.tutor_name}` : ''}
    </p>
  )
}

function JoinButton({ lesson, online }: { lesson: OverviewLesson; online: boolean }) {
  const quiet = lesson.status === 'planned'
  return (
    <div className="relative z-10">
      <Link
        href={`/class/${lesson.id}`}
        aria-label={`Join classroom for ${lesson.title}`}
        aria-disabled={!online}
        tabIndex={online ? undefined : -1}
        onClick={(event) => { if (!online) event.preventDefault() }}
        className={`inline-flex min-h-11 items-center justify-center gap-2 rounded-dashboard-control border px-4 text-dashboard-small font-semibold focus-visible:outline-2 focus-visible:outline-dashboard-focus ${quiet ? 'border-dashboard-outline-strong bg-dashboard-surface text-dashboard-foreground hover:bg-dashboard-surface-subtle' : 'border-transparent bg-dashboard-primary text-white hover:bg-dashboard-primary/90'} ${online ? '' : 'pointer-events-none opacity-50'}`}
      >
        <Video aria-hidden="true" className="size-4" />
        Join
      </Link>
      {online ? null : <p className="mt-1 text-dashboard-secondary text-dashboard-muted">You&apos;re offline.</p>}
    </div>
  )
}

function TodayRow({ lesson, timezone, showTutor, online }: { lesson: OverviewLesson; timezone: string; showTutor: boolean; online: boolean }) {
  const joinable = canJoinLesson(lesson.status)
  return (
    // Phones: time beside the title, Join and the status chip on their own line under it, so the
    // title is never cut to a few letters. Wider screens: one row.
    <li className="relative grid grid-cols-[4.5rem_minmax(0,1fr)] items-start gap-x-3 gap-y-2 py-3 first:pt-0 last:pb-0 sm:flex sm:items-center sm:gap-4">
      <div className="w-[4.5rem] shrink-0 text-dashboard-small">
        <p className="font-semibold text-dashboard-foreground">{formatTime(lesson.scheduled_at, timezone)}</p>
        <p className="text-dashboard-secondary text-dashboard-muted">
          <span className="sr-only">to </span>
          {formatTime(lessonEnd(lesson), timezone)}
        </p>
      </div>
      {/* The wrappers own display: CourseSwatch sets inline-block, which beat a plain `hidden`. */}
      <span className="hidden sm:inline-flex"><CourseSwatch color={courseColorFor(lesson.course_id ?? lesson.id)} size="lg" /></span>
      <div className="min-w-0 flex-1">
        <p className={`flex items-center gap-2 truncate font-semibold text-dashboard-foreground ${lesson.status === 'cancelled' ? 'line-through' : ''}`}>
          <span className="inline-flex sm:hidden"><CourseSwatch color={courseColorFor(lesson.course_id ?? lesson.id)} size="sm" /></span>
          <Link href={`/dashboard/lessons/${lesson.id}`} className="truncate after:absolute after:inset-0 focus-visible:outline-2 focus-visible:outline-dashboard-focus">{lesson.title}</Link>
        </p>
        <LessonSecondLine lesson={lesson} showTutor={showTutor} />
      </div>
      <div className="col-start-2 flex flex-wrap items-center gap-2 justify-self-start sm:shrink-0 sm:justify-self-auto">
        {joinable ? <JoinButton lesson={lesson} online={online} /> : null}
        {lesson.status === 'awaiting-summary' ? <LinkButton href={`/dashboard/lessons/${lesson.id}/summary`} variant="secondary" className="relative z-10">Write summary</LinkButton> : null}
        <StatusChip status={lesson.status} />
      </div>
    </li>
  )
}

function TodayPanel({ overview, timezone, showTutor, toggle, online }: {
  overview: DashboardOverview
  timezone: string
  showTutor: boolean
  toggle: React.ReactNode
  online: boolean
}) {
  const { today, next_lesson: next, has_any_lesson: hasAny } = overview
  return (
    <Panel
      aria-labelledby="dashboard-today"
      title={<span id="dashboard-today">Today{today.length ? <span className="ml-2 text-dashboard-small font-normal text-dashboard-muted">{pluralLessons(today.length)}</span> : null}</span>}
      actions={
        <>
          {toggle}
          {overview.live_count !== null && overview.live_count !== undefined ? (
            <Link href="/dashboard/lessons/live" className="inline-flex min-h-11 items-center gap-2 text-dashboard-small font-semibold text-dashboard-primary hover:underline focus-visible:outline-2 focus-visible:outline-dashboard-focus">
              {overview.live_count > 0 ? <span aria-hidden="true" className="size-2 rounded-full bg-dashboard-status-live animate-dashboard-live-pulse" /> : null}
              {liveNowLabel(overview.live_count)} ›
            </Link>
          ) : null}
          <Link href="/dashboard/schedule" className="inline-flex min-h-11 items-center text-dashboard-small font-semibold text-dashboard-primary hover:underline focus-visible:outline-2 focus-visible:outline-dashboard-focus">
            Open calendar ›
          </Link>
        </>
      }
    >
      {today.length ? (
        <ul>
          {today.map((lesson) => <TodayRow key={lesson.id} lesson={lesson} timezone={timezone} showTutor={showTutor} online={online} />)}
        </ul>
      ) : hasAny ? (
        <div>
          <p className="font-semibold text-dashboard-foreground">No lessons today.</p>
          {next ? (
            <p className="mt-1 text-dashboard-small text-dashboard-muted">
              Your next lesson is{' '}
              <Link href={`/dashboard/lessons/${next.id}`} className="font-semibold text-dashboard-primary hover:underline focus-visible:outline-2 focus-visible:outline-dashboard-focus">{formatNextLesson(next.scheduled_at, timezone)}{next.course_name ? ` · ${next.course_name}` : ''}</Link>.
            </p>
          ) : null}
        </div>
      ) : (
        <div>
          <p className="font-semibold text-dashboard-foreground">Nothing scheduled yet.</p>
          <p className="mt-1 text-dashboard-small text-dashboard-muted">Lessons you schedule will show here.</p>
          <LinkButton href={NEW_LESSON_HREF} variant="secondary" className="mt-3">Schedule lesson</LinkButton>
        </div>
      )}
    </Panel>
  )
}

function WeekPanel({ overview, timezone, showTutor, onWeekChange }: {
  overview: DashboardOverview
  timezone: string
  showTutor: boolean
  onWeekChange: (offset: number) => void
}) {
  const { week } = overview
  const [selectedDay, setSelectedDay] = useState<number | null>(null)
  const visibleLessons = week.lessons.filter((lesson) => selectedDay === null || lesson.day_index === selectedDay)
  const move = (delta: number) => {
    setSelectedDay(null)
    onWeekChange(week.offset + delta)
  }
  const days = week.days
  return (
    <Panel
      aria-labelledby="dashboard-week"
      actions={<Link href="/dashboard/lessons" className="inline-flex min-h-11 items-center text-dashboard-small font-semibold text-dashboard-primary hover:underline focus-visible:outline-2 focus-visible:outline-dashboard-focus">All lessons ›</Link>}
      title={
        <span className="flex flex-wrap items-center gap-2">
          <span id="dashboard-week">This week</span>
          <span className="flex items-center gap-1">
            <button type="button" aria-label="Previous week" onClick={() => move(-1)} className="inline-flex size-11 items-center justify-center rounded-dashboard-control text-dashboard-muted hover:bg-dashboard-surface-subtle focus-visible:outline-2 focus-visible:outline-dashboard-focus">
              <ChevronLeft aria-hidden="true" className="size-5" />
            </button>
            <button type="button" aria-label="Next week" onClick={() => move(1)} className="inline-flex size-11 items-center justify-center rounded-dashboard-control text-dashboard-muted hover:bg-dashboard-surface-subtle focus-visible:outline-2 focus-visible:outline-dashboard-focus">
              <ChevronRight aria-hidden="true" className="size-5" />
            </button>
          </span>
          <span className="text-dashboard-small font-normal text-dashboard-muted">{weekRangeLabel(days[0].date, days[6].date)}</span>
        </span>
      }
    >
      <div role="group" aria-label="Days of the week" data-week-strip="" className="flex gap-1.5 overflow-x-auto p-0.5 sm:grid sm:grid-cols-7 sm:gap-2 sm:overflow-visible">
        {days.map((day, index) => {
          const isToday = index === week.today_index
          const selected = selectedDay === index
          const name = `${weekdayName(day.date)}, ${pluralLessons(day.lesson_count)}`
          return (
            <button
              key={day.date}
              type="button"
              aria-pressed={selected}
              aria-label={name}
              aria-current={isToday ? 'date' : undefined}
              onClick={() => setSelectedDay(selected ? null : index)}
              className={`flex min-h-14 min-w-11 flex-1 shrink-0 flex-col items-center justify-center gap-0.5 rounded-dashboard-control border px-1 py-2 focus-visible:outline-2 focus-visible:outline-dashboard-focus ${isToday ? 'border-2 border-dashboard-location' : 'border-dashboard-outline'} ${selected ? 'bg-dashboard-surface-hover' : 'bg-dashboard-surface hover:bg-dashboard-surface-subtle'}`}
            >
              <span aria-hidden="true" className="text-dashboard-secondary text-dashboard-muted">{weekdayName(day.date, 'short')}</span>
              <span aria-hidden="true" className="text-dashboard-small font-semibold text-dashboard-foreground">{dayOfMonth(day.date)}</span>
              <span aria-hidden="true" className={`size-1.5 rounded-full ${day.lesson_count ? 'bg-dashboard-outline-strong' : ''}`} />
            </button>
          )
        })}
      </div>
      {visibleLessons.length ? (
        <div className="mt-4 space-y-4">
          {days.map((day, index) => {
            const lessons = visibleLessons.filter((lesson) => lesson.day_index === index)
            if (!lessons.length) return null
            return (
              <section key={day.date} aria-label={weekdayName(day.date)}>
                <h3 className="mb-1 text-dashboard-secondary font-semibold text-dashboard-muted">{weekdayName(day.date)} {dayOfMonth(day.date)}</h3>
                <ul className="divide-y divide-dashboard-outline">
                  {lessons.map((lesson) => (
                    <li key={lesson.id} className="relative flex items-center gap-3 py-2.5">
                      <span className="w-[4.5rem] shrink-0 text-dashboard-small font-semibold text-dashboard-foreground">{formatTime(lesson.scheduled_at, timezone)}</span>
                      <CourseSwatch color={courseColorFor(lesson.course_id ?? lesson.id)} />
                      <span className="min-w-0 flex-1">
                        <span className={`block truncate text-dashboard-small text-dashboard-foreground ${lesson.status === 'cancelled' ? 'line-through' : ''}`}>
                          <Link href={`/dashboard/lessons/${lesson.id}`} className="after:absolute after:inset-0 focus-visible:outline-2 focus-visible:outline-dashboard-focus">{lesson.title}</Link>
                        </span>
                        {showTutor && lesson.tutor_name ? <span className="block truncate text-dashboard-secondary text-dashboard-muted">with {lesson.tutor_name}</span> : null}
                      </span>
                    </li>
                  ))}
                </ul>
              </section>
            )
          })}
        </div>
      ) : (
        <p className="mt-4 font-semibold text-dashboard-foreground">
          {selectedDay === null ? 'Nothing scheduled this week.' : 'Nothing scheduled this day.'}
        </p>
      )}
    </Panel>
  )
}

function AttentionRow({ href, icon, entity, quiet, label, detail }: {
  href: string
  icon: React.ReactNode
  entity: 'student' | 'tutor'
  quiet: boolean
  label: string
  detail: string
}) {
  return (
    <li>
      <Link href={href} className="flex min-h-11 items-center gap-3 rounded-dashboard-control focus-visible:outline-2 focus-visible:outline-dashboard-focus">
        <span aria-hidden="true" className={`flex size-10 shrink-0 items-center justify-center rounded-full ${quiet ? 'bg-dashboard-surface-subtle text-dashboard-muted' : entity === 'student' ? 'bg-dashboard-entity-student-tint text-dashboard-entity-student' : 'bg-dashboard-entity-tutor-tint text-dashboard-entity-tutor'}`}>
          {icon}
        </span>
        <span className="min-w-0 flex-1">
          <span className={`block truncate font-semibold ${quiet ? 'text-dashboard-muted' : 'text-dashboard-foreground'}`}>{label}</span>
          <span className="block truncate text-dashboard-small text-dashboard-muted">{detail}</span>
        </span>
        <ChevronRight aria-hidden="true" className="size-5 shrink-0 text-dashboard-muted" />
      </Link>
    </li>
  )
}

/**
 * Needs attention (DB-05). Students and Tutors not joined yet, and for agency
 * admins Lessons that didn't start and Lessons without a tutor (4b, each only
 * when there is something). Links to send shows only when there is something to send
 * (step 5). Lesson summaries to write and Summaries overdue come with the summary (step 6); Homework rows link to a later step and are not drawn. A row with nothing to do stays
 * visible but quiet: grey icon, 0 and "all caught up".
 */
function NeedsAttentionPanel({ students, tutors, notStarted, withoutTutor, links, toWrite, overdue, timezone, now }: {
  students?: { count: number; oldest_invited_at: string | null }
  /** Links to send (every tutor), shown only when there is something to send. */
  links?: LinksToSend | null
  /** Lesson summaries to write (every tutor). Quiet at 0. */
  toWrite?: SummariesToWrite | null
  /** Summaries overdue, by tutor (agency admins). Quiet at 0. */
  overdue?: SummariesOverdue | null
  tutors?: { count: number; oldest_invited_at: string | null }
  notStarted?: NonNullable<DashboardOverview['needs_attention']>['lessons_not_started']
  withoutTutor?: NonNullable<DashboardOverview['needs_attention']>['lessons_without_tutor']
  timezone: string
  now: Date
}) {
  return (
    <Panel aria-labelledby="dashboard-attention" title={<span id="dashboard-attention">Needs attention</span>}>
      <ul className="space-y-1">
        {toWrite ? (
          <AttentionRow
            href="/dashboard/lessons?tab=awaiting_summary"
            icon={<ClipboardPen className="size-5" />}
            entity="tutor"
            quiet={toWrite.count === 0}
            label={summariesToWriteLabel(toWrite.count)}
            detail={summariesToWriteDetail(toWrite.count)}
          />
        ) : null}
        {overdue ? (
          <AttentionRow
            href="/dashboard/lessons?tab=awaiting_summary"
            icon={<FileWarning className="size-5" />}
            entity="tutor"
            quiet={overdue.count === 0}
            label={summariesOverdueLabel(overdue.count)}
            detail={summariesOverdueDetail(overdue)}
          />
        ) : null}
        {links && links.count > 0 ? (
          <AttentionRow
            href={`/dashboard/lessons/${links.lesson_id}#join-links`}
            icon={<Link2 className="size-5" />}
            entity="student"
            quiet={false}
            label={linksToSendLabel(links.count)}
            detail={linksToSendDetail(links)}
          />
        ) : null}
        {tutors ? (
          <AttentionRow
            href="/dashboard/tutors?status=invited"
            icon={<Users className="size-5" />}
            entity="tutor"
            quiet={tutors.count === 0}
            label={tutorsNotJoinedLabel(tutors.count)}
            detail={tutorsNotJoinedDetail(tutors.count, tutors.oldest_invited_at, now)}
          />
        ) : null}
        {notStarted && notStarted.count > 0 && notStarted.latest ? (
          <AttentionRow
            href="/dashboard/lessons?tab=not_held"
            icon={<CalendarX className="size-5" />}
            entity="tutor"
            quiet={false}
            label={lessonsNotStartedLabel(notStarted.count)}
            detail={lessonsNotStartedDetail(notStarted.latest, timezone)}
          />
        ) : null}
        {withoutTutor && withoutTutor.count > 0 ? (
          <AttentionRow
            href={withoutTutor.courses.length === 1 ? `/dashboard/courses/${withoutTutor.courses[0].id}` : '/dashboard/courses'}
            icon={<UserRoundX className="size-5" />}
            entity="tutor"
            quiet={false}
            label={lessonsWithoutTutorLabel(withoutTutor.count)}
            detail={lessonsWithoutTutorDetail(withoutTutor.courses)}
          />
        ) : null}
        {students ? (
          <AttentionRow
            href="/dashboard/students?status=invited"
            icon={<UserRoundCheck className="size-5" />}
            entity="student"
            quiet={students.count === 0}
            label={studentsNotJoinedLabel(students.count)}
            detail={studentsNotJoinedDetail(students.count, students.oldest_invited_at, now)}
          />
        ) : null}
      </ul>
    </Panel>
  )
}

/**
 * Suggestions (DB-06): fixed-rule cards first plus up to 3 total cards with Kavi.
 * Use this sets the lesson's topic or runs Kavi's action; Not now hides the card and
 * shows an inline optional "Why not?" feedback prompt.
 */
function SuggestionsPanel({
  suggestions,
  timezone,
  online,
  onUse,
  kaviSuggestionsEnabled = false,
  kaviCards = [],
  onUseKaviCard,
  kaviDraftId = null,
  onDismissSuggestion,
}: {
  suggestions: DashboardSuggestion[]
  timezone: string
  online: boolean
  onUse?: (suggestion: TopicSuggestion) => Promise<void>
  kaviSuggestionsEnabled?: boolean
  kaviCards?: KaviSuggestionCardDraft[]
  kaviDraftId?: string | null
  onUseKaviCard?: (card: KaviSuggestionCardDraft) => Promise<void>
  onDismissSuggestion?: (params: {
    ruleCardKey?: string
    draftId?: string
    reasonChip?: KaviDismissReason | null
  }) => void
}) {
  const [hidden, setHidden] = useState<string[]>([])
  const [pending, setPending] = useState<string | null>(null)
  const [whyNot, setWhyNot] = useState<Array<{ id: string; ruleCardKey?: string; draftId?: string }>>([])

  const keyOf = (suggestion: DashboardSuggestion) =>
    suggestion.kind === 'nothing_booked_next_week'
      ? `week:${suggestion.course_id}`
      : `${suggestion.kind === 'needs_work_twice' ? 'work' : 'topic'}:${suggestion.lesson_id}`

  const shownRule = suggestions.filter((suggestion) => !hidden.includes(keyOf(suggestion)))
  const visibleKavi = kaviCards
    .filter((card) => !hidden.includes(`card:${card.card_key}`))
    .slice(0, Math.max(0, 3 - shownRule.length))

  if (!shownRule.length && !visibleKavi.length && !whyNot.length) return null

  const triggerNotNow = (id: string, meta: { ruleCardKey?: string; draftId?: string }) => {
    setHidden((current) => [...current, id])
    setWhyNot((current) => [...current, { id, ...meta }])
  }

  const resolveWhyNot = (id: string, meta: { ruleCardKey?: string; draftId?: string }, reasonChip?: KaviDismissReason | null) => {
    setWhyNot((current) => current.filter((item) => item.id !== id))
    onDismissSuggestion?.({
      ruleCardKey: meta.ruleCardKey,
      draftId: meta.draftId,
      reasonChip: reasonChip ?? null,
    })
  }

  return (
    <Panel
      aria-labelledby="dashboard-suggestions"
      title={
        kaviSuggestionsEnabled ? (
          <span id="dashboard-suggestions" className="inline-flex items-center gap-2">
            <KaviMark />
            <span>Kavi suggests</span>
          </span>
        ) : (
          <span id="dashboard-suggestions">Suggestions</span>
        )
      }
    >
      <ul className="space-y-3">
        {shownRule.map((suggestion) => {
          const key = keyOf(suggestion)
          return (
            <li key={key} className="rounded-dashboard-control border border-dashboard-outline p-3">
              <p className="text-dashboard-small text-dashboard-foreground">{suggestionText(suggestion, timezone)}</p>
              {suggestion.kind === 'needs_work_twice' ? (
                <p className="mt-1"><Link href={`/dashboard/lessons/${suggestion.evidence[0]?.lesson_id ?? suggestion.lesson_id}?tab=summary`} className="inline-flex min-h-11 items-center text-dashboard-secondary font-semibold text-dashboard-primary hover:underline focus-visible:outline-2 focus-visible:outline-dashboard-focus">{suggestionEvidence(suggestion, timezone)}</Link></p>
              ) : null}
              <div className="mt-2 flex flex-wrap items-center gap-2">
                {suggestion.kind !== 'nothing_booked_next_week' ? (
                  <>
                    <Button
                      variant="secondary"
                      pending={pending === key}
                      disabledReason={online ? undefined : "You're offline."}
                      onClick={async () => {
                        if (!onUse) return
                        setPending(key)
                        try { await onUse(suggestion); setHidden((current) => [...current, key]) } catch { /* the parent already said what went wrong */ } finally { setPending(null) }
                      }}
                    >
                      Use this
                    </Button>
                    <Link href={`/dashboard/lessons/${suggestion.lesson_id}`} className="inline-flex min-h-11 items-center text-dashboard-small font-semibold text-dashboard-primary hover:underline focus-visible:outline-2 focus-visible:outline-dashboard-focus">Open lesson</Link>
                  </>
                ) : (
                  <LinkButton href={`${NEW_LESSON_HREF}&course=${suggestion.course_id}`} variant="secondary">Schedule a lesson</LinkButton>
                )}
                <button type="button" onClick={() => triggerNotNow(key, { ruleCardKey: key })} className="inline-flex min-h-11 items-center px-2 text-dashboard-small font-semibold text-dashboard-muted hover:underline focus-visible:outline-2 focus-visible:outline-dashboard-focus">Not now</button>
              </div>
            </li>
          )
        })}

        {visibleKavi.map((card) => {
          const cardId = `card:${card.card_key}`
          return (
            <li key={cardId}>
              <KaviSuggestionCard
                card={card}
                online={online}
                pending={pending === cardId}
                onUse={async (target) => {
                  if (!onUseKaviCard) return
                  setPending(cardId)
                  try {
                    await onUseKaviCard(target)
                    setHidden((current) => [...current, cardId])
                  } catch {
                    /* parent reports error */
                  } finally {
                    setPending(null)
                  }
                }}
                onNotNow={() =>
                  triggerNotNow(cardId, {
                    ...(kaviDraftId ? { draftId: kaviDraftId } : { ruleCardKey: card.card_key }),
                  })
                }
              />
            </li>
          )
        })}

        {whyNot.map((item) => (
          <li key={`why:${item.id}`}>
            <KaviNotNowPrompt
              onSelectReason={(reason) => resolveWhyNot(item.id, item, reason)}
              onSkip={() => resolveWhyNot(item.id, item, null)}
            />
          </li>
        ))}
      </ul>
    </Panel>
  )
}

/**
 * Welcome banner (DB-02): an invited tutor's first visit, an admin working as a
 * tutor, and an invited admin (D-03). "Test classroom" opens the private test room (07 CR-10); the admin's links go to Team and Tutors.
 */
function WelcomeBanner({ kind, agencyName, dismissKey }: { kind: 'tutor' | 'admin'; agencyName: string; dismissKey: string }) {
  const [dismissed, setDismissed] = useState(() => isWelcomeDismissed(dismissKey))
  if (dismissed) return null
  return (
    <section aria-labelledby="dashboard-welcome" className="flex items-start gap-3 rounded-dashboard-panel border border-dashboard-outline bg-dashboard-surface-subtle p-4">
      <div className="min-w-0 flex-1">
        <h2 id="dashboard-welcome" className="font-semibold text-dashboard-foreground">Welcome to {agencyName || 'your agency'}.</h2>
        <p className="mt-1 text-dashboard-small text-dashboard-muted">
          {kind === 'tutor'
            ? 'Your admin has given you access to your courses. Test your classroom before your first lesson.'
            : 'You can manage everything in the agency. Add tutors and team members, then students and courses.'}
        </p>
        {kind === 'tutor' ? <LinkButton href="/class/test" variant="secondary" className="mt-3">Test classroom</LinkButton> : null}
        {kind === 'admin' ? (
          <p className="mt-2 flex flex-wrap gap-x-4 gap-y-1 text-dashboard-small font-semibold">
            <Link href="/dashboard/tutors" className="text-dashboard-primary hover:underline">Open Tutors ›</Link>
            <Link href="/dashboard/team" className="text-dashboard-primary hover:underline">Open Team ›</Link>
          </p>
        ) : null}
      </div>
      <button
        type="button"
        aria-label="Dismiss welcome"
        onClick={() => { dismissWelcome(dismissKey); setDismissed(true) }}
        className="inline-flex size-11 shrink-0 items-center justify-center rounded-dashboard-control text-dashboard-muted hover:bg-dashboard-surface-hover focus-visible:outline-2 focus-visible:outline-dashboard-focus"
      >
        <X aria-hidden="true" className="size-5" />
      </button>
    </section>
  )
}

/**
 * Sample course banner (03 DB-02): shown while the sample exists and the
 * account has no real course yet. Two actions, no dismiss: Open the sample
 * course, and Delete sample data (asks first). It never comes back once deleted.
 * 4a words it without lessons or summaries, which come with later steps.
 */
function SampleCourseBanner({ courseId, onDelete }: { courseId: string; onDelete: () => Promise<void> }) {
  const [confirming, setConfirming] = useState(false)
  const [pending, setPending] = useState(false)
  async function confirm() {
    setPending(true)
    try {
      await onDelete()
      setConfirming(false)
    } catch {
      toast.info("We couldn't delete the sample data. Try again.")
    } finally {
      setPending(false)
    }
  }
  return (
    <>
      <section aria-labelledby="dashboard-sample" className="rounded-dashboard-panel border border-dashboard-outline bg-dashboard-surface-subtle p-4">
        <h2 id="dashboard-sample" className="font-semibold text-dashboard-foreground">Explore a sample course.</h2>
        <p className="mt-1 text-dashboard-small text-dashboard-muted">Algebra 1 Small Group is a ready-made course with a course plan, so you can see Kanvise working before your own students arrive.</p>
        <p className="mt-2 flex flex-wrap gap-x-4 gap-y-1 text-dashboard-small font-semibold">
          <Link href={`/dashboard/courses/${courseId}`} className="inline-flex min-h-11 items-center text-dashboard-primary hover:underline">Open the sample course</Link>
          <button type="button" onClick={() => setConfirming(true)} className="inline-flex min-h-11 items-center text-dashboard-primary hover:underline focus-visible:outline-2 focus-visible:outline-dashboard-focus">Delete sample data</button>
        </p>
      </section>
      <AlertDialog
        open={confirming}
        title="Delete sample data?"
        description="The sample course is removed and does not come back. Your own courses and students are not touched."
        confirmLabel="Delete sample data"
        pending={pending}
        onCancel={() => setConfirming(false)}
        onConfirm={() => void confirm()}
      />
    </>
  )
}

export function DashboardHomeView({ overview, firstName, agencyName = '', welcomeKey = 'device', now, mineOnly, onMineOnlyChange, onWeekChange, sampleCourse = null, sampleLoading = false, onDeleteSample, online = true, onUseSuggestion, kaviSuggestionsEnabled = false, kaviCards = [], kaviDraftId = null, onUseKaviCard, onDismissSuggestion }: {
  overview: DashboardOverview
  firstName: string
  /** For the Welcome banner (DB-02). */
  agencyName?: string
  /** Who dismissed it: person and account, so another login on this device still sees it. */
  welcomeKey?: string
  now: Date
  mineOnly: boolean
  onMineOnlyChange: (value: boolean) => void
  onWeekChange: (offset: number) => void
  /** The sample course to offer: it exists and the account has no real course yet. */
  sampleCourse?: { id: string } | null
  /** Still finding out. The Welcome banner waits, so at most one banner shows (DB-02). */
  sampleLoading?: boolean
  onDeleteSample?: () => Promise<void>
  /** Offline disables Use this (SH-13). */
  online?: boolean
  /** Sets the lesson's topic from a suggestion; the parent shows Undo. */
  onUseSuggestion?: (suggestion: TopicSuggestion) => Promise<void>
  kaviSuggestionsEnabled?: boolean
  kaviCards?: KaviSuggestionCardDraft[]
  kaviDraftId?: string | null
  onUseKaviCard?: (card: KaviSuggestionCardDraft) => Promise<void>
  onDismissSuggestion?: (params: {
    ruleCardKey?: string
    draftId?: string
    reasonChip?: KaviDismissReason | null
  }) => void
}) {
  // After Delete sample data the next banner waits for the next visit (DB-02).
  const [sampleDeleted, setSampleDeleted] = useState(false)
  const showSample = Boolean(sampleCourse && onDeleteSample) && !sampleDeleted
  const showWelcome = Boolean(overview.welcome) && !sampleLoading && !showSample && !sampleDeleted
  const timezone = overview.timezone
  const showTutor = overview.scope === 'all'
  const canToggleMine = overview.view === 'agency_admin' && overview.teaches
  const greeting = greetingFor(localHour(now, timezone))
  const toggle = canToggleMine ? (
    <button
      type="button"
      aria-pressed={mineOnly}
      onClick={() => onMineOnlyChange(!mineOnly)}
      className={`inline-flex min-h-11 items-center rounded-dashboard-control border px-3 text-dashboard-small font-semibold focus-visible:outline-2 focus-visible:outline-dashboard-focus ${mineOnly ? 'border-dashboard-primary bg-dashboard-surface-hover text-dashboard-primary' : 'border-dashboard-outline text-dashboard-foreground hover:bg-dashboard-surface-subtle'}`}
    >
      Mine only
    </button>
  ) : null
  return (
    <div className="space-y-6">
      <PageHeader
        title={`${greeting}${firstName ? `, ${firstName}` : ''}`}
        description={formatDateLine(now, timezone)}
        primaryAction={<LinkButton href={NEW_LESSON_HREF}>Schedule lesson</LinkButton>}
      />
      {showSample && sampleCourse && onDeleteSample ? (
        <SampleCourseBanner courseId={sampleCourse.id} onDelete={async () => { await onDeleteSample(); setSampleDeleted(true) }} />
      ) : null}
      {showWelcome && overview.welcome ? <WelcomeBanner kind={overview.welcome} agencyName={agencyName} dismissKey={welcomeKey} /> : null}
      <TodayPanel overview={overview} timezone={timezone} showTutor={showTutor} toggle={toggle} online={online} />
      {overview.needs_attention || overview.links_to_send || overview.summaries_to_write || overview.summaries_overdue ? <NeedsAttentionPanel toWrite={overview.summaries_to_write} overdue={overview.summaries_overdue} students={overview.needs_attention?.students_not_joined} tutors={overview.needs_attention?.tutors_not_joined} notStarted={overview.needs_attention?.lessons_not_started} withoutTutor={overview.needs_attention?.lessons_without_tutor} links={overview.links_to_send} timezone={timezone} now={now} /> : null}
      <WeekPanel key={overview.week.offset} overview={overview} timezone={timezone} showTutor={showTutor} onWeekChange={onWeekChange} />
      <SuggestionsPanel
        suggestions={overview.suggestions ?? []}
        timezone={timezone}
        online={online}
        onUse={onUseSuggestion}
        kaviSuggestionsEnabled={kaviSuggestionsEnabled}
        kaviCards={kaviCards}
        kaviDraftId={kaviDraftId}
        onUseKaviCard={onUseKaviCard}
        onDismissSuggestion={onDismissSuggestion}
      />
    </div>
  )
}

/** Shown from the first paint, before any data arrives (16 R-08). */
export function DashboardHomeSkeleton() {
  return (
    <>
    <h1 className="sr-only">Today</h1>
    <SkeletonGroup label="Loading your dashboard" className="space-y-6">
      <div className="space-y-2">
        <Skeleton className="h-8 w-64 max-w-full" />
        <Skeleton className="h-5 w-48 max-w-full" />
      </div>
      <Skeleton className="h-52 w-full rounded-dashboard-panel" />
      <Skeleton className="h-72 w-full rounded-dashboard-panel" />
    </SkeletonGroup>
    </>
  )
}
