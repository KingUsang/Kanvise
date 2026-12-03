'use client'

import { useEffect, useState } from 'react'
import { Plus, Trash2 } from 'lucide-react'
import { KaviDraftFooter } from '@/components/kavi/kavi-draft-footer'
import { KaviStreamBanner } from '@/components/kavi/kavi-stream-banner'
import { KaviMark } from '@/components/onboarding/kavi-line'
import { Alert } from '@/components/ui/alert'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { fieldControlClassName } from '@/components/ui/field'
import { LiveRegion } from '@/components/ui/live-region'
import { useActiveAccountId } from '@/lib/account-preference'
import { updateKaviDraftStatus } from '@/lib/kavi/api'
import { useKaviAvailability, useKaviStream, useLatestKaviDraft } from '@/lib/kavi/hooks'
import type { LessonPlanDraft } from '@/lib/kavi/types'
import { toast } from '@/lib/toast'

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

function storageKey(accountId: string | null | undefined, lessonId: string) {
  return `kanvise:lesson-plan:${accountId ?? 'default'}:${lessonId}`
}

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

function linesToText(lines: readonly string[]) {
  return lines.join('\n')
}

function textToLines(value: string) {
  return value.split('\n')
}

function planAsText(plan: LessonPlanDraft): string {
  const sections: string[] = []
  const objs = plan.objectives.filter((s) => s.trim())
  if (objs.length) sections.push(`Objectives\n${objs.map((s) => `- ${s.trim()}`).join('\n')}`)
  const timing = plan.timed_structure.filter((s) => s.title.trim() || s.details.trim())
  if (timing.length) {
    sections.push(
      `Structure\n${timing.map((s) => `- ${s.title.trim()} (${s.minutes} min): ${s.details.trim()}`).join('\n')}`,
    )
  }
  const acts = plan.activities.filter((s) => s.trim())
  if (acts.length) sections.push(`Activities\n${acts.map((s) => `- ${s.trim()}`).join('\n')}`)
  const checks = plan.check_for_understanding.filter((s) => s.trim())
  if (checks.length) sections.push(`Check for understanding\n${checks.map((s) => `- ${s.trim()}`).join('\n')}`)
  return sections.join('\n\n')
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
  const [stored, setStored] = useState<StoredLessonPlan | null>(() => readStoredPlan(key))
  const [workingDraft, setWorkingDraft] = useState<{
    plan: LessonPlanDraft
    draftId: string | null
    edited: boolean
  } | null>(null)
  const [regenFailed, setRegenFailed] = useState(false)

  useEffect(() => {
    setStored(readStoredPlan(key))
  }, [key])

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
      writeStoredPlan(key, next)
    }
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
    setStored(next)
    writeStoredPlan(key, next)
    setWorkingDraft(null)
    toast.success('Lesson plan kept.')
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
    writeStoredPlan(key, next)
  }

  const clearPlan = () => {
    if (activeDraftId) {
      void updateKaviDraftStatus(activeDraftId, 'discarded').catch(() => undefined)
    }
    setWorkingDraft(null)
    setStored(null)
    writeStoredPlan(key, null)
    setRegenFailed(false)
    stream.reset()
  }

  const copyPlan = () => {
    if (!activePlan) return
    void navigator.clipboard
      ?.writeText(planAsText(activePlan))
      .then(() => toast.success('Lesson plan copied.'))
      .catch(() => toast.info("We couldn't copy the lesson plan. Try again."))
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
                    className="text-dashboard-body font-semibold text-dashboard-foreground"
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
                    className="block text-dashboard-small font-semibold text-dashboard-foreground"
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
                itemCount={stream.items.length}
                expectedItems={stream.expectedItems}
                errorMessage={stream.errorMessage}
                retryable={stream.retryable}
                onStop={() => void stream.stop()}
                onRetry={() => startDraft(false)}
              />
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
                  className="text-dashboard-body font-semibold text-dashboard-foreground"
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
        <div
          className={`space-y-4 rounded-dashboard-panel border p-4 ${
            isUnconfirmedKavi
              ? 'border-dashboard-primary/40 bg-dashboard-primary/5'
              : 'border-dashboard-outline bg-dashboard-surface'
          }`}
        >
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex flex-wrap items-center gap-2">
              <h3
                id="kavi-lesson-plan-heading"
                className="text-dashboard-body font-semibold text-dashboard-foreground"
              >
                Lesson plan
              </h3>
              {isUnconfirmedKavi ? <Badge tone="info">Kavi&apos;s draft</Badge> : null}
            </div>
            <div className="flex flex-wrap items-center gap-2">
              {canUseKavi ? (
                <Button
                  type="button"
                  variant="outline"
                  disabled={isStreaming}
                  onClick={() => startDraft(true)}
                >
                  Regenerate
                </Button>
              ) : null}
              <Button type="button" variant="outline" onClick={copyPlan}>
                Copy plan
              </Button>
              {canEdit ? (
                <Button type="button" variant="quiet" onClick={clearPlan}>
                  Clear
                </Button>
              ) : null}
            </div>
          </div>

          {regenFailed ? (
            <Alert role="alert">Couldn&apos;t regenerate. Your plan is unchanged.</Alert>
          ) : isStreaming ? (
            <KaviStreamBanner
              phase={stream.phase}
              preparingLabel="Kavi is drafting your lesson plan…"
              onStop={() => void stream.stop()}
            />
          ) : null}

          <div className="space-y-1.5">
            <label htmlFor={`lp-objectives-${lessonId}`} className="block text-sm font-semibold text-dashboard-foreground">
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
              <span className="text-sm font-semibold text-dashboard-foreground">Timed structure</span>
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
            <label htmlFor={`lp-activities-${lessonId}`} className="block text-sm font-semibold text-dashboard-foreground">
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
            <label htmlFor={`lp-checks-${lessonId}`} className="block text-sm font-semibold text-dashboard-foreground">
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

          {isUnconfirmedKavi && canEdit ? (
            <div className="flex flex-wrap items-center justify-between gap-2 border-t border-dashboard-outline pt-3">
              <Button type="button" variant="primary" onClick={keepPlan}>
                Keep this plan
              </Button>
            </div>
          ) : null}

          {isKaviOriginated && activeDraftId ? (
            <KaviDraftFooter
              draftId={activeDraftId}
              feature="lesson_plan"
              compact
              onDiscard={clearPlan}
            />
          ) : null}
        </div>
      )}
    </section>
  )
}
