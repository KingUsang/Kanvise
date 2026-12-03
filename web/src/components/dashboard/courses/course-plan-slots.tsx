'use client'

import Link from 'next/link'
import { Card } from '@/components/ui/card'
import type { CourseDetail } from '@/lib/courses-api'
import { subjectLevel } from '@/lib/courses-format'

/*
 * The three places the course plan appears on a course page (04 CRS-03,
 * CRS-04, CRS-06). The plan itself is built in the plan work (FEAT-004 API,
 * FEAT-005 screens), so each place is a small component with one job and a
 * `data-slot` marker, and the page only decides where they sit. FEAT-005
 * fills them in without touching the page layout.
 *
 * Hidden until then, not disabled: Draft with Kavi, Start blank and Copy plan
 * from another course (they need the plan routes).
 */

/** CRS-06, top of Summary and full width on the Course plan tab: shown while a course has no plan. */
export function BuildPlanCardSlot({ course }: { course: CourseDetail }) {
  // The sample course already has a plan, trial courses do not use a plan, and an archived course cannot take one.
  if (course.plan_outline || course.is_trial || course.status !== 'active' || !course.permissions.can_edit) return null
  return (
    <Card data-slot="build-plan-card" aria-labelledby="build-plan-title">
      <h2 id="build-plan-title" className="text-dashboard-section-title font-semibold text-dashboard-foreground">Build the course plan</h2>
      <p className="mt-1 text-dashboard-small text-dashboard-muted">The modules and topics this course will cover. Lessons, summaries, homework and quizzes tick them off, so you can see progress.</p>
      <div data-slot="build-plan-actions" className="mt-4 flex flex-wrap gap-3" />
    </Card>
  )
}

/** CRS-03 item 4: the Course plan card on Summary, once a plan exists. Only the sample has an outline until the plan API is built. */
export function PlanSummarySlot({ course }: { course: CourseDetail }) {
  const outline = course.plan_outline
  if (!outline) return null
  const percent = outline.topics === 0 ? 0 : Math.round((outline.covered / outline.topics) * 100)
  return (
    <Card data-slot="plan-summary-card" aria-labelledby="plan-summary-title">
      <p className="text-xs font-semibold uppercase tracking-[0.12em] text-dashboard-muted">Course plan</p>
      <h2 id="plan-summary-title" className="mt-1 text-dashboard-section-title font-semibold text-dashboard-foreground">{subjectLevel(course) || course.name}</h2>
      <p className="mt-1 text-dashboard-small text-dashboard-muted">{outline.modules} modules · {outline.topics} topics · {outline.objectives} objectives</p>
      <div className="mt-4">
        <div role="progressbar" aria-label="Topics covered" aria-valuemin={0} aria-valuemax={outline.topics} aria-valuenow={outline.covered} aria-valuetext={`${outline.covered} of ${outline.topics} topics covered`} className="h-2 overflow-hidden rounded-full bg-dashboard-outline">
          <div className="h-full rounded-full bg-dashboard-primary" style={{ width: `${percent}%` }} />
        </div>
        <p className="mt-1.5 flex justify-between text-dashboard-secondary text-dashboard-muted">
          <span>{outline.covered} of {outline.topics} topics covered</span>
          <span>{percent}%</span>
        </p>
      </div>
      <Link href={`?tab=plan`} scroll={false} className="mt-3 inline-flex min-h-11 items-center text-dashboard-small font-semibold text-dashboard-primary hover:underline">Open course plan ›</Link>
    </Card>
  )
}

/** CRS-04: the Course plan tab. With no plan it is the Build the course plan card at full width. */
export function PlanTabSlot({ course }: { course: CourseDetail }) {
  return (
    <div data-slot="plan-tab" className="space-y-4">
      <BuildPlanCardSlot course={course} />
      <PlanSummarySlot course={course} />
      {!course.plan_outline && !course.permissions.can_edit ? (
        <Card><p className="text-dashboard-muted">This course has no plan yet.</p></Card>
      ) : null}
    </div>
  )
}
