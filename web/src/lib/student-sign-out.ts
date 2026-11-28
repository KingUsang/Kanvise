import { createBrowserClient } from '@supabase/ssr'
import { clearActiveAccountId } from '@/lib/account-preference'
import { detachBrowserPushOnLogout } from '@/lib/push-notifications'

/** Signs the student out on this device and returns to the sign-in page. */
export async function signOutStudent() {
  const supabase = createBrowserClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!)
  const { data: sessionData } = await supabase.auth.getSession()
  await detachBrowserPushOnLogout(sessionData.session?.access_token)
  await supabase.auth.signOut()
  clearActiveAccountId()
  // A full page load clears everything held for the signed-in student.
  // eslint-disable-next-line @next/next/no-location-assign-relative-destination
  window.location.href = '/auth/login'
}
