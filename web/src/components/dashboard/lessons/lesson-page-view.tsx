'use client'

import { CourseSwatch, courseColorOf } from '@/components/ui/course-swatch'
import Link from 'next/link'
import { useEffect, useRef, useState, type ReactNode } from 'react'
import { Check, Pencil, Video } from 'lucide-react'
import { Alert } from '@/components/ui/alert'
import { Avatar } from '@/components/ui/avatar'
import { Button, LinkButton } from '@/components/ui/button'
import { Card } from '@/components/ui/card'
import type { MenuItem } from '@/components/ui/menu'
import { PageHeader } from '@/components/ui/page-header'
import { SaveStatus } from '@/components/ui/save-status'
import { Skeleton, SkeletonGroup } from '@/components/ui/skeleton'
import { StatusChip } from '@/components/ui/status-chip'
import { TabPanel, UnderlineTabs } from '@/components/ui/tabs'
import { fieldControlClassName } from '@/components/ui/field'
import { ErrorState } from '@/components/dashboard/async-states'
import type { FieldState } from '@/lib/offline/save-queue'
import { useOnline } from '@/lib/offline/use-online'
import { lessonPersonName, saveLessonNotes, type LessonDetail, type LessonPlanOptions } from '@/lib/lessons-api'
import { StudentLinkBlock, type StudentLinksState } from './student-links'
import { activityText, chipStatus, formatClock, formatDay, formatShortDay, lessonTimeFact, viewerZone, zoneCity } from '@/lib/lessons-format'
import { ClassroomLinkButton } from '@/components/classroom/classroom-link'

export type LessonPageState =
  | { kind: 'loading' }
  | { kind: 'error' }
  | { kind: 'notFound' }
  | { kind: 'ready'; lesson: LessonDetail }

export type LessonTabId = 'summary' | 'session' | 'plan' | 'notes'

/** Tabs of a lesson page that has not run yet (05 LP-01). Summary and Session come with the lesson (LP-02). */
export const LESSON_PAGE_TABS: Array<{ id: LessonTabId; label: string }> = [
  { id: 'plan', label: 'Lesson plan' },
  { id: 'notes', label: 'Notes' },
]

const SESSION_TAB = { id: 'session' as const, label: 'Session' }
const SUMMARY_TAB = { id: 'summary' as const, label: 'Summary' }

/**
 * Summary · Session · Lesson plan · Notes once a lesson has ended (Awaiting summary and Complete). Session is there
 * while it runs and for Missed too (05 LP-02). A Missed lesson has no summary, so it has no Summary tab.
 */
export function lessonPageTabs(status: LessonDetail['status']) {
  if (status === 'awaiting_summary' || status === 'complete') return [SUMMARY_TAB, SESSION_TAB, ...LESSON_PAGE_TABS]
  return ['live', 'missed'].includes(status) ? [SESSION_TAB, ...LESSON_PAGE_TABS] : LESSON_PAGE_TABS
}

/** The tab a lesson page opens on when the address names none: Summary for an ended lesson, else Lesson plan. */
export const defaultLessonTab = (status: LessonDetail['status']): LessonTabId => (status === 'awaiting_summary' || status === 'complete' ? 'summary' : 'plan')

/** The tab named in the address, or null when it names none that exists. */
export function parseLessonTab(value: string | null): LessonTabId | null {
  return value === 'session' || value === 'summary' || LESSON_PAGE_TABS.some((tab) => tab.id === value) ? (value as LessonTabId) : null
}

/** Links are useful while a lesson is coming or running, and for a lesson that was never held (Start anyway keeps them). */
export const showsJoinLinks = (status: LessonDetail['status']) => ['planned', 'live', 'not_held'].includes(status)

export type LessonPageActions = {
  onReschedule: () => void
  onCancel: () => void
  onDuplicate: () => void
  onUndo: () => void
  onEditStudents: () => void
  onChangeTutor: () => void
  onLinkTopic: (topicId: string | null) => Promise<void>
  onRetry: () => void
  /** Homework and a quiz for this lesson's students, one-off lessons included. Left out, the buttons are not shown. */
  onSetHomework?: () => void
  onMakeQuiz?: () => void
}

/** Skeleton cards shaped like the page (SH-09). */
export function LessonPageSkeleton() {
  return (
    <>
    <h1 className="sr-only">Lesson</h1>
    <SkeletonGroup label="Loading lesson" className="space-y-5">
      <div className="flex items-center gap-3">
        <Skeleton className="size-8" />
        <Skeleton className="h-8 w-64 max-w-full" />
      </div>
      <Skeleton className="h-5 w-72 max-w-full" />
      <Skeleton className="h-11 w-full" />
      <div className="grid grid-cols-[minmax(0,1fr)] gap-4 lg:grid-cols-[minmax(0,3fr)_minmax(0,2fr)]">
        <Skeleton className="h-64 w-full rounded-dashboard-panel" />
        <div className="space-y-4">
          <Skeleton className="h-32 w-full rounded-dashboard-panel" />
          <Skeleton className="h-40 w-full rounded-dashboard-panel" />
        </div>
      </div>
    </SkeletonGroup>
    </>
  )
}

function SectionTitle({ children, action, id }: { children: ReactNode; action?: ReactNode; id?: string }) {
  return (
    <div className="mb-3 flex items-center justify-between gap-3">
      <h2 id={id} className="text-dashboard-section-title font-medium text-dashboard-foreground">{children}</h2>
      {action}
    </div>
  )
}

const quietButton = 'inline-flex min-h-11 items-center gap-1 rounded-dashboard-control px-2 text-dashboard-small font-medium text-dashboard-primary hover:underline focus-visible:outline-2 focus-visible:outline-dashboard-focus'

const NOTES_PLACEHOLDER = 'No notes yet. Jot down anything to remember for this lesson.'
const NOTES_DELAY_MS = 800

/**
 * Lesson notes (LP-01): one note per lesson, saved as you type. Staff only;
 * the API never sends it to a student.
 */
export function LessonNotes({ lessonId, initial, save = saveLessonNotes, delayMs = NOTES_DELAY_MS, onBodyChange }: {
  lessonId: string
  initial: string
  save?: (id: string, body: string) => Promise<unknown>
  delayMs?: number
  onBodyChange?: (body: string) => void
}) {
  const online = useOnline()
  const [body, setBody] = useState(initial)
  const [state, setState] = useState<FieldState>('idle')
  const [savedAt, setSavedAt] = useState<Date | null>(null)
  /** Something typed has not been saved yet. */
  const [dirty, setDirty] = useState(false)
  const dirtyRef = useRef(false)
  const latest = useRef(initial)
  const saveRef = useRef(save)
  const onlineRef = useRef(online)
  const attempt = useRef(0)

  useEffect(() => {
    saveRef.current = save
    onlineRef.current = online
  }, [save, online])

  useEffect(() => {
    return () => {
      if (dirtyRef.current && onlineRef.current) {
        dirtyRef.current = false
        void saveRef.current(lessonId, latest.current).catch(() => undefined)
      }
    }
  }, [lessonId])

  async function flush() {
    const text = latest.current
    const mine = ++attempt.current
    setState('saving')
    try {
      await save(lessonId, text)
      if (mine === attempt.current && text === latest.current) {
        dirtyRef.current = false
        setDirty(false)
        setState('saved')
        setSavedAt(new Date())
      }
    } catch {
      if (mine === attempt.current) setState('couldnt-save')
    }
  }

  useEffect(() => {
    if (!dirty || !online) return
    const timer = setTimeout(() => { void flush() }, delayMs)
    return () => clearTimeout(timer)
    // flush reads refs, so only the text and the connection restart the wait.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [body, dirty, online, delayMs])

  // Offline with something unsaved reads as not saved, until the connection is back and the wait starts again.
  const shown: FieldState = dirty && !online ? 'couldnt-save' : state

  return (
    <div className="space-y-2">
      <p className="text-dashboard-small text-dashboard-muted">Only you, your admins and the course&apos;s tutors can see these. Students never do.</p>
      <label className="sr-only" htmlFor={`lesson-notes-${lessonId}`}>Lesson notes</label>
      <textarea
        id={`lesson-notes-${lessonId}`}
        className={`${fieldControlClassName} min-h-48`}
        rows={8}
        maxLength={20_000}
        placeholder={NOTES_PLACEHOLDER}
        value={body}
        onChange={(event) => {
          latest.current = event.target.value
          dirtyRef.current = true
          setDirty(true)
          setBody(event.target.value)
          onBodyChange?.(event.target.value)
        }}
      />
      <SaveStatus state={shown} savedAt={savedAt} onRetry={() => { void flush() }} />
      {!online && shown === 'couldnt-save' ? <p className="text-dashboard-small text-dashboard-muted">You&apos;re offline. Keep this page open and it saves when you&apos;re back online.</p> : null}
    </div>
  )
}

function PlanTab({ lesson, plan, canLink, onLinkTopic }: {
  lesson: LessonDetail
  plan: LessonPlanOptions | null
  canLink: boolean
  onLinkTopic: (topicId: string | null) => Promise<void>
}) {
  const [pending, setPending] = useState(false)
  const [failed, setFailed] = useState(false)
  const topics = plan?.status === 'active' ? plan.topics : []
  // A one-off lesson has no course page and no plan to link to.
  const oneOff = lesson.course?.kind === 'lesson_only'
  const courseHref = lesson.course && !oneOff ? `/dashboard/courses/${lesson.course.id}?tab=plan` : null

  async function link(topicId: string | null) {
    setPending(true)
    setFailed(false)
    try { await onLinkTopic(topicId) } catch { setFailed(true) } finally { setPending(false) }
  }

  return (
    <div className="space-y-4">
      {lesson.topic ? (
        <section aria-labelledby="lesson-objectives" className="rounded-dashboard-panel bg-dashboard-surface-subtle px-4 py-3">
          <div className="flex items-start justify-between gap-3">
            <div className="min-w-0">
              <p className="text-dashboard-secondary text-dashboard-muted">From the course plan</p>
              <h3 id="lesson-objectives" className="text-dashboard-body font-medium text-dashboard-foreground">
                {courseHref ? <Link href={`${courseHref}#topic-${lesson.topic.id}`} className="hover:underline">{lesson.topic.title}</Link> : lesson.topic.title}
              </h3>
            </div>
            {canLink ? <Button variant="quiet" disabled={pending} onClick={() => void link(null)}>Unlink{' '}<span className="sr-only">this topic</span></Button> : null}
          </div>
          {lesson.objectives.length > 0 ? (
            <ul aria-label="Learning objectives for this lesson" className="mt-2 space-y-1 text-dashboard-small text-dashboard-foreground">
              {lesson.objectives.map((objective) => (
                <li key={objective.id} className="flex gap-2"><Check aria-hidden="true" className="mt-0.5 size-4 shrink-0 text-dashboard-muted" />{objective.text}</li>
              ))}
            </ul>
          ) : <p className="mt-1 text-dashboard-small text-dashboard-muted">This topic has no objectives yet.</p>}
        </section>
      ) : oneOff ? null : plan && plan.status === 'active' ? (
        <section className="space-y-2">
          <p className="text-dashboard-foreground">This lesson isn&apos;t linked to a topic in the course plan.</p>
          {canLink && topics.length > 0 ? (
            <label className="block text-dashboard-small font-medium text-dashboard-foreground">Link a topic
              <select className={`${fieldControlClassName} mt-1.5`} value="" disabled={pending} onChange={(event) => { if (event.target.value) void link(event.target.value) }}>
                <option value="">Choose a topic</option>
                {topics.map((topic) => <option key={topic.id} value={topic.id}>{topic.module_title ? `${topic.module_title}: ${topic.title}` : topic.title}</option>)}
              </select>
            </label>
          ) : null}
        </section>
      ) : (
        <section className="space-y-2">
          <p className="text-dashboard-foreground">This course has no plan yet. Add one on the course page, then come back to choose the objectives for this lesson.</p>
          {courseHref ? <Link href={courseHref} className="inline-flex min-h-11 items-center font-medium text-dashboard-primary hover:underline">Add a course plan ›</Link> : null}
        </section>
      )}
      {failed ? <Alert role="alert">We couldn&apos;t save that. Nothing was changed. Try again.</Alert> : null}
    </div>
  )
}

const ACTIVITY_SHOWN = 5

function ActivityCard({ lesson }: { lesson: LessonDetail }) {
  const [all, setAll] = useState(false)
  // Oldest first, newest last (05 LP-01).
  const events = [...lesson.activity].reverse()
  const hidden = Math.max(0, events.length - ACTIVITY_SHOWN)
  const shown = all || hidden === 0 ? events : events.slice(events.length - ACTIVITY_SHOWN)
  return (
    <Card aria-labelledby="lesson-activity">
      <SectionTitle id="lesson-activity">Activity</SectionTitle>
      {events.length === 0 ? <p className="text-dashboard-muted">Nothing has happened yet.</p> : (
        <>
          {hidden > 0 && !all ? <button type="button" onClick={() => setAll(true)} className={`${quietButton} -ml-2`}>Show {hidden} more</button> : null}
          <ol className="space-y-3">
            {shown.map((event) => (
              <li key={event.id} className="text-dashboard-small">
                <p className="text-dashboard-foreground">{activityText(event.event, event.details, lesson.timezone)}</p>
                <p className="text-dashboard-muted">
                  {formatShortDay(event.at, lesson.timezone)}, {formatClock(event.at, lesson.timezone)}
                  {event.actor ? ` · ${lessonPersonName(event.actor)}` : ''}
                </p>
                {event.event === 'cancelled' && event.details.reason ? <p className="mt-0.5 break-words text-dashboard-muted">&ldquo;{event.details.reason}&rdquo;</p> : null}
              </li>
            ))}
          </ol>
        </>
      )}
    </Card>
  )
}

export function lessonActionItems(lesson: LessonDetail, actions: Pick<LessonPageActions, 'onCancel' | 'onDuplicate'>): MenuItem[] {
  const items: MenuItem[] = []
  // Duplicate opens the New lesson wizard prefilled (LP-01). It needs a course to schedule on.
  if (lesson.course && lesson.course.kind !== 'lesson_only') items.push({ label: 'Duplicate', onSelect: actions.onDuplicate })
  if (lesson.permissions.can_cancel) items.push({ label: lesson.status === 'not_held' ? 'Mark as cancelled' : 'Cancel lesson', tone: 'danger', onSelect: actions.onCancel })
  return items
}

function BeforeHomeworkCard({ homework, zone, onSetHomework, onMakeQuiz }: { homework: LessonDetail['before_homework']; zone: string; onSetHomework?: () => void; onMakeQuiz?: () => void }) {
  return (
    <Card aria-labelledby="lesson-before-homework">
      <SectionTitle id="lesson-before-homework">Before this lesson · Homework</SectionTitle>
      {homework.length ? (
        <ul className="space-y-2">
          {homework.map((item) => (
            <li key={item.id} className="flex items-start justify-between gap-3">
              <span className="min-w-0">
                <Link href={`/dashboard/homework/${item.id}`} className="font-medium text-dashboard-foreground hover:underline focus-visible:outline-2 focus-visible:outline-dashboard-focus">
                  {item.title}
                </Link>
                <span className="block text-dashboard-small text-dashboard-muted">Due {formatShortDay(item.deadline_at, zone)}</span>
              </span>
              <StatusChip
                status={item.status === 'closed' ? 'cancelled' : item.status === 'past_due' ? 'missed' : 'planned'}
                label={item.status === 'closed' ? 'Closed' : item.status === 'past_due' ? 'Past due' : 'Open'}
              />
            </li>
          ))}
        </ul>
      ) : <p className="text-dashboard-muted">Nothing is due before this lesson.</p>}
      {onSetHomework || onMakeQuiz ? (
        <div className="mt-3 flex flex-wrap gap-x-4">
          {onSetHomework ? <button type="button" onClick={onSetHomework} className={quietButton}>Set homework</button> : null}
          {onMakeQuiz ? <button type="button" onClick={onMakeQuiz} className={quietButton}>Make a quiz</button> : null}
        </div>
      ) : null}
    </Card>
  )
}

/**
 * Lesson page (LP-01, LP-02). Before this lesson and anything Kavi are not
 * here: they are left out until their steps, never disabled.
 */
export function LessonPageView({ state, actions, tab, onTab, plan, viewerIsAdmin, zone = viewerZone(), links, session, summary, banner, beforeHomework, lessonPlanSlot, paymentSlot, paidChip, openLinkSlot }: {
  state: LessonPageState
  actions: LessonPageActions
  /** The tab named in the address, or null: then the page opens on its default tab for the status. */
  tab: LessonTabId | null
  onTab: (tab: LessonTabId) => void
  /** The course's plan topics, for linking a topic. Null until loaded or when there is none. */
  plan: LessonPlanOptions | null
  viewerIsAdmin: boolean
  /** The Payment link card (admins) and the Paid chip, passed in by the client so this view needs no data layer. */
  paymentSlot?: ReactNode
  /** The shared link of a one-off lesson, above its students. */
  openLinkSlot?: ReactNode
  paidChip?: ReactNode
  /** The viewer's own zone, for the "your time" part of the Time fact. */
  zone?: string
  /** Each student's personal link (05 LP-05). Left out, the Students card shows names only. */
  links?: StudentLinksState
  /** The Session tab's content (17), made by the page that can load it. */
  session?: ReactNode
  /** The Summary tab's content (08 SM-05), made by the page that loads the summary. */
  summary?: ReactNode
  /** The banner above the tabs for Awaiting summary and Missed (05 LP-02, 08 SM-06). */
  banner?: ReactNode
  /**
   * "Before this lesson · Homework" card (10 HW-02, 09 SA-05). Step 7: homework due before this
   * lesson, with Open, or "Nothing is due before this lesson." Left out until step 7 ships.
   */
  beforeHomework?: ReactNode
  lessonPlanSlot?: ReactNode
}) {
  const online = useOnline()
  const [notesDraftByLesson, setNotesDraftByLesson] = useState<Record<string, string>>({})
  if (state.kind === 'loading') return <LessonPageSkeleton />
  if (state.kind === 'error') {
    return (
      <>
        <h1 className="sr-only">Lesson</h1>
        <ErrorState message={online ? "We couldn't load this lesson." : "You're offline. Reconnect to load this lesson."} onRetry={actions.onRetry} />
      </>
    )
  }
  if (state.kind === 'notFound') {
    return (
      <section className="rounded-dashboard-panel border border-dashboard-outline bg-dashboard-surface px-4 py-14 text-center">
        <h1 className="text-dashboard-section-title font-medium text-dashboard-foreground">We couldn&apos;t find this lesson.</h1>
        <p className="mt-1 text-dashboard-muted">It may have been removed, or it may not be one of your lessons.</p>
        <LinkButton className="mt-4" href="/dashboard/lessons" variant="outline">Back to lessons</LinkButton>
      </section>
    )
  }

  const { lesson } = state
  const { permissions } = lesson
  const items = lessonActionItems(lesson, actions)
  const own = lesson.timezone
  const facts: ReactNode[] = [
    <span key="date">{formatDay(lesson.scheduled_at, own)}</span>,
    <span key="time">{lessonTimeFact(lesson, zone)}</span>,
    ...(lesson.course?.kind === 'lesson_only' ? [<span key="course" className="inline-flex min-h-11 items-center text-dashboard-foreground">One lesson</span>] : []),
    ...(lesson.course && lesson.course.kind !== 'lesson_only' ? [(
      <Link key="course" href={`/dashboard/courses/${lesson.course.id}`} className="inline-flex min-h-11 items-center gap-1.5 text-dashboard-foreground hover:underline">
        <CourseSwatch color={courseColorOf({ id: lesson.course.id, colour: lesson.course.colour })} />
        {lesson.course.name}
      </Link>
    )] : []),
    ...(lesson.series ? [<span key="series">Lesson {lesson.series.position} of {lesson.series.total}</span>] : []),
  ]
  const cancelledOn = lesson.cancelled_at ? formatShortDay(lesson.cancelled_at, own) : null
  const replacementHref = lesson.course && lesson.course.kind !== 'lesson_only' ? `/dashboard/lessons?new=1&course=${lesson.course.id}` : '/dashboard/lessons?new=1'
  // Join classroom is the primary action while a lesson is coming or running (05 LP-01). Reschedule then moves beside it.
  const canJoin = lesson.status === 'planned' || lesson.status === 'live'
  const primary = canJoin
    ? (
      <ClassroomLinkButton href={`/class/${lesson.id}`} variant="primary">
        <Video aria-hidden="true" className="size-4" />
        {lesson.status === 'live' ? 'Rejoin classroom' : 'Join classroom'}
      </ClassroomLinkButton>
    )
    : permissions.can_reschedule
      ? <Button variant="primary" onClick={actions.onReschedule}>Reschedule</Button>
      : undefined
  const secondaryActions = canJoin && permissions.can_reschedule ? [{ label: 'Reschedule', onSelect: actions.onReschedule }] : undefined
  const tabItems = lessonPageTabs(lesson.status)
  const activeTab = tab && tabItems.some((item) => item.id === tab) ? tab : defaultLessonTab(lesson.status)
  const linksShown = Boolean(links) && showsJoinLinks(lesson.status)

  return (
    <div className="space-y-5">
      <PageHeader
        title={lesson.title}
        status={<span className="inline-flex flex-wrap items-center gap-2"><StatusChip status={chipStatus(lesson)} />{paidChip}</span>}
        facts={facts}
        primaryAction={primary}
        secondaryActions={secondaryActions}
        phonePrimary="full-width"
        menuItems={items}
        tabs={<UnderlineTabs label="Lesson" idPrefix="lesson" items={tabItems} value={activeTab} onChange={(id) => onTab(id as LessonTabId)} />}
      />

      {lesson.status === 'cancelled' ? (
        <Alert tone="info">
          <p>This lesson was cancelled{cancelledOn ? ` on ${cancelledOn}` : ''}.</p>
          <div className="mt-2 flex flex-wrap gap-2">
            {permissions.can_undo ? <Button variant="outline" onClick={actions.onUndo}>Undo cancel</Button> : null}
            {lesson.course ? <LinkButton href={replacementHref} variant="outline">Schedule a replacement</LinkButton> : null}
          </div>
        </Alert>
      ) : null}
      {lesson.status === 'not_held' ? (
        <Alert tone="info">
          <p>This lesson didn&apos;t take place. It was due at {formatClock(lesson.scheduled_at, own)} and wasn&apos;t started.</p>
          {permissions.can_reschedule || permissions.can_cancel ? (
            <div className="mt-2 flex flex-wrap gap-2">
              {permissions.can_reschedule ? <Button variant="outline" onClick={actions.onReschedule}>Reschedule</Button> : null}
              {permissions.can_cancel ? <Button variant="outline" onClick={actions.onCancel}>Mark as cancelled</Button> : null}
            </div>
          ) : null}
        </Alert>
      ) : null}
      {banner}
      {lesson.status === 'live' ? <Alert tone="info">This lesson is on now.</Alert> : null}

      <div className="grid grid-cols-[minmax(0,1fr)] gap-4 lg:grid-cols-[minmax(0,3fr)_minmax(0,2fr)]">
        <div className="min-w-0">
          {tabItems.some((item) => item.id === 'summary') ? (
            <TabPanel idPrefix="lesson" id="summary" active={activeTab === 'summary'}>
              <Card>{summary}</Card>
            </TabPanel>
          ) : null}
          {tabItems.some((item) => item.id === 'session') ? (
            <TabPanel idPrefix="lesson" id="session" active={activeTab === 'session'}>
              {session}
            </TabPanel>
          ) : null}
          <TabPanel idPrefix="lesson" id="plan" active={activeTab === 'plan'}>
            <Card className="space-y-5">
              <PlanTab lesson={lesson} plan={plan} canLink={permissions.can_reschedule} onLinkTopic={actions.onLinkTopic} />
              {lessonPlanSlot ? (
                <div className="border-t border-dashboard-outline pt-4">
                  {lessonPlanSlot}
                </div>
              ) : null}
            </Card>
          </TabPanel>
          <TabPanel idPrefix="lesson" id="notes" active={activeTab === 'notes'}>
            <Card>
              <LessonNotes
                key={lesson.id}
                lessonId={lesson.id}
                initial={notesDraftByLesson[lesson.id] ?? lesson.notes.body}
                onBodyChange={(next) => setNotesDraftByLesson((prev) => ({ ...prev, [lesson.id]: next }))}
              />
            </Card>
          </TabPanel>
        </div>
        <div className="min-w-0 space-y-4">
          {beforeHomework ?? (
            <BeforeHomeworkCard
              homework={lesson.before_homework}
              zone={zone}
              onSetHomework={permissions.can_reschedule ? actions.onSetHomework : undefined}
              onMakeQuiz={permissions.can_reschedule ? actions.onMakeQuiz : undefined}
            />
          )}
          <ActivityCard lesson={lesson} />
          {paymentSlot}
          <Card aria-labelledby="lesson-tutor">
            <SectionTitle id="lesson-tutor" action={permissions.can_change_tutor && viewerIsAdmin ? (
              <button type="button" onClick={actions.onChangeTutor} className={quietButton}>Change</button>
            ) : undefined}>Tutor</SectionTitle>
            {lesson.tutor ? (
              <div className="flex items-center gap-3 py-1">
                <Avatar name={lessonPersonName(lesson.tutor)} size="sm" />
                <span className="min-w-0 truncate font-medium text-dashboard-foreground">{lessonPersonName(lesson.tutor)}</span>
              </div>
            ) : <p className="text-dashboard-muted">No tutor on this lesson.</p>}
          </Card>
          <Card aria-labelledby="lesson-students" id="join-links">
            <SectionTitle id="lesson-students" action={permissions.can_edit_students ? (
              <button type="button" onClick={actions.onEditStudents} aria-label="Edit students" className={quietButton}><Pencil aria-hidden="true" className="size-4" />Edit</button>
            ) : undefined}>Students</SectionTitle>
            {openLinkSlot}
            {lesson.students.items.length === 0 ? <p className="text-dashboard-muted">No students on this lesson{openLinkSlot ? ' yet' : ''}.</p> : (
              <ul>
                {lesson.students.items.map((student) => {
                  const differs = student.timezone && student.timezone !== own
                  return (
                    <li key={student.id} className="flex items-start gap-3 py-1.5">
                      <span className="mt-1.5"><Avatar name={lessonPersonName(student)} size="sm" /></span>
                      <span className="min-w-0 flex-1">
                        <Link href={`/dashboard/students/${student.id}`} className="flex min-h-11 min-w-0 items-center font-medium text-dashboard-foreground hover:underline"><span className="truncate">{lessonPersonName(student)}</span></Link>
                        {differs ? <span className="block text-dashboard-secondary text-dashboard-muted">{formatClock(lesson.scheduled_at, student.timezone as string)} {zoneCity(student.timezone as string)} time</span> : null}
                        {linksShown && links ? <StudentLinkBlock studentId={student.id} firstName={student.first_name || lessonPersonName(student)} links={links} /> : null}
                      </span>
                    </li>
                  )
                })}
              </ul>
            )}
            {linksShown || openLinkSlot ? (
              <div className="mt-3 border-t border-dashboard-outline pt-2">
                <Link
                  href="/help/share/join-your-lesson?from=lesson-links"
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex min-h-11 items-center text-dashboard-small font-medium text-dashboard-primary underline-offset-2 hover:underline"
                >
                  Send student join guide
                </Link>
              </div>
            ) : null}
          </Card>
        </div>
      </div>
    </div>
  )
}
