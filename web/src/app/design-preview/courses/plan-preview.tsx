'use client'

import { useState, type ReactNode } from 'react'
import { AlertDialog } from '@/components/ui/dialog'
import { BuildPlanCard, PlanSummaryCard } from '@/components/dashboard/courses/plan/plan-cards'
import { CopyPlanDialog } from '@/components/dashboard/courses/plan/copy-plan-dialog'
import {
  ALEX, CASEY, DANA, emptyPlan, groupPlan, noPlan, oneToOnePlan, PROPOSALS, SOURCE_PREVIEW, SOURCES, studentPlan,
} from '@/components/dashboard/courses/plan/plan-fixtures'
import { planAsText, planTitle, withMove, withNextMove } from '@/components/dashboard/courses/plan/plan-model'
import { PlanTabView, type PlanTabState } from '@/components/dashboard/courses/plan/plan-tab-view'
import { PLAN_OFFLINE_REASON } from '@/components/dashboard/courses/plan/use-course-plan'
import { ReviewChangesSheet, REVIEW_OFFLINE_REASON } from '@/components/dashboard/courses/plan/review-changes-sheet'
import { CoursePageView, type CoursePageActions, type CourseTab } from '@/components/dashboard/courses/course-page-view'
import type { CoursePlan } from '@/lib/course-plan-api'
import { PLAN_VIEW_EVERYONE } from '@/lib/course-plan-api'
import type { CourseDetail } from '@/lib/courses-api'
import { ShellPreview } from '../shell/shell-preview'

type Role = 'admin' | 'independent' | 'tutor'

const noop = () => undefined
const asyncNoop = async () => undefined
const pageActions: CoursePageActions = {
  onEdit: noop, onArchive: noop, onRestore: noop, onDelete: noop, onDeleteSample: noop, onAddTutors: noop, onAddStudents: noop,
  onRemoveStudent: noop, onRemoveTutor: noop, onRetry: noop,
}

const enrolled = (student: { id: string; first_name: string; last_name: string }) => ({ ...student, has_email: true, state: 'enrolled' as const })

function courseFor(plan: CoursePlan, over: Partial<CourseDetail> = {}): CourseDetail {
  return {
    id: 'c-1', name: plan.course.name, subject: plan.course.subject, level: plan.course.level, colour: 'teal', description: 'Weekly paired algebra sessions.',
    is_trial: false, is_sample: false, status: plan.course.status, archived_at: null, created_at: '2026-11-01T00:00:00Z',
    students: plan.students.map(enrolled), tutors: [{ id: 't-1', first_name: 'Priya', last_name: 'Shah' }],
    counts: { students: plan.students.length, tutors: 1 }, future_lessons: 0, has_taught_lessons: false,
    plan_status: plan.plan?.status ?? 'none',
    plan_outline: plan.plan ? { ...plan.plan.counts, covered: plan.progress.covered, students: plan.progress.students, average: plan.progress.average } : null,
    permissions: { can_edit: true, can_manage_students: true, can_manage_tutors: true, can_archive: true, can_restore: false, can_delete: true },
    ...over,
  }
}

/** The fixture each state starts from. */
function startPlan(state: string): CoursePlan {
  if (state.includes('one-to-one')) return oneToOnePlan()
  if (state.includes('student')) return studentPlan(CASEY)
  if (state.includes('empty')) return emptyPlan()
  if (state.includes('draft')) return groupPlan({ plan: { ...groupPlan().plan!, status: 'draft' } })
  if (state.includes('archived')) return groupPlan({ plan: { ...groupPlan().plan!, status: 'archived' }, course: { ...groupPlan().course, status: 'archived' }, can: { edit_plan: false, set_status: false } })
  if (state.includes('read-only')) return groupPlan({ can: { edit_plan: false, set_status: false } })
  if (state.startsWith('crs-06') || state.includes('none')) return noPlan()
  if (state.includes('review') || state.startsWith('crs-08')) return groupPlan({ pending_proposals: 3 })
  return groupPlan()
}

/**
 * Preview of CRS-04 (Course plan tab), CRS-06 (Build the course plan) and
 * CRS-08 (Review changes) with sample plans. Reorder works on the sample, so
 * the keyboard path can be tried without a server.
 *
 * State ids: crs-04, crs-04-student, crs-04-one-to-one, crs-04-empty, crs-04-read-only, crs-04-draft, crs-04-archived,
 * crs-04-loading, crs-04-error, crs-04-removal, crs-04-review (notice), crs-04-summary (Summary plan card),
 * crs-06 (Build card on Summary), crs-06-tab (Build card full width on the tab), crs-06-copy, crs-06-copy-empty,
 * crs-06-copy-loading, crs-06-copy-error, crs-08, crs-08-loading, crs-08-error, crs-08-empty. Add connection=offline for the offline variants.
 */
export function PlanPreview({ role, state, connection }: { role: Role; state: string; connection?: string }) {
  const offline = connection === 'offline'
  const offlineReason = offline ? PLAN_OFFLINE_REASON : undefined
  const [plan, setPlan] = useState<CoursePlan>(() => startPlan(state))
  const [announcement, setAnnouncement] = useState('')
  const [tab, setTab] = useState<CourseTab>(state === 'crs-04-summary' || state === 'crs-06' ? 'summary' : 'plan')
  const [copying, setCopying] = useState(state.startsWith('crs-06-copy'))
  const [reviewing, setReviewing] = useState(state.startsWith('crs-08'))
  const [removing, setRemoving] = useState(state === 'crs-04-removal')
  const [copied, setCopied] = useState(false)
  const tutor = role === 'tutor'

  const tabState: PlanTabState = state === 'crs-04-loading' ? { kind: 'loading' } : state === 'crs-04-error' ? { kind: 'error' } : { kind: 'ready', plan }
  const viewing = plan.view.student_id

  const view = (id: string) => setPlan(id === PLAN_VIEW_EVERYONE ? { ...groupPlan(), pending_proposals: plan.pending_proposals } : studentPlan([CASEY, ALEX, DANA].find((student) => student.id === id) ?? CASEY))
  const exportItems = [
    { label: 'Copy as text', onSelect: () => { void navigator.clipboard?.writeText(planAsText(planTitle(plan.course), plan.modules)); setCopied(true) } },
    { label: 'Download as PDF', onSelect: noop },
    { type: 'separator' as const },
    { label: 'Copy plan from another course', onSelect: () => setCopying(true) },
  ]

  const planTab: ReactNode = (
    <PlanTabView
      state={tabState}
      viewing={viewing}
      announcement={announcement}
      offlineReason={offlineReason}
      starting={false}
      exportItems={exportItems}
      actions={{
        onRetry: noop, onViewing: view, onSaveLevel: asyncNoop, onAddModule: async () => null, onAddTopic: asyncNoop, onAddObjective: asyncNoop,
        onEdit: asyncNoop, onSetStatus: asyncNoop, onStartBlank: noop, onUseDraft: noop,
        onCopy: () => setCopying(true),
        onReview: () => setReviewing(true),
        onMove: (kind, id, toIndex) => {
          setPlan((current) => withMove(current, kind, id, toIndex))
          const list = kind === 'module' ? plan.modules : plan.modules.find((module) => module.topics.some((topic) => topic.id === id))?.topics ?? []
          setAnnouncement(`Moved ${list.find((item) => item.id === id)?.title ?? kind} to position ${toIndex + 1} of ${list.length}`)
        },
        onMoveNext: (topicId, toIndex) => {
          setPlan((current) => withNextMove(current, topicId, toIndex))
          setAnnouncement(`Moved ${plan.next.find((item) => item.topic_id === topicId)?.title ?? 'topic'} to position ${toIndex + 1} of ${plan.next.length}`)
        },
        onRemoveNext: (item) => setPlan((current) => ({ ...current, next: current.next.filter((entry) => entry.topic_id !== item.topic_id) })),
        onRemove: () => setRemoving(true),
      }}
    />
  )

  const detail = courseFor(plan, tutor ? { permissions: { can_edit: true, can_manage_students: false, can_manage_tutors: false, can_archive: false, can_restore: false, can_delete: false } } : {})
  const build = state.startsWith('crs-06') ? <BuildPlanCard starting={false} onStartBlank={noop} onCopy={() => setCopying(true)} /> : null
  const summary = plan.plan ? <PlanSummaryCard course={detail} pendingChanges={plan.pending_proposals} onReview={() => setReviewing(true)} /> : null

  const sourceState = state === 'crs-06-copy-loading' ? 'loading' : state === 'crs-06-copy-error' ? 'error' : 'ready'

  return (
    <ShellPreview
      options={{ role, rail: false, long: false, read: true, pending: 0, signedOut: false, path: '/dashboard/courses/c-1', badge: '0', connection }}
      content={(
        <>
          <CoursePageView
            state={{ kind: 'ready', course: detail }}
            actions={pageActions}
            tab={tab}
            onTab={setTab}
            viewerIsAdmin={!tutor}
            independent={role === 'independent'}
            plan={{ build, summary, tab: planTab }}
          />
          {copied ? <p role="status" className="sr-only">Plan copied.</p> : null}
          <CopyPlanDialog
            open={copying}
            state={sourceState}
            sources={state === 'crs-06-copy-empty' ? [] : SOURCES}
            onRetry={noop}
            onClose={() => setCopying(false)}
            onCopy={async () => setCopying(false)}
            onStartBlank={() => setCopying(false)}
            loadPreview={async () => SOURCE_PREVIEW}
            offlineReason={offline ? "You're offline. You can copy a plan when you're back online." : undefined}
          />
          <ReviewChangesSheet
            open={reviewing}
            state={state === 'crs-08-loading' ? 'loading' : state === 'crs-08-error' ? 'error' : 'ready'}
            rows={state === 'crs-08-empty' ? [] : PROPOSALS}
            group
            onRetry={noop}
            onClose={() => setReviewing(false)}
            onAccept={async (ids) => ({ accepted: ids.length, skipped: [] })}
            offlineReason={offline ? REVIEW_OFFLINE_REASON : undefined}
          />
          <AlertDialog
            open={removing}
            title="Remove Two-step equations?"
            description="2 students have a status on this topic and 1 lesson uses it. Removing it clears them."
            confirmLabel="Remove"
            tone="danger"
            onConfirm={() => setRemoving(false)}
            onCancel={() => setRemoving(false)}
          />
        </>
      )}
    />
  )
}
