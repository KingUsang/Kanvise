'use client'

import { useEffect, useMemo, useState } from 'react'
import { Search } from 'lucide-react'
import { Alert } from '@/components/ui/alert'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { CourseSwatch, courseColorOf } from '@/components/ui/course-swatch'
import { ModalDialog } from '@/components/ui/dialog'
import { fieldControlClassName } from '@/components/ui/field'
import { Skeleton, SkeletonGroup } from '@/components/ui/skeleton'
import type { PlanModule, PlanSource } from '@/lib/course-plan-api'
import { plural, shortCountsLine } from './plan-model'

export const COPY_OFFLINE_REASON = "You're offline. You can copy a plan when you're back online."

export type CopySourcesState = 'loading' | 'error' | 'ready'

type Preview = { id: string; state: 'loading' | 'error' | 'ready'; modules: PlanModule[] }

/**
 * Copy plan from another course (04 CRS-06). A searchable list of the plans
 * the person can copy, with the chosen plan's modules and topics on the
 * right (below the list on a phone). Copying brings modules, topics and
 * objectives only; nobody's progress comes with it.
 */
export function CopyPlanDialog({ open, state, sources, onRetry, onClose, onCopy, onStartBlank, loadPreview, offlineReason }: {
  open: boolean
  state: CopySourcesState
  sources: PlanSource[]
  onRetry: () => void
  onClose: () => void
  /** Copies the plan. Throw to show the message in the dialog. */
  onCopy: (source: PlanSource) => Promise<void>
  /** "Start blank instead", when no plan can be copied. */
  onStartBlank: () => void
  loadPreview: (courseId: string) => Promise<PlanModule[]>
  offlineReason?: string
}) {
  const [query, setQuery] = useState('')
  const [chosen, setChosen] = useState<string | null>(null)
  const [pending, setPending] = useState(false)
  const [failure, setFailure] = useState<string | null>(null)
  const [preview, setPreview] = useState<Preview | null>(null)

  const shown = useMemo(() => {
    const text = query.trim().toLowerCase()
    return text ? sources.filter((source) => `${source.name} ${source.subject ?? ''}`.toLowerCase().includes(text)) : sources
  }, [sources, query])
  const source = sources.find((item) => item.course_id === chosen) ?? null

  useEffect(() => {
    if (!open) {
      setQuery('')
      setChosen(null)
      setFailure(null)
      setPreview(null)
    }
  }, [open])

  useEffect(() => {
    if (!chosen) return
    let current = true
    setPreview({ id: chosen, state: 'loading', modules: [] })
    loadPreview(chosen).then(
      (modules) => { if (current) setPreview({ id: chosen, state: 'ready', modules }) },
      () => { if (current) setPreview({ id: chosen, state: 'error', modules: [] }) },
    )
    return () => { current = false }
    // The loader is a stable query function; the chosen course is what changes.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [chosen])

  async function copy() {
    if (!source || pending) return
    setPending(true)
    setFailure(null)
    try {
      await onCopy(source)
    } catch (error) {
      setFailure(error instanceof Error ? error.message : "We couldn't copy this plan. Try again.")
    } finally {
      setPending(false)
    }
  }

  const empty = state === 'ready' && sources.length === 0
  return (
    <ModalDialog
      open={open}
      onClose={onClose}
      busy={pending}
      size="lg"
      title="Copy a course plan"
      subtitle="Start from a plan you've already built. Topics and objectives are copied; nobody's progress is."
      footer={empty ? undefined : (
        <>
          <Button variant="outline" onClick={onClose} disabled={pending}>Cancel</Button>
          <Button variant="primary" onClick={() => void copy()} pending={pending} disabledReason={offlineReason ?? (source ? undefined : 'Choose a plan to copy.')}>Copy plan</Button>
        </>
      )}
    >
      {state === 'loading' ? (
        <SkeletonGroup label="Loading plans" className="space-y-2">
          <Skeleton className="h-11 w-full" />
          <Skeleton className="h-16 w-full" />
          <Skeleton className="h-16 w-full" />
        </SkeletonGroup>
      ) : state === 'error' ? (
        <div role="alert" className="space-y-3">
          <p className="text-dashboard-foreground">We couldn&apos;t load your plans.</p>
          <Button variant="outline" onClick={onRetry}>Try again</Button>
        </div>
      ) : empty ? (
        <div className="space-y-3 py-6 text-center">
          <p className="text-dashboard-foreground">None of your courses has a plan yet.</p>
          <Button variant="primary" onClick={onStartBlank}>Start blank instead</Button>
        </div>
      ) : (
        <div className="grid gap-4 md:grid-cols-[minmax(0,1fr)_minmax(0,1fr)]">
          <div className="min-w-0 space-y-3">
            <div className="relative">
              <Search aria-hidden="true" className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-dashboard-muted" />
              <input type="search" aria-label="Search plans" placeholder="Search plans" value={query} onChange={(event) => setQuery(event.target.value)} className={`${fieldControlClassName} pl-9`} />
            </div>
            {shown.length === 0 ? <p className="py-3 text-dashboard-small text-dashboard-muted">No plans match.</p> : (
              <div role="radiogroup" aria-label="Plans you can copy" className="space-y-2">
                {shown.map((item) => {
                  const selected = item.course_id === chosen
                  return (
                    <label key={item.course_id} className={`flex min-h-11 cursor-pointer items-center gap-3 rounded-dashboard-control border px-3 py-2 focus-within:outline-2 focus-within:outline-dashboard-focus ${selected ? 'border-dashboard-primary bg-dashboard-surface-subtle' : 'border-dashboard-outline'}`}>
                      <input type="radio" name="copy-source" value={item.course_id} checked={selected} onChange={() => setChosen(item.course_id)} className="size-4 accent-[var(--dashboard-primary)]" />
                      <CourseSwatch color={courseColorOf({ id: item.course_id, colour: item.colour })} />
                      <span className="min-w-0 flex-1">
                        <span className="flex min-w-0 items-center gap-2">
                          <span className="truncate font-semibold text-dashboard-foreground">{item.name}</span>
                          {item.is_sample ? <Badge>Sample</Badge> : null}
                          {item.archived ? <Badge>Archived</Badge> : null}
                        </span>
                        <span className="block text-dashboard-secondary text-dashboard-muted">{shortCountsLine(item)}</span>
                      </span>
                    </label>
                  )
                })}
              </div>
            )}
          </div>
          <section aria-label="Preview" className="min-w-0 rounded-dashboard-control border border-dashboard-outline p-3">
            <h3 className="text-dashboard-small font-semibold text-dashboard-foreground">Preview</h3>
            {!source || !preview ? <p className="mt-1 text-dashboard-small text-dashboard-muted">Choose a plan to see its modules and topics.</p>
              : preview.state === 'loading' ? <SkeletonGroup label="Loading preview" className="mt-2 space-y-2"><Skeleton className="h-4 w-2/3" /><Skeleton className="h-4 w-1/2" /><Skeleton className="h-4 w-3/4" /></SkeletonGroup>
                : preview.state === 'error' ? <p role="alert" className="mt-1 text-dashboard-small text-dashboard-danger">We couldn&apos;t load this preview. You can still copy the plan.</p>
                  : (
                    <div className="mt-2 max-h-72 overflow-y-auto">
                      <ol className="space-y-2">
                        {preview.modules.map((module, index) => (
                          <li key={module.id}>
                            <p className="text-dashboard-small font-semibold text-dashboard-foreground">{index + 1}. {module.title}</p>
                            <ul className="ml-4 list-disc text-dashboard-secondary text-dashboard-muted">
                              {module.topics.map((topic) => <li key={topic.id}>{topic.title}</li>)}
                            </ul>
                          </li>
                        ))}
                      </ol>
                      <p className="mt-2 text-dashboard-secondary text-dashboard-muted">{plural(source.objectives, 'objective')} will come with it.</p>
                    </div>
                  )}
          </section>
        </div>
      )}
      {failure ? <Alert className="mt-4">{failure}</Alert> : null}
    </ModalDialog>
  )
}
