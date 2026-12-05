'use client'

import { useEffect, useState } from 'react'
import { Ellipsis, Plus, ThumbsDown, ThumbsUp, Trash2 } from 'lucide-react'
import { KaviStreamBanner } from '@/components/kavi/kavi-stream-banner'
import { KaviMark } from '@/components/onboarding/kavi-line'
import { Alert } from '@/components/ui/alert'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { fieldControlClassName } from '@/components/ui/field'
import { LiveRegion } from '@/components/ui/live-region'
import { Menu } from '@/components/ui/menu'
import { useActiveAccountId } from '@/lib/account-preference'
import { submitKaviFeedback, updateKaviDraftStatus } from '@/lib/kavi/api'
import { useKaviAvailability, useKaviStream, useLatestKaviDraft } from '@/lib/kavi/hooks'
import type { LessonPlanDraft } from '@/lib/kavi/types'
import { toast } from '@/lib/toast'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { clearLessonPlan, getLessonPlan, saveLessonPlan, type SavedLessonPlan } from '@/lib/lessons-api'
import { Skeleton, SkeletonGroup } from '@/components/ui/skeleton'

type StoredLessonPlan = {
  plan: LessonPlanDraft
  source: 'kavi_kept' | 'manual'
  draftId: string | null
  edited: boolean
}

const EMPTY_PLAN: LessonPlanDraft = {
  objectives: [''],
  timed_structure: [{ title: '', minutes: 15, details: '' }],
  activities: [''],
  check_for_understanding: [''],
}

/** What Kavi reads and writes for a lesson plan, shown while it drafts (05). */
const DRAFTING_STEPS = [
  'Reading the topic and the course plan…',
  'Looking at the last lesson summary…',
  'Setting objectives and timing…',
  'Writing activities and checks for understanding…',
]

/** The plan's sections, greyed, while Kavi writes them: shows what's coming. */
function PlanDraftingSkeleton() {
  const section = (label: string, lines: string[]) => (
    <div className="space-y-2">
      <p className="text-dashboard-small font-medium text-dashboard-muted">{label}</p>
      {lines.map((width, index) => <Skeleton key={index} className={`h-3.5 ${width}`} />)}
    </div>
  )
  return (
    <div aria-hidden="true" className="animate-dashboard-expand-in grid gap-5 rounded-dashboard-panel border border-dashboard-outline p-4 sm:grid-cols-2">
      {section('Objectives', ['w-11/12', 'w-3/4'])}
      {section('Timing', ['w-2/3', 'w-5/6', 'w-1/2'])}
      {section('Activities', ['w-full', 'w-4/5'])}
      {section('Checks for understanding', ['w-5/6', 'w-2/3'])}
    </div>
  )
}

/** Nothing typed yet: every line blank. */
function isBlankPlan(plan: LessonPlanDraft) {
  const blank = (lines: string[]) => lines.every((line) => !line.trim())
  return blank(plan.objectives) && blank(plan.activities) && blank(plan.check_for_understanding)
    && plan.timed_structure.every((slot) => !slot.title.trim() && !slot.details.trim())
}

function storageKey(accountId: string | null | undefined, lessonId: string) {
  return `kanvise:lesson-plan:${accountId ?? 'default'}:${lessonId}`
}

/** Plans used to live only in this browser. Read once to move them to the server, then removed. */
function readStoredPlan(key: string): StoredLessonPlan | null {
  try {
    if (typeof window === 'undefined') return null
    const raw = window.localStorage.getItem(key)
    if (!raw) return null
    return JSON.parse(raw) as StoredLessonPlan
  } catch {
    return null
  }
}

function writeStoredPlan(key: string, value: StoredLessonPlan | null) {
  try {
    if (typeof window === 'undefined') return
    if (value === null) window.localStorage.removeItem(key)
    else window.localStorage.setItem(key, JSON.stringify(value))
  } catch {
    // ignore storage quota / privacy mode errors
  }
}

function fromServer(saved: SavedLessonPlan | null): StoredLessonPlan | null {
  if (!saved) return null
  return { plan: saved.plan, source: saved.source === 'kavi' ? 'kavi_kept' : 'manual', draftId: saved.kavi_draft_id, edited: saved.edited }
}

function linesToText(lines: readonly string[]) {
  return lines.join('\n')
}

function textToLines(value: string) {
  return value.split('\n')
}

/** Calm indigo steps so each part of the lesson reads as one block of time. */
const SEGMENT_TONES = ['bg-dashboard-primary', 'bg-dashboard-primary/70', 'bg-dashboard-primary/45', 'bg-dashboard-primary/25'] as const

function structureLabel(start: number, minutes: number) {
  return `${start}–${start + minutes} min`
}

/** The plan as a document, as in Bobbin's lesson plan tab (05 LP-01). */
function LessonPlanReadView({ plan }: { plan: LessonPlanDraft }) {
  const objectives = plan.objectives.filter((line) => line.trim())
  const structure = plan.timed_structure.filter((slot) => slot.title.trim() || slot.details.trim())
  const activities = plan.activities.filter((line) => line.trim())
  const checks = plan.check_for_understanding.filter((line) => line.trim())
  const total = structure.reduce((sum, slot) => sum + slot.minutes, 0)
  let elapsed = 0
  const heading = 'text-dashboard-body font-medium text-dashboard-foreground'
  const list = 'mt-2 list-disc space-y-1.5 pl-5 text-dashboard-small text-dashboard-foreground marker:text-dashboard-muted'
  if (!objectives.length && !structure.length && !activities.length && !checks.length) {
    return <p className="text-dashboard-muted">This plan is empty. Choose Edit to write it.</p>
  }
  return (
    <div className="space-y-5">
      {objectives.length ? (
        <section>
          <h4 className={heading}>Learning objectives</h4>
          <ul className={list}>{objectives.map((line, index) => <li key={index}>{line.trim()}</li>)}</ul>
        </section>
      ) : null}
      {structure.length ? (
        <section>
          <h4 className={heading}>Lesson structure ({total} minutes)</h4>
          {total > 0 ? (
            <div aria-hidden="true" className="mt-2 flex h-2 gap-0.5 overflow-hidden rounded-full">
              {structure.map((slot, index) => (
                <span key={index} style={{ flexGrow: slot.minutes }} className={`basis-0 ${SEGMENT_TONES[index % SEGMENT_TONES.length]}`} />
              ))}
            </div>
          ) : null}
          <ol className="mt-2 divide-y divide-dashboard-outline rounded-dashboard-control border border-dashboard-outline">
            {structure.map((slot, index) => {
              const start = elapsed
              elapsed += slot.minutes
              return (
                <li key={index} className="grid gap-x-4 gap-y-0.5 px-3 py-2.5 sm:grid-cols-[6.5rem_minmax(0,1fr)]">
                  <span className="flex items-center gap-2 self-start text-dashboard-small leading-6 tabular-nums text-dashboard-muted"><span aria-hidden="true" className={`size-2 shrink-0 rounded-full ${SEGMENT_TONES[index % SEGMENT_TONES.length]}`} />{structureLabel(start, slot.minutes)}</span>
                  <span className="min-w-0 text-dashboard-small">
                    <span className="block font-medium leading-6 text-dashboard-foreground">{slot.title.trim() || `Part ${index + 1}`}</span>
                    {slot.details.trim() ? <span className="mt-0.5 block text-dashboard-muted">{slot.details.trim()}</span> : null}
                  </span>
                </li>
              )
            })}
          </ol>
        </section>
      ) : null}
      {activities.length ? (
        <section>
          <h4 className={heading}>Activities</h4>
          <ul className={list}>{activities.map((line, index) => <li key={index}>{line.trim()}</li>)}</ul>
        </section>
      ) : null}
      {checks.length ? (
        <section>
          <h4 className={heading}>Check for understanding</h4>
          <ul className={list}>{checks.map((line, index) => <li key={index}>{line.trim()}</li>)}</ul>
        </section>
      ) : null}
    </div>
  )
}

/** 👍 / 👎 on a Kavi draft (Kavi drafts only, 05 LP-01). */
function KaviThumbs({ draftId }: { draftId: string }) {
  const [rated, setRated] = useState<'up' | 'down' | null>(null)
  const [sending, setSending] = useState(false)
  if (rated) return <span role="status" className="px-2 text-dashboard-small text-dashboard-muted">Thanks</span>
  const send = async (rating: 'up' | 'down') => {
    setSending(true)
    try {
      await submitKaviFeedback({ draft_id: draftId, feature: 'lesson_plan', rating })
      setRated(rating)
    } catch {
      toast.info("We couldn't send that feedback. Try again.")
    } finally {
      setSending(false)
    }
  }
  const button = 'inline-flex min-h-11 min-w-11 items-center justify-center rounded-dashboard-control text-dashboard-muted hover:bg-dashboard-surface-hover hover:text-dashboard-foreground disabled:opacity-50 focus-visible:outline-2 focus-visible:outline-dashboard-focus'
  return (
    <>
      <button type="button" aria-label="Good plan" disabled={sending} onClick={() => void send('up')} className={button}><ThumbsUp aria-hidden="true" className="size-4" /></button>
      <button type="button" aria-label="Not a good plan" disabled={sending} onClick={() => void send('down')} className={button}><ThumbsDown aria-hidden="true" className="size-4" /></button>
    </>
  )
}
export function KaviLessonPlanPanel({
  lessonId,
  canEdit,
  hasLinkedTopic,
}: {
  lessonId: string
  canEdit: boolean
  hasLinkedTopic: boolean
}) {
  const accountId = useActiveAccountId()
  const key = storageKey(accountId, lessonId)
  const kaviAvailability = useKaviAvailability(canEdit)
  const canUseKavi = Boolean(canEdit && kaviAvailability.data?.features.lesson_plan)

  const latestDraft = useLatestKaviDraft<LessonPlanDraft>({
    feature: 'lesson_plan',
    relatedType: 'lesson',
    relatedId: lessonId,
    enabled: canUseKavi,
  })
  const stream = useKaviStream<LessonPlanDraft>('lesson_plan')

  const [extraContext, setExtraContext] = useState('')
  const queryClient = useQueryClient()
  const planQueryKey = ['lesson-plan', accountId ?? null, lessonId] as const
  const planQuery = useQuery({ queryKey: planQueryKey, queryFn: () => getLessonPlan(lessonId), staleTime: 30_000 })
  const [stored, setStored] = useState<StoredLessonPlan | null>(null)
  const [saving, setSaving] = useState(false)
  const [editing, setEditing] = useState(false)
  const [workingDraft, setWorkingDraft] = useState<{
    plan: LessonPlanDraft
    draftId: string | null
    edited: boolean
  } | null>(null)
  const [regenFailed, setRegenFailed] = useState(false)

  // The server's plan is the truth. A plan left in this browser from before is moved up once.
  useEffect(() => {
    if (planQuery.status !== 'success' || editing) return
    const fromApi = fromServer(planQuery.data ?? null)
    if (fromApi) { setStored(fromApi); writeStoredPlan(key, null); return }
    const legacy = readStoredPlan(key)
    if (!legacy) { setStored(null); return }
    setStored(legacy)
    void saveLessonPlan(lessonId, { plan: legacy.plan, source: legacy.source === 'kavi_kept' ? 'kavi' : 'manual', kavi_draft_id: legacy.draftId, edited: legacy.edited })
      .then(() => writeStoredPlan(key, null))
      .catch(() => undefined)
  }, [planQuery.status, planQuery.data, key, lessonId, editing])

  const persist = async (next: StoredLessonPlan | null, success?: string) => {
    const before = stored
    setStored(next)
    setSaving(true)
    try {
      if (next) await saveLessonPlan(lessonId, { plan: next.plan, source: next.source === 'kavi_kept' ? 'kavi' : 'manual', kavi_draft_id: next.draftId, edited: next.edited })
      else await clearLessonPlan(lessonId)
      void queryClient.invalidateQueries({ queryKey: planQueryKey })
      if (success) toast.success(success)
      return true
    } catch {
      setStored(before)
      toast.info(next ? "We couldn't save the lesson plan. Try again." : "We couldn't clear the lesson plan. Try again.")
      return false
    } finally {
      setSaving(false)
    }
  }

  // Hydrate recovered unconfirmed Kavi draft if tutor didn't already keep a local plan
  useEffect(() => {
    const recovered = latestDraft.data?.draft
    if (!stored && !workingDraft && recovered && stream.phase === 'idle') {
      setWorkingDraft({
        plan: recovered.draft,
        draftId: recovered.id,
        edited: false,
      })
    }
  }, [latestDraft.data?.draft, stored, workingDraft, stream.phase])

  const activePlan = workingDraft?.plan ?? stored?.plan ?? null
  const isUnconfirmedKavi = Boolean(workingDraft)
  const activeDraftId = workingDraft?.draftId ?? stored?.draftId ?? null
  const isKaviOriginated = isUnconfirmedKavi || stored?.source === 'kavi_kept'
  const isStreaming = stream.phase === 'preparing' || stream.phase === 'retrying'

  const startDraft = (isRegenerate = false) => {
    setRegenFailed(false)
    void stream.start(
      {
        lesson_id: lessonId,
        ...(extraContext.trim() ? { extra_context: extraContext.trim() } : {}),
      },
      {
        onDone: (completedDraft, completedDraftId) => {
          setWorkingDraft({
            plan: completedDraft,
            draftId: completedDraftId,
            edited: false,
          })
          setRegenFailed(false)
        },
      },
    )
    if (isRegenerate && activePlan) {
      // handled via stream.phase === 'error' effect below
    }
  }

  useEffect(() => {
    if (stream.phase === 'error' && activePlan) {
      setRegenFailed(true)
    }
  }, [stream.phase, activePlan])

  const updatePlan = (updater: (prev: LessonPlanDraft) => LessonPlanDraft) => {
    if (workingDraft) {
      setWorkingDraft({
        ...workingDraft,
        plan: updater(workingDraft.plan),
        edited: true,
      })
      return
    }
    if (stored) {
      const next: StoredLessonPlan = {
        ...stored,
        plan: updater(stored.plan),
        edited: true,
      }
      setStored(next)
    }
  }

  /** Leaves the editor. A kept or written plan is saved now; a Kavi draft waits for Keep this plan. */
  const finishEditing = async () => {
    if (workingDraft || !stored) { setEditing(false); return }
    if (await persist(stored, 'Lesson plan saved.')) setEditing(false)
  }

  const keepPlan = () => {
    if (!workingDraft) return
    const next: StoredLessonPlan = {
      plan: workingDraft.plan,
      source: 'kavi_kept',
      draftId: workingDraft.draftId,
      edited: workingDraft.edited,
    }
    if (workingDraft.draftId) {
      void updateKaviDraftStatus(
        workingDraft.draftId,
        workingDraft.edited ? 'partly_used' : 'used',
      ).catch(() => undefined)
    }
    void persist(next, 'Lesson plan kept.').then((ok) => {
      if (!ok) return
      setWorkingDraft(null)
      setEditing(false)
    })
  }

  const startManual = () => {
    setRegenFailed(false)
    stream.reset()
    const next: StoredLessonPlan = {
      plan: EMPTY_PLAN,
      source: 'manual',
      draftId: null,
      edited: true,
    }
    setWorkingDraft(null)
    setStored(next)
    setEditing(true)
  }

  /** Changed their mind after Write my own, before typing anything: back to Kavi. */
  const draftInsteadOfBlank = () => {
    setStored(null)
    setEditing(false)
    startDraft(false)
  }

  const clearPlan = () => {
    if (activeDraftId) {
      void updateKaviDraftStatus(activeDraftId, 'discarded').catch(() => undefined)
    }
    const hadSaved = Boolean(stored) && !workingDraft
    setWorkingDraft(null)
    if (hadSaved) void persist(null)
    else setStored(null)
    setRegenFailed(false)
    setEditing(false)
    stream.reset()
  }

  if (planQuery.isLoading) {
    return <SkeletonGroup label="Loading the lesson plan" className="space-y-3"><Skeleton className="h-5 w-32" /><Skeleton className="h-4 w-full" /><Skeleton className="h-4 w-2/3" /></SkeletonGroup>
  }
  if (!canEdit && !activePlan) return null

  return (
    <section aria-labelledby="kavi-lesson-plan-heading" className="space-y-4">
      <LiveRegion message={workingDraft ? 'Lesson plan draft is ready.' : ''} />

      {!activePlan ? (
        <div className="space-y-3">
          {canUseKavi ? (
            <>
              <div className="flex items-start gap-2.5">
                <KaviMark />
                <div>
                  <h3
                    id="kavi-lesson-plan-heading"
                    className="text-dashboard-body font-medium text-dashboard-foreground"
                  >
                    Plan this lesson with Kavi.
                  </h3>
                  <p className="mt-0.5 text-dashboard-small text-dashboard-muted">
                    Kavi drafts a lesson plan from the topic, the course plan and the last lesson summary. You can edit everything.
                  </p>
                </div>
              </div>
              {!hasLinkedTopic ? (
                <div className="space-y-1">
                  <label
                    htmlFor={`lesson-plan-context-${lessonId}`}
                    className="block text-dashboard-small font-medium text-dashboard-foreground"
                  >
                    Extra context for this lesson (optional)
                  </label>
                  <input
                    id={`lesson-plan-context-${lessonId}`}
                    className={fieldControlClassName}
                    value={extraContext}
                    maxLength={400}
                    placeholder="e.g. Practise word problems with two variables"
                    onChange={(event) => setExtraContext(event.target.value)}
                  />
                </div>
              ) : null}
              <KaviStreamBanner
                phase={stream.phase}
                preparingLabel="Kavi is drafting your lesson plan…"
                steps={DRAFTING_STEPS}
                errorMessage={stream.errorMessage}
                retryable={stream.retryable}
                onStop={() => void stream.stop()}
                onRetry={() => startDraft(false)}
              />
              {isStreaming ? <PlanDraftingSkeleton /> : null}
              <div className="flex flex-wrap items-center gap-3">
                {!isStreaming ? (
                  <Button
                    type="button"
                    variant="primary"
                    onClick={() => startDraft(false)}
                    className="gap-2"
                  >
                    <KaviMark />
                    Draft lesson plan
                  </Button>
                ) : null}
                <Button type="button" variant="quiet" onClick={startManual}>
                  Write my own
                </Button>
              </div>
            </>
          ) : (
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <h3
                  id="kavi-lesson-plan-heading"
                  className="text-dashboard-body font-medium text-dashboard-foreground"
                >
                  Lesson plan outline
                </h3>
                <p className="text-dashboard-small text-dashboard-muted">
                  Structure your objectives, timing, activities and checks for understanding.
                </p>
              </div>
              <Button type="button" variant="outline" onClick={startManual}>
                Write my own
              </Button>
            </div>
          )}
        </div>
      ) : (
        <div className="space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex flex-wrap items-center gap-2">
              <h3 id="kavi-lesson-plan-heading" className="text-dashboard-section-title font-medium text-dashboard-foreground">
                Lesson plan
              </h3>
              {isUnconfirmedKavi ? <Badge tone="info">Kavi&apos;s draft</Badge> : null}
            </div>
            {!editing ? (
              <div className="flex items-center">
                {isKaviOriginated && activeDraftId ? <KaviThumbs draftId={activeDraftId} /> : null}
                {canEdit ? (
                  <Menu
                    label="Lesson plan actions"
                    trigger={<Ellipsis aria-hidden="true" className="size-5" />}
                    items={[
                      { label: 'Edit', onSelect: () => setEditing(true) },
                      ...(canUseKavi ? [{ label: 'Regenerate with Kavi', onSelect: () => startDraft(true), disabled: isStreaming }] : []),
                      { label: 'Clear plan', tone: 'danger' as const, onSelect: clearPlan },
                    ]}
                  />
                ) : null}
              </div>
            ) : null}
          </div>

          {regenFailed ? (
            <Alert role="alert">Couldn&apos;t regenerate. Your plan is unchanged.</Alert>
          ) : isStreaming ? (
            <KaviStreamBanner
              phase={stream.phase}
              preparingLabel="Kavi is drafting a new lesson plan…"
              steps={DRAFTING_STEPS}
              onStop={() => void stream.stop()}
            />
          ) : null}

          {editing && canEdit ? (
            <div className="space-y-4">
          {canUseKavi && !workingDraft && stored?.source === 'manual' && isBlankPlan(activePlan) && !isStreaming ? (
            <div className="flex flex-wrap items-center justify-between gap-2 rounded-dashboard-control border border-dashboard-outline bg-dashboard-surface-subtle px-3 py-2">
              <span className="text-dashboard-small text-dashboard-muted">Rather start from a draft? Kavi can write one for you to edit.</span>
              <Button type="button" variant="outline" onClick={draftInsteadOfBlank} className="gap-2">
                <KaviMark />
                Draft with Kavi
              </Button>
            </div>
          ) : null}
          <div className="space-y-1.5">
            <label htmlFor={`lp-objectives-${lessonId}`} className="block text-sm font-medium text-dashboard-foreground">
              Objectives
            </label>
            <textarea
              id={`lp-objectives-${lessonId}`}
              rows={3}
              readOnly={!canEdit}
              value={linesToText(activePlan.objectives)}
              onChange={(event) => updatePlan((p) => ({ ...p, objectives: textToLines(event.target.value) }))}
              placeholder="One objective per line"
              className={`${fieldControlClassName} min-h-20 py-2`}
            />
          </div>

          <div className="space-y-2">
            <div className="flex items-center justify-between gap-2">
              <span className="text-sm font-medium text-dashboard-foreground">Timed structure</span>
              {canEdit ? (
                <Button
                  type="button"
                  variant="quiet"
                  onClick={() =>
                    updatePlan((p) => ({
                      ...p,
                      timed_structure: [...p.timed_structure, { title: '', minutes: 10, details: '' }],
                    }))
                  }
                >
                  <Plus aria-hidden="true" className="size-4" />
                  Add section
                </Button>
              ) : null}
            </div>
            <div className="space-y-2">
              {activePlan.timed_structure.map((slot, index) => (
                <div
                  key={index}
                  className="grid gap-2 rounded-dashboard-control border border-dashboard-outline bg-dashboard-surface p-2.5 sm:grid-cols-[minmax(0,1fr)_5.5rem_auto]"
                >
                  <input
                    aria-label={`Section ${index + 1} title`}
                    readOnly={!canEdit}
                    value={slot.title}
                    placeholder="Warm-up, Main practice…"
                    onChange={(event) =>
                      updatePlan((p) => ({
                        ...p,
                        timed_structure: p.timed_structure.map((row, idx) =>
                          idx === index ? { ...row, title: event.target.value } : row,
                        ),
                      }))
                    }
                    className={fieldControlClassName}
                  />
                  <input
                    aria-label={`Section ${index + 1} minutes`}
                    type="number"
                    min={1}
                    max={180}
                    readOnly={!canEdit}
                    value={slot.minutes}
                    onChange={(event) =>
                      updatePlan((p) => ({
                        ...p,
                        timed_structure: p.timed_structure.map((row, idx) =>
                          idx === index
                            ? { ...row, minutes: Math.max(1, Number(event.target.value) || 5) }
                            : row,
                        ),
                      }))
                    }
                    className={fieldControlClassName}
                  />
                  {canEdit && activePlan.timed_structure.length > 1 ? (
                    <button
                      type="button"
                      aria-label={`Remove section ${index + 1}`}
                      onClick={() =>
                        updatePlan((p) => ({
                          ...p,
                          timed_structure: p.timed_structure.filter((_, idx) => idx !== index),
                        }))
                      }
                      className="inline-flex min-h-11 min-w-11 items-center justify-center rounded-dashboard-control text-dashboard-muted hover:bg-dashboard-surface-hover hover:text-dashboard-foreground"
                    >
                      <Trash2 aria-hidden="true" className="size-4" />
                    </button>
                  ) : null}
                  <textarea
                    aria-label={`Section ${index + 1} details`}
                    rows={2}
                    readOnly={!canEdit}
                    value={slot.details}
                    placeholder="What to cover in this part of the lesson"
                    onChange={(event) =>
                      updatePlan((p) => ({
                        ...p,
                        timed_structure: p.timed_structure.map((row, idx) =>
                          idx === index ? { ...row, details: event.target.value } : row,
                        ),
                      }))
                    }
                    className={`${fieldControlClassName} min-h-16 py-1.5 sm:col-span-3`}
                  />
                </div>
              ))}
            </div>
          </div>

          <div className="space-y-1.5">
            <label htmlFor={`lp-activities-${lessonId}`} className="block text-sm font-medium text-dashboard-foreground">
              Activities
            </label>
            <textarea
              id={`lp-activities-${lessonId}`}
              rows={3}
              readOnly={!canEdit}
              value={linesToText(activePlan.activities)}
              onChange={(event) => updatePlan((p) => ({ ...p, activities: textToLines(event.target.value) }))}
              placeholder="One activity per line"
              className={`${fieldControlClassName} min-h-20 py-2`}
            />
          </div>

          <div className="space-y-1.5">
            <label htmlFor={`lp-checks-${lessonId}`} className="block text-sm font-medium text-dashboard-foreground">
              Check for understanding
            </label>
            <textarea
              id={`lp-checks-${lessonId}`}
              rows={2}
              readOnly={!canEdit}
              value={linesToText(activePlan.check_for_understanding)}
              onChange={(event) =>
                updatePlan((p) => ({ ...p, check_for_understanding: textToLines(event.target.value) }))
              }
              placeholder="Questions to ask before finishing"
              className={`${fieldControlClassName} min-h-16 py-2`}
            />
          </div>

              <div className="flex justify-end border-t border-dashboard-outline pt-3">
                <Button type="button" variant="primary" pending={saving} onClick={() => void finishEditing()}>Done</Button>
              </div>
            </div>
          ) : (
            <LessonPlanReadView plan={activePlan} />
          )}

          {isUnconfirmedKavi && canEdit && !editing ? (
            <div className="flex flex-wrap items-center justify-between gap-3 border-t border-dashboard-outline pt-4">
              <p className="text-dashboard-small text-dashboard-muted">Only tutors and admins see this draft. Students never see lesson plans.</p>
              <div className="flex flex-wrap gap-2">
                <Button type="button" variant="outline" onClick={() => setEditing(true)}>Edit</Button>
                <Button type="button" variant="primary" pending={saving} onClick={keepPlan}>Keep this plan</Button>
              </div>
            </div>
          ) : null}
        </div>
      )}
    </section>
  )
}
