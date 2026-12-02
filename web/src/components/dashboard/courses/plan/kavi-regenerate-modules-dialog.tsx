'use client'

import { useEffect, useState } from 'react'
import { KaviDraftFooter } from '@/components/kavi/kavi-draft-footer'
import { KaviStreamBanner } from '@/components/kavi/kavi-stream-banner'
import { KaviMark } from '@/components/onboarding/kavi-line'
import { Button } from '@/components/ui/button'
import { ModalDialog } from '@/components/ui/dialog'
import { fieldControlClassName } from '@/components/ui/field'
import {
  applyKaviModuleReplacements,
  type CoursePlan,
} from '@/lib/course-plan-api'
import { useKaviStream } from '@/lib/kavi/hooks'
import type {
  RegeneratedModuleProposal,
  RegenerateUntouchedModulesDraft,
} from '@/lib/kavi/types'
import { plural } from './plan-model'

export function RegenerateModulesDialog({
  open,
  courseId,
  onClose,
  onApplied,
}: {
  open: boolean
  courseId: string
  onClose: () => void
  onApplied: (result: { plan: CoursePlan; replaced_count: number; kept_count: number }) => void
}) {
  const [guidance, setGuidance] = useState('')
  const [decisions, setDecisions] = useState<Record<string, 'replace' | 'keep' | undefined>>({})
  const [applying, setApplying] = useState(false)
  const [applyError, setApplyError] = useState<string | null>(null)

  const stream = useKaviStream<RegenerateUntouchedModulesDraft, RegeneratedModuleProposal>(
    'regenerate_untouched_modules',
  )

  useEffect(() => {
    if (!open) {
      stream.reset()
      setGuidance('')
      setDecisions({})
      setApplyError(null)
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open])

  const startRegeneration = () => {
    setDecisions({})
    setApplyError(null)
    void stream.start({
      course_id: courseId,
      ...(guidance.trim() ? { guidance: guidance.trim() } : {}),
    })
  }

  const draft = stream.draft
  const proposals = draft?.modules ?? []
  const allDecided =
    proposals.length > 0 &&
    proposals.every((p) => {
      const choice = decisions[p.source_module_id]
      return choice === 'replace' || choice === 'keep'
    })

  const isStreaming = stream.phase === 'preparing' || stream.phase === 'retrying'

  const handleApply = async () => {
    if (!draft || !stream.draftId || !allDecided || applying) return
    setApplying(true)
    setApplyError(null)
    try {
      const result = await applyKaviModuleReplacements(courseId, {
        draft_id: stream.draftId,
        decisions: proposals.map((p) => ({
          source_module_id: p.source_module_id,
          decision: decisions[p.source_module_id] as 'replace' | 'keep',
        })),
      })
      onApplied(result)
      onClose()
    } catch (err) {
      setApplyError(
        err instanceof Error && err.message
          ? err.message
          : "We couldn't update those modules. Try again.",
      )
    } finally {
      setApplying(false)
    }
  }

  return (
    <ModalDialog
      open={open}
      onClose={onClose}
      title="Regenerate untouched modules"
      subtitle="Kavi only redrafts modules that haven't been taught, linked to lessons, or edited by hand. Choose Replace or Keep for every proposed module."
      size="lg"
      busy={applying}
    >
      <div className="space-y-4">
        <div className="space-y-1.5">
          <label htmlFor="kavi-regen-guidance" className="block text-sm font-semibold text-dashboard-foreground">
            What should Kavi adjust? (optional)
          </label>
          <textarea
            id="kavi-regen-guidance"
            rows={2}
            value={guidance}
            onChange={(event) => setGuidance(event.target.value)}
            placeholder="e.g. Make later modules shorter and focus more on exam problem solving."
            className={`${fieldControlClassName} min-h-20 py-2`}
          />
        </div>

        {!draft && !isStreaming ? (
          <div>
            <Button type="button" variant="primary" onClick={startRegeneration} className="gap-2">
              <KaviMark />
              Regenerate untouched modules
            </Button>
          </div>
        ) : null}

        <KaviStreamBanner
          phase={stream.phase}
          preparingLabel="Kavi is redrafting untouched modules…"
          itemCount={stream.items.length}
          expectedItems={stream.expectedItems}
          errorMessage={stream.errorMessage}
          retryable={stream.retryable}
          onStop={() => void stream.stop()}
          onRetry={startRegeneration}
        />

        {draft ? (
          <div className="space-y-3">
            <p className="text-dashboard-small font-semibold text-dashboard-foreground">
              Kavi redrafted {plural(draft.modules.length, 'module')}.{' '}
              {plural(draft.kept_module_count, 'module')} {draft.kept_module_count === 1 ? 'was' : 'were'} kept because {draft.kept_module_count === 1 ? "it's" : "they're"} in use.
            </p>
            <ul className="max-h-72 space-y-3 overflow-y-auto pr-1" aria-label="Module replacement proposals">
              {draft.modules.map((proposal) => {
                const choice = decisions[proposal.source_module_id]
                const groupName = `decision-${proposal.source_module_id}`
                return (
                  <li
                    key={proposal.source_module_id}
                    className="rounded-dashboard-panel border border-dashboard-outline bg-dashboard-surface p-3.5"
                  >
                    <p className="text-xs font-semibold uppercase tracking-wide text-dashboard-muted">
                      Original: {proposal.original_title}
                    </p>
                    <p className="mt-1 font-semibold text-dashboard-foreground">
                      Proposed: {proposal.replacement.title}
                    </p>
                    <p className="mt-0.5 text-dashboard-small text-dashboard-muted">
                      {proposal.replacement.description}
                    </p>
                    {proposal.replacement.why_this_order ? (
                      <p className="mt-1 text-dashboard-secondary text-dashboard-muted">
                        Why this order: {proposal.replacement.why_this_order}
                      </p>
                    ) : null}
                    <p className="mt-1.5 text-dashboard-secondary text-dashboard-muted">
                      {plural(proposal.replacement.topics.length, 'topic')}:{' '}
                      {proposal.replacement.topics.map((t) => t.title).join(', ')}
                    </p>
                    <fieldset className="mt-3 flex flex-wrap gap-4 border-t border-dashboard-outline pt-2.5">
                      <legend className="sr-only">
                        Decision for {proposal.original_title}
                      </legend>
                      <label className="inline-flex min-h-11 cursor-pointer items-center gap-2 text-sm font-medium text-dashboard-foreground">
                        <input
                          type="radio"
                          name={groupName}
                          checked={choice === 'replace'}
                          onChange={() =>
                            setDecisions((prev) => ({
                              ...prev,
                              [proposal.source_module_id]: 'replace',
                            }))
                          }
                          className="size-4 accent-dashboard-primary"
                        />
                        Replace
                      </label>
                      <label className="inline-flex min-h-11 cursor-pointer items-center gap-2 text-sm font-medium text-dashboard-foreground">
                        <input
                          type="radio"
                          name={groupName}
                          checked={choice === 'keep'}
                          onChange={() =>
                            setDecisions((prev) => ({
                              ...prev,
                              [proposal.source_module_id]: 'keep',
                            }))
                          }
                          className="size-4 accent-dashboard-primary"
                        />
                        Keep
                      </label>
                    </fieldset>
                  </li>
                )
              })}
            </ul>

            {stream.draftId ? (
              <KaviDraftFooter
                draftId={stream.draftId}
                feature="regenerate_untouched_modules"
                compact
                onDiscard={() => {
                  stream.reset()
                  onClose()
                }}
              />
            ) : null}
          </div>
        ) : null}

        {applyError ? (
          <p role="alert" className="text-dashboard-small text-dashboard-danger">
            {applyError}
          </p>
        ) : null}

        <div className="flex flex-col-reverse gap-2 border-t border-dashboard-outline pt-4 sm:flex-row sm:justify-between">
          <Button type="button" variant="outline" onClick={onClose} disabled={applying}>
            Cancel
          </Button>
          {draft ? (
            <Button
              type="button"
              variant="primary"
              pending={applying}
              disabled={!allDecided}
              onClick={() => void handleApply()}
            >
              Apply choices
            </Button>
          ) : null}
        </div>
      </div>
    </ModalDialog>
  )
}
