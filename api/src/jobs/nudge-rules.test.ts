import { describe, expect, it } from 'vitest'
import { chooseStep, decideNudge, type SentNudge, type TutorFacts } from './nudge-rules'
import { nudgeCopy } from '../emails/templates/nudge'
import { renderEmail } from '../emails/render-email'
import { NUDGE_STEPS } from './nudge-rules'

const facts = (patch: Partial<TutorFacts> = {}): TutorFacts => ({
  owner: true, answeredQuestions: true, upcomingLessons: 0, upcomingThisWeek: 0,
  heldLessons: 0, lastHeldAt: null, classroomChecked: false, ...patch,
})

// Wednesday 9 December 2026, 10:00 in Lagos.
const now = new Date('2026-12-09T09:00:00Z')
const daysAgo = (days: number, step: SentNudge['step'] = 'first_lesson'): SentNudge => ({ step, sentAt: new Date(now.getTime() - days * 86_400_000).toISOString() })
const decide = (history: SentNudge[] = [], patch: Partial<TutorFacts> = {}, at = now) =>
  decideNudge({ facts: facts(patch), history, now: at, timeZone: 'Africa/Lagos', accountCreatedAt: '2026-10-01T00:00:00Z' })

describe('chooseStep', () => {
  it('picks the first thing still missing', () => {
    expect(chooseStep(facts({ answeredQuestions: false }), 'Wed')).toBe('setup_questions')
    expect(chooseStep(facts(), 'Wed')).toBe('first_lesson')
    expect(chooseStep(facts({ upcomingLessons: 1, upcomingThisWeek: 1 }), 'Wed')).toBe('classroom_check')
    expect(chooseStep(facts({ heldLessons: 1 }), 'Wed')).toBe('next_lesson')
  })

  it('says nothing to a tutor who is on track, except on Monday', () => {
    const active = facts({ heldLessons: 1, upcomingLessons: 2, upcomingThisWeek: 2 })
    expect(chooseStep(active, 'Wed')).toBeNull()
    expect(chooseStep(active, 'Mon')).toBe('your_week')
  })

  it('never asks an invited tutor to set the account up', () => {
    expect(chooseStep(facts({ owner: false, answeredQuestions: false }), 'Wed')).toBeNull()
  })
})

describe('decideNudge', () => {
  it('sends daily in the first week, once a day, rotating the wording', () => {
    expect(decide([daysAgo(1), daysAgo(2)])).toEqual({ step: 'first_lesson', angle: 2 })
    expect(decide([daysAgo(0)])).toBeNull()
  })

  it('drops to three a week after the first week', () => {
    expect(decide([daysAgo(8), daysAgo(1)])).toBeNull()
    expect(decide([daysAgo(8), daysAgo(2), daysAgo(4)])).not.toBeNull()
    expect(decide([daysAgo(8), daysAgo(2), daysAgo(4), daysAgo(6)])).toBeNull()
  })

  it('stops chasing after six weeks', () => {
    expect(decide([daysAgo(43)])).toBeNull()
    expect(decide([], { heldLessons: 1, lastHeldAt: daysAgo(43).sentAt })).toBeNull()
  })

  it('keeps to daytime and leaves brand new accounts alone', () => {
    expect(decide([], {}, new Date('2026-12-09T05:00:00Z'))).toBeNull()
    expect(decide([], {}, new Date('2026-12-09T18:00:00Z'))).toBeNull()
    expect(decideNudge({ facts: facts(), history: [], now, timeZone: 'Africa/Lagos', accountCreatedAt: '2026-12-09T01:00:00Z' })).toBeNull()
  })

  it('has wording for any number of repeats', () => {
    expect(nudgeCopy('first_lesson', 4).subject).toBe(nudgeCopy('first_lesson', 0).subject)
  })
})

describe('the nudge email', () => {
  it.each(NUDGE_STEPS)('renders %s with its link and an unsubscribe link', async (step) => {
    const rendered = await renderEmail('early_access_nudge', {
      firstName: 'Ada', step, angle: 0, lessonCount: 3, actionUrl: 'https://kanvise.com/dashboard/lessons?new=1',
    }, 'https://kanvise.com/logo.png', { unsubscribe: { pageUrl: 'https://kanvise.com/unsubscribe?token=abc', oneClickUrl: null } })
    expect(rendered.html).toContain('https://kanvise.com/dashboard/lessons?new=1')
    expect(rendered.html).toContain('Unsubscribe')
    expect(rendered.text).toContain('Hey Ada!')
    expect(rendered.subject.length).toBeGreaterThan(5)
    expect(rendered.html).not.toContain('{lessons}')
  })
})
