/*
 * The onboarding tour (23 onboarding tour): which steps each person gets, when
 * they tick, and the words. Pure, so it is tested without the app. Steps tick
 * from real data the API reports, never from clicking through.
 */

export type TourKind = 'independent' | 'agency_owner' | 'invited_admin' | 'invited_tutor' | 'none'
export type TourStepId = 'tutor' | 'lesson' | 'classroom' | 'paid'

export type TourData = {
  kind: TourKind
  state: { welcomeSeen: boolean; hidden: boolean; finished: boolean }
  facts: {
    lessons: number
    paymentLinks: number
    bookingLinks: number
    tutors: number
    payoutAccount: boolean
    classroomChecked: boolean
  }
  hasStudentsAnswer: boolean
  skippedSteps: string[]
  nextLesson: { scheduled_at: string; timezone: string | null } | null
}

export const NO_TOUR: TourData = {
  kind: 'none',
  state: { welcomeSeen: false, hidden: false, finished: false },
  facts: { lessons: 0, paymentLinks: 0, bookingLinks: 0, tutors: 0, payoutAccount: false, classroomChecked: false },
  hasStudentsAnswer: false,
  skippedSteps: [],
  nextLesson: null,
}

const count = (value: unknown) => (typeof value === 'number' && Number.isFinite(value) ? value : 0)

/** Reads the `data` of GET /onboarding/tour. */
export function parseTour(data: any): TourData {
  const kinds: TourKind[] = ['independent', 'agency_owner', 'invited_admin', 'invited_tutor']
  if (!kinds.includes(data?.kind)) return NO_TOUR
  return {
    kind: data.kind,
    state: { welcomeSeen: data.state?.welcome_seen === true, hidden: data.state?.hidden === true, finished: data.state?.finished === true },
    facts: {
      lessons: count(data.facts?.lessons),
      paymentLinks: count(data.facts?.payment_links),
      bookingLinks: count(data.facts?.booking_links),
      tutors: count(data.facts?.tutors),
      payoutAccount: data.facts?.payout_account === true,
      classroomChecked: data.facts?.classroom_checked === true,
    },
    hasStudentsAnswer: data.has_students_answer === true,
    skippedSteps: Array.isArray(data.skipped_steps) ? data.skipped_steps : [],
    nextLesson: data.next_lesson?.scheduled_at ? data.next_lesson : null,
  }
}

export type TourStep = {
  id: TourStepId
  title: string
  description: string
  action: string
  minutes: string
  state: 'done' | 'skipped' | 'todo'
  skippable: boolean
}

type StepCopy = Omit<TourStep, 'state' | 'skippable'> & { skippable?: boolean }

const LESSON: StepCopy = { id: 'lesson', title: 'Schedule your first lesson', description: 'Add your student as you go. Free or paid, one lesson or the first of many.', action: 'Schedule a lesson', minutes: '2 min' }
const CLASSROOM: StepCopy = { id: 'classroom', title: 'Check your classroom', description: 'Test your camera, microphone and speakers before a student is waiting.', action: 'Test classroom', minutes: '1 min' }
const PAID: StepCopy = { id: 'paid', title: 'Get paid', description: "Add the bank account your students' payments go to.", action: 'Add bank account', minutes: '1 min', skippable: true }
const TUTOR: StepCopy = { id: 'tutor', title: 'Add a tutor', description: 'Tutors run the lessons. Add a colleague, or add yourself if you teach.', action: 'Add a tutor', minutes: '1 min' }

const STEPS: Record<TourKind, StepCopy[]> = {
  independent: [LESSON, CLASSROOM, PAID],
  agency_owner: [TUTOR, { ...LESSON, title: 'Schedule the first lesson', description: 'Pick the student and who teaches it. It appears on their dashboard.' }, PAID],
  invited_tutor: [CLASSROOM],
  invited_admin: [],
  none: [],
}

function isDone(id: TourStepId, data: TourData) {
  const { facts } = data
  if (id === 'tutor') return facts.tutors > 0
  // A sent payment or booking link counts: the lesson lands when they pick a time.
  if (id === 'lesson') return facts.lessons + facts.paymentLinks + facts.bookingLinks > 0
  if (id === 'classroom') return facts.classroomChecked
  return facts.payoutAccount
}

export function tourSteps(data: TourData): TourStep[] {
  return STEPS[data.kind].map((copy) => ({
    ...copy,
    skippable: Boolean(copy.skippable),
    state: isDone(copy.id, data) ? 'done' : copy.skippable && data.skippedSteps.includes('get_paid') ? 'skipped' : 'todo',
  }))
}

export function tourProgress(steps: TourStep[]) {
  const completed = steps.filter((step) => step.state !== 'todo').length
  return { completed, total: steps.length, current: steps.find((step) => step.state === 'todo') ?? null, allDone: steps.length > 0 && completed === steps.length }
}

/** What the tour shows by itself. At most one of these is true. */
export function tourMoment(data: TourData): 'welcome' | 'journey' | 'finish' | 'none' {
  if (data.kind === 'none' || data.state.hidden || data.state.finished) return 'none'
  const { allDone, total } = tourProgress(tourSteps(data))
  // Someone who set everything up before the tour existed is never walked through it.
  if (!data.state.welcomeSeen) return allDone ? 'none' : 'welcome'
  if (total === 0) return 'none'
  return allDone ? 'finish' : 'journey'
}

export function welcomeCopy(kind: TourKind, firstName: string, agencyName: string) {
  const name = firstName ? `, ${firstName}` : ''
  if (kind === 'independent') return { title: `Let's get your first lesson on the calendar${name}.`, body: 'Three short steps, about four minutes.', primary: 'Show me how', secondary: "I'll look around first" }
  if (kind === 'agency_owner') return { title: `Let's get your agency teaching${name}.`, body: 'Add a tutor, put a lesson on the calendar and set up payments.', primary: 'Show me how', secondary: "I'll look around first" }
  if (kind === 'invited_tutor') return { title: `Welcome to ${agencyName || 'your agency'}${name}.`, body: "Your admin adds your courses and lessons. Here's where they'll be.", primary: 'Show me around', secondary: 'Skip for now' }
  return { title: `Welcome to ${agencyName || 'your agency'}${name}.`, body: 'You can manage everything in the agency. Take a quick look around.', primary: 'Show me around', secondary: 'Skip for now' }
}

export type TourStop = {
  /** The control to spotlight. A stop whose control is not on screen is skipped. */
  selector: string
  title: string
  body: string
  /** Said on phones, where nothing is spotlighted. */
  phone: string
  /** The person has to press the control itself: everything else is blurred, on every screen. */
  press?: boolean
}

const PRESS: Record<TourStepId, { selector: string; title: string; body: string }> = {
  // The page's own button, so they learn where it lives.
  lesson: { selector: 'a[href="/dashboard/lessons?new=1"]', title: 'Click Schedule lesson', body: 'It opens right here. Add your student as you go, free or paid.' },
  classroom: { selector: '[data-tour-step="classroom"]', title: 'Click Test classroom', body: 'Check your camera, microphone and speakers before a student is waiting.' },
  paid: { selector: '[data-tour-step="paid"]', title: 'Click Add bank account', body: "This is where your students' payments go." },
  tutor: { selector: '[data-tour-step="tutor"]', title: 'Click Add a tutor', body: 'Add a colleague, or yourself if you teach.' },
}

/** Show me how: point at the one control the next step needs. */
export function pressStop(step: TourStepId): TourStop {
  return { ...PRESS[step], phone: '', press: true }
}

const nav = (href: string) => `nav[aria-label="Main"] a[href="${href}"]`

const LESSONS_STOP: TourStop = { selector: nav('/dashboard/lessons'), title: 'Your lessons', body: 'Everything scheduled, on a list or a calendar. New lesson is at the top.', phone: 'Find them under Lessons.' }

/** The "where things are" walk-through for people invited to an agency, and after a first lesson. */
export function tourStops(kind: TourKind): TourStop[] {
  if (kind === 'invited_admin') return [
    { selector: nav('/dashboard/tutors'), title: "The agency's tutors", body: 'Add them, remove them, or move their courses.', phone: 'Find them under More, then Tutors.' },
    LESSONS_STOP,
    { selector: 'a[href="/dashboard/lessons/live"]', title: 'Live now', body: "Join or watch any lesson that's running.", phone: 'Live now sits at the top of Today.' },
  ]
  if (kind === 'invited_tutor') return [
    { selector: '[aria-labelledby="dashboard-today"]', title: 'Today', body: 'Your lessons for the day. Join opens the classroom.', phone: 'Today is the first thing on your home screen.' },
    { selector: nav('/dashboard/courses'), title: 'Your courses', body: 'The plan, homework and students for each course you teach.', phone: 'Find them under Courses.' },
    { selector: nav('/dashboard/lessons'), title: 'After a lesson', body: 'Open it to write its summary. Kavi can draft it for you.', phone: 'Open a finished lesson under Lessons.' },
  ]
  if (kind === 'none') return []
  return [
    LESSONS_STOP,
    { selector: nav('/dashboard/students'), title: 'Your students', body: 'Add one at a time, or import a list from a spreadsheet.', phone: 'Find them under More, then Students.' },
    { selector: nav('/dashboard/courses'), title: 'Courses', body: 'For students you see every week: a plan, homework and progress.', phone: 'Find them under Courses.' },
    { selector: nav('/dashboard/payments'), title: 'Payments', body: 'Payment links for a lesson or a whole course, and what you have been paid.', phone: 'Find them under More, then Payments.' },
  ]
}
