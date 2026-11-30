'use client'

import Link from 'next/link'
import { Button } from '@/components/ui/button'
import { ModalDialog } from '@/components/ui/dialog'
import { MARK_LABEL, SUMMARY_HOMEWORK_ENABLED, type StudentView } from './summary-model'

/** The summary exactly as a student reads it (09 SA-05). Used by Preview, the lesson page's Summary tab and the student app. */
export function StudentSummaryBody({ view, topicChips, topicHref, homework }: {
  view: StudentView
  /** The Summary tab adds a chip beside a topic (Taught, Knows it, Needs work, Waiting for review). */
  topicChips?: (item: StudentView['covered'][number]) => React.ReactNode
  /** The Summary tab links each topic to the course plan. */
  topicHref?: (topicId: string) => string | null
  /** Optional override for callers that need a custom Homework card. */
  homework?: React.ReactNode
}) {
  const covered = view.covered.length + view.extra.length
  return (
    <div className="space-y-5">
      <section aria-labelledby="sv-covered">
        <h3 id="sv-covered" className="text-dashboard-body font-semibold text-dashboard-foreground">What we covered</h3>
        {covered === 0 ? <p className="mt-1 text-dashboard-muted">Nothing was ticked.</p> : (
          <ul className="mt-2 space-y-1.5">
            {view.covered.map((item, index) => (
              <li key={`${item.title}-${index}`} className="flex flex-wrap items-center gap-2 text-dashboard-foreground">
                {item.topicId && topicHref?.(item.topicId) ? <Link href={topicHref(item.topicId) as string} className="break-words font-semibold hover:underline">{item.title}</Link> : <span className="break-words">{item.title}</span>}
                {item.mark ? <span className="rounded-full bg-dashboard-surface-subtle px-2 py-0.5 text-dashboard-secondary font-semibold text-dashboard-muted">{MARK_LABEL[item.mark]}</span> : null}
                {topicChips ? topicChips(item) : null}
              </li>
            ))}
            {view.extra.map((line, index) => <li key={`extra-${index}`} className="break-words text-dashboard-foreground">{line}</li>)}
          </ul>
        )}
      </section>
      {view.wentWell ? (
        <section aria-labelledby="sv-went-well">
          <h3 id="sv-went-well" className="text-dashboard-body font-semibold text-dashboard-foreground">What went well</h3>
          <p className="mt-1 whitespace-pre-wrap break-words text-dashboard-foreground">{view.wentWell}</p>
        </section>
      ) : null}
      {view.workOn ? (
        <section aria-labelledby="sv-work-on">
          <h3 id="sv-work-on" className="text-dashboard-body font-semibold text-dashboard-foreground">What to work on</h3>
          <p className="mt-1 whitespace-pre-wrap break-words text-dashboard-foreground">{view.workOn}</p>
        </section>
      ) : null}
      {SUMMARY_HOMEWORK_ENABLED && (homework || view.homework.length > 0) ? (
        <section aria-labelledby="sv-homework">
          <h3 id="sv-homework" className="text-dashboard-body font-semibold text-dashboard-foreground">Homework</h3>
          {homework ?? <ul className="mt-2 space-y-2">{view.homework.map((item) => <li key={item.id}><Link href={`/dashboard/homework/${item.id}`} className="font-semibold text-dashboard-primary hover:underline">{item.title}</Link><span className="ml-2 text-dashboard-small text-dashboard-muted">{item.status === 'closed' ? 'Closed' : item.status === 'past_due' ? 'Past due' : 'Open'}</span></li>)}</ul>}
        </section>
      ) : null}
    </div>
  )
}

/** Preview (08 SM-04): what the student will see. Lesson notes and Kavi's unticked picks never appear here. */
export function SummaryPreviewDialog({ open, onClose, view, onComplete, complete, offlineReason }: {
  open: boolean
  onClose: () => void
  view: StudentView
  onComplete: () => void
  complete: boolean
  offlineReason?: string
}) {
  return (
    <ModalDialog
      open={open}
      onClose={onClose}
      size="lg"
      title="What your student will see"
      subtitle={`${view.title} · ${view.dateText}`}
      footer={(
        <>
          <Button variant="outline" onClick={onClose}>Back to editing</Button>
          {complete ? null : <Button variant="primary" onClick={onComplete} disabledReason={offlineReason}>Complete</Button>}
        </>
      )}
    >
      <StudentSummaryBody view={view} />
    </ModalDialog>
  )
}
