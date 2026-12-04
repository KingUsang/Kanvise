'use client'

import Link from 'next/link'
import { Badge } from '@/components/ui/badge'
import { Button, LinkButton } from '@/components/ui/button'
import type { KaviCitation, KaviSuggestionCardDraft } from '@/lib/kavi/types'

export type KaviDismissReason = 'already_planned' | 'not_accurate' | 'not_relevant'

const DISMISS_REASONS: Array<{ value: KaviDismissReason; label: string }> = [
  { value: 'already_planned', label: 'Already planned' },
  { value: 'not_accurate', label: 'Not accurate' },
  { value: 'not_relevant', label: 'Not relevant' },
]

export function citationHref(citation: KaviCitation, fallbackCourseId?: string): string {
  switch (citation.source_type) {
    case 'lesson_summary':
      return `/dashboard/lessons/${citation.source_id}?tab=summary`
    case 'homework':
      return '/dashboard/homework'
    case 'quiz':
      return '/dashboard/quizzes'
    case 'starting_check':
    case 'topic_status':
      return fallbackCourseId ? `/dashboard/courses/${fallbackCourseId}` : '/dashboard/courses'
    case 'attendance':
      return '/dashboard/lessons'
  }
}

export function KaviBasedOnLinks({
  citations,
  fallbackCourseId,
}: {
  citations: KaviCitation[]
  fallbackCourseId?: string
}) {
  if (citations.length === 0) return null
  return (
    <div className="flex flex-wrap items-center gap-x-1.5 text-dashboard-secondary text-dashboard-muted">
      <span className="mr-1">Based on</span>
      {citations.map((citation, index) => (
        <Link
          key={`${citation.source_type}:${citation.source_id}:${index}`}
          href={citationHref(citation, fallbackCourseId)}
          className="group inline-flex min-h-11 items-center focus-visible:outline-2 focus-visible:outline-dashboard-focus"
        >
          <span className="rounded-full border border-dashboard-outline bg-dashboard-surface px-2.5 py-1 text-dashboard-foreground group-hover:border-dashboard-primary group-hover:text-dashboard-primary">{citation.label}</span>
        </Link>
      ))}
    </div>
  )
}

export function KaviNotNowPrompt({
  onSelectReason,
  onSkip,
}: {
  onSelectReason: (reason: KaviDismissReason) => void
  onSkip: () => void
}) {
  return (
    <div
      role="group"
      aria-label="Why not?"
      className="space-y-2 rounded-dashboard-control border border-dashboard-outline bg-dashboard-surface-subtle p-3"
    >
      <p className="text-dashboard-small font-medium text-dashboard-foreground">Why not?</p>
      <div className="flex flex-wrap items-center gap-2">
        {DISMISS_REASONS.map((reason) => (
          <button
            key={reason.value}
            type="button"
            onClick={() => onSelectReason(reason.value)}
            className="inline-flex min-h-11 items-center rounded-dashboard-control border border-dashboard-outline bg-dashboard-surface px-3 text-dashboard-small font-medium text-dashboard-foreground hover:bg-dashboard-surface-hover focus-visible:outline-2 focus-visible:outline-dashboard-focus"
          >
            {reason.label}
          </button>
        ))}
        <button
          type="button"
          onClick={onSkip}
          className="inline-flex min-h-11 items-center px-2 text-dashboard-small font-medium text-dashboard-muted hover:underline focus-visible:outline-2 focus-visible:outline-dashboard-focus"
        >
          Skip
        </button>
      </div>
    </div>
  )
}

export function KaviSuggestionCard({
  card,
  fallbackCourseId,
  online = true,
  pending = false,
  onUse,
  onNotNow,
}: {
  card: KaviSuggestionCardDraft
  fallbackCourseId?: string
  online?: boolean
  pending?: boolean
  onUse: (card: KaviSuggestionCardDraft) => Promise<void>
  onNotNow: () => void
}) {
  const firstCitation = card.based_on[0]
  const evidenceHref = firstCitation ? citationHref(firstCitation, fallbackCourseId) : null

  return (
    <div className="rounded-dashboard-control border border-dashboard-outline p-3">
      <div className="mb-1.5 flex items-center gap-2">
        <Badge tone="info">Kavi&apos;s pick</Badge>
      </div>
      <p className="text-dashboard-small text-dashboard-foreground">{card.headline}</p>
      {evidenceHref ? (
        <p className="mt-1">
          <Link
            href={evidenceHref}
            className="inline-flex min-h-11 items-center text-dashboard-secondary font-medium text-dashboard-primary hover:underline focus-visible:outline-2 focus-visible:outline-dashboard-focus"
          >
            {card.evidence_label}
          </Link>
        </p>
      ) : (
        <p className="mt-1 text-dashboard-secondary text-dashboard-muted">{card.evidence_label}</p>
      )}
      <div className="mt-2 flex flex-wrap items-center gap-2">
        {card.action.kind === 'schedule_lesson' ? (
          <LinkButton
            href={`/dashboard/lessons?new=1&course=${card.action.course_id}`}
            variant="secondary"
          >
            Schedule a lesson
          </LinkButton>
        ) : (
          <Button
            variant="secondary"
            pending={pending}
            disabledReason={online ? undefined : "You're offline."}
            onClick={() => void onUse(card)}
          >
            Use this
          </Button>
        )}
        {card.action.kind === 'set_lesson_topic' ? (
          <Link
            href={`/dashboard/lessons/${card.action.lesson_id}`}
            className="inline-flex min-h-11 items-center text-dashboard-small font-medium text-dashboard-primary hover:underline focus-visible:outline-2 focus-visible:outline-dashboard-focus"
          >
            Open lesson
          </Link>
        ) : null}
        <button
          type="button"
          onClick={onNotNow}
          className="inline-flex min-h-11 items-center px-2 text-dashboard-small font-medium text-dashboard-muted hover:underline focus-visible:outline-2 focus-visible:outline-dashboard-focus"
        >
          Not now
        </button>
      </div>
    </div>
  )
}
