import { redirect } from 'next/navigation'
import { appRole } from '@/lib/account-cookie'
import { serverActiveAccountApp } from '@/lib/server/server-account'
import { createClient } from '@/lib/supabase/server'

export default async function LegacyAccountSetupPage() {
  const supabase = await createClient()
  const { data: { user } } = await supabase.auth.getUser()
  if (!user) redirect('/auth/login?redirect=%2Faccount%2Fsetup')
  const claimRole = String(user.app_metadata?.kanvise_role || user.app_metadata?.role || '')
  const role = appRole(claimRole, await serverActiveAccountApp())
  redirect(role === 'student' ? '/dashboard/student/me' : role === 'admin' ? '/dashboard/settings' : '/dashboard/profile')
}
