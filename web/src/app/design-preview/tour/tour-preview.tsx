'use client'

import { useEffect, useState, useSyncExternalStore } from 'react'
import { DashboardHomeView } from '@/components/dashboard/home/dashboard-home-view'
import { CoachMarks } from '@/components/tour/coach-marks'
import { FinishDialog } from '@/components/tour/finish-dialog'
import { TourContext, type TourContextValue } from '@/components/tour/tour-context'
import { finishCopy, finishIdeas } from '@/components/tour/tour-provider'
import { TourJourney } from '@/components/tour/tour-slots'
import { WelcomeDialog } from '@/components/tour/welcome-dialog'
import { NO_TOUR, tourSteps, tourStops, welcomeCopy, type TourData, type TourKind } from '@/lib/tour'
import { buildOverview } from '../dashboard/dashboard-preview'
import { ShellPreview } from '../shell/shell-preview'

export type TourPreviewScreen = 'welcome' | 'journey' | 'progress' | 'walk' | 'finish'

const noop = () => undefined
const noSubscribe = () => () => undefined

export function TourPreview({ screen, kind }: { screen: TourPreviewScreen; kind: Exclude<TourKind, 'none'> }) {
  // The dialogs are portals, which the server cannot render, so they wait for the browser.
  const mounted = useSyncExternalStore(noSubscribe, () => true, () => false)
  const [dismissed, setDismissed] = useState(false)
  const open = mounted && !dismissed
  // The walk-through looks for the sidebar and Today as it starts, so let the page draw first.
  const [drawn, setDrawn] = useState(false)
  useEffect(() => {
    const timer = window.setTimeout(() => setDrawn(true), 600)
    return () => window.clearTimeout(timer)
  }, [])
  const progressed = screen === 'progress' || screen === 'finish'
  const data: TourData = {
    ...NO_TOUR,
    kind,
    hasStudentsAnswer: true,
    state: { welcomeSeen: screen !== 'welcome', hidden: false, finished: false },
    facts: { ...NO_TOUR.facts, lessons: progressed ? 1 : 0, tutors: progressed ? 1 : 0, classroomChecked: screen === 'finish', payoutAccount: screen === 'finish' },
  }
  const steps = tourSteps(data)
  const value: TourContextValue = { data, steps, active: screen !== 'finish' && steps.length > 0, startStep: noop, skipStep: noop, hide: noop, showAgain: noop, bookingLink: kind === 'independent' ? noop : null }
  const now = new Date('2026-12-07T10:50:00+01:00')
  const role = kind === 'independent' ? 'independent' : kind === 'invited_tutor' ? 'tutor' : 'admin'
  const overview = buildOverview(role, 'empty', false)

  return (
    <TourContext.Provider value={value}>
      <ShellPreview
        options={{ role, rail: false, long: false, read: true, pending: 0, signedOut: false, path: '/dashboard', badge: '0' }}
        content={<DashboardHomeView overview={overview} firstName="Ada" now={now} mineOnly={false} onMineOnlyChange={noop} onWeekChange={noop} journey={<TourJourney />} />}
      />
      {open && screen === 'welcome' ? <WelcomeDialog {...welcomeCopy(kind, 'Ada', 'Bright Path Tutors')} steps={steps} onPrimary={() => setDismissed(true)} onSecondary={() => setDismissed(true)} /> : null}
      {open && drawn && screen === 'walk' ? <CoachMarks stops={tourStops(kind)} onDone={() => setDismissed(true)} /> : null}
      {open && screen === 'finish' ? <FinishDialog {...finishCopy({ ...data, nextLesson: { scheduled_at: '2026-12-09T16:00:00+01:00' } as TourData['nextLesson'] }, 'Ada', 'Africa/Lagos')} ideas={finishIdeas(data, 'sample')} onClose={() => setDismissed(true)} /> : null}
    </TourContext.Provider>
  )
}
