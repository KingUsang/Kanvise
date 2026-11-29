import { supabase } from './supabase'

/**
 * The `school_id` claim in the Auth user's app_metadata is only a redirect
 * hint for the web app ("this person has an account"). It is never used for
 * authorisation: every API request resolves the account from the person's
 * active membership. This keeps the hint pointing at a real account.
 *
 * Reads the Auth user first so the other app_metadata keys are kept. Returns
 * false (and logs) when the hint could not be written; callers continue,
 * because a stale hint only changes where the web app redirects.
 */
export async function syncSignInHint(
  label: string,
  authId: string | null | undefined,
  schoolId: string | null,
  options: { onlyIfEmpty?: boolean } = {},
): Promise<boolean> {
  if (!authId) return true
  try {
    const { data, error: lookupError } = await supabase.auth.admin.getUserById(authId)
    if (lookupError || !data?.user) {
      console.error(`[${label}] Sign-in hint lookup failed`, { message: lookupError?.message || 'user not found' })
      return false
    }
    const appMetadata = (data.user.app_metadata || {}) as Record<string, unknown>
    if (options.onlyIfEmpty && appMetadata.school_id) return true
    if ((appMetadata.school_id ?? null) === schoolId) return true
    const { error } = await supabase.auth.admin.updateUserById(authId, { app_metadata: { ...appMetadata, school_id: schoolId } })
    if (error) {
      console.error(`[${label}] Sign-in hint update failed`, { message: error.message })
      return false
    }
    return true
  } catch (error) {
    console.error(`[${label}] Sign-in hint update threw`, { message: error instanceof Error ? error.message : 'unknown' })
    return false
  }
}
