import { describe, expect, it, vi } from 'vitest'

vi.mock('./supabase', () => ({ supabase: {} }))

import { tourEventPatch, tourKind } from './onboarding-tour'

describe('tourKind', () => {
  const base = { role: 'admin', owner: true, answered: true, accountType: 'independent' as const }

  it('gives each person the tour for their place in the account', () => {
    expect(tourKind(base)).toBe('independent')
    expect(tourKind({ ...base, accountType: 'centre' })).toBe('agency_owner')
    expect(tourKind({ ...base, accountType: 'centre', owner: false })).toBe('invited_admin')
    expect(tourKind({ ...base, role: 'tutor', owner: false })).toBe('invited_tutor')
  })

  it('shows nothing to students, or to an owner who has not answered the questions', () => {
    expect(tourKind({ ...base, role: 'student' })).toBe('none')
    expect(tourKind({ ...base, answered: false })).toBe('none')
    expect(tourKind({ ...base, owner: false })).toBe('none')
  })
})

describe('tourEventPatch', () => {
  it('records what happened, and a replay only brings the card back', () => {
    expect(tourEventPatch('hidden', 'now')).toEqual({ hidden_at: 'now' })
    expect(tourEventPatch('shown_again', 'now')).toEqual({ hidden_at: null })
  })
})
