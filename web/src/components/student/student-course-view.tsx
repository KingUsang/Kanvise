'use client'

import Link from 'next/link'
import { useState } from 'react'
import { ChevronDown, ChevronLeft, ChevronRight, Download, Folder as FolderIcon } from 'lucide-react'
import { Badge } from '@/components/ui/badge'
import { Card } from '@/components/ui/card'
import { PageHeader } from '@/components/ui/page-header'
import { Skeleton, SkeletonGroup } from '@/components/ui/skeleton'
import { TabPanel, UnderlineTabs } from '@/components/ui/tabs'
import { EmptyState, ErrorState, StaleDataNotice } from '@/components/dashboard/async-states'
import { SegmentedProgress, TopicChip } from '@/components/dashboard/courses/plan/plan-parts'
import { KIND_LABELS, KindIcon, formatUploaded } from '@/components/dashboard/resources/resource-parts'
import { formatBytes, type CourseResourceFile } from '@/lib/resources-api'
import { progressLine, tutorFirstName, tutorNames, type StudentCoursePage } from '@/lib/student-courses'
import type { StudentQuizListItem } from '@/lib/quizzes-api'

export type StudentCourseState =
  | { kind: 'loading' }
  | { kind: 'error' }
  | { kind: 'notFound' }
  | { kind: 'ready'; data: StudentCoursePage; refreshFailed?: boolean }

export type StudentCourseQuizzesState =
  | { kind: 'loading' }
  | { kind: 'error'; onRetry: () => void }
  | { kind: 'ready'; rows: StudentQuizListItem[] }

export const STUDENT_COURSE_TABS = [
  { id: 'plan', label: 'Plan' },
  { id: 'quizzes', label: 'Quizzes' },
  { id: 'resources', label: 'Resources' },
]
export type StudentCourseTab = 'plan' | 'quizzes' | 'resources'
export const parseStudentCourseTab = (value: string | null): StudentCourseTab => {
  if (value === 'resources') return 'resources'
  if (value === 'quizzes') return 'quizzes'
  return 'plan'
}

export function StudentCourseSkeleton() {
  return (
    <SkeletonGroup label="Loading course" className="space-y-4">
      <Skeleton className="h-8 w-56 max-w-full" />
      <Skeleton className="h-5 w-40 max-w-full" />
      <Skeleton className="h-11 w-full" />
      {[0, 1].map((n) => <Skeleton key={n} className="h-32 w-full rounded-dashboard-panel" />)}
    </SkeletonGroup>
  )
}

/** Only these are drawn. Anything else, even if a payload carried it, shows no mark (Needs work is tutor-only). */
const SHOWN_STATUSES = new Set(['next', 'taught', 'knows_it'])

function PlanTab({ data }: { data: StudentCoursePage }) {
  const { plan, course } = data
  if (!plan || plan.total === 0) {
    return <EmptyState entity="course" title="No plan yet." body={`${tutorFirstName(course.tutors)} hasn't added a plan for this course yet.`} />
  }
  return (
    <div className="space-y-4">
      <div className="space-y-2">
        <p className="font-medium text-dashboard-foreground">{progressLine(plan)}.</p>
        <SegmentedProgress covered={plan.covered} total={plan.total} modules={plan.modules.length} valueText={progressLine(plan)} />
      </div>
      {plan.modules.map((module) => (
        <Card key={module.id} aria-label={module.title} padding="none">
          <div className="border-b border-dashboard-outline px-4 py-3">
            <h2 className="font-medium text-dashboard-foreground">{module.title}</h2>
            {module.description ? <p className="text-dashboard-small text-dashboard-muted">{module.description}</p> : null}
          </div>
          {module.topics.length === 0 ? <p className="px-4 py-3 text-dashboard-muted">No topics yet.</p> : (
            <ul className="divide-y divide-dashboard-outline">
              {module.topics.map((topic) => (
                <li key={topic.id} className="flex min-h-11 items-center gap-3 px-4 py-2">
                  <span className="min-w-0 flex-1 break-words text-dashboard-foreground">{topic.title}</span>
                  {SHOWN_STATUSES.has(topic.status) ? <TopicChip status={topic.status} /> : null}
                </li>
              ))}
            </ul>
          )}
        </Card>
      ))}
    </div>
  )
}

function FileRow({ file, onOpen }: { file: CourseResourceFile; onOpen: (file: CourseResourceFile, download: boolean) => void }) {
  return (
    <li className="flex items-center gap-3 px-3 py-2">
      <KindIcon kind={file.kind} fileType={file.file_type} />
      <div className="min-w-0 flex-1">
        <p className="truncate font-medium text-dashboard-foreground">{file.title}</p>
        <p className="text-dashboard-secondary text-dashboard-muted">{KIND_LABELS[file.kind]} · {formatBytes(file.size_bytes)} · {formatUploaded(file.created_at)}</p>
      </div>
      <button type="button" onClick={() => onOpen(file, false)} aria-label={`Open ${file.title}`} className="inline-flex min-h-11 items-center rounded-dashboard-control px-3 font-medium text-dashboard-primary hover:underline focus-visible:outline-2 focus-visible:outline-dashboard-focus">Open</button>
      <button type="button" onClick={() => onOpen(file, true)} aria-label={`Download ${file.title}`} className="inline-flex size-11 items-center justify-center rounded-dashboard-control text-dashboard-muted hover:bg-dashboard-surface-hover focus-visible:outline-2 focus-visible:outline-dashboard-focus"><Download aria-hidden="true" className="size-4" /></button>
    </li>
  )
}

/** SA-08 Resources, read-only: files the tutor shared with this course, by folder. */
export function StudentResources({ data, onOpen }: { data: StudentCoursePage; onOpen: (file: CourseResourceFile, download: boolean) => void }) {
  if (data.resources.length === 0) {
    return <EmptyState entity="resource" title={`${tutorFirstName(data.course.tutors)} hasn't shared any files yet.`} body="Files your tutor shares with this course show up here." />
  }
  return (
    <Card aria-label="Shared files" padding="none">
      <ul className="divide-y divide-dashboard-outline">
        {data.resources.map((item) => item.kind === 'file' ? <FileRow key={item.file.id} file={item.file} onOpen={onOpen} /> : (
          <li key={item.folder.id} className="px-3 py-2">
            <details>
              <summary className="flex min-h-11 cursor-pointer list-none items-center gap-3 focus-visible:outline-2 focus-visible:outline-dashboard-focus">
                <FolderIcon aria-hidden="true" className="size-5 shrink-0 text-dashboard-entity-resource" />
                <span className="min-w-0 flex-1">
                  <span className="block truncate font-medium text-dashboard-foreground">{item.folder.name}</span>
                  <span className="block text-dashboard-secondary text-dashboard-muted">Folder · {item.folder.files.length === 1 ? '1 file' : `${item.folder.files.length} files`}</span>
                </span>
                <ChevronDown aria-hidden="true" className="size-4 shrink-0 text-dashboard-muted" />
              </summary>
              <ul className="mt-1 divide-y divide-dashboard-outline rounded-dashboard-control border border-dashboard-outline">
                {item.folder.files.length === 0 ? <li className="px-3 py-3 text-dashboard-muted">No files in this folder yet.</li> : null}
                {item.folder.files.map((file) => <FileRow key={file.id} file={file} onOpen={onOpen} />)}
              </ul>
            </details>
          </li>
        ))}
      </ul>
    </Card>
  )
}

function QuizzesTab({ quizzes, tutor }: { quizzes?: StudentCourseQuizzesState; tutor: string }) {
  if (!quizzes || quizzes.kind === 'loading') {
    return (
      <SkeletonGroup label="Loading quizzes" className="space-y-3">
        <Skeleton className="h-20 w-full rounded-dashboard-panel" />
        <Skeleton className="h-20 w-full rounded-dashboard-panel" />
      </SkeletonGroup>
    )
  }
  if (quizzes.kind === 'error') {
    return <ErrorState message="We couldn't load quizzes." onRetry={quizzes.onRetry} />
  }
  if (quizzes.rows.length === 0) {
    return <EmptyState entity="quiz" title="No quizzes yet." body={`Quizzes ${tutor} sets on this course show up here.`} />
  }
  const toTake = quizzes.rows.filter((q) => !q.attempt?.finished_at && q.status === 'sent')
  const done = quizzes.rows.filter((q) => Boolean(q.attempt?.finished_at))
  const closed = quizzes.rows.filter((q) => !q.attempt?.finished_at && q.status === 'closed')
  if (toTake.length === 0 && done.length === 0 && closed.length === 0) {
    return <EmptyState entity="quiz" title="No quizzes yet." body={`Quizzes ${tutor} sets on this course show up here.`} />
  }
  const renderSection = (heading: string, list: StudentQuizListItem[]) =>
    list.length === 0 ? null : (
      <section aria-label={heading} className="space-y-2">
        <h2 className="text-dashboard-small font-medium text-dashboard-muted">{heading}</h2>
        <ul className="space-y-3">
          {list.map((q) => (
            <li key={q.id}>
              <Link
                href={`/dashboard/student/quizzes/${q.id}`}
                className="flex min-h-11 items-center gap-3 rounded-dashboard-panel border border-dashboard-outline bg-dashboard-surface p-4 shadow-dashboard-card hover:bg-dashboard-surface-hover focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-dashboard-focus"
              >
                <span className="min-w-0 flex-1">
                  <span className="block break-words font-medium text-dashboard-foreground">{q.title}</span>
                  <span className="mt-1 inline-block">
                    {q.attempt?.finished_at ? (
                      <Badge tone="success">
                        {q.show_answers && q.attempt.score != null ? `Done · ${q.attempt.score}/${q.attempt.total}` : 'Done'}
                      </Badge>
                    ) : q.status === 'closed' ? (
                      <Badge tone="neutral">Closed</Badge>
                    ) : (
                      <Badge tone="info">{q.attempt?.started_at ? 'In progress' : 'To take'}</Badge>
                    )}
                  </span>
                </span>
                <ChevronRight aria-hidden="true" className="size-5 shrink-0 text-dashboard-muted" />
              </Link>
            </li>
          ))}
        </ul>
      </section>
    )

  return (
    <div className="space-y-5">
      {renderSection('To take', toTake)}
      {renderSection('Done', done)}
      {renderSection('Closed', closed)}
    </div>
  )
}

export const OFFLINE_COURSE = "You're offline. Connect to see this course."

/** SA-08: header, tutors, Plan, Quizzes and Resources. */
export function StudentCourseView({ state, tab: tabProp, onTab, onOpenFile, onRetry, quizzes, online = true }: {
  state: StudentCourseState
  tab?: StudentCourseTab
  onTab?: (tab: StudentCourseTab) => void
  onOpenFile: (file: CourseResourceFile, download: boolean) => void
  onRetry: () => void
  quizzes?: StudentCourseQuizzesState
  online?: boolean
}) {
  const [localTab, setLocalTab] = useState<StudentCourseTab>('plan')
  const tab = tabProp ?? localTab
  const setTab = (next: StudentCourseTab) => { setLocalTab(next); onTab?.(next) }
  const back = (
    <Link href="/dashboard/student/courses" className="inline-flex min-h-11 items-center gap-1 text-dashboard-small font-medium text-dashboard-primary hover:underline focus-visible:outline-2 focus-visible:outline-dashboard-focus">
      <ChevronLeft aria-hidden="true" className="size-4" />Courses
    </Link>
  )
  const frame = (children: React.ReactNode) => <div className="w-full max-w-6xl space-y-4 px-dashboard-gutter py-4 sm:py-6">{back}{children}</div>
  if (state.kind === 'loading') return frame(<StudentCourseSkeleton />)
  if (state.kind === 'notFound') return frame(<EmptyState entity="course" title="We couldn't find that course." body="It may have been removed, or it isn't one of yours." />)
  if (state.kind === 'error') return frame(<ErrorState message={online ? "We couldn't load this course." : OFFLINE_COURSE} onRetry={onRetry} />)
  const { data } = state
  const tutors = tutorNames(data.course.tutors)
  return frame(
    <>
      {!online ? <p role="status" className="text-dashboard-secondary text-dashboard-warning">You&apos;re offline. You&apos;re seeing what was loaded before.</p> : null}
      {state.refreshFailed && online ? <StaleDataNotice onRetry={onRetry} /> : null}
      <PageHeader
        title={data.course.name}
        description={tutors || undefined}
        tabs={<UnderlineTabs label="Course" idPrefix="student-course" items={STUDENT_COURSE_TABS} value={tab} onChange={(id) => setTab(id as StudentCourseTab)} />}
      />
      <TabPanel idPrefix="student-course" id="plan" active={tab === 'plan'}><PlanTab data={data} /></TabPanel>
      <TabPanel idPrefix="student-course" id="quizzes" active={tab === 'quizzes'}><QuizzesTab quizzes={quizzes} tutor={tutorFirstName(data.course.tutors)} /></TabPanel>
      <TabPanel idPrefix="student-course" id="resources" active={tab === 'resources'}><StudentResources data={data} onOpen={onOpenFile} /></TabPanel>
    </>,
  )
}
