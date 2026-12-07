import { supabase } from './supabase'
import type { AccountContext } from '../types'

const db = supabase as any

export type TourKind = 'independent' | 'agency_owner' | 'invited_admin' | 'invited_tutor' | 'none'

export const TOUR_EVENTS = ['welcome_seen', 'hidden', 'shown_again', 'finished'] as const
export type TourEvent = (typeof TOUR_EVENTS)[number]

/**
 * Which tour this person gets in this account (23 onboarding tour). The owner
 * has none until Kavi's questions are answered; those come first.
 */
export function tourKind({ role, owner, answered, accountType }: {
  role: string
  owner: boolean
  answered: boolean
  accountType: 'independent' | 'centre'
}): TourKind {
  if (role === 'tutor') return 'invited_tutor'
  if (role !== 'admin') return 'none'
  if (!owner) return accountType === 'centre' ? 'invited_admin' : 'none'
  if (!answered) return 'none'
  return accountType === 'independent' ? 'independent' : 'agency_owner'
}

/** What an event writes. Showing the tour again brings back the getting-started card only. */
export function tourEventPatch(event: TourEvent, now = new Date().toISOString()) {
  if (event === 'welcome_seen') return { welcome_seen_at: now }
  if (event === 'hidden') return { hidden_at: now }
  if (event === 'finished') return { finished_at: now }
  return { hidden_at: null }
}

export async function loadTourState(schoolId: string, personId: string) {
  const { data, error } = await db.from('onboarding_tour_state')
    .select('welcome_seen_at, hidden_at, finished_at, classroom_checked_at')
    .eq('school_id', schoolId).eq('person_id', personId).maybeSingle()
  return { state: data ?? null, error }
}

export async function saveTourState(account: Pick<AccountContext, 'id'>, personId: string, patch: Record<string, unknown>) {
  const { error } = await db.from('onboarding_tour_state')
    .upsert({ school_id: account.id, person_id: personId, ...patch, updated_at: new Date().toISOString() }, { onConflict: 'school_id,person_id' })
  return error
}
