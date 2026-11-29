'use client'

import { useState } from 'react'
import { Ellipsis, Pencil, Plus } from 'lucide-react'
import { Badge } from '@/components/ui/badge'
import { Card } from '@/components/ui/card'
import { Menu, type MenuItem } from '@/components/ui/menu'
import type { CoursePlan } from '@/lib/course-plan-api'
import { InlineEdit } from './plan-editors'
import { countsLine, coveredLine, percentOf, plural, planTitle } from './plan-model'
import { SegmentedProgress } from './plan-parts'

export const LEVEL_LIMIT = 40

const iconButton = 'inline-flex size-11 shrink-0 items-center justify-center rounded-dashboard-control text-dashboard-muted hover:bg-dashboard-surface-subtle hover:text-dashboard-foreground focus-visible:outline-2 focus-visible:outline-dashboard-focus'

/**
 * The header card of the Course plan tab (04 CRS-04): eyebrow, "Subject ·
 * Level" with a pencil for the level, counts, chips, the progress bar and the
 * ⋯ menu (Export). Regenerate untouched modules and the thumbs are Kavi and
 * are not here.
 */
export function PlanHeader({ plan, canEdit, offlineReason, onSaveLevel, onAddModule, exportItems }: {
  plan: CoursePlan
  canEdit: boolean
  offlineReason?: string
  /** Saves the level (empty clears it). Throw to show the message. */
  onSaveLevel: (level: string | null) => Promise<void>
  /** "+ Module" in the header. */
  onAddModule: () => void
  exportItems: MenuItem[]
}) {
  const [editingLevel, setEditingLevel] = useState(false)
  const { course, progress } = plan
  const counts = plan.plan?.counts ?? { modules: 0, topics: 0, objectives: 0 }
  const percent = percentOf(progress.covered, progress.total)

  return (
    <Card aria-labelledby="plan-title">
      <div className="flex flex-wrap items-start gap-x-2">
        <div className="min-w-0 basis-full sm:basis-0 sm:flex-1">
          <p className="text-xs font-semibold uppercase tracking-[0.12em] text-dashboard-muted">Course plan</p>
          <div className="flex min-w-0 items-center gap-1">
            <h2 id="plan-title" className="min-w-0 break-words text-dashboard-section-title font-semibold text-dashboard-foreground">{planTitle(course)}</h2>
            {canEdit && !editingLevel ? (
              <button type="button" onClick={() => setEditingLevel(true)} aria-label="Edit level" className={iconButton}>
                <Pencil aria-hidden="true" className="size-4" />
              </button>
            ) : null}
          </div>
        </div>
        <div className="ml-auto flex shrink-0 items-center gap-1">
          {canEdit ? (
            <button
              type="button"
              onClick={onAddModule}
              aria-label="Add module"
              disabled={Boolean(offlineReason)}
              className="inline-flex min-h-11 items-center gap-1 rounded-dashboard-control px-2 text-dashboard-small font-semibold text-dashboard-primary hover:underline focus-visible:outline-2 focus-visible:outline-dashboard-focus disabled:cursor-not-allowed disabled:opacity-60"
            >
              <Plus aria-hidden="true" className="size-4" />Module
            </button>
          ) : null}
          <Menu label="Course plan options" items={exportItems} trigger={<Ellipsis aria-hidden="true" className="size-5" />} />
        </div>
      </div>

      {editingLevel ? (
        <div className="mt-3 max-w-sm">
          <InlineEdit
            allowEmpty
            fields={[{ key: 'level', label: 'Level', value: course.level ?? '', maxLength: LEVEL_LIMIT, placeholder: 'e.g. High School' }]}
            disabledReason={offlineReason}
            onCancel={() => setEditingLevel(false)}
            onSave={async (values) => {
              await onSaveLevel(values.level ? values.level : null)
              setEditingLevel(false)
            }}
          />
        </div>
      ) : null}

      <p className="mt-1 text-dashboard-small text-dashboard-muted">{countsLine(counts)}</p>
      <div className="mt-2 flex flex-wrap items-center gap-1.5">
        {course.subject ? <Badge>{course.subject}</Badge> : null}
        {course.level ? <Badge>{course.level}</Badge> : null}
        {plan.plan?.status === 'draft' ? <Badge tone="warning">Draft</Badge> : null}
        {plan.plan?.status === 'archived' ? <Badge>Archived</Badge> : null}
      </div>

      <div className="mt-4">
        <SegmentedProgress covered={progress.covered} total={progress.total} modules={counts.modules} valueText={coveredLine(progress.covered, progress.total)} />
        <p className="mt-1.5 flex justify-between gap-3 text-dashboard-secondary text-dashboard-muted">
          <span>{progress.total === 0 ? 'No topics yet' : coveredLine(progress.covered, progress.total)}</span>
          <span>{percent}%</span>
        </p>
        {progress.average ? <p className="text-dashboard-secondary text-dashboard-muted">Average across {plural(progress.students, 'student')}</p> : null}
      </div>
    </Card>
  )
}
