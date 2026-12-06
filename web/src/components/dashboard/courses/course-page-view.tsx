'use client'

import Link from 'next/link'
import { useEffect, useState, type ReactNode } from 'react'
import { ChevronDown, Pencil, Plus, X } from 'lucide-react'
import { Alert } from '@/components/ui/alert'
import { Avatar } from '@/components/ui/avatar'
import { Badge } from '@/components/ui/badge'
import { LinkButton } from '@/components/ui/button'
import { Card } from '@/components/ui/card'
import { CourseSwatch, courseColorOf } from '@/components/ui/course-swatch'
import { Menu, type MenuItem } from '@/components/ui/menu'
import { PageHeader } from '@/components/ui/page-header'
import { Skeleton, SkeletonGroup } from '@/components/ui/skeleton'
import { TabPanel, UnderlineTabs } from '@/components/ui/tabs'
import { ErrorState } from '@/components/dashboard/async-states'
import { personName, type CourseDetail, type CourseStudent, type CourseTutor } from '@/lib/courses-api'
import { canOpenStudent, studentStatusLine, tutorsLabel } from '@/lib/courses-format'
import { formatMoment, viewerZone } from '@/lib/lessons-format'
import { BuildPlanCardSlot, PlanSummarySlot, PlanTabSlot } from './course-plan-slots'

export type CoursePageState =
  | { kind: 'loading' }
  | { kind: 'error' }
  | { kind: 'notFound' }
  | { kind: 'ready'; course: CourseDetail }

export type CourseTab = 'summary' | 'plan' | 'resources' | 'homework' | 'quizzes'

/** Tabs built so far. Homework and Quizzes are added in step 7 (10, 11). */
export const COURSE_TABS: Array<{ id: CourseTab; label: string }> = [
  { id: 'summary', label: 'Summary' },
  { id: 'plan', label: 'Course plan' },
  { id: 'homework', label: 'Homework' },
  { id: 'quizzes', label: 'Quizzes' },
  { id: 'resources', label: 'Resources' },
]

export function parseCourseTab(value: string | null): CourseTab {
  return COURSE_TABS.some((tab) => tab.id === value) ? (value as CourseTab) : 'summary'
}

export const DELETE_BLOCKED_REASON = 'Archive it instead. Lessons on this course have been taught.'

export type CoursePageActions = {
  onEdit: () => void
  onArchive: () => void
  onRestore: () => void
  onDelete: () => void
  onDeleteSample: () => void
  onAddTutors: () => void
  onAddStudents: () => void
  onRemoveStudent: (student: CourseStudent) => void
  onRemoveTutor: (tutor: CourseTutor) => void
  onRetry: () => void
}

/** Skeleton cards shaped like the page (SH-09). */
export function CoursePageSkeleton() {
  return (
    <SkeletonGroup label="Loading course" className="space-y-5">
      <div className="flex items-center gap-3">
        <Skeleton className="size-8" />
        <Skeleton className="h-8 w-64 max-w-full" />
      </div>
      <Skeleton className="h-5 w-72 max-w-full" />
      <Skeleton className="h-11 w-full" />
      <div className="grid grid-cols-[minmax(0,1fr)] gap-4 lg:grid-cols-[minmax(0,3fr)_minmax(0,2fr)]">
        <div className="space-y-4">
          <Skeleton className="h-40 w-full rounded-dashboard-panel" />
          <Skeleton className="h-28 w-full rounded-dashboard-panel" />
        </div>
        <div className="space-y-4">
          <Skeleton className="h-32 w-full rounded-dashboard-panel" />
          <Skeleton className="h-40 w-full rounded-dashboard-panel" />
        </div>
      </div>
    </SkeletonGroup>
  )
}

/** "Loading course…" with a spinner, replaced by skeleton cards after 300 ms (04, 01 SH-09). */
export function CoursePageLoading({ delayMs = 300 }: { delayMs?: number }) {
  const [skeleton, setSkeleton] = useState(false)
  useEffect(() => {
    const timer = setTimeout(() => setSkeleton(true), delayMs)
    return () => clearTimeout(timer)
  }, [delayMs])
  if (skeleton) return <CoursePageSkeleton />
  return (
    <div role="status" aria-busy="true" className="flex items-center justify-center gap-3 rounded-dashboard-panel border border-dashboard-outline bg-dashboard-surface px-4 py-16 text-dashboard-muted">
      <span aria-hidden="true" className="size-5 animate-spin rounded-full border-2 border-dashboard-outline border-t-dashboard-primary motion-reduce:animate-none" />
      Loading course…
    </div>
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

const addButton = 'inline-flex min-h-11 items-center gap-1 rounded-dashboard-control px-2 text-dashboard-small font-medium text-dashboard-primary hover:underline focus-visible:outline-2 focus-visible:outline-dashboard-focus'
const iconButton = 'inline-flex size-11 shrink-0 items-center justify-center rounded-dashboard-control text-dashboard-muted hover:bg-dashboard-surface-subtle hover:text-dashboard-foreground focus-visible:outline-2 focus-visible:outline-dashboard-focus'

function PersonRow({ name, line, href, demo, onRemove, removeLabel }: {
  name: string
  line?: string | null
  /** Where the name goes; no link when the person cannot be opened. */
  href?: string | null
  demo?: boolean
  onRemove?: () => void
  removeLabel?: string
}) {
  return (
    <li className="flex min-h-14 items-center gap-3 py-1.5">
      <Avatar name={name} size="sm" />
      <span className="min-w-0 flex-1">
        <span className="flex min-w-0 items-center gap-2">
          {href
            ? <Link href={href} className={`flex min-w-0 items-center font-medium text-dashboard-foreground hover:underline ${line ? 'min-h-6' : 'min-h-11'}`}><span className="truncate">{name}</span></Link>
            : <span className="truncate font-medium text-dashboard-foreground">{name}</span>}
          {demo ? <Badge>Demo</Badge> : null}
        </span>
        {line ? <span className="block text-dashboard-secondary text-dashboard-muted">{line}</span> : null}
      </span>
      {onRemove ? (
        <button type="button" onClick={onRemove} aria-label={removeLabel} className={iconButton}>
          <X aria-hidden="true" className="size-4" />
        </button>
      ) : null}
    </li>
  )
}

/** The Actions menu (04): Edit course, Archive course, Delete course, and Restore course on an archived one. */
export function courseActionItems(course: CourseDetail, actions: Pick<CoursePageActions, 'onEdit' | 'onArchive' | 'onRestore' | 'onDelete' | 'onDeleteSample'>): MenuItem[] {
  const { permissions } = course
  if (course.is_sample) return permissions.can_delete ? [{ label: 'Delete sample data', tone: 'danger', onSelect: actions.onDeleteSample }] : []
  const items: MenuItem[] = []
  if (permissions.can_edit) items.push({ label: 'Edit course', onSelect: actions.onEdit })
  if (permissions.can_archive) items.push({ label: 'Archive course', onSelect: actions.onArchive })
  if (permissions.can_restore) items.push({ label: 'Restore course', onSelect: actions.onRestore })
  if (permissions.can_delete) {
    items.push(course.has_taught_lessons
      ? { label: 'Delete course', tone: 'danger', disabled: true, reason: DELETE_BLOCKED_REASON }
      : { label: 'Delete course', tone: 'danger', onSelect: actions.onDelete })
  }
  return items
}

/**
 * Course page (CRS-03), Summary, Course plan, Homework, Quizzes and Resources tabs. The course plan
 * cards are slots (course-plan-slots). Homework and Quizzes use slot props.
 */
export function CoursePageView({ state, actions, tab, onTab, viewerIsAdmin, independent = false, actionsOpen = false, loadingDelayMs, plan, resources, homework, quizzes, startingCheck, paymentSlot, paidChip }: {
  /** The Resources tab body, built by CourseResourcesTab (15). Without it the tab shows nothing. */
  resources?: ReactNode
  /** The plan pieces from useCoursePlan. Without them the page shows the placeholders (tests). */
  plan?: { build: ReactNode; summary: ReactNode; tab: ReactNode }
  /** The Homework tab content. Without it the tab shows the empty state. */
  homework?: ReactNode
  /** The Quizzes tab content. Without it the tab shows the empty state. */
  quizzes?: ReactNode
  /** The Tutor Starting Check card, shown only when a course has an active plan. */
  startingCheck?: ReactNode
  state: CoursePageState
  actions: CoursePageActions
  tab: CourseTab
  onTab: (tab: CourseTab) => void
  /** Admins can open a student who has not accepted yet; agency tutors cannot. */
  viewerIsAdmin: boolean
  /** The Payment link card (admins) and the Paid chip, passed in by the client so this view needs no data layer. */
  paymentSlot?: ReactNode
  paidChip?: ReactNode
  /** An independent tutor is the only tutor, so the Tutor card has no Add and no remove. */
  independent?: boolean
  /** Design preview only: open the Actions menu to start with. */
  actionsOpen?: boolean
  /** Design preview only: how long "Loading course…" shows before the skeleton (300 ms for real). */
  loadingDelayMs?: number
}) {
  if (state.kind === 'loading') return <CoursePageLoading delayMs={loadingDelayMs} />
  if (state.kind === 'error') return <ErrorState message="We couldn't load this course." onRetry={actions.onRetry} />
  if (state.kind === 'notFound') {
    return (
      <section className="rounded-dashboard-panel border border-dashboard-outline bg-dashboard-surface px-4 py-14 text-center">
        <h1 className="text-dashboard-section-title font-medium text-dashboard-foreground">We couldn&apos;t find this course.</h1>
        <p className="mt-1 text-dashboard-muted">It may have been deleted, or it may not be one of your courses.</p>
        <LinkButton className="mt-4" href="/dashboard/courses" variant="outline">Back to courses</LinkButton>
      </section>
    )
  }

  const { course } = state
  const { permissions } = course
  const manageTutors = permissions.can_manage_tutors && !independent
  const items = courseActionItems(course, actions)
  const facts: ReactNode[] = [
    ...(course.subject ? [<span key="subject">{course.subject}</span>] : []),
    <span key="tutor">{tutorsLabel(course.tutors)}</span>,
  ]
  const chips = (
    <span className="flex flex-wrap items-center gap-1.5">
      {course.is_trial ? <Badge tone="info">Trial</Badge> : null}
      {course.status === 'archived' ? <Badge>Archived</Badge> : null}
      {course.is_sample ? <Badge>Sample</Badge> : null}
      {paidChip}
    </span>
  )
  const actionsMenu = items.length > 0 ? (
    <Menu label="Actions" iconOnly={false} defaultOpen={actionsOpen} triggerVariant="outline" trigger={<>Actions<ChevronDown aria-hidden="true" className="size-4" /></>} items={items} />
  ) : undefined

  return (
    <div className="space-y-5">
      <PageHeader
        title={course.name}
        leading={<CourseSwatch color={courseColorOf({ id: course.id, colour: course.colour })} size="lg" />}
        status={course.is_trial || course.status === 'archived' || course.is_sample || paidChip ? chips : undefined}
        facts={facts}
        primaryAction={actionsMenu}
        phonePrimary="full-width"
        tabs={<UnderlineTabs label="Course" idPrefix="course" items={COURSE_TABS} value={tab} onChange={(id) => onTab(id as CourseTab)} />}
      />

      {course.is_sample ? (
        <Alert tone="info">
          This is a sample course with made-up students. It&apos;s kept out of your lists and your setup, so nothing here counts as yours.
        </Alert>
      ) : null}
      {course.status === 'archived' ? (
        <Alert tone="info">
          This course is archived. {permissions.can_restore ? 'Restore it from Actions to change it.' : 'An admin can restore it.'}
        </Alert>
      ) : null}

      <TabPanel idPrefix="course" id="summary" active={tab === 'summary'}>
        <div className="grid grid-cols-[minmax(0,1fr)] gap-4 lg:grid-cols-[minmax(0,3fr)_minmax(0,2fr)]">
          <div className="space-y-4">
            {plan ? plan.build : <BuildPlanCardSlot course={course} />}
            <Card aria-labelledby="course-lessons">
              <SectionTitle id="course-lessons">Lessons</SectionTitle>
              {course.next_lesson ? (
                <p className="text-dashboard-foreground">
                  <span className="block text-dashboard-small text-dashboard-muted">Next lesson</span>
                  <Link href={`/dashboard/lessons/${course.next_lesson.id}`} className="inline-flex min-h-11 items-center font-medium hover:underline">{course.next_lesson.title}</Link>
                  <span className="block text-dashboard-small text-dashboard-muted">{formatMoment(course.next_lesson.scheduled_at, course.next_lesson.timezone || viewerZone())}</span>
                </p>
              ) : <p className="text-dashboard-muted">No lesson scheduled.</p>}
              <div className="mt-3 flex flex-wrap gap-2">
                {course.status === 'active' && !course.is_sample ? <LinkButton href={`/dashboard/lessons?new=1&course=${course.id}`} variant="primary">New lesson</LinkButton> : null}
                {!course.is_sample ? <LinkButton href={`/dashboard/lessons?course_id=${course.id}`} variant="outline">All lessons</LinkButton> : null}
              </div>
            </Card>

            <Card aria-labelledby="course-about">
              <SectionTitle id="course-about" action={permissions.can_edit ? (
                <button type="button" onClick={actions.onEdit} aria-label="Edit about" className={iconButton}><Pencil aria-hidden="true" className="size-4" /></button>
              ) : undefined}>About</SectionTitle>
              {course.description
                ? <p className="whitespace-pre-line break-words text-dashboard-foreground">{course.description}</p>
                : <p className="text-dashboard-muted">Add a short description so students know what this course is for.</p>}
            </Card>
            {plan ? plan.summary : <PlanSummarySlot course={course} />}
            {startingCheck}
          </div>
          <div className="space-y-4">
            {paymentSlot}
            <Card aria-labelledby="course-glance">
              <SectionTitle id="course-glance">At a glance</SectionTitle>
              <dl className="grid grid-cols-2 gap-3 text-dashboard-small">
                <div><dt className="text-dashboard-muted">Students</dt><dd className="text-dashboard-section-title font-medium text-dashboard-foreground">{course.counts.students}</dd></div>
                <div><dt className="text-dashboard-muted">Tutors</dt><dd className="text-dashboard-section-title font-medium text-dashboard-foreground">{course.counts.tutors}</dd></div>
              </dl>
            </Card>

            <Card aria-labelledby="course-tutors">
              <SectionTitle id="course-tutors" action={manageTutors ? (
                <button type="button" onClick={actions.onAddTutors} aria-label="Add tutors" className={addButton}><Plus aria-hidden="true" className="size-4" />Add</button>
              ) : undefined}>Tutor</SectionTitle>
              {course.tutors.length === 0 ? <p className="text-dashboard-muted">No tutor yet.</p> : (
                <ul>
                  {course.tutors.map((tutor) => (
                    <PersonRow
                      key={tutor.id}
                      name={personName(tutor)}
                      demo={tutor.is_demo}
                      onRemove={manageTutors && course.tutors.length > 1 ? () => actions.onRemoveTutor(tutor) : undefined}
                      removeLabel={`Remove ${personName(tutor)} from this course`}
                    />
                  ))}
                </ul>
              )}
            </Card>

            <Card aria-labelledby="course-students">
              <SectionTitle id="course-students" action={permissions.can_manage_students ? (
                <button type="button" onClick={actions.onAddStudents} aria-label="Add students" className={addButton}><Plus aria-hidden="true" className="size-4" />Add</button>
              ) : undefined}>Students</SectionTitle>
              {course.students.length === 0 ? <p className="text-dashboard-muted">No students yet.</p> : (
                <ul>
                  {course.students.map((student) => (
                    <PersonRow
                      key={student.id}
                      name={personName(student)}
                      line={studentStatusLine(student)}
                      href={canOpenStudent(student, viewerIsAdmin) ? `/dashboard/students/${student.id}` : null}
                      demo={student.is_demo}
                      onRemove={permissions.can_manage_students && !student.is_demo ? () => actions.onRemoveStudent(student) : undefined}
                      removeLabel={`Remove ${personName(student)} from this course`}
                    />
                  ))}
                </ul>
              )}
            </Card>
          </div>
        </div>
      </TabPanel>

      <TabPanel idPrefix="course" id="plan" active={tab === 'plan'}>
        {plan ? plan.tab : <PlanTabSlot course={course} />}
      </TabPanel>

      <TabPanel idPrefix="course" id="homework" active={tab === 'homework'}>
        {homework ?? <div className="rounded-dashboard-panel border border-dashboard-outline bg-dashboard-surface p-8 text-center text-dashboard-muted">No homework set for this course yet.</div>}
      </TabPanel>

      <TabPanel idPrefix="course" id="quizzes" active={tab === 'quizzes'}>
        {quizzes ?? <div className="rounded-dashboard-panel border border-dashboard-outline bg-dashboard-surface p-8 text-center text-dashboard-muted">No quizzes for this course yet.</div>}
      </TabPanel>

      <TabPanel idPrefix="course" id="resources" active={tab === 'resources'}>
        {resources}
      </TabPanel>
    </div>
  )
}
