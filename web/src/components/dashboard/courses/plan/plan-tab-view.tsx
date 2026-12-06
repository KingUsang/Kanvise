'use client'

import { useState, type ReactNode } from 'react'
import { KaviMark } from '@/components/onboarding/kavi-line'
import { Alert } from '@/components/ui/alert'
import { Button } from '@/components/ui/button'
import { Card } from '@/components/ui/card'
import { LiveRegion } from '@/components/ui/live-region'
import type { MenuItem } from '@/components/ui/menu'
import { Skeleton, SkeletonGroup } from '@/components/ui/skeleton'
import { ErrorState } from '@/components/dashboard/async-states'
import { PLAN_VIEW_EVERYONE, type CoursePlan, type NextItem } from '@/lib/course-plan-api'
import { InlineAdd } from './plan-editors'
import { PlanHeader } from './plan-header'
import { differentNextLine, firstNameOf, fullNameOf } from './plan-model'
import { ModuleList, ReorderHelp, type MoveReason, type PlanRowActions } from './plan-modules'
import { BuildPlanCard, ReviewNotice } from './plan-cards'
import { NextStrip } from './next-strip'

export type PlanTabState = { kind: 'loading' } | { kind: 'error' } | { kind: 'ready'; plan: CoursePlan }

export function PlanTabSkeleton() {
  return (
    <SkeletonGroup label="Loading course plan" className="space-y-4">
      <Card><Skeleton className="h-4 w-24" /><Skeleton className="mt-3 h-7 w-64 max-w-full" /><Skeleton className="mt-3 h-4 w-48 max-w-full" /><Skeleton className="mt-5 h-2 w-full" /></Card>
      <Card><Skeleton className="h-4 w-16" /><Skeleton className="mt-3 h-11 w-full" /></Card>
      {[0, 1, 2].map((row) => <Skeleton key={row} className="h-16 w-full" />)}
    </SkeletonGroup>
  )
}

export type PlanTabActions = PlanRowActions & {
  onRetry: () => void
  onViewing: (view: string) => void
  onSaveLevel: (level: string | null) => Promise<void>
  onAddModule: (title: string) => Promise<string | null>
  onMoveNext: (topicId: string, toIndex: number, reason: MoveReason) => void
  onRemoveNext: (item: NextItem) => void
  onStartBlank: () => void
  onCopy: () => void
  onReview: () => void
  onUseDraft: () => void
}

/**
 * The Course plan tab (04 CRS-04, CRS-06): the Build the course plan card with
 * no plan, otherwise the header, the Viewing selector, the Next strip and the
 * modules. All data and saving are in the container; this only draws.
 */
export function PlanTabView({ state, viewing, announcement, offlineReason, starting, exportItems, actions, onDraftWithKavi, kaviInProgress, levelOptions, kaviFeedback }: {
  state: PlanTabState
  /** `everyone` or a student id. */
  viewing: string
  /** Read out politely after a move ("Moved Linear equations to position 2 of 5"). */
  announcement: string
  offlineReason?: string
  starting: boolean
  exportItems: MenuItem[]
  actions: PlanTabActions
  onDraftWithKavi?: () => void
  kaviInProgress?: boolean
  levelOptions?: string[]
  kaviFeedback?: ReactNode
}) {
  const [expanded, setExpanded] = useState<Set<string> | null>(null)
  const [addingModule, setAddingModule] = useState(false)
  const [addTopicFor, setAddTopicFor] = useState<string | null>(null)

  if (state.kind === 'loading') return <PlanTabSkeleton />
  if (state.kind === 'error') return <ErrorState size="card" message="We couldn't load this course plan." onRetry={actions.onRetry} />

  const { plan } = state
  const status = plan.plan?.status ?? 'none'
  if (!plan.plan || status === 'none') {
    if (!plan.can.edit_plan || plan.course.status === 'archived') return <Card><p className="text-dashboard-muted">This course has no plan yet.</p></Card>
    return <BuildPlanCard starting={starting} onStartBlank={actions.onStartBlank} onCopy={actions.onCopy} onDraftWithKavi={onDraftWithKavi} kaviInProgress={kaviInProgress} />
  }

  const readOnly = status !== 'active' || plan.course.status === 'archived'
  const canEdit = plan.can.edit_plan && !readOnly
  const canSetStatus = plan.can.set_status && !readOnly
  const everyone = viewing === PLAN_VIEW_EVERYONE
  const group = !plan.view.one_to_one && plan.students.length > 1
  const open = expanded ?? new Set(plan.modules.slice(0, 1).map((module) => module.id))
  const toggle = (id: string) => {
    const next = new Set(open)
    if (next.has(id)) next.delete(id)
    else next.add(id)
    setExpanded(next)
  }
  const noModules = plan.modules.length === 0
  const differs = everyone && plan.next_differs ? differentNextLine(plan.students) : null

  const rowActions: PlanRowActions = {
    ...actions,
    onAddTopic: async (moduleId, title) => {
      await actions.onAddTopic(moduleId, title)
    },
  }

  return (
    <div data-slot="plan-tab" className="space-y-4">
      <ReorderHelp />
      <LiveRegion message={announcement} />
      {status === 'draft' ? (
        <Alert tone="info">
          <span className="flex w-full flex-wrap items-center justify-between gap-3">
            <span>This plan is a draft, and students can&apos;t see it yet. Use this plan makes it the course&apos;s plan: students see it, lessons, homework and quizzes can link to its topics, and you can track progress.</span>
            <Button variant="primary" onClick={actions.onUseDraft} disabled={Boolean(offlineReason)} disabledReason={offlineReason}>Use this plan</Button>
          </span>
        </Alert>
      ) : null}
      {status === 'archived' || plan.course.status === 'archived' ? <Alert tone="info">This plan is archived. You can read it but not change it.</Alert> : null}
      {offlineReason ? <Alert tone="info">{offlineReason}</Alert> : null}

      <PlanHeader
        plan={plan}
        canEdit={canEdit}
        offlineReason={offlineReason}
        levelOptions={levelOptions}
        kaviFeedback={kaviFeedback}
        onSaveLevel={actions.onSaveLevel}
        onAddModule={() => setAddingModule(true)}
        exportItems={exportItems}
      />

      <ReviewNotice count={plan.pending_proposals} onReview={actions.onReview} />

      {group || plan.students.length > 0 ? (
        <div className="flex flex-wrap items-center gap-2">
          <label htmlFor="plan-viewing" className="text-dashboard-small font-medium text-dashboard-foreground">Viewing</label>
          {plan.view.one_to_one ? (
            <span id="plan-viewing" className="inline-flex min-h-11 items-center text-dashboard-small text-dashboard-foreground">{plan.students[0] ? fullNameOf(plan.students[0]) : ''}</span>
          ) : (
            <select
              id="plan-viewing"
              value={viewing}
              onChange={(event) => actions.onViewing(event.target.value)}
              className="min-h-11 rounded-dashboard-control border border-dashboard-outline bg-transparent px-3 text-base outline-none focus:border-dashboard-primary sm:text-sm"
            >
              <option value={PLAN_VIEW_EVERYONE}>Everyone</option>
              {plan.students.map((student) => <option key={student.id} value={student.id}>{firstNameOf(student)}</option>)}
            </select>
          )}
        </div>
      ) : null}

      <NextStrip items={plan.next} differsLine={differs} canChange={canSetStatus && !everyone} offlineReason={offlineReason} onRemove={actions.onRemoveNext} onMove={actions.onMoveNext} />

      {noModules && !addingModule ? (
        <Card>
          <InlineAdd
            label="Module 1 name"
            showLabel
            maxLength={120}
            hint="Add a module, then its topics."
            addLabel="Add module"
            disabledReason={offlineReason}
            onAdd={async (title) => {
              const id = await actions.onAddModule(title)
              if (id) {
                setExpanded(new Set([id]))
                setAddTopicFor(id)
              }
            }}
            onDone={() => setAddingModule(false)}
          />
          {canEdit && onDraftWithKavi ? (
            <div className="mt-4 flex flex-wrap items-center justify-between gap-2 border-t border-dashboard-outline pt-4">
              <span className="text-dashboard-small text-dashboard-muted">Rather start from a draft? Kavi can write the modules, topics and objectives for you to edit.</span>
              <Button variant="outline" onClick={onDraftWithKavi} disabled={Boolean(offlineReason) || kaviInProgress} disabledReason={offlineReason ?? (kaviInProgress ? 'Kavi is already drafting this plan.' : undefined)} className="gap-2">
                <KaviMark />
                Draft with Kavi
              </Button>
            </div>
          ) : null}
        </Card>
      ) : (
        <ModuleList
          modules={plan.modules}
          expanded={open}
          onToggle={toggle}
          addTopicFor={addTopicFor}
          ctx={{ everyone, viewedStudentId: everyone ? null : viewing, students: plan.students, canEdit, canSetStatus, offlineReason }}
          actions={rowActions}
        />
      )}

      {addingModule && !noModules ? (
        <InlineAdd
          label={`Module ${plan.modules.length + 1} name`}
          maxLength={120}
          addLabel="Add module"
          disabledReason={offlineReason}
          onAdd={async (title) => {
            const id = await actions.onAddModule(title)
            if (id) {
              setExpanded(new Set([...open, id]))
              setAddTopicFor(id)
            }
          }}
          onDone={() => setAddingModule(false)}
        />
      ) : null}
      {canEdit && !noModules && !addingModule ? (
        <Button variant="outline" onClick={() => setAddingModule(true)} disabled={Boolean(offlineReason)}>+ Module</Button>
      ) : null}
      {canEdit && noModules && addingModule ? <p className="sr-only">Adding a module</p> : null}
    </div>
  )
}
