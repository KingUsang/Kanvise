'use client'

import { useId } from 'react'
import { ArrowRight, CalendarPlus, UserPlus, Video, Wallet } from 'lucide-react'
import { KaviMark } from '@/components/onboarding/kavi-line'
import { Button } from '@/components/ui/button'
import { Dialog } from '@/components/ui/dialog'
import type { TourStep, TourStepId } from '@/lib/tour'
import { WelcomeArt } from './welcome-art'

export const stepIcons: Record<TourStepId, typeof Video> = { tutor: UserPlus, lesson: CalendarPlus, classroom: Video, paid: Wallet }

/** TOUR-01: the first visit. Closing it any way keeps the getting-started card. */
export function WelcomeDialog({ title, body, primary, secondary, steps, videoUrl, onPrimary, onSecondary }: {
  title: string
  body: string
  primary: string
  secondary: string
  steps: TourStep[]
  /** The one-minute intro. The link is left out until there is a video. */
  videoUrl?: string
  onPrimary: () => void
  onSecondary: () => void
}) {
  const titleId = useId()
  const bodyId = useId()
  return (
    <Dialog
      labelledBy={titleId}
      describedBy={bodyId}
      onClose={onSecondary}
      layout="centred"
      className="fixed inset-0 z-50 flex items-center justify-center bg-dashboard-scrim p-4 animate-dashboard-scrim-in"
      panelClassName="max-h-[calc(100dvh-2rem)] w-full max-w-[520px] overflow-y-auto rounded-dashboard-dialog bg-dashboard-surface shadow-dashboard-overlay outline-none animate-dashboard-dialog-in"
    >
      {/* On a short screen the picture gives way to the steps and buttons. */}
      <div className="[@media(max-height:720px)]:hidden"><WelcomeArt showPaid={!(steps.length === 1 && steps[0].id === 'classroom')} /></div>
      <div className="space-y-5 p-6 sm:p-8">
        <div className="flex items-start gap-3">
          <KaviMark wave />
          <div>
            <h2 id={titleId} className="text-dashboard-page-title font-medium text-dashboard-foreground">{title}</h2>
            <p id={bodyId} className="mt-1 text-dashboard-body text-dashboard-muted">{body}</p>
          </div>
        </div>
        {steps.length > 0 ? (
          <ol className="space-y-2">
            {steps.map((step, index) => {
              const Icon = stepIcons[step.id]
              return (
                <li key={step.id} className="flex animate-dashboard-chip-in items-center gap-3 rounded-dashboard-panel border border-dashboard-outline px-3 py-2.5" style={{ animationDelay: `${200 + index * 90}ms` }}>
                  <span aria-hidden="true" className="flex size-9 shrink-0 items-center justify-center rounded-full bg-dashboard-entity-lesson-tint text-dashboard-entity-lesson"><Icon className="size-4" /></span>
                  <span className="min-w-0 flex-1 text-dashboard-small font-medium text-dashboard-foreground">{step.title}</span>
                  <span className="shrink-0 text-dashboard-secondary text-dashboard-muted">{step.minutes}</span>
                </li>
              )
            })}
          </ol>
        ) : null}
        <div className="flex flex-col gap-2 sm:flex-row-reverse sm:items-center">
          <Button fullWidthMobile onClick={onPrimary} icon={<ArrowRight aria-hidden="true" className="size-4" />}>{primary}</Button>
          <Button variant="outline" fullWidthMobile onClick={onSecondary}>{secondary}</Button>
          {videoUrl ? <a href={videoUrl} target="_blank" rel="noopener noreferrer" className="inline-flex min-h-11 items-center justify-center text-dashboard-small font-medium text-dashboard-primary hover:underline sm:mr-auto">Watch a one-minute intro</a> : null}
        </div>
      </div>
    </Dialog>
  )
}
