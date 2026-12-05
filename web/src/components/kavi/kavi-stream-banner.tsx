'use client'

import { useEffect, useState } from 'react'
import { AlertCircle, RotateCcw, Square } from 'lucide-react'
import { KaviMark } from '@/components/onboarding/kavi-line'

export interface KaviStreamBannerProps {
  phase: 'idle' | 'preparing' | 'retrying' | 'done' | 'error' | 'stopped'
  preparingLabel?: string
  itemCount?: number
  expectedItems?: number | null
  errorMessage?: string | null
  retryable?: boolean
  onStop?: () => void
  onRetry?: () => void
  className?: string
  /**
   * What Kavi works through, shown one after another under the label while it
   * drafts (it stays on the last). Keeps a long wait from looking stuck.
   */
  steps?: string[]
}

export function KaviStreamBanner({
  phase,
  preparingLabel = 'Kavi is drafting…',
  itemCount = 0,
  expectedItems = null,
  errorMessage,
  retryable = false,
  onStop,
  onRetry,
  className = '',
  steps,
}: KaviStreamBannerProps) {
  const working = phase === 'preparing' || phase === 'retrying'
  const [step, setStep] = useState(0)
  const stepCount = steps?.length ?? 0
  useEffect(() => {
    if (!working || stepCount < 2) return
    const timer = setInterval(() => setStep((current) => Math.min(current + 1, stepCount - 1)), 2600)
    return () => { clearInterval(timer); setStep(0) }
  }, [working, stepCount])

  if (working) {
    const progressText =
      expectedItems && itemCount > 0
        ? `${itemCount} of ${expectedItems} ready`
        : itemCount > 0
          ? `${itemCount} drafted so far`
          : null

    return (
      <div
        role="status"
        aria-live="polite"
        className={`flex flex-wrap items-center justify-between gap-3 rounded-dashboard-panel border border-dashboard-outline bg-dashboard-surface-hover px-4 py-3 ${className}`}
      >
        <div className="flex items-center gap-3">
          <KaviMark />
          <div>
            <p className="text-sm font-medium text-dashboard-foreground">{preparingLabel}</p>
            {progressText ? (
              <p className="text-dashboard-small text-dashboard-muted">{progressText}</p>
            ) : steps && stepCount > 0 ? (
              <p key={step} aria-hidden="true" className="animate-dashboard-expand-in text-dashboard-small text-dashboard-muted">{steps[step]}</p>
            ) : null}
          </div>
        </div>
        {onStop ? (
          <button
            type="button"
            onClick={onStop}
            className="inline-flex min-h-11 items-center gap-1.5 rounded-dashboard-control border border-dashboard-outline-strong bg-dashboard-surface px-3.5 text-sm font-medium text-dashboard-foreground hover:bg-dashboard-surface-hover focus-visible:outline-2 focus-visible:outline-dashboard-focus"
          >
            <Square aria-hidden="true" className="size-3.5 fill-current" />
            Stop
          </button>
        ) : null}
      </div>
    )
  }

  if (phase === 'error' && errorMessage) {
    return (
      <div
        role="alert"
        className={`flex flex-wrap items-center justify-between gap-3 rounded-dashboard-panel border border-dashboard-danger/30 bg-dashboard-danger/5 px-4 py-3 ${className}`}
      >
        <div className="flex items-start gap-2.5">
          <AlertCircle
            aria-hidden="true"
            className="mt-0.5 size-4 shrink-0 text-dashboard-danger"
          />
          <p className="text-sm text-dashboard-foreground">{errorMessage}</p>
        </div>
        {retryable && onRetry ? (
          <button
            type="button"
            onClick={onRetry}
            className="inline-flex min-h-11 items-center gap-1.5 rounded-dashboard-control border border-dashboard-outline-strong bg-dashboard-surface px-3.5 text-sm font-medium text-dashboard-foreground hover:bg-dashboard-surface-hover focus-visible:outline-2 focus-visible:outline-dashboard-focus"
          >
            <RotateCcw aria-hidden="true" className="size-3.5" />
            Try again
          </button>
        ) : null}
      </div>
    )
  }

  return null
}
