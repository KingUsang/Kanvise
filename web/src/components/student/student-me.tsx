'use client'

import { useEffect, useState } from 'react'
import { useSearchParams } from 'next/navigation'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { ErrorState } from '@/components/dashboard/async-states'
import { SettingsSkeleton } from '@/components/dashboard/settings/settings-skeleton'
import { disableBrowserPush, enableBrowserPush, getBrowserPushState, type BrowserPushState } from '@/lib/push-notifications'
import { getCurrentAccessToken } from '@/lib/auth-session'
import { requestEmailChange } from '@/lib/settings-api'
import { uploadPublicImage } from '@/lib/settings-upload'
import {
  fetchNotificationSwitches, fetchStudentSettings, fetchStudentTutors, readTutorFilter, saveNotificationSwitches, saveStudentProfile,
  studentQueryKeys, writeTutorFilter, type NotificationSwitches,
} from '@/lib/student-app-api'
import { signOutStudent } from '@/lib/student-sign-out'
import { createClient } from '@/lib/supabase/client'
import { toast } from '@/lib/toast'
import { useActiveAccountId } from '@/lib/account-preference'
import { studentDashboardQueryKey } from './student-shell'
import { StudentMeView } from './student-me-view'

type InstallEvent = Event & { prompt(): Promise<void>; userChoice: Promise<{ outcome: 'accepted' | 'dismissed' }> }

function useInstall() {
  const [event, setEvent] = useState<InstallEvent | null>(null)
  // Read once on the first browser render; Me shows a skeleton until its data arrives, so nothing is hydrated from this.
  const [ios] = useState(() => {
    if (typeof window === 'undefined') return false
    const standalone = window.matchMedia?.('(display-mode: standalone)').matches || Boolean((navigator as Navigator & { standalone?: boolean }).standalone)
    return /iphone|ipad|ipod/i.test(navigator.userAgent) && !standalone
  })
  useEffect(() => {
    const capture = (next: Event) => { next.preventDefault(); setEvent(next as InstallEvent) }
    window.addEventListener('beforeinstallprompt', capture)
    return () => window.removeEventListener('beforeinstallprompt', capture)
  }, [])
  // Shown only when the phone can install Kanvise.
  if (event) return { ios: false, onInstall: () => { void event.prompt().then(() => event.userChoice).then(() => setEvent(null)).catch(() => undefined) } }
  if (ios) return { ios: true, onInstall: () => undefined }
  return null
}

function useDevicePush(accountId: string | null) {
  const [state, setState] = useState<BrowserPushState>('loading')
  const [working, setWorking] = useState(false)
  const [error, setError] = useState<string | null>(null)
  useEffect(() => {
    let live = true
    setState('loading')
    setError(null)
    void getCurrentAccessToken(createClient())
      .then((token) => token ? getBrowserPushState(token) : 'unavailable' as const)
      .then((next) => { if (live) setState(next) })
      .catch(() => { if (live) setState('unavailable') })
    return () => { live = false }
  }, [accountId])
  async function toggle() {
    setWorking(true)
    setError(null)
    try {
      const token = await getCurrentAccessToken(createClient())
      if (!token) throw new Error("Couldn't change notifications. Try again.")
      if (state === 'enabled') { await disableBrowserPush(token); setState('disabled') } else { await enableBrowserPush(token); setState('enabled') }
    } catch {
      setError("Couldn't change notifications. Try again.")
    } finally {
      setWorking(false)
    }
  }
  return { state, working, error, onToggle: () => void toggle() }
}

/** SA-10 Me. */
export function StudentMe() {
  const queryClient = useQueryClient()
  const accountId = useActiveAccountId()
  const params = useSearchParams()
  const [pendingEmail, setPendingEmail] = useState<string | null>(null)
  const [selectedTutor, setSelectedTutor] = useState<string | null>(() => (typeof window === 'undefined' ? null : readTutorFilter()))
  const settingsKey = studentQueryKeys.settings(accountId)
  const switchesKey = studentQueryKeys.switches(accountId)
  const tutorsKey = studentQueryKeys.tutors(accountId)
  const settings = useQuery({ queryKey: settingsKey, queryFn: fetchStudentSettings })
  const switches = useQuery({ queryKey: switchesKey, queryFn: fetchNotificationSwitches })
  const tutors = useQuery({ queryKey: tutorsKey, queryFn: fetchStudentTutors })
  const install = useInstall()
  const device = useDevicePush(accountId)

  useEffect(() => { if (params?.get('email') === 'confirmed') toast.success('Your email has changed.') }, [params])

  if (settings.isPending || switches.isPending) return <div className="mx-auto w-full max-w-3xl px-dashboard-gutter py-6"><SettingsSkeleton /></div>
  if (settings.isError || !settings.data || switches.isError || !switches.data) {
    return <div className="mx-auto w-full max-w-3xl px-dashboard-gutter py-8"><ErrorState message="We couldn't load Me." onRetry={() => { void settings.refetch(); void switches.refetch() }} /></div>
  }
  const profile = settings.data.profile

  async function changePassword(current: string, next: string) {
    const supabase = createClient()
    const signedIn = await supabase.auth.signInWithPassword({ email: profile.email, password: current })
    if (signedIn.error) throw new Error(signedIn.error.status && signedIn.error.status >= 500 ? "Couldn't save. Try again." : 'WRONG_PASSWORD')
    const updated = await supabase.auth.updateUser({ password: next })
    if (updated.error) throw new Error(updated.error.message || "Couldn't save. Try again.")
  }

  return (
    <StudentMeView
      profile={profile}
      email={profile.email}
      pendingEmail={pendingEmail}
      onSaveProfile={async (values) => {
        const saved = await saveStudentProfile({ first_name: values.first_name, last_name: values.last_name, ...(values.phone === undefined ? {} : { phone: values.phone }), timezone: values.timezone })
        queryClient.setQueryData(settingsKey, (current: typeof settings.data) => current ? { ...current, profile: { ...current.profile, ...saved } } : current)
        await queryClient.invalidateQueries({ queryKey: studentDashboardQueryKey(accountId) })
        toast.success('Saved.')
      }}
      onPhoto={async (file) => {
        const url = await uploadPublicImage('profile_photo', profile.id, file)
        queryClient.setQueryData(settingsKey, (current: typeof settings.data) => current ? { ...current, profile: { ...current.profile, profile_photo_url: url } } : current)
      }}
      onChangeEmail={async (input) => { await requestEmailChange(input); setPendingEmail(input.new_email.toLowerCase()); toast.info('We sent a link to the new address.') }}
      onChangePassword={changePassword}
      switches={switches.data}
      onSwitch={async (patch: Partial<NotificationSwitches>) => {
        await saveNotificationSwitches(patch)
        queryClient.setQueryData(switchesKey, (current: NotificationSwitches | undefined) => current ? { ...current, ...patch } : current)
      }}
      device={device}
      tutors={tutors.data ?? []}
      selectedTutor={selectedTutor}
      onSelectTutor={(schoolId) => { setSelectedTutor(schoolId); writeTutorFilter(schoolId) }}
      install={install}
      onSignOut={() => void signOutStudent()}
    />
  )
}
