'use client'

import { useCallback, useState, type ReactNode } from 'react'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { AlertDialog } from '@/components/ui/dialog'
import type { MenuItem } from '@/components/ui/menu'
import { useActiveAccountId } from '@/lib/account-preference'
import { ApiRequestError } from '@/lib/api-request'
import {
  acceptProposals, addModule, addObjective, addTopic, copyPlanFrom, deleteCoursePlan, editPlanItem, fetchCoursePlan, fetchPlanSources, fetchProposals,
  movePlanItem, orderNext, PLAN_VIEW_EVERYONE, removeFromNext, removePlanItem, restorePlanItem, saveCourseLevel, setTopicStatus,
  startBlankPlan, activateDraftPlan, type CoursePlan, type ItemKind, type PlanModule, type PlanSource,
} from '@/lib/course-plan-api'
import { coursePlanQueryKeys } from '@/lib/course-plan-query-keys'
import { courseQueryKeys, type CourseDetail } from '@/lib/courses-api'
import { useOnline } from '@/lib/offline/use-online'
import { useKaviAvailability, useLatestKaviDraft } from '@/lib/kavi/hooks'
import { levelOptionsForScheme } from '@/lib/kavi/levels'
import { kaviQueryKeys } from '@/lib/kavi/query-keys'
import type { CoursePlanDraft } from '@/lib/kavi/types'
import { KaviDraftFooter } from '@/components/kavi/kavi-draft-footer'
import { toast } from '@/lib/toast'
import { BuildPlanCard, PlanSummaryCard } from './plan-cards'
import { CopyPlanDialog, COPY_OFFLINE_REASON } from './copy-plan-dialog'
import { CoursePlanDraftDialog } from './kavi-course-plan-dialog'
import { RegenerateModulesDialog } from './kavi-regenerate-modules-dialog'
import { planAsText, planTitle, withMove, withNextMove } from './plan-model'
import { PlanPrint } from './plan-export'
import { PlanTabView, type PlanTabState } from './plan-tab-view'
import { ReviewChangesSheet, REVIEW_OFFLINE_REASON } from './review-changes-sheet'

export const PLAN_OFFLINE_REASON = "You're offline. You can change the plan when you're back online."

type Removal = { kind: ItemKind; id: string; label: string; message: string }

/**
 * Everything the course page needs for the plan: the Build card and the plan
 * card for Summary, the Course plan tab, and the dialogs they open (copy,
 * Review changes, removal confirm, print). One owner so Summary and the tab
 * stay in step.
 */
export function useCoursePlan({ course, active, onOpenPlan }: { course: CourseDetail | undefined; active: boolean; onOpenPlan: () => void }) {
  const queryClient = useQueryClient()
  const accountId = useActiveAccountId()
  const online = useOnline()
  const keys = coursePlanQueryKeys(accountId)
  const courseId = course?.id ?? ''
  const hasPlan = Boolean(course && (course.plan_status ? course.plan_status !== 'none' : course.plan_outline) )

  const [viewing, setViewing] = useState<string | null>(null)
  const [announcement, setAnnouncement] = useState('')
  const [copying, setCopying] = useState(false)
  const [reviewing, setReviewing] = useState(false)
  const [starting, setStarting] = useState(false)
  const [removal, setRemoval] = useState<Removal | null>(null)
  const [removing, setRemoving] = useState(false)
  const [removalFailure, setRemovalFailure] = useState<string | null>(null)
  const [printing, setPrinting] = useState(false)
  const [confirmingDeletePlan, setConfirmingDeletePlan] = useState(false)
  const [deletingPlan, setDeletingPlan] = useState(false)
  const [deletePlanFailure, setDeletePlanFailure] = useState<string | null>(null)
  const [draftingWithKavi, setDraftingWithKavi] = useState(false)
  const [regeneratingModules, setRegeneratingModules] = useState(false)

  const kaviEnabled = Boolean(course && !course.is_sample)
  const kaviAvailability = useKaviAvailability(kaviEnabled)
  const latestPlanDraft = useLatestKaviDraft<CoursePlanDraft>({
    feature: 'course_plan',
    relatedType: 'course',
    relatedId: courseId,
    enabled: kaviEnabled && Boolean(kaviAvailability.data?.features.course_plan),
    pollIntervalMs: 2500,
  })

  const planKey = keys.plan(courseId, viewing)
  const plan = useQuery({
    queryKey: planKey,
    queryFn: () => fetchCoursePlan(courseId, viewing),
    enabled: Boolean(course) && hasPlan && active,
    retry: (count, error) => !(error instanceof ApiRequestError && error.status >= 400 && error.status < 500) && count < 2,
  })
  const proposals = useQuery({ queryKey: keys.proposals(courseId), queryFn: () => fetchProposals(courseId), enabled: Boolean(course) && hasPlan })
  const sources = useQuery({ queryKey: keys.sources(courseId), queryFn: () => fetchPlanSources(courseId), enabled: copying })

  const offlineReason = online ? undefined : PLAN_OFFLINE_REASON
  const pending = proposals.data?.pendingCount ?? 0

  const refresh = useCallback(() => {
    void queryClient.invalidateQueries({ queryKey: keys.course(courseId) })
    void queryClient.invalidateQueries({ queryKey: courseQueryKeys.all(accountId) })
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [queryClient, accountId, courseId])

  const show = useCallback((next: CoursePlan) => queryClient.setQueryData(planKey, next), [queryClient, planKey])
  const fail = (error: unknown, fallback: string) => toast.info(error instanceof Error && error.message ? error.message : fallback)
  const current = () => queryClient.getQueryData<CoursePlan>(planKey)

  async function startBlank() {
    if (!course || starting) return
    setStarting(true)
    try {
      const next = await startBlankPlan(course.id)
      queryClient.setQueryData(keys.plan(course.id, null), next)
      refresh()
      setCopying(false)
      onOpenPlan()
    } catch (error) {
      fail(error, "We couldn't start the plan. Try again.")
    } finally {
      setStarting(false)
    }
  }

  async function copyFrom(source: PlanSource) {
    if (!course) return
    const result = await copyPlanFrom(course.id, source.course_id)
    queryClient.setQueryData(keys.plan(course.id, null), result.plan)
    refresh()
    setCopying(false)
    toast.success(`Plan copied from ${source.name}.`)
    onOpenPlan()
  }

  async function after<T>(work: Promise<T>): Promise<T> {
    try {
      return await work
    } finally {
      void queryClient.invalidateQueries({ queryKey: keys.course(courseId) })
      void queryClient.invalidateQueries({ queryKey: courseQueryKeys.detail(accountId, courseId) })
    }
  }

  async function move(kind: 'module' | 'topic', id: string, toIndex: number, title: string, total: number) {
    const before = current()
    if (before) show(withMove(before, kind, id, toIndex))
    setAnnouncement(`Moved ${title} to position ${toIndex + 1} of ${total}`)
    try {
      await movePlanItem(courseId, kind, id, { position: toIndex + 1 })
    } catch (error) {
      if (before) show(before)
      fail(error, "We couldn't move that. Try again.")
    }
  }

  async function remove(kind: ItemKind, id: string, label: string, confirm: boolean) {
    const result = await removePlanItem(courseId, kind, id, confirm)
    void queryClient.invalidateQueries({ queryKey: keys.course(courseId) })
    refresh()
    if (result.undo) {
      const undo = result.undo
      toast.undo({
        text: `${label} removed.`,
        onUndo: () => {
          void restorePlanItem(courseId, undo).then(() => { refresh(); void queryClient.invalidateQueries({ queryKey: keys.course(courseId) }) }).catch((error) => fail(error, "We couldn't put it back. Try again."))
        },
      })
    } else toast.success(`${label} removed.`)
  }

  async function askToRemove(kind: ItemKind, id: string, label: string) {
    try {
      await remove(kind, id, label, false)
    } catch (error) {
      if (error instanceof ApiRequestError && error.code === 'PLAN_ITEM_IN_USE') {
        setRemovalFailure(null)
        setRemoval({ kind, id, label, message: error.message })
      } else fail(error, "We couldn't remove that. Try again.")
    }
  }

  async function confirmRemoval() {
    if (!removal) return
    setRemoving(true)
    setRemovalFailure(null)
    try {
      await remove(removal.kind, removal.id, removal.label, true)
      setRemoval(null)
    } catch (error) {
      setRemovalFailure(error instanceof Error ? error.message : "We couldn't remove that. Try again.")
    } finally {
      setRemoving(false)
    }
  }

  async function confirmDeletePlan() {
    if (!course || deletingPlan) return
    setDeletingPlan(true)
    setDeletePlanFailure(null)
    try {
      await deleteCoursePlan(course.id)
      queryClient.removeQueries({ queryKey: keys.course(course.id) })
      refresh()
      setConfirmingDeletePlan(false)
      toast.success('Course plan deleted.')
    } catch (error) {
      setDeletePlanFailure(error instanceof Error ? error.message : "We couldn't delete this course plan. Try again.")
    } finally {
      setDeletingPlan(false)
    }
  }

  const data = plan.data
  const canUseKaviPlan = Boolean(course && !course.is_sample && kaviAvailability.data?.features.course_plan)
  const canRegenerateModules = Boolean(
    course &&
      !course.is_sample &&
      kaviAvailability.data?.features.regenerate_untouched_modules &&
      data &&
      data.modules.length > 0 &&
      data.can.edit_plan &&
      data.plan?.status === 'active',
  )
  const canDeletePlan = Boolean(
    course &&
      !course.is_sample &&
      data?.plan &&
      data.can.edit_plan &&
      course.status === 'active',
  )
  const levelOptions = levelOptionsForScheme(kaviAvailability.data?.settings.level_scheme)

  const exportItems = (currentData: CoursePlan | undefined): MenuItem[] => {
    const modules: PlanModule[] = currentData?.modules ?? []
    const title = currentData ? planTitle(currentData.course) : ''
    return [
      { label: 'Copy as text', onSelect: () => { void navigator.clipboard?.writeText(planAsText(title, modules)).then(() => toast.success('Plan copied.')).catch(() => toast.info("We couldn't copy the plan. Try again.")) } },
      { label: 'Download as PDF', onSelect: () => setPrinting(true) },
      ...(canRegenerateModules
        ? [{ label: 'Regenerate untouched modules', disabled: !online, reason: online ? undefined : PLAN_OFFLINE_REASON, onSelect: () => setRegeneratingModules(true) }]
        : []),
      { type: 'separator' },
      { label: 'Copy plan from another course', disabled: !online, reason: online ? undefined : COPY_OFFLINE_REASON, onSelect: () => setCopying(true) },
      ...(canDeletePlan
        ? [
            { type: 'separator' as const },
            {
              label: 'Delete course plan',
              tone: 'danger' as const,
              disabled: !online,
              reason: online ? undefined : PLAN_OFFLINE_REASON,
              onSelect: () => {
                setDeletePlanFailure(null)
                setConfirmingDeletePlan(true)
              },
            },
          ]
        : []),
    ] as MenuItem[]
  }

  const planState: PlanTabState = !hasPlan
    ? { kind: 'ready', plan: emptyPlan(course) }
    : plan.isPending ? { kind: 'loading' } : plan.isError ? { kind: 'error' } : { kind: 'ready', plan: plan.data }
  const viewValue = viewing ?? data?.view.student_id ?? PLAN_VIEW_EVERYONE

  const hasUneditedKaviModules = Boolean(data?.modules.some((m) => Boolean(m.why_this_order) && !m.is_edited))
  const headerFeedbackId = hasUneditedKaviModules ? (latestPlanDraft.data?.draft?.id ?? null) : null
  const kaviHeaderFeedback = headerFeedbackId ? (
    <KaviDraftFooter draftId={headerFeedbackId} feature="course_plan" compact />
  ) : undefined

  const tab: ReactNode = course ? (
    <PlanTabView
      state={planState}
      viewing={viewValue}
      announcement={announcement}
      offlineReason={offlineReason}
      starting={starting}
      exportItems={exportItems(data)}
      onDraftWithKavi={canUseKaviPlan && online ? () => setDraftingWithKavi(true) : undefined}
      kaviInProgress={Boolean(latestPlanDraft.data?.in_progress)}
      levelOptions={levelOptions}
      kaviFeedback={kaviHeaderFeedback}
      actions={{
        onRetry: () => void plan.refetch(),
        onViewing: setViewing,
        onSaveLevel: async (level) => { await after(saveCourseLevel(courseId, level)); await plan.refetch() },
        onAddModule: async (title) => { const created = await after(addModule(courseId, { title })); await plan.refetch(); return created.id },
        onAddTopic: async (moduleId, title) => { await after(addTopic(courseId, moduleId, { title })); await plan.refetch() },
        onAddObjective: async (topicId, text) => { await after(addObjective(courseId, topicId, { text })); await plan.refetch() },
        onEdit: async (kind, id, values) => {
          await after(
            editPlanItem(
              courseId,
              kind,
              id,
              kind === 'objective'
                ? { text: values.text }
                : kind === 'module'
                  ? {
                      title: values.title,
                      description: values.description?.trim() ? values.description : null,
                      ...('why_this_order' in values
                        ? { why_this_order: values.why_this_order?.trim() ? values.why_this_order : null }
                        : {}),
                    }
                  : { title: values.title },
            ),
          )
          await plan.refetch()
        },
        onMove: (kind, id, toIndex) => {
          const list = kind === 'module' ? data?.modules : data?.modules.find((module) => module.topics.some((topic) => topic.id === id))?.topics
          const item = list?.find((entry) => entry.id === id)
          void move(kind, id, toIndex, item?.title ?? kind, list?.length ?? 1)
        },
        onRemove: (kind, id, label) => void askToRemove(kind, id, label),
        onSetStatus: async (topicId, input) => {
          await after(setTopicStatus(courseId, topicId, { student_id: input.studentId, status: input.status, why: input.why }))
          await plan.refetch()
        },
        onMoveNext: (topicId, toIndex) => {
          const before = current()
          if (!before) return
          const title = before.next.find((item) => item.topic_id === topicId)?.title ?? 'topic'
          const moved = withNextMove(before, topicId, toIndex)
          show(moved)
          setAnnouncement(`Moved ${title} to position ${toIndex + 1} of ${moved.next.length}`)
          void orderNext(courseId, viewValue, moved.next.map((item) => item.topic_id)).catch((error) => { show(before); fail(error, "We couldn't reorder Next. Try again.") })
        },
        onRemoveNext: (item) => {
          void after(removeFromNext(courseId, item.topic_id, viewValue)).then(() => plan.refetch()).catch((error) => fail(error, "We couldn't take this topic off Next. Try again."))
        },
        onStartBlank: () => void startBlank(),
        onCopy: () => setCopying(true),
        onReview: () => setReviewing(true),
        onUseDraft: () => { void after(activateDraftPlan(courseId)).then(() => { refresh(); return plan.refetch() }).catch((error) => fail(error, "We couldn't use this plan. Try again.")) },
      }}
    />
  ) : null

  const build: ReactNode = course && (!hasPlan || course.plan_status === 'draft') && !course.is_trial && course.status === 'active' && course.permissions.can_edit
    ? (
      <BuildPlanCard
        starting={starting}
        onStartBlank={() => void startBlank()}
        onCopy={() => setCopying(true)}
        onDraftWithKavi={canUseKaviPlan && online && course.plan_status !== 'draft' ? () => setDraftingWithKavi(true) : undefined}
        kaviInProgress={Boolean(latestPlanDraft.data?.in_progress)}
        draft={course.plan_status === 'draft'}
      />
    )
    : null
  const summary: ReactNode = course && hasPlan && course.plan_status !== 'draft'
    ? <PlanSummaryCard course={course} pendingChanges={pending} onReview={() => setReviewing(true)} />
    : null

  const sourceState = sources.isError && !sources.data ? 'error' : sources.data ? 'ready' : 'loading'
  const dialogs: ReactNode = course ? (
    <>
      <CopyPlanDialog
        open={copying}
        state={sourceState}
        sources={sources.data ?? []}
        onRetry={() => void sources.refetch()}
        onClose={() => setCopying(false)}
        onCopy={copyFrom}
        onStartBlank={() => void startBlank()}
        loadPreview={async (id) => (await fetchCoursePlan(id)).modules}
        offlineReason={online ? undefined : COPY_OFFLINE_REASON}
      />
      <ReviewChangesSheet
        open={reviewing}
        state={proposals.isError && !proposals.data ? 'error' : proposals.data ? 'ready' : 'loading'}
        rows={proposals.data?.rows ?? []}
        group={(course.students.length ?? 0) > 1}
        onRetry={() => void proposals.refetch()}
        onClose={() => setReviewing(false)}
        onAccept={async (ids) => {
          const result = await acceptProposals(courseId, ids)
          toast.success('Course plan updated.')
          void queryClient.invalidateQueries({ queryKey: keys.course(courseId) })
          refresh()
          setReviewing(false)
          return result
        }}
        offlineReason={online ? undefined : REVIEW_OFFLINE_REASON}
      />
      <AlertDialog
        open={Boolean(removal)}
        title={removal ? `Remove ${removal.label}?` : ''}
        description={removal ? <>{removal.message}{removalFailure ? <span role="alert" className="mt-3 block font-medium text-dashboard-danger">{removalFailure}</span> : null}</> : ''}
        confirmLabel="Remove"
        tone="danger"
        pending={removing}
        onConfirm={() => void confirmRemoval()}
        onCancel={() => { setRemoval(null); setRemovalFailure(null) }}
      />
      <AlertDialog
        open={confirmingDeletePlan}
        title="Delete course plan?"
        description={
          <>
            This deletes the course plan, its modules and topics, and any student progress on them. Past lessons and summaries stay, and you can build a new plan afterwards.
            {deletePlanFailure ? <span role="alert" className="mt-3 block font-medium text-dashboard-danger">{deletePlanFailure}</span> : null}
          </>
        }
        confirmLabel="Delete course plan"
        tone="danger"
        pending={deletingPlan}
        onConfirm={() => void confirmDeletePlan()}
        onCancel={() => { setConfirmingDeletePlan(false); setDeletePlanFailure(null) }}
      />
      {printing && data ? <PlanPrint title={planTitle(data.course)} courseName={data.course.name} modules={data.modules} onDone={() => setPrinting(false)} /> : null}
      <CoursePlanDraftDialog
        open={draftingWithKavi}
        course={{
          id: course.id,
          name: course.name,
          subject: course.subject,
          level: course.level,
          description: course.description,
        }}
        levelOptions={levelOptions}
        recoveredDraft={latestPlanDraft.data?.draft?.draft ?? null}
        recoveredDraftId={latestPlanDraft.data?.draft?.id ?? null}
        inProgressRequestId={latestPlanDraft.data?.in_progress ? latestPlanDraft.data.active_request_id : null}
        replaceEmptyPlan={Boolean(data?.plan && data.plan.status !== 'none' && data.modules.length === 0)}
        onClose={() => setDraftingWithKavi(false)}
        onSaved={(savedPlan) => {
          queryClient.setQueryData(keys.plan(course.id, null), savedPlan)
          refresh()
          void queryClient.invalidateQueries({ queryKey: kaviQueryKeys.latestDraft(accountId, 'course_plan', 'course', course.id) })
          setDraftingWithKavi(false)
          toast.success('Course plan saved as draft.')
          onOpenPlan()
        }}
        onStartBlank={() => {
          setDraftingWithKavi(false)
          void startBlank()
        }}
      />
      <RegenerateModulesDialog
        open={regeneratingModules}
        courseId={course.id}
        onClose={() => setRegeneratingModules(false)}
        onApplied={(applied) => {
          queryClient.setQueryData(planKey, applied.plan)
          refresh()
          toast.success(
            applied.replaced_count > 0
              ? `Updated ${applied.replaced_count} ${applied.replaced_count === 1 ? 'module' : 'modules'}.`
              : 'Kept all existing modules.',
          )
        }}
      />
    </>
  ) : null

  return { build, summary, tab, dialogs }
}

function emptyPlan(course: CourseDetail | undefined): CoursePlan {
  return {
    course: { id: course?.id ?? '', name: course?.name ?? '', subject: course?.subject ?? null, level: course?.level ?? null, colour: course?.colour ?? null, status: course?.status ?? 'active', is_sample: Boolean(course?.is_sample) },
    students: [], view: { student_id: PLAN_VIEW_EVERYONE, one_to_one: false }, plan: null, can: { edit_plan: Boolean(course?.permissions.can_edit), set_status: Boolean(course?.permissions.can_edit) },
    modules: [], next: [], next_differs: false, progress: { covered: 0, total: 0, percent: 0, students: 0, average: false }, per_student: [], pending_proposals: 0,
  }
}
