'use client'

import { CourseSwatch, courseColorOf } from '@/components/ui/course-swatch'
import Link from 'next/link'
import { useState, type ReactNode } from 'react'
import { Ellipsis, MessageCircle, Plus } from 'lucide-react'
import { Alert } from '@/components/ui/alert'
import { Avatar } from '@/components/ui/avatar'
import { Badge } from '@/components/ui/badge'
import { Button, LinkButton } from '@/components/ui/button'
import { Card } from '@/components/ui/card'
import { Menu } from '@/components/ui/menu'
import { PageHeader } from '@/components/ui/page-header'
import { Skeleton, SkeletonGroup } from '@/components/ui/skeleton'
import { TabPanel, UnderlineTabs } from '@/components/ui/tabs'
import { ErrorState } from '@/components/dashboard/async-states'
import { formatShortDate, localTimeIn, studentName } from '@/lib/student-format'
import type { StudentDetail, StudentNote } from '@/lib/students-api'

export type StudentPageState =
  | { kind: 'loading' }
  | { kind: 'error' }
  | { kind: 'notFound' }
  | { kind: 'ready'; student: StudentDetail; notes: StudentNote[] }

export type StudentPageActions = {
  onEdit: (focus?: 'email') => void
  onEditGoal: () => void
  onResend: () => void
  onRemove: () => void
  onRecordConsent: () => void
  onWithdrawConsent: () => void
  onToggleWatch: () => void
  onOpenNotes: () => void
  onAddCourse: () => void
  onRemoveCourse: (course: { id: string; name: string }) => void
  onRetry: () => void
}

function whatsAppHref(phone: string) {
  return `https://wa.me/${phone.replace(/\D/g, '')}`
}

function SectionTitle({ children, action }: { children: ReactNode; action?: ReactNode }) {
  return (
    <div className="-mt-2 mb-2 flex min-h-11 items-center justify-between gap-3">
      <h2 className="text-dashboard-section-title font-medium text-dashboard-foreground">{children}</h2>
      {action}
    </div>
  )
}

const linkButton = 'inline-flex min-h-11 min-w-11 items-center justify-end text-sm font-medium text-dashboard-primary underline-offset-2 hover:underline'

/**
 * Student page (STU-05), Summary tab. Cards for later build steps (Latest
 * summary, At a glance, Suggestions, Ask Kavi) and the Lessons, Homework and
 * quizzes, Summaries and Attendance tabs are left out until their pages
 * exist. They are hidden, not disabled.
 */
function SkeletonCard({ lines }: { lines: number }) {
  return (
    <Card>
      <Skeleton className="mb-4 h-4 w-28" />
      <div className="space-y-2.5">
        {Array.from({ length: lines }, (_, i) => <Skeleton key={i} className={`h-4 ${i === lines - 1 ? 'w-2/3' : 'w-full'}`} />)}
      </div>
    </Card>
  )
}

/** Same shape as the loaded page: header, tab, then the two columns (SH-09). */
function StudentPageSkeleton() {
  return (
    <SkeletonGroup label="Loading summary…" className="space-y-5">
      <div className="flex items-center gap-4 border-b border-dashboard-outline pb-5">
        <Skeleton className="size-14 rounded-full" />
        <div className="flex-1 space-y-2.5">
          <Skeleton className="h-7 w-56 max-w-full" />
          <Skeleton className="h-4 w-72 max-w-full" />
        </div>
        <Skeleton className="hidden h-11 w-20 sm:block" />
      </div>
      <div className="flex gap-6 border-b border-dashboard-outline pb-3"><Skeleton className="h-5 w-20" /></div>
      <p className="sr-only">Loading summary…</p>
      <div className="grid grid-cols-[minmax(0,1fr)] gap-4 lg:grid-cols-[minmax(0,3fr)_minmax(0,2fr)]">
        <div className="space-y-4"><SkeletonCard lines={2} /><SkeletonCard lines={3} /><SkeletonCard lines={3} /><SkeletonCard lines={2} /></div>
        <div className="space-y-4"><SkeletonCard lines={2} /><SkeletonCard lines={3} /><SkeletonCard lines={4} /></div>
      </div>
    </SkeletonGroup>
  )
}

export function StudentPageView({ state, actions, resendBlockedUntil, insightsSlot }: {
  state: StudentPageState
  actions: StudentPageActions
  /** The next time Resend invite works, when an invitation went out less than an hour ago. */
  resendBlockedUntil?: string | null
  insightsSlot?: ReactNode
}) {
  const [tab, setTab] = useState('summary')
  if (state.kind === 'loading') {
    return <StudentPageSkeleton />
  }
  if (state.kind === 'error') return <ErrorState message="We couldn't load this student." onRetry={actions.onRetry} />
  if (state.kind === 'notFound') {
    return (
      <section className="rounded-dashboard-panel border border-dashboard-outline bg-dashboard-surface px-4 py-14 text-center">
        <h1 className="text-dashboard-section-title font-medium text-dashboard-foreground">We couldn&apos;t find this student.</h1>
        <p className="mt-1 text-dashboard-muted">They may have been removed, or they may not be on your courses.</p>
        <LinkButton className="mt-4" href="/dashboard/students" variant="outline">Back to students</LinkButton>
      </section>
    )
  }

  const { student, notes } = state
  const name = studentName(student)
  const first = student.first_name || name
  const manage = student.can_manage
  const recent = notes[0]
  const resendBlocked = Boolean(resendBlockedUntil && Date.parse(resendBlockedUntil) > Date.now())
  const menuItems = !manage ? [] : [
    ...(student.status === 'invited' ? [{ label: 'Resend invite', onSelect: actions.onResend, disabled: resendBlocked, detail: resendBlocked ? 'Sent less than an hour ago.' : undefined }] : []),
    { label: 'Remove student', onSelect: actions.onRemove, tone: 'danger' as const },
  ]
  const facts: ReactNode[] = [
    student.email ? <span key="email">{student.email}</span> : <span key="email">No email</span>,
    ...(localTimeIn(student.timezone) ? [<span key="tz">{localTimeIn(student.timezone)}</span>] : []),
    ...(student.phone ? [<span key="phone">{student.phone}</span>] : []),
  ]

  return (
    <div className="space-y-5">
      <PageHeader
        title={name}
        leading={<Avatar name={name} size="lg" decorative />}
        status={student.status === 'invited' ? <Badge tone="warning">Invite not accepted</Badge> : student.status === 'no_email' ? <Badge>No email</Badge> : undefined}
        facts={facts}
        primaryAction={manage ? <Button variant="primary" onClick={() => actions.onEdit()}>Edit</Button> : undefined}
        phonePrimary="full-width"
        menuItems={menuItems}
        tabs={<UnderlineTabs label="Student" idPrefix="student" items={[{ id: 'summary', label: 'Summary' }]} value={tab} onChange={setTab} />}
      />

      {student.status === 'no_email' ? (
        <Alert tone="info" className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
          <span>{first} has no email, so they join lessons from the links you send and can&apos;t see homework, quizzes or summaries in Kanvise.</span>
          {manage ? <button type="button" className={linkButton} onClick={() => actions.onEdit('email')}>Add an email to give them homework, quizzes and summaries</button> : null}
        </Alert>
      ) : null}

      <TabPanel idPrefix="student" id="summary" active={tab === 'summary'}>
        <div className="grid grid-cols-[minmax(0,1fr)] gap-4 lg:grid-cols-[minmax(0,3fr)_minmax(0,2fr)]">
          <div className="space-y-4">
            <Card>
              <SectionTitle action={manage ? <button type="button" className={linkButton} onClick={actions.onEditGoal}>Edit<span className="sr-only"> goal</span></button> : undefined}>Goal</SectionTitle>
              {student.goal ? <p className="text-dashboard-foreground">{student.goal}</p> : <p className="text-dashboard-muted">Add a goal so you know what you&apos;re working towards.</p>}
            </Card>

            <Card>
              <SectionTitle>Courses</SectionTitle>
              {student.courses.length === 0 ? (
                <p className="text-dashboard-muted">Not on a course yet.</p>
              ) : (
                <ul className="divide-y divide-dashboard-outline">
                  {student.courses.map((course) => (
                    <li key={course.id} className="flex items-center gap-3 py-2">
                      {course.legacy ? null : <CourseSwatch color={courseColorOf(course)} />}
                      {course.legacy
                        // An older programme or subject has no course page, so it is shown as text and can only be taken off.
                        ? <span className="flex min-h-11 min-w-0 flex-1 items-center font-medium text-dashboard-foreground"><span className="truncate">{course.name}</span></span>
                        : <Link href={`/dashboard/courses/${course.id}`} className="flex min-h-11 min-w-0 flex-1 items-center font-medium text-dashboard-foreground hover:underline"><span className="truncate">{course.name}</span></Link>}
                      {manage ? (
                        <Menu
                          label={`Actions for ${course.name}`}
                          trigger={<Ellipsis aria-hidden="true" className="size-5" />}
                          items={[{ label: 'Remove from course', tone: 'danger', onSelect: () => actions.onRemoveCourse(course) }]}
                        />
                      ) : null}
                    </li>
                  ))}
                </ul>
              )}
              {manage ? <button type="button" className={`${linkButton} mt-2 gap-1 no-underline`} onClick={actions.onAddCourse}><Plus aria-hidden="true" className="size-4" />Add to a course</button> : null}
            </Card>

            {insightsSlot}

            <Card>
              <SectionTitle action={<button type="button" className={linkButton} onClick={actions.onOpenNotes}>All notes</button>}>Student notes</SectionTitle>
              {recent ? (
                <div>
                  <p className="whitespace-pre-wrap text-dashboard-foreground">{recent.body}</p>
                  <p className="mt-1 text-dashboard-secondary text-dashboard-muted">{recent.author_name} · {formatShortDate(recent.created_at)}{recent.edited ? ' · Edited' : ''}</p>
                </div>
              ) : (
                <p className="text-dashboard-muted">No notes yet.</p>
              )}
              <button type="button" className={`${linkButton} mt-2 gap-1 no-underline`} onClick={actions.onOpenNotes}><Plus aria-hidden="true" className="size-4" />Add a note</button>
            </Card>
          </div>

          <div className="space-y-4">
            <Card>
              <SectionTitle>Next lesson</SectionTitle>
              {student.next_lesson ? (
                <div className="flex items-center justify-between gap-3">
                  <p className="min-w-0 text-dashboard-foreground">
                    <span className="block font-medium">{new Intl.DateTimeFormat('en-GB', { weekday: 'short', day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit' }).format(new Date(student.next_lesson.scheduled_at))}</span>
                    {student.next_lesson.title ? <span className="block truncate text-dashboard-muted">{student.next_lesson.title}</span> : null}
                  </p>
                  <LinkButton href={`/dashboard/lessons/${student.next_lesson.id}`} variant="outline">Open</LinkButton>
                </div>
              ) : (
                <div className="flex items-center justify-between gap-3">
                  <p className="text-dashboard-muted">No lesson scheduled.</p>
                  {manage ? <LinkButton href="/dashboard/lessons?new=1" variant="outline">Schedule lesson</LinkButton> : null}
                </div>
              )}
            </Card>

            <Card>
              <SectionTitle action={manage ? <button type="button" className={linkButton} onClick={() => actions.onEdit()}>Edit<span className="sr-only"> contact</span></button> : undefined}>Contact</SectionTitle>
              <dl className="space-y-2 text-sm">
                <div><dt className="text-dashboard-muted">Email</dt><dd>{student.email ? <a className="font-medium text-dashboard-primary underline underline-offset-2" href={`mailto:${student.email}`}>{student.email}</a> : <span className="text-dashboard-muted">No email</span>}</dd></div>
                <div>
                  <dt className="text-dashboard-muted">Phone</dt>
                  <dd>
                    {student.phone ? (
                      <span className="flex flex-wrap items-center gap-3">
                        <span className="font-medium text-dashboard-foreground">{student.phone}</span>
                        <a className={`${linkButton} gap-1 no-underline`} href={whatsAppHref(student.phone)} target="_blank" rel="noopener noreferrer"><MessageCircle aria-hidden="true" className="size-4" />Message on WhatsApp</a>
                      </span>
                    ) : manage ? (
                      <button type="button" className={`${linkButton} gap-1 no-underline`} onClick={() => actions.onEdit()}><Plus aria-hidden="true" className="size-4" />Add a phone number</button>
                    ) : <span className="text-dashboard-muted">No phone</span>}
                  </dd>
                </div>
              </dl>
            </Card>

            <Card>
              <SectionTitle>Lesson recording</SectionTitle>
              <div className="space-y-3 text-sm">
                <div>
                  <div className="flex items-center justify-between gap-3">
                    <span className="font-medium text-dashboard-foreground">Can be recorded</span>
                    {student.recording.consent ? <Badge tone="success">Consented</Badge> : <Badge>No consent</Badge>}
                  </div>
                  <p className="mt-1 text-dashboard-muted">
                    {student.recording.consent
                      ? `Lessons with ${first} can be recorded.${student.recording.recorded_by_name && student.recording.recorded_at ? ` Consent recorded by ${student.recording.recorded_by_name} on ${formatShortDate(student.recording.recorded_at)}.` : ''}`
                      : `Lessons with ${first} aren't recorded, and nor are group lessons ${first} is in.`}
                  </p>
                  {manage ? (
                    <Button className="mt-2" variant="outline" onClick={student.recording.consent ? actions.onWithdrawConsent : actions.onRecordConsent}>
                      {student.recording.consent ? 'Withdraw consent' : 'Record consent'}
                    </Button>
                  ) : null}
                </div>
                <div>
                  <div className="flex items-center justify-between gap-3">
                    <span className="font-medium text-dashboard-foreground">{first} can watch recordings</span>
                    <Badge tone={student.recording.can_watch ? 'info' : 'neutral'}>{student.recording.can_watch ? 'On' : 'Off'}</Badge>
                  </div>
                  {manage ? <Button className="mt-2" variant="outline" onClick={actions.onToggleWatch}>{student.recording.can_watch ? 'Turn off' : 'Turn on'}</Button> : null}
                </div>
              </div>
            </Card>
          </div>
        </div>
      </TabPanel>
    </div>
  )
}
