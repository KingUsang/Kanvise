'use client'

import Link from 'next/link'
import { usePathname, useRouter, useSearchParams } from 'next/navigation'
import { ChevronRight } from 'lucide-react'
import { useQuery } from '@tanstack/react-query'
import { Badge } from '@/components/ui/badge'
import { CourseSwatch, courseColorOf } from '@/components/ui/course-swatch'
import { PageHeader } from '@/components/ui/page-header'
import { Skeleton, SkeletonGroup } from '@/components/ui/skeleton'
import { TabPanel, UnderlineTabs } from '@/components/ui/tabs'
import { EmptyState, ErrorState, StaleDataNotice } from '@/components/dashboard/async-states'
import { useActiveAccountId } from '@/lib/account-preference'
import { useOnline } from '@/lib/offline/use-online'
import { withSearchParams } from '@/lib/use-url-state'
import {
  dueDateLabel, listStudentHomework, studentHomeworkKeys,
  type StudentHomeworkListItem, type StudentHomeworkTab,
} from '@/lib/homework-api'

export const STUDENT_HOMEWORK_TABS: Array<{ id: StudentHomeworkTab; label: string }> = [
  { id: 'to_do', label: 'To do' },
  { id: 'handed_in', label: 'Handed in' },
  { id: 'marked', label: 'Marked' },
]

export function parseStudentHomeworkTab(value: string | null): StudentHomeworkTab {
  if (value === 'handed_in') return 'handed_in'
  if (value === 'marked') return 'marked'
  return 'to_do'
}

function HomeworkListSkeleton() {
  return (
    <SkeletonGroup label="Loading homework" className="space-y-4">
      <Skeleton className="h-8 w-40 max-w-full" />
      <Skeleton className="h-11 w-full" />
      {[0, 1, 2].map((n) => <Skeleton key={n} className="h-20 w-full rounded-dashboard-panel" />)}
    </SkeletonGroup>
  )
}

function statusChip(item: StudentHomeworkListItem): { label: string; tone: 'neutral' | 'info' | 'success' | 'warning' | 'danger' } {
  if (item.submission_status === 'marked') {
    if (item.marking_mode === 'mark' && item.score != null) {
      return { label: `Marked · ${item.score}/${item.max_mark}`, tone: 'success' }
    }
    return { label: 'Marked', tone: 'success' }
  }
  if (item.submission_status === 'redo_asked') return { label: 'Redo asked', tone: 'warning' }
  if (item.submission_status === 'handed_in') return { label: item.is_late ? 'Handed in · late' : 'Handed in', tone: 'info' }
  const due = dueDateLabel(item.deadline_at)
  if (due.overdue) return { label: 'Overdue', tone: 'danger' }
  return { label: due.text, tone: 'neutral' }
}

export function StudentHomeworkCard({ item }: { item: StudentHomeworkListItem }) {
  const chip = statusChip(item)
  const due = dueDateLabel(item.deadline_at)
  return (
    <li>
      <Link
        href={`/dashboard/student/homework/${item.id}`}
        className="flex min-h-11 items-center gap-3 rounded-dashboard-panel border border-dashboard-outline bg-dashboard-surface p-4 shadow-dashboard-card hover:bg-dashboard-surface-hover focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-dashboard-focus"
      >
        <CourseSwatch color={courseColorOf({ id: item.course_id, colour: item.course_colour })} size="lg" />
        <span className="min-w-0 flex-1">
          <span className="block break-words font-semibold text-dashboard-foreground">{item.title}</span>
          <span className="block truncate text-dashboard-secondary text-dashboard-muted">
            {[item.course_name, due.text].filter(Boolean).join(' · ')}
          </span>
          <span className="mt-1.5 inline-block">
            <Badge tone={chip.tone}>{chip.label}</Badge>
          </span>
        </span>
        <ChevronRight aria-hidden="true" className="size-5 shrink-0 text-dashboard-muted" />
      </Link>
    </li>
  )
}

function emptyCopy(tab: StudentHomeworkTab): { title: string; body: string } {
  if (tab === 'handed_in') return { title: 'Nothing handed in yet.', body: 'Homework you hand in shows up here until your tutor marks it.' }
  if (tab === 'marked') return { title: 'No marked homework yet.', body: 'Marks and feedback from your tutor show up here.' }
  return { title: 'No homework right now.', body: 'Homework your tutor sets shows up here.' }
}

/** SA-06: Student Homework list (To do · Handed in · Marked). */
export function StudentHomeworkListClient() {
  const router = useRouter()
  const pathname = usePathname()
  const searchParams = useSearchParams()
  const accountId = useActiveAccountId()
  const online = useOnline()
  const tab = parseStudentHomeworkTab(searchParams.get('tab'))

  const query = useQuery({
    queryKey: studentHomeworkKeys.list(accountId, tab),
    queryFn: () => listStudentHomework(tab),
  })

  const setTab = (next: StudentHomeworkTab) => {
    const qs = withSearchParams(searchParams.toString(), { tab: next === 'to_do' ? null : next })
    router.replace(qs ? `${pathname}?${qs}` : pathname, { scroll: false })
  }

  const rows = query.data ?? []
  const empty = emptyCopy(tab)

  return (
    <div className="mx-auto w-full max-w-3xl space-y-5 px-dashboard-gutter py-6 sm:py-8">
      <PageHeader
        title="Homework"
        tabs={<UnderlineTabs label="Homework" idPrefix="student-homework" items={STUDENT_HOMEWORK_TABS} value={tab} onChange={(id) => setTab(id as StudentHomeworkTab)} />}
      />

      {!online && !query.isPending ? (
        <p role="status" className="text-dashboard-secondary text-dashboard-warning">
          You&apos;re offline. You&apos;re seeing what was loaded before.
        </p>
      ) : null}

      {query.isError && query.data && online ? <StaleDataNotice onRetry={() => void query.refetch()} /> : null}

      <TabPanel idPrefix="student-homework" id={tab} active>
        {query.isPending ? (
          <HomeworkListSkeleton />
        ) : query.isError && !query.data ? (
          <ErrorState
            message={online ? "We couldn't load your homework." : "You're offline. Connect to see your homework."}
            onRetry={() => void query.refetch()}
          />
        ) : rows.length === 0 ? (
          <EmptyState entity="homework" title={empty.title} body={empty.body} />
        ) : (
          <ul className="space-y-3">
            {rows.map((item) => <StudentHomeworkCard key={item.id} item={item} />)}
          </ul>
        )}
      </TabPanel>
    </div>
  )
}
