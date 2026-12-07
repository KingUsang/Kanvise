'use client'

import { useEffect, useState } from 'react'
import { KaviDraftFooter } from '@/components/kavi/kavi-draft-footer'
import { KaviStreamBanner } from '@/components/kavi/kavi-stream-banner'
import { KaviMark } from '@/components/onboarding/kavi-line'
import { Button } from '@/components/ui/button'
import { ModalDialog } from '@/components/ui/dialog'
import { fieldControlClassName } from '@/components/ui/field'
import { LiveRegion } from '@/components/ui/live-region'
import {
  deleteCoursePlan,
  saveKaviCoursePlanDraft,
  type CoursePlan,
} from '@/lib/course-plan-api'
import { stopKaviRequest } from '@/lib/kavi/api'
import { useKaviStream } from '@/lib/kavi/hooks'
import type { CoursePlanDraft, CoursePlanModuleDraft } from '@/lib/kavi/types'
import { countsLine, plural } from './plan-model'

/** Kavi's floor for a course plan (04 CRS-06, the API's checkCoursePlanPromptEnough). */
export const PLAN_PROMPT_MIN_CHARS = 20
export const PLAN_PROMPT_MIN_WORDS = 3

/** What's still missing, in words, or null when Kavi has enough. */
export function promptShortfall(prompt: string): string | null {
  const text = prompt.trim()
  const words = text ? text.split(/\s+/).length : 0
  const moreWords = Math.max(0, PLAN_PROMPT_MIN_WORDS - words)
  const moreChars = Math.max(0, PLAN_PROMPT_MIN_CHARS - text.length)
  if (!moreWords && !moreChars) return null
  const parts = [
    moreWords ? `${moreWords} more ${moreWords === 1 ? 'word' : 'words'}` : null,
    moreChars ? `${moreChars} more ${moreChars === 1 ? 'character' : 'characters'}` : null,
  ].filter(Boolean)
  return `Kavi needs at least ${PLAN_PROMPT_MIN_WORDS} words and ${PLAN_PROMPT_MIN_CHARS} characters to draft a plan: ${parts.join(' and ')}.`
}

function initialPromptFor(course: { subject: string | null; description: string | null; name: string }) {
  const parts = [course.subject || course.name, course.description].filter(Boolean)
  return parts.join(' — ')
}

export function CoursePlanDraftDialog({
  open,
  course,
  levelOptions,
  recoveredDraft,
  recoveredDraftId,
  inProgressRequestId,
  onClose,
  onSaved,
  onStartBlank,
  replaceEmptyPlan = false,
}: {
  open: boolean
  course: { id: string; name: string; subject: string | null; level: string | null; description: string | null }
  levelOptions: string[]
  recoveredDraft: CoursePlanDraft | null
  recoveredDraftId: string | null
  inProgressRequestId: string | null
  onClose: () => void
  onSaved: (plan: CoursePlan) => void
  onStartBlank: () => void
  /** The course has a blank plan (Start blank, nothing added): keeping the draft replaces it. */
  replaceEmptyPlan?: boolean
}) {
  const [prompt, setPrompt] = useState(() => initialPromptFor(course))
  const [level, setLevel] = useState(course.level ?? '')
  const [saving, setSaving] = useState(false)
  const [saveError, setSaveError] = useState<string | null>(null)
  const [discardedId, setDiscardedId] = useState<string | null>(null)
  const [stoppedBackground, setStoppedBackground] = useState(false)

  // course_plan uses continue_in_background: true — do not abort if tutor closes dialog.
  const stream = useKaviStream<CoursePlanDraft, CoursePlanModuleDraft>('course_plan', {
    abortOnUnmount: false,
  })

  useEffect(() => {
    if (open) {
      setPrompt((current) => (current.trim() ? current : initialPromptFor(course)))
      setLevel(course.level ?? '')
      setSaveError(null)
      setStoppedBackground(false)
    }
  }, [open, course])

  const activeDraftId = stream.draftId ?? (recoveredDraftId !== discardedId ? recoveredDraftId : null)
  const completedDraft = stream.draft ?? (recoveredDraft && activeDraftId ? recoveredDraft : null)
  const visibleModules = completedDraft?.modules ?? stream.items
  const shortfall = promptShortfall(prompt)
  const promptTooShort = shortfall !== null
  const isBackgroundRunning =
    Boolean(inProgressRequestId) && !stoppedBackground && stream.phase === 'idle' && !completedDraft
  const isStreaming = stream.phase === 'preparing' || stream.phase === 'retrying' || isBackgroundRunning

  const generate = () => {
    setSaveError(null)
    setStoppedBackground(false)
    void stream.start({
      course_id: course.id,
      prompt: prompt.trim(),
      ...(level.trim() ? { level: level.trim() } : {}),
      continue_in_background: true,
    })
  }

  const handleStop = () => {
    if (isBackgroundRunning && inProgressRequestId) {
      setStoppedBackground(true)
      void stopKaviRequest(inProgressRequestId).catch(() => undefined)
      return
    }
    void stream.stop()
  }

  const handleSave = async () => {
    if (!completedDraft || !activeDraftId || saving) return
    setSaving(true)
    setSaveError(null)
    try {
      if (replaceEmptyPlan) await deleteCoursePlan(course.id)
      const saved = await saveKaviCoursePlanDraft(course.id, {
        draft_id: activeDraftId,
        modules: completedDraft.modules,
      })
      onSaved(saved)
    } catch (err) {
      setSaveError(
        err instanceof Error && err.message
          ? err.message
          : "We couldn't save this draft plan right now. Try again.",
      )
    } finally {
      setSaving(false)
    }
  }

  const topicCount = visibleModules.reduce((sum, mod) => sum + mod.topics.length, 0)
  const objectiveCount = visibleModules.reduce(
    (sum, mod) => sum + mod.topics.reduce((tSum, t) => tSum + t.objectives.length, 0),
    0,
  )

  return (
    <ModalDialog
      open={open}
      onClose={onClose}
      title="Describe your course plan"
      subtitle="Tell Kavi what this course should cover and it will draft modules, topics and objectives. Review every module before using it with students."
      size="lg"
      busy={saving}
    >
      <div className="space-y-4">
        <LiveRegion message={completedDraft ? "Kavi's draft is ready" : ''} />

        <div className="space-y-1.5">
          <label htmlFor="kavi-course-plan-prompt" className="block text-sm font-medium text-dashboard-foreground">
            What should this course cover?
          </label>
          <textarea
            id="kavi-course-plan-prompt"
            rows={4}
            value={prompt}
            onChange={(event) => setPrompt(event.target.value)}
            placeholder="e.g. A 10-week course for two 14 to 15 year olds who are confident with one-variable equations and are moving on to systems, functions and quadratics."
            className={`${fieldControlClassName} min-h-28 py-2`}
          />
          <p className="text-dashboard-secondary text-dashboard-muted">
            Include the level, the main topics and what students should be able to do by the end. The more detail, the better the plan.
          </p>
        </div>

        <div className="max-w-xs space-y-1.5">
          <label htmlFor="kavi-course-plan-level" className="block text-sm font-medium text-dashboard-foreground">
            Level (optional)
          </label>
          {levelOptions.length > 0 ? (
            <select
              id="kavi-course-plan-level"
              value={level}
              onChange={(event) => setLevel(event.target.value)}
              className={fieldControlClassName}
            >
              <option value="">No specific level</option>
              {levelOptions.map((opt) => (
                <option key={opt} value={opt}>
                  {opt}
                </option>
              ))}
            </select>
          ) : (
            <input
              id="kavi-course-plan-level"
              value={level}
              maxLength={40}
              placeholder="e.g. High School"
              onChange={(event) => setLevel(event.target.value)}
              className={fieldControlClassName}
            />
          )}
        </div>

        {!completedDraft && !isStreaming ? (
          <div className="flex flex-wrap items-center gap-3">
            <Button
              type="button"
              variant="primary"
              disabled={promptTooShort}
              aria-describedby={shortfall ? 'kavi-course-plan-shortfall' : undefined}
              onClick={generate}
              className="gap-2"
            >
              <KaviMark />
              Generate plan
            </Button>
            {shortfall ? (
              <span id="kavi-course-plan-shortfall" className="text-dashboard-small text-dashboard-muted">{shortfall}</span>
            ) : null}
          </div>
        ) : null}

        <KaviStreamBanner
          phase={isBackgroundRunning ? 'preparing' : stream.phase}
          preparingLabel="Kavi is drafting your plan…"
          itemCount={stream.items.length}
          expectedItems={stream.expectedItems}
          errorMessage={stream.errorMessage}
          retryable={stream.retryable}
          onStop={handleStop}
          onRetry={generate}
        />

        {stream.phase === 'error' && !replaceEmptyPlan ? (
          <div className="flex flex-wrap items-center gap-2">
            <Button type="button" variant="outline" onClick={onStartBlank}>
              Start blank instead
            </Button>
          </div>
        ) : null}

        {visibleModules.length > 0 ? (
          <div className="space-y-3" aria-busy={isStreaming}>
            {completedDraft ? (
              <p className="text-dashboard-small font-medium text-dashboard-foreground">
                {countsLine({
                  modules: completedDraft.modules.length,
                  topics: topicCount,
                  objectives: objectiveCount,
                })}
              </p>
            ) : null}
            <ol className="max-h-72 space-y-2.5 overflow-y-auto pr-1" aria-label="Drafted modules">
              {visibleModules.map((mod, idx) => (
                <li
                  key={`${idx}-${mod.title}`}
                  className="rounded-dashboard-panel border border-dashboard-outline bg-dashboard-surface p-3"
                >
                  <p className="font-medium text-dashboard-foreground">
                    {idx + 1}. {mod.title}
                  </p>
                  <p className="mt-0.5 text-dashboard-small text-dashboard-muted">{mod.description}</p>
                  {mod.why_this_order ? (
                    <p className="mt-1 text-dashboard-secondary text-dashboard-muted">
                      Why this order: {mod.why_this_order}
                    </p>
                  ) : null}
                  <p className="mt-1.5 text-dashboard-secondary font-medium text-dashboard-muted">
                    {plural(mod.topics.length, 'topic')}:{' '}
                    {mod.topics.map((t) => t.title).join(', ')}
                  </p>
                </li>
              ))}
            </ol>
          </div>
        ) : null}

        {completedDraft && activeDraftId ? (
          <KaviDraftFooter
            draftId={activeDraftId}
            feature="course_plan"
            onDiscard={() => {
              setDiscardedId(activeDraftId)
              stream.reset()
            }}
          />
        ) : null}

        {saveError ? (
          <p role="alert" className="text-dashboard-small text-dashboard-danger">
            {saveError}
          </p>
        ) : null}

        <div className="flex flex-col-reverse gap-2 border-t border-dashboard-outline pt-4 sm:flex-row sm:justify-between">
          <Button type="button" variant="outline" onClick={onClose} disabled={saving}>
            {isStreaming ? 'Close and continue in background' : 'Cancel'}
          </Button>
          {completedDraft ? (
            <div className="flex flex-wrap gap-2">
              <Button type="button" variant="outline" onClick={generate} disabled={saving}>
                Regenerate
              </Button>
              <Button type="button" variant="primary" pending={saving} onClick={() => void handleSave()}>
                Save as draft
              </Button>
            </div>
          ) : null}
        </div>
      </div>
    </ModalDialog>
  )
}
