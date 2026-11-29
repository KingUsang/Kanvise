import { Suspense } from 'react'
import { SettingsClient } from '@/components/dashboard/settings/settings-client'

/** My profile is the first section of Settings (12 CFG-P); the account menu still links here. */
export default function ProfilePage() {
  return <Suspense><SettingsClient initialSection="profile" /></Suspense>
}
