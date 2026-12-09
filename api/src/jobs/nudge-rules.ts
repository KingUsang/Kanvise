/**
 * Who gets which early-access nudge, and when (23 onboarding tour, TOUR-12).
 * Pure rules: the job reads the facts and the send history, these decide.
 */
export const NUDGE_STEPS = ['setup_questions', 'first_lesson', 'classroom_check', 'next_lesson', 'your_week'] as const
export type NudgeStep = (typeof NUDGE_STEPS)[number]

export type TutorFacts = {
  /** The admin who created the account. Invited tutors don't set it up. */
  owner: boolean
  answeredQuestions: boolean
  /** Lessons not yet held, from now on. */
  upcomingLessons: number
  upcomingThisWeek: number
  heldLessons: number
  lastHeldAt: string | null
  classroomChecked: boolean
}

export type SentNudge = { step: NudgeStep; sentAt: string }

const DAY = 24 * 60 * 60 * 1000
export const SEND_FROM_HOUR = 9
export const SEND_UNTIL_HOUR = 17
/** One a day for this long after the first nudge, then WEEKLY_AFTER a week. */
export const DAILY_FOR_DAYS = 7
export const WEEKLY_AFTER = 3
/** Setup nudges stop this long after the first one; "next lesson" this long after the last lesson. */
export const GIVE_UP_AFTER_DAYS = 42
/** A new account has just had the welcome email and the tour. */
export const NEW_ACCOUNT_QUIET_MS = 20 * 60 * 60 * 1000

export function localTime(at: Date, timeZone: string) {
  const parts = Object.fromEntries(new Intl.DateTimeFormat('en-US', {
    timeZone, year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', hourCycle: 'h23', weekday: 'short',
  }).formatToParts(at).map((part) => [part.type, part.value]))
  return { date: `${parts.year}-${parts.month}-${parts.day}`, hour: Number(parts.hour), weekday: parts.weekday }
}

/** Whole calendar days from one local date (YYYY-MM-DD) to another. */
function daysBetween(from: string, to: string) {
  return Math.round((Date.parse(to) - Date.parse(from)) / DAY)
}

/** The one thing this tutor most needs next, or null when there is nothing to say. */
export function chooseStep(facts: TutorFacts, weekday: string): NudgeStep | null {
  if (facts.owner && !facts.answeredQuestions) return 'setup_questions'
  if (facts.heldLessons === 0) {
    // An invited tutor's lessons are added by their admin.
    if (facts.upcomingLessons === 0) return facts.owner ? 'first_lesson' : null
    if (!facts.classroomChecked) return 'classroom_check'
  } else if (facts.upcomingThisWeek === 0) {
    return 'next_lesson'
  }
  return weekday === 'Mon' && facts.upcomingThisWeek > 0 ? 'your_week' : null
}

export type NudgeDecision = { step: NudgeStep; angle: number } | null

export function decideNudge({ facts, history, now, timeZone, accountCreatedAt }: {
  facts: TutorFacts
  history: SentNudge[]
  now: Date
  timeZone: string
  accountCreatedAt: string
}): NudgeDecision {
  const today = localTime(now, timeZone)
  if (today.hour < SEND_FROM_HOUR || today.hour >= SEND_UNTIL_HOUR) return null
  if (now.getTime() - Date.parse(accountCreatedAt) < NEW_ACCOUNT_QUIET_MS) return null

  const step = chooseStep(facts, today.weekday)
  if (!step) return null

  const ages = history.map((nudge) => daysBetween(localTime(new Date(nudge.sentAt), timeZone).date, today.date))
  if (ages.includes(0)) return null
  const sinceFirst = ages.length ? Math.max(...ages) : 0
  if (sinceFirst >= DAILY_FOR_DAYS) {
    const thisWeek = ages.filter((age) => age < 7).length
    if (thisWeek >= WEEKLY_AFTER || ages.some((age) => age < 2)) return null
  }

  if ((step === 'setup_questions' || step === 'first_lesson' || step === 'classroom_check') && sinceFirst >= GIVE_UP_AFTER_DAYS) return null
  if (step === 'next_lesson' && facts.lastHeldAt && now.getTime() - Date.parse(facts.lastHeldAt) > GIVE_UP_AFTER_DAYS * DAY) return null

  // Each repeat of a step takes the next angle, so it never reads as the same nag.
  return { step, angle: history.filter((nudge) => nudge.step === step).length }
}
