'use client'

import Link from 'next/link'
import { KaviMark } from '@/components/onboarding/kavi-line'
import { Card } from '@/components/ui/card'
import { Button, LinkButton } from '@/components/ui/button'
import { OnlineOnlyButton } from '@/components/ui/online-only-button'
import type { CourseDetail } from '@/lib/courses-api'
import { subjectLevel } from '@/lib/courses-format'
import { countsLine, coveredLine, percentOf, plural } from './plan-model'
import { SegmentedProgress } from './plan-parts'
import { changesToReview } from './review-changes-sheet'

export const START_OFFLINE_REASON = "You're offline. You can start a plan when you're back online."

/**
 * CRS-06, Build the course plan. Two buttons: Start blank and Copy plan from
 * another course. Draft with Kavi is not built, so it is not in the page
 * (hidden, not disabled). A Draft plan reads as 04 says, with Review draft.
 */
export function BuildPlanCard({ draft = false, starting, onStartBlank, onCopy, onDraftWithKavi, kaviInProgress = false }: {
  /** The course has a Draft plan. */
  draft?: boolean
  starting: boolean
  onStartBlank: () => void
  onCopy: () => void
  onDraftWithKavi?: () => void
  kaviInProgress?: boolean
}) {
  return (
    <Card data-slot="build-plan-card" aria-labelledby="build-plan-title">
      <h2 id="build-plan-title" className="text-dashboard-section-title font-semibold text-dashboard-foreground">Build the course plan</h2>
      <p className="mt-1 text-dashboard-small text-dashboard-muted">
        {draft
          ? 'Your plan is a draft. Review it and press Use this plan.'
          : 'The modules and topics this course will cover. Lessons, summaries, homework and quizzes tick them off, so you can see progress.'}
      </p>
      <div data-slot="build-plan-actions" className="mt-4 flex flex-wrap items-start gap-3">
        {draft ? (
          <LinkButton href="?tab=plan" scroll={false} variant="primary">Review draft</LinkButton>
        ) : (
          <>
            {onDraftWithKavi ? (
              <Button type="button" variant="primary" onClick={onDraftWithKavi} disabled={starting} className="gap-2">
                <KaviMark />
                {kaviInProgress ? 'Kavi is drafting…' : 'Draft with Kavi'}
              </Button>
            ) : null}
            <OnlineOnlyButton variant={onDraftWithKavi ? 'outline' : 'primary'} offlineReason={START_OFFLINE_REASON} pending={starting} onClick={onStartBlank}>Start blank</OnlineOnlyButton>
            <Button variant="outline" onClick={onCopy} disabled={starting}>Copy plan from another course</Button>
          </>
        )}
      </div>
    </Card>
  )
}

/** "4 changes to review" with Review changes (04 CRS-08). Shown only when there are proposals. */
export function ReviewNotice({ count, onReview, className = '' }: { count: number; onReview: () => void; className?: string }) {
  if (count <= 0) return null
  return (
    <div role="status" data-slot="review-notice" className={`flex flex-wrap items-center justify-between gap-3 rounded-dashboard-control border border-dashboard-outline bg-dashboard-info-surface px-4 py-2 ${className}`.trim()}>
      <p className="text-dashboard-small font-semibold text-dashboard-foreground">{changesToReview(count)}</p>
      <Button variant="outline" onClick={onReview}>Review changes</Button>
    </div>
  )
}

/**
 * CRS-03 item 4: the Course plan card on Summary. An Active plan with no
 * topics reads "Add your first topic".
 */
export function PlanSummaryCard({ course, pendingChanges, onReview }: { course: CourseDetail; pendingChanges: number; onReview: () => void }) {
  const outline = course.plan_outline
  if (!outline) return null
  const percent = percentOf(outline.covered, outline.topics)
  const empty = outline.topics === 0
  const students = outline.students ?? 0
  return (
    <Card data-slot="plan-summary-card" aria-labelledby="plan-summary-title">
      <p className="text-xs font-semibold uppercase tracking-[0.12em] text-dashboard-muted">Course plan</p>
      <h2 id="plan-summary-title" className="mt-1 text-dashboard-section-title font-semibold text-dashboard-foreground">{subjectLevel(course) || course.name}</h2>
      {empty ? (
        <p className="mt-1 text-dashboard-small font-semibold text-dashboard-foreground">Add your first topic</p>
      ) : (
        <>
          <p className="mt-1 text-dashboard-small text-dashboard-muted">{countsLine(outline)}</p>
          <div className="mt-4">
            <SegmentedProgress covered={outline.covered} total={outline.topics} modules={outline.modules} valueText={coveredLine(outline.covered, outline.topics)} />
            <p className="mt-1.5 flex justify-between text-dashboard-secondary text-dashboard-muted">
              <span>{coveredLine(outline.covered, outline.topics)}</span>
              <span>{percent}%</span>
            </p>
            {outline.average && students > 1 ? <p className="text-dashboard-secondary text-dashboard-muted">Average across {plural(students, 'student')}</p> : null}
          </div>
        </>
      )}
      <ReviewNotice count={pendingChanges} onReview={onReview} className="mt-3" />
      <Link href="?tab=plan" scroll={false} className="mt-3 inline-flex min-h-11 items-center text-dashboard-small font-semibold text-dashboard-primary hover:underline focus-visible:outline-2 focus-visible:outline-dashboard-focus">Open course plan ›</Link>
    </Card>
  )
}
