import { redirect } from 'next/navigation'
import { appRole } from '@/lib/account-cookie'
import { serverActiveAccountApp } from '@/lib/server/server-account'
import { createClient } from '@/lib/supabase/server'

export default async function NotesPage() {
  const supabase = await createClient()
  const { data: claimsData, error } = await supabase.auth.getClaims()
  const claims = claimsData?.claims

  if (error || !claims) {
    redirect('/')
  }

  // Next.js Middleware handles role protection.
  const claimRole = String(claims.app_metadata?.kanvise_role || claims.app_metadata?.role || '')
  const role = appRole(claimRole, await serverActiveAccountApp())

  if (role !== "admin" && role !== "tutor") {
     redirect('/dashboard') // Students can't access this page yet, though they can fetch notes in their view.
  }

  // The course files page became the Resources library (15). Old links and bookmarks land there.
  redirect('/dashboard/resources')
}
