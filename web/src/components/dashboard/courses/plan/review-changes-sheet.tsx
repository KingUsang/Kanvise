'use client'

import { useEffect, useMemo, useState } from 'react'
import { ArrowRight } from 'lucide-react'
import { Alert } from '@/components/ui/alert'
import { Avatar } from '@/components/ui/avatar'
import { Button } from '@/components/ui/button'
import { Sheet } from '@/components/ui/sheet'
import { Skeleton, SkeletonGroup } from '@/components/ui/skeleton'
import type { AcceptResult, ProposalRow } from '@/lib/course-plan-api'
import { fullNameOf, plural, proposalSourceLine, shortDate } from './plan-model'
import { TopicChip } from './plan-parts'

export const REVIEW_OFFLINE_REASON = "You're offline. You can accept changes when you're back online."

/** "4 changes to review" (04 CRS-08 entry point). */
export const changesToReview = (count: number) => `${plural(count, 'change')} to review`

export type ProposalGroup = { row: ProposalRow; older: ProposalRow[] }

/**
 * One group per student and topic: the newest proposal with the older ones
 * under it (04 Topic status model, precedence 3). A row whose newer one is not
 * in the list stands on its own.
 */
export function groupProposals(rows: ProposalRow[]): ProposalGroup[] {
  const byId = new Map(rows.map((row) => [row.id, row]))
  const rootOf = (row: ProposalRow): ProposalRow => {
    let current = row
    const seen = new Set<string>()
    while (current.superseded && current.superseded_by && byId.has(current.superseded_by) && !seen.has(current.id)) {
      seen.add(current.id)
      current = byId.get(current.superseded_by) as ProposalRow
    }
    return current
  }
  const groups = new Map<string, ProposalGroup>()
  const order: string[] = []
  for (const row of rows) {
    const root = rootOf(row)
    if (!groups.has(root.id)) {
      groups.set(root.id, { row: root, older: [] })
      order.push(root.id)
    }
    if (row.id !== root.id) (groups.get(root.id) as ProposalGroup).older.push(row)
  }
  return order.map((id) => groups.get(id) as ProposalGroup)
}

export type ReviewState = 'loading' | 'error' | 'ready'

/**
 * Review changes (CRS-08): a side sheet on desktop and a full-height sheet on
 * a phone, with Close and the Back gesture from the shared Sheet. Nothing is
 * ticked at first. "Select all" is a text button, never a default. Accept is
 * off at 0 with the reason under it. "Not now" only closes: the changes wait.
 */
export function ReviewChangesSheet({ open, state, rows, group, onRetry, onClose, onAccept, offlineReason }: {
  open: boolean
  state: ReviewState
  rows: ProposalRow[]
  /** A group course: each row shows the student's avatar and name. */
  group: boolean
  onRetry: () => void
  onClose: () => void
  /** Accepts the ticked changes. Throw to show the message in the sheet. */
  onAccept: (ids: string[]) => Promise<AcceptResult>
  offlineReason?: string
}) {
  const groups = useMemo(() => groupProposals(rows), [rows])
  const ids = useMemo(() => groups.map((entry) => entry.row.id), [groups])
  const [ticked, setTicked] = useState<Set<string>>(new Set())
  const [pending, setPending] = useState(false)
  const [failure, setFailure] = useState<string | null>(null)

  useEffect(() => {
    if (!open) {
      setTicked(new Set())
      setFailure(null)
    }
  }, [open])

  // A row that left the list (accepted elsewhere) cannot stay ticked.
  const live = useMemo(() => new Set([...ticked].filter((id) => ids.includes(id))), [ticked, ids])
  const count = live.size
  const all = ids.length > 0 && count === ids.length

  function toggle(id: string) {
    setTicked((current) => {
      const next = new Set(current)
      if (next.has(id)) next.delete(id)
      else next.add(id)
      return next
    })
  }

  async function accept() {
    if (count === 0 || pending) return
    setPending(true)
    setFailure(null)
    try {
      await onAccept(ids.filter((id) => live.has(id)))
    } catch (error) {
      setFailure(error instanceof Error ? error.message : "We couldn't update the course plan. Try again.")
    } finally {
      setPending(false)
    }
  }

  return (
    <Sheet
      open={open}
      onClose={onClose}
      side="right"
      title="Review changes to the course plan"
      description="Nothing changes until you accept it."
      footer={(
        <div className="flex flex-col gap-3">
          <Button variant="primary" onClick={() => void accept()} pending={pending} disabledReason={offlineReason ?? (count === 0 ? 'Tick the changes you want.' : undefined)}>
            {`Accept ${plural(count, 'change')}`}
          </Button>
          <Button variant="outline" onClick={onClose} disabled={pending}>Not now</Button>
        </div>
      )}
    >
      {state === 'loading' ? (
        <SkeletonGroup label="Loading changes" className="space-y-3">
          <Skeleton className="h-20 w-full" />
          <Skeleton className="h-20 w-full" />
          <Skeleton className="h-20 w-full" />
        </SkeletonGroup>
      ) : state === 'error' ? (
        <div role="alert" className="space-y-3">
          <p className="text-dashboard-foreground">We couldn&apos;t load the changes to review.</p>
          <Button variant="outline" onClick={onRetry}>Try again</Button>
        </div>
      ) : groups.length === 0 ? (
        <p className="py-6 text-center text-dashboard-muted">There is nothing to review.</p>
      ) : (
        <div className="space-y-3">
          <div className="flex min-h-11 items-center justify-between gap-3">
            <p className="text-dashboard-small text-dashboard-muted">{count} of {ids.length} ticked</p>
            <button
              type="button"
              onClick={() => setTicked(all ? new Set() : new Set(ids))}
              className="inline-flex min-h-11 items-center rounded-dashboard-control px-2 text-dashboard-small font-semibold text-dashboard-primary hover:underline focus-visible:outline-2 focus-visible:outline-dashboard-focus"
            >
              {all ? 'Clear all' : 'Select all'}
            </button>
          </div>
          <ul className="space-y-2">
            {groups.map(({ row, older }) => (
              <li key={row.id} className="rounded-dashboard-control border border-dashboard-outline">
                <label className="flex min-h-11 cursor-pointer items-start gap-3 p-3 focus-within:outline-2 focus-within:outline-dashboard-focus">
                  <input type="checkbox" checked={live.has(row.id)} onChange={() => toggle(row.id)} className="mt-1 size-5 shrink-0 accent-[var(--dashboard-primary)]" />
                  <span className="min-w-0 flex-1 space-y-1.5">
                    {group ? (
                      <span className="flex items-center gap-2">
                        <Avatar name={fullNameOf(row.student)} size="sm" />
                        <span className="truncate text-dashboard-small font-semibold text-dashboard-foreground">{fullNameOf(row.student)}</span>
                      </span>
                    ) : null}
                    <span className="block break-words font-semibold text-dashboard-foreground">{row.topic_title}</span>
                    <span className="flex flex-wrap items-center gap-1.5">
                      <TopicChip status={row.current_status} />
                      <ArrowRight aria-label="changes to" role="img" className="size-4 text-dashboard-muted" />
                      <TopicChip status={row.proposed_status} />
                    </span>
                    <span className="block text-dashboard-secondary text-dashboard-muted">{proposalSourceLine(row)}</span>
                    {row.replaces_hand_choice && row.replaces_since ? (
                      <span className="block text-dashboard-secondary font-semibold text-dashboard-warning">Replaces your choice from {shortDate(row.replaces_since)}</span>
                    ) : null}
                  </span>
                </label>
                {older.map((previous) => (
                  <div key={previous.id} data-superseded="" className="mx-3 mb-3 ml-11 rounded-dashboard-control bg-dashboard-surface-subtle px-3 py-2 text-dashboard-secondary text-dashboard-muted">
                    <span className="block">Older change, replaced by the one above</span>
                    <span className="block">{proposalSourceLine(previous)} · {shortDate(previous.created_at)}</span>
                  </div>
                ))}
              </li>
            ))}
          </ul>
        </div>
      )}
      {failure ? <Alert className="mt-4">{failure}</Alert> : null}
    </Sheet>
  )
}
