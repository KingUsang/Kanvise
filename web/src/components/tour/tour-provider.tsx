'use client'

import { openClassroom } from '@/components/classroom/classroom-link'
import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import { usePathname, useRouter } from 'next/navigation'
import { useQueryClient } from '@tanstack/react-query'
import { useCreate } from '@/components/dashboard/create-in-place'
import { NewBookingLinkSheet, type NewBookingLink } from '@/components/booking/new-booking-link-sheet'
import { NewLessonWizardContainer } from '@/components/dashboard/lessons/new-lesson-wizard-container'
import { PayoutAccountDialog } from '@/components/dashboard/payments/payout-account-dialog'
import { useActiveAccountId } from '@/lib/account-preference'
import { track } from '@/lib/analytics/posthog-client'
import { bookingPageKeys, createBookingPage } from '@/lib/booking-pages-api'
import { useDashboardSession } from '@/lib/dashboard-session'
import { onboardingQueryKeys, setStepSkipped } from '@/lib/onboarding-api'
import { toast } from '@/lib/toast'
import { NO_TOUR, pressStop, tourMoment, tourProgress, tourStops, tourSteps, welcomeCopy, type TourData, type TourStep, type TourStop } from '@/lib/tour'
import { sendTourEvent, useTourQuery, type TourEvent } from '@/lib/tour-api'
import { formatNextLesson } from '@/lib/dashboard-overview'
import { useSampleCourse } from '@/lib/use-sample-course'
import { viewerZone } from '@/lib/time-zone'
import { CoachMarks } from './coach-marks'
import { FinishDialog, type FinishIdea } from './finish-dialog'
import { TourContext, type TourContextValue } from './tour-context'
import { WelcomeDialog } from './welcome-dialog'

const videoUrl = process.env.NEXT_PUBLIC_INTRO_VIDEO_URL || undefined

/** What the finish card offers next (23 TOUR-06), at most three. */
export function finishIdeas(data: TourData, sampleCourseId: string | null): FinishIdea[] {
  const course: FinishIdea = { id: 'course', title: 'Create a course', detail: 'A plan, homework and progress for a regular student.', href: '/dashboard/courses?new=1' }
  if (data.kind === 'agency_owner') return [
    course,
    { id: 'admin', title: 'Invite an admin', detail: 'Share the work of running the agency.', href: '/dashboard/team' },
    { id: 'live', title: 'Watch lessons live', detail: 'See what is running right now.', href: '/dashboard/lessons/live' },
  ]
  const ideas: FinishIdea[] = [course]
  if (data.hasStudentsAnswer) ideas.push({ id: 'students', title: 'Import your students', detail: 'Bring your whole list from a spreadsheet.', href: '/dashboard/students?add=import' })
  ideas.push({ id: 'hours', title: 'Set your weekly hours', detail: 'So students can book times that suit you.', href: '/dashboard/settings?section=availability' })
  if (sampleCourseId) ideas.push({ id: 'sample', title: 'Open the sample course', detail: 'See a course with its plan already filled in.', href: `/dashboard/courses/${sampleCourseId}` })
  return ideas.slice(0, 3)
}

export function finishCopy(data: TourData, firstName: string, zone: string) {
  const title = data.kind === 'agency_owner' ? 'Your agency is ready.' : `You're ready${firstName ? `, ${firstName}` : ''}.`
  if (data.nextLesson) return { title, body: `Your next lesson is ${formatNextLesson(data.nextLesson.scheduled_at, zone)}.` }
  if (data.facts.paymentLinks + data.facts.bookingLinks > 0) return { title, body: 'Your link is ready to share. The lesson lands on your calendar when they pick a time.' }
  return { title, body: 'Everything is set up.' }
}

/**
 * Runs the onboarding tour (23) for the whole dashboard: the welcome card, the
 * walk-through, the actions behind each step and the finish. The card and pill
 * read it through useTour(). If the tour cannot be loaded, nothing shows.
 */
export function TourProvider({ enabled, children }: { enabled: boolean; children: ReactNode }) {
  const router = useRouter()
  const create = useCreate()
  const pathname = usePathname()
  const queryClient = useQueryClient()
  const accountId = useActiveAccountId()
  const session = useDashboardSession(enabled)
  const query = useTourQuery(enabled && session.isSuccess)
  const view = session.data?.view.active
  const loaded = query.data ?? NO_TOUR
  // An agency owner or admin working as a tutor sees no admin tour, and the other way round.
  const fitsView = loaded.kind === 'independent' || (loaded.kind === 'invited_tutor' ? view === 'tutor' : view === 'admin')
  const data = enabled && fitsView ? loaded : NO_TOUR
  const steps = useMemo(() => tourSteps(data), [data])
  const moment = tourMoment(data)
  const firstName = session.data?.user.first_name ?? ''
  const agencyName = session.data?.account.name ?? ''
  const teaches = data.kind === 'independent' || data.kind === 'invited_tutor'
  const onHome = pathname === '/dashboard'

  const [stops, setStops] = useState<TourStop[] | null>(null)
  const [wizardOpen, setWizardOpen] = useState(false)
  const [payoutOpen, setPayoutOpen] = useState(false)
  const [bookingOpen, setBookingOpen] = useState(false)
  const [booking, setBooking] = useState<{ pending: boolean; failure: string | null }>({ pending: false, failure: null })
  // Closed on screen at once, before the server has saved it.
  const [seen, setSeen] = useState<{ welcome?: boolean; finished?: boolean }>({})
  const sample = useSampleCourse(data.kind === 'independent' && moment === 'finish')

  const refresh = useCallback(() => queryClient.invalidateQueries({ queryKey: onboardingQueryKeys.setup }), [queryClient])
  const send = useCallback((event: TourEvent) => {
    // A failed save only means the card may show once more.
    void sendTourEvent(event).then(refresh).catch(() => undefined)
  }, [refresh])

  // Reports each step as it ticks, however it was done.
  const before = useRef<Map<string, string>>(new Map())
  useEffect(() => {
    for (const step of steps) {
      if (before.current.get(step.id) === 'todo' && step.state === 'done') track('tour_step_completed', { kind: data.kind, step: step.id })
      before.current.set(step.id, step.state)
    }
  }, [steps, data.kind])

  const startStep = useCallback((id: TourStep['id']) => {
    track('tour_step_started', { kind: data.kind, step: id })
    if (id === 'lesson') setWizardOpen(true)
    else if (id === 'paid') setPayoutOpen(true)
    else if (id === 'classroom') openClassroom('/class/test', (href) => router.push(href))
    else create('/dashboard/tutors?add=tutor')
  }, [data.kind, router, create])

  const skipStep = useCallback((id: TourStep['id']) => {
    if (id !== 'paid') return
    track('tour_step_skipped', { kind: data.kind, step: id })
    void setStepSkipped('get_paid', true).then(refresh).catch(() => toast.info("We couldn't skip that step. Try again."))
  }, [data.kind, refresh])

  const hide = useCallback(() => {
    track('tour_hidden', { kind: data.kind })
    send('hidden')
    toast.undo({ text: 'Getting started hidden. Find it again under Help.', onUndo: () => send('shown_again') })
  }, [data.kind, send])

  const [replayPending, setReplayPending] = useState(false)
  const replay = useCallback(() => {
    track('tour_replayed', { kind: data.kind })
    if (data.state.hidden) send('shown_again')
    if (pathname !== '/dashboard') router.push('/dashboard')
    setReplayPending(true)
  }, [data.kind, data.state.hidden, pathname, router, send])

  // The walk-through points at things on the home page, so it waits for them (about 3 seconds at most).
  useEffect(() => {
    if (!replayPending || !onHome) return
    let tries = 0
    const timer = window.setInterval(() => {
      tries += 1
      if (!document.querySelector('[aria-labelledby="dashboard-today"]') && tries < 30) return
      window.clearInterval(timer)
      setReplayPending(false)
      setStops(tourStops(data.kind))
    }, 100)
    return () => window.clearInterval(timer)
  }, [replayPending, onHome, data.kind])

  // Show me how points at the next step's button once the home page has drawn it (about 3 seconds at most).
  const [pointing, setPointing] = useState<TourStep['id'] | null>(null)
  useEffect(() => {
    if (!pointing || !onHome) return
    let tries = 0
    const timer = window.setInterval(() => {
      tries += 1
      const stop = pressStop(pointing)
      const found = Boolean(document.querySelector(stop.selector))
      if (!found && tries < 30) return
      window.clearInterval(timer)
      setPointing(null)
      if (found) setStops([stop])
      else startStep(pointing)
    }, 100)
    return () => window.clearInterval(timer)
  }, [pointing, onHome, startStep])

  const showWelcome = onHome && moment === 'welcome' && !seen.welcome && !stops
  const welcome = welcomeCopy(data.kind, firstName, agencyName)

  const shownKind = showWelcome ? data.kind : null
  useEffect(() => {
    if (shownKind) track('tour_shown', { kind: shownKind })
  }, [shownKind])

  const closeWelcome = (start: boolean) => {
    setSeen((current) => ({ ...current, welcome: true }))
    send('welcome_seen')
    if (data.kind === 'invited_admin' || data.kind === 'invited_tutor') {
      if (start) setStops(tourStops(data.kind))
      // An invited admin has nothing to tick, so the tour is over here.
      if (data.kind === 'invited_admin') send('finished')
      return
    }
    const next = tourProgress(steps).current
    if (start && next) {
      track('tour_step_started', { kind: data.kind, step: next.id })
      setPointing(next.id)
    }
  }

  const showFinish = onHome && moment === 'finish' && !seen.finished && !stops && !wizardOpen && !payoutOpen
  const quietFinish = showFinish && data.kind === 'invited_tutor'
  useEffect(() => {
    if (!quietFinish) return
    setSeen((current) => ({ ...current, finished: true }))
    toast.success("Your classroom works. You're ready to teach.")
    send('finished')
  }, [quietFinish, send])

  const closeFinish = () => {
    setSeen((current) => ({ ...current, finished: true }))
    track('tour_finished', { kind: data.kind })
    send('finished')
  }

  async function createBooking(link: NewBookingLink) {
    setBooking({ pending: true, failure: null })
    try {
      const page = await createBookingPage({ title: link.title, duration_minutes: link.durationMinutes })
      const copied = await navigator.clipboard.writeText(page.url).then(() => true, () => false)
      setBookingOpen(false)
      setBooking({ pending: false, failure: null })
      toast.success(copied ? 'Booking link copied. Send it to your student.' : 'Booking link made. Copy it from your home page.')
      await queryClient.invalidateQueries({ queryKey: bookingPageKeys.all })
      await refresh()
    } catch (error) {
      setBooking({ pending: false, failure: error instanceof Error ? error.message : "We couldn't make the booking link. Try again." })
    }
  }

  const active = moment === 'journey' || moment === 'welcome'
  const value: TourContextValue = { data, steps, active: active && steps.length > 0, startStep, skipStep, hide, replay, bookingLink: teaches ? () => setBookingOpen(true) : null }

  return (
    <TourContext.Provider value={value}>
      {children}
      {showWelcome ? (
        <WelcomeDialog {...welcome} steps={steps} videoUrl={videoUrl} onPrimary={() => closeWelcome(true)} onSecondary={() => closeWelcome(false)} />
      ) : null}
      {stops ? <CoachMarks key={accountId} stops={stops} onDone={() => setStops(null)} /> : null}
      {showFinish && !quietFinish ? (
        <FinishDialog {...finishCopy(data, firstName, viewerZone())} ideas={finishIdeas(data, sample.sample?.id ?? null)} onClose={closeFinish} />
      ) : null}
      {wizardOpen ? (
        <NewLessonWizardContainer
          open
          onClose={() => setWizardOpen(false)}
          onCreated={(result) => {
            setWizardOpen(false)
            // Show where it went, once there is something to find there.
            if (result.count > 0) setStops(tourStops(data.kind).filter((stop) => stop.selector.includes('/dashboard/lessons"')))
          }}
        />
      ) : null}
      {payoutOpen ? <PayoutAccountDialog open onClose={() => setPayoutOpen(false)} onSaved={() => void refresh()} /> : null}
      {bookingOpen ? <NewBookingLinkSheet open onClose={() => setBookingOpen(false)} onCreate={(link) => void createBooking(link)} canCharge={false} currency="NGN" pending={booking.pending} failure={booking.failure} /> : null}
    </TourContext.Provider>
  )
}
