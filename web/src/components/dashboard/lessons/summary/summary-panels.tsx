'use client'

import { useMemo, useState } from 'react'
import { Clock } from 'lucide-react'
import { Alert } from '@/components/ui/alert'
import { Button, LinkButton } from '@/components/ui/button'
import { Card } from '@/components/ui/card'
import { ModalDialog } from '@/components/ui/dialog'
import { Menu } from '@/components/ui/menu'
import { Skeleton, SkeletonGroup } from '@/components/ui/skeleton'
import { UnderlineTabs } from '@/components/ui/tabs'
import { ErrorState } from '@/components/dashboard/async-states'
import { TopicChip } from '@/components/dashboard/courses/plan/plan-parts'
import { lessonPersonName, type LessonDetail } from '@/lib/lessons-api'
import type { StaffSummary } from '@/lib/lesson-summary-api'
import { formatDay } from '@/lib/lessons-format'
import { StudentSummaryBody } from './summary-preview'
import { draftFrom, outcomeFor, pendingChangeCount, summaryAsText, viewFor } from './summary-model'
import { CLOSE_REASONS } from './close-without-summary-dialog'

export type SummaryQuery = { kind: 'loading' } | { kind: 'error' } | { kind: 'ready'; data: StaffSummary }

const quiet = 'inline-flex min-h-11 items-center rounded-dashboard-control px-2 text-dashboard-small font-semibold text-dashboard-primary hover:underline focus-visible:outline-2 focus-visible:outline-dashboard-focus'

const namesOf = (students: Array<{ first_name: string; last_name: string }>) => {
  const names = students.map((student) => student.first_name || lessonPersonName(student))
  if (names.length === 0) return 'your student'
  if (names.length === 1) return names[0]
  return `${names.slice(0, -1).join(', ')} and ${names[names.length - 1]}`
}

/** The banner at the top of the main column while a lesson is Awaiting summary or Missed (05 LP-02, 08 SM-06). */
export function SummaryBanner({ lesson, summary, onMarkMissed, onNoSummary, replacementHref }: {
  lesson: LessonDetail
  summary: SummaryQuery
  onMarkMissed: () => void
  onNoSummary: () => void
  replacementHref: string
}) {
  const summaryHref = `/dashboard/lessons/${lesson.id}/summary`
  const data = summary.kind === 'ready' ? summary.data : null
  if (lesson.status === 'missed') {
    return (
      <Alert tone="info">
        <p>Nobody joined this lesson.</p>
        <div className="mt-2 flex flex-wrap gap-2">
          {lesson.course ? <LinkButton href={replacementHref} variant="outline">Schedule a replacement</LinkButton> : null}
        </div>
      </Alert>
    )
  }
  if (lesson.status !== 'awaiting_summary') return null
  const names = namesOf(lesson.students.items)
  if (data?.nobody_came) {
    return (
      <Alert tone="info">
        <p>{names === 'your student' ? 'Nobody' : names} didn&apos;t join this lesson.</p>
        <div className="mt-2 flex flex-wrap gap-2">
          <Button variant="outline" onClick={onMarkMissed}>Mark as missed</Button>
          {lesson.course ? <LinkButton href={replacementHref} variant="outline">Schedule a replacement</LinkButton> : null}
          <LinkButton href={summaryHref} variant="outline">Write a summary anyway</LinkButton>
        </div>
      </Alert>
    )
  }
  return (
    <Alert tone="info">
      <p>This lesson has ended. Write the summary so {names} {lesson.students.items.length > 1 ? 'know' : 'knows'} what to work on.</p>
      <div className="mt-2 flex flex-wrap items-center gap-2">
        <LinkButton href={summaryHref} variant="primary">{data?.summary ? 'Continue summary' : 'Write summary'}</LinkButton>
        <button type="button" className={quiet} onClick={onNoSummary}>No summary needed</button>
      </div>
    </Alert>
  )
}

/** Mark as missed (08 SM-06). Let Casey know is unticked, so nothing is sent unless the tutor chooses it. */
export function MarkMissedDialog({ open, names, tutorName, onClose, onConfirm }: {
  open: boolean
  names: string
  tutorName: string
  onClose: () => void
  onConfirm: (letKnow: boolean) => Promise<void>
}) {
  const [letKnow, setLetKnow] = useState(false)
  const [pending, setPending] = useState(false)
  const [error, setError] = useState<string | null>(null)
  async function submit() {
    setPending(true)
    setError(null)
    try { await onConfirm(letKnow) } catch (caught) { setError(caught instanceof Error && caught.message ? caught.message : "We couldn't mark the lesson as missed. Try again.") } finally { setPending(false) }
  }
  return (
    <ModalDialog
      open={open}
      onClose={onClose}
      busy={pending}
      size="sm"
      title="Mark this lesson as missed?"
      subtitle="It gets no summary and counts on attendance."
      footer={<><Button variant="outline" onClick={onClose} disabled={pending}>Cancel</Button><Button variant="primary" onClick={() => void submit()} pending={pending}>Mark as missed</Button></>}
    >
      <div className="space-y-3">
        <label className="flex min-h-11 cursor-pointer items-center gap-3">
          <input type="checkbox" className="size-5 shrink-0 accent-[var(--dashboard-primary)]" checked={letKnow} onChange={(event) => setLetKnow(event.target.checked)} />
          Let {names} know
        </label>
        {letKnow ? <p className="text-dashboard-small text-dashboard-muted">They will see: You missed today&apos;s lesson. {tutorName} will be in touch about the next one.</p> : null}
        {error ? <Alert role="alert">{error}</Alert> : null}
      </div>
    </ModalDialog>
  )
}

const REASON_WORDS = Object.fromEntries(CLOSE_REASONS.map(([value, label]) => [value, label])) as Record<string, string>

function WaitingChip() {
  return (
    <span data-status="waiting" className="inline-flex shrink-0 items-center gap-1.5 rounded-full bg-amber-50 px-2.5 py-0.5 text-dashboard-secondary font-semibold text-amber-900">
      <Clock aria-hidden="true" className="size-3.5" />Waiting for review
    </span>
  )
}

/** The Summary tab (05 LP-02, 08 SM-05). */
export function SummaryTabContent({ lesson, summary, onRetry, onReview, onCopy, onExportPdf, replacementHref, topicHref }: {
  lesson: LessonDetail
  summary: SummaryQuery
  onRetry: () => void
  onReview: () => void
  onCopy: (text: string) => void
  onExportPdf: (text: string) => void
  replacementHref: string
  topicHref: (topicId: string) => string | null
}) {
  const data = summary.kind === 'ready' ? summary.data : null
  const draft = useMemo(() => (data ? draftFrom(data) : null), [data])
  const included = data?.students.filter((student) => student.included) ?? []
  const differs = Boolean(data && (data.summary?.per_student || data.students_notes.some((row) => row.work_on || row.went_well)) && included.length > 1)
  const [picked, setPicked] = useState('')
  if (summary.kind === 'loading') {
    return <SkeletonGroup label="Loading the summary" className="space-y-3"><Skeleton className="h-8 w-64 max-w-full" /><Skeleton className="h-32 w-full" /></SkeletonGroup>
  }
  if (summary.kind === 'error') return <ErrorState message="We couldn't load the summary." onRetry={onRetry} />
  const state = summary.data.state
  if (state === 'closed') {
    const reason = summary.data.closed?.reason
    const note = summary.data.closed?.note
    return (
      <div className="space-y-3 py-4 text-center">
        <h3 className="text-dashboard-body font-semibold text-dashboard-foreground">No summary</h3>
        <p className="text-dashboard-muted">{reason ? `This lesson was closed without a summary: ${note || REASON_WORDS[reason] || 'Other'}.` : 'This lesson was closed without a summary.'}</p>
        <LinkButton href={`/dashboard/lessons/${lesson.id}/summary`} variant="outline">Write a summary anyway</LinkButton>
      </div>
    )
  }
  if (state === 'missed') return <p className="py-4 text-center text-dashboard-muted">Nobody joined this lesson, so it has no summary. <LinkButton href={replacementHref} variant="outline" className="ml-2">Schedule a replacement</LinkButton></p>
  if (state !== 'complete' || !draft) {
    const started = Boolean(summary.data.summary)
    return (
      <div className="space-y-3 py-4 text-center">
        <h3 className="text-dashboard-body font-semibold text-dashboard-foreground">{started ? 'Summary in progress' : 'No summary yet'}</h3>
        <p className="text-dashboard-muted">{started ? 'Your student sees it when you press Complete.' : 'Once you complete it, it shows here and in your student\'s app.'}</p>
        <LinkButton href={`/dashboard/lessons/${lesson.id}/summary`} variant="primary">{started ? 'Continue summary' : 'Write summary'}</LinkButton>
      </div>
    )
  }

  const active = differs ? (included.some((student) => student.id === picked) ? picked : included[0]?.id ?? null) : (included.length === 1 ? included[0].id : null)
  const title = lesson.topic?.title || lesson.title
  const dateText = formatDay(lesson.scheduled_at, lesson.timezone)
  const view = viewFor(draft, summary.data, active, title, dateText)
  const text = summaryAsText(view)
  const topics = view.covered.length + view.extra.length
  const { plan } = summary.data
  const percent = plan.total > 0 ? Math.min(100, Math.round((plan.covered / plan.total) * 100)) : 0
  const pending = pendingChangeCount(summary.data)

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="min-w-0">
          <p className="font-semibold text-dashboard-foreground">{topics} {topics === 1 ? 'topic' : 'topics'} this lesson{plan.total > 0 ? ` · ${plan.covered} of ${plan.total} on the plan` : ''}</p>
          {plan.total > 0 ? (
            <div role="progressbar" aria-label="Progress on the course plan" aria-valuemin={0} aria-valuemax={plan.total} aria-valuenow={plan.covered} className="mt-2 h-2 w-64 max-w-full overflow-hidden rounded-full bg-dashboard-surface-subtle">
              <div className="h-full rounded-full bg-dashboard-primary" style={{ width: `${percent}%` }} />
            </div>
          ) : null}
        </div>
        <Menu
          label="Share"
          trigger={<span className="inline-flex items-center gap-1 px-1 font-semibold">Share <span aria-hidden="true">▾</span></span>}
          triggerVariant="outline"
          items={[{ label: 'Copy summary', onSelect: () => onCopy(text) }, { label: 'Export as PDF', onSelect: () => onExportPdf(text) }]}
        />
      </div>
      {differs ? (
        <UnderlineTabs label="Students" idPrefix="summary-tab-student" value={active ?? ''} onChange={setPicked} items={included.map((student) => ({ id: student.id, label: lessonPersonName(student) }))} />
      ) : null}
      {pending > 0 ? (
        <Alert tone="info" className="flex flex-wrap items-center justify-between gap-2">
          <span>{pending} {pending === 1 ? 'change' : 'changes'} to review</span>
          <Button variant="outline" onClick={onReview}>Review changes</Button>
        </Alert>
      ) : null}
      <Card padding="compact">
        <StudentSummaryBody
          view={view}
          topicHref={topicHref}
          topicChips={(item) => {
            const chip = item.topicId ? outcomeFor(summary.data, item.topicId) : null
            return chip === 'waiting' ? <WaitingChip /> : chip ? <TopicChip status={chip} /> : null
          }}
        />
      </Card>
      <div className="flex flex-wrap items-center gap-3">
        <LinkButton href={`/dashboard/lessons/${lesson.id}/summary`} variant="outline">Edit summary</LinkButton>
        {summary.data.summary?.edited_at ? <span className="text-dashboard-small text-dashboard-muted">Edited {new Date(summary.data.summary.edited_at).toLocaleString('en-US', { day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit' })}</span> : null}
      </div>
    </div>
  )
}
