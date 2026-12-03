import { Suspense } from 'react'
import { SettingsClient } from '@/components/dashboard/settings/settings-client'

export default function SettingsPage() {
  return <Suspense><SettingsClient /></Suspense>
}
