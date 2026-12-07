'use client'

import { ArrowRight, Check, X } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { tourProgress, type TourStep, type TourStepId } from '@/lib/tour'
import { ProgressRing } from './progress-ring'
import { stepIcons } from './welcome-dialog'

/**
 * The getting-started card at the top of the dashboard: the steps as a path,
 * with the next one open and its button. Done steps tick themselves from real data.
 */
export function JourneyCard({ steps, firstLessonHint, onStart, onSkip, onHide, onBookingLink }: {
  steps: TourStep[]
  /** Offers a booking link beside "Schedule a lesson" to someone who teaches. */
  onBookingLink?: () => void
  firstLessonHint?: string
  onStart: (id: TourStepId) => void
  onSkip: (id: TourStepId) => void
  onHide: () => void
}) {
  const { completed, total, current } = tourProgress(steps)
  return (
    <section aria-labelledby="tour-journey" className="overflow-hidden rounded-dashboard-panel border border-[#dedbec] bg-dashboard-surface shadow-dashboard-card animate-dashboard-chip-in">
      <header className="flex items-center gap-4 bg-[linear-gradient(120deg,#f4f3fa_0%,#fff7ef_100%)] px-4 py-4 sm:px-6">
        <ProgressRing completed={completed} total={total} />
        <div className="min-w-0 flex-1">
          <h2 id="tour-journey" className="text-dashboard-section-title font-medium text-dashboard-foreground">Getting started</h2>
          <p className="text-dashboard-small text-dashboard-muted">
            {completed === 0 ? firstLessonHint ?? 'A few minutes now, and you are ready to teach.' : `${completed} of ${total} done. Nice work.`}
          </p>
        </div>
        <button type="button" onClick={onHide} aria-label="Hide getting started" className="inline-flex size-11 shrink-0 items-center justify-center self-start rounded-dashboard-control text-dashboard-muted hover:bg-white/70 focus-visible:outline-2 focus-visible:outline-dashboard-focus">
          <X aria-hidden="true" className="size-5" />
        </button>
      </header>
      <ol className={`grid divide-y divide-dashboard-outline md:divide-x md:divide-y-0 ${total === 3 ? 'md:grid-cols-3' : ''}`}>
        {steps.map((step, index) => {
          const Icon = stepIcons[step.id]
          const next = step.id === current?.id
          const done = step.state === 'done'
          return (
            <li key={step.id} aria-current={next ? 'step' : undefined} style={{ animationDelay: `${index * 90}ms` }} className={`relative flex animate-dashboard-chip-in flex-col gap-3 p-4 transition-colors duration-500 motion-reduce:transition-none sm:p-5 ${next ? 'bg-dashboard-surface' : 'bg-dashboard-surface-subtle/60'}`}>
              {next ? <span aria-hidden="true" className="absolute inset-y-0 left-0 w-[3px] animate-dashboard-step-forward bg-dashboard-location md:inset-x-0 md:bottom-auto md:h-[3px] md:w-auto" /> : null}
              <div className="flex items-center gap-3">
                <span aria-hidden="true" className={`flex size-10 shrink-0 items-center justify-center rounded-full ${done ? 'bg-dashboard-success-surface text-dashboard-success animate-dashboard-pop' : next ? 'bg-dashboard-primary text-white' : 'bg-dashboard-surface text-dashboard-muted border border-dashboard-outline'}`}>
                  {done ? <Check className="size-5" strokeWidth={3} /> : <Icon className="size-5" />}
                </span>
                <span className="text-dashboard-secondary text-dashboard-muted">
                  {done ? 'Done' : step.state === 'skipped' ? 'Skipped' : `Step ${index + 1} · ${step.minutes}`}
                </span>
              </div>
              <div key={next ? 'next' : step.state} className={`flex-1 ${next ? 'animate-dashboard-chip-in' : ''}`}>
                <h3 className={`font-medium ${done ? 'text-dashboard-muted' : 'text-dashboard-foreground'}`}>{step.title}</h3>
                {next ? <p className="mt-1 text-dashboard-small text-dashboard-muted">{step.description}</p> : null}
              </div>
              {next ? (
                <div className="flex flex-wrap items-center gap-x-4 gap-y-1">
                  <Button fullWidthMobile data-tour-step={step.id} onClick={() => onStart(step.id)} icon={<ArrowRight aria-hidden="true" className="size-4" />}>{step.action}</Button>
                  {step.id === 'lesson' && onBookingLink ? <button type="button" onClick={onBookingLink} className="inline-flex min-h-11 items-center text-dashboard-small font-medium text-dashboard-primary hover:underline">Or let them pick a time</button> : null}
                  {step.skippable ? <button type="button" onClick={() => onSkip(step.id)} className="inline-flex min-h-11 items-center text-dashboard-small font-medium text-dashboard-muted hover:underline">Not now</button> : null}
                </div>
              ) : step.state === 'todo' ? (
                <button type="button" onClick={() => onStart(step.id)} className="inline-flex min-h-11 items-center self-start text-dashboard-small font-medium text-dashboard-primary hover:underline">{step.action}</button>
              ) : null}
            </li>
          )
        })}
      </ol>
      <p className="border-t border-dashboard-outline px-4 text-dashboard-secondary text-dashboard-muted sm:px-6">
        Stuck?{' '}
        <a href="/help" target="_blank" rel="noopener noreferrer" className="inline-flex min-h-11 items-center font-medium text-dashboard-primary hover:underline">Read the help guides</a>
      </p>
    </section>
  )
}
