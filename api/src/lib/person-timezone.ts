import { z } from 'zod'
import { supabase } from './supabase'
import { isValidTimezone } from './reporting-period'

const db = supabase as any

/**
 * The time zone a student's browser reports when they book, pay or join. Optional everywhere: an older page, or a
 * browser that reports nothing, still books. An unknown name is dropped rather than refused.
 */
export const browserTimezoneField = z.string().trim().max(64).optional()
  .transform((value) => (isValidTimezone(value) ? value : undefined))

/**
 * Saves a student's browser time zone on their person record, so emails can be written in their own time.
 * Someone who signs in sets their zone in Settings, so a saved zone on a signed-in account is left alone. A person with
 * no sign-in (a link student or booking guest) takes the latest browser zone. Never throws: a booking, payment or join
 * must not fail because of it.
 */
export async function saveBrowserTimezone(personId: string | null | undefined, timezone: string | null | undefined) {
  if (!personId || !isValidTimezone(timezone)) return false
  // Only a real change is written, so a page that reports its zone on every heartbeat costs no write.
  try {
    const { error } = await db.from('user_profiles').update({ timezone })
      .eq('id', personId).or(`timezone.is.null,and(supabase_auth_id.is.null,timezone.neq."${timezone}")`)
    if (error) throw error
    return true
  } catch (cause) {
    console.warn('person.timezone_save_failed', { person_id: personId, message: cause instanceof Error ? cause.message : (cause as any)?.message || 'unknown' })
    return false
  }
}
