'use client'

import { useCallback, useEffect, useMemo, useState } from 'react'
import { useRouter, useSearchParams } from 'next/navigation'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { ErrorState, PageLoadingState } from '@/components/dashboard/async-states'
import { useActiveAccountId } from '@/lib/account-preference'
import { dashboardQueryKeys, useDashboardSession } from '@/lib/dashboard-session'
import { createClient } from '@/lib/supabase/client'
import {
  deleteStudentData,
  downloadRequestedExport,
  requestStudentDataExport,
  fetchAccountSettings,
  fetchDeletionPreview,
  fetchMyProfile,
  requestEmailChange,
  saveAccountSettings,
  fetchNotificationSettings,
  saveNotificationSetting,
  saveMyProfile,
  saveTeaching,
  searchStudentsForData,
  type AccountSettings,
  type TeachingAnswers,
} from '@/lib/settings-api'
import { isSettingsSectionId, visibleSettingsSections, type SettingsRow, type SettingsSectionId } from '@/lib/settings-catalogue'
import { useKaviAvailability, useSaveKaviSettings } from '@/lib/kavi/hooks'
import { uploadPublicImage } from '@/lib/settings-upload'
import { toast } from '@/lib/toast'
import { DataSection, type DataApi } from './data-section'
import { AvailabilitySection } from './availability-section'
import { GeneralSection } from './general-section'
import { KaviSection } from './kavi-section'
import { ProfileSection } from './profile-section'
import { SecuritySection } from './security-section'
import { SettingsSkeleton } from './settings-skeleton'
import { SettingsView } from './settings-view'
import { LessonsSection, TeachSection } from './teach-and-lessons-sections'
import { NotificationsSection } from './notifications-section'

const HIGHLIGHT_MS = 2000

const dataApi: DataApi = {
  search: searchStudentsForData,
  preview: fetchDeletionPreview,
  requestExport: requestStudentDataExport,
  remove: deleteStudentData,
}

/** The Settings page (12). `initialSection` opens one section when the URL has none, for /dashboard/profile. */
export function SettingsClient({ initialSection }: { initialSection?: SettingsSectionId }) {
  const router = useRouter()
  const params = useSearchParams()
  const queryClient = useQueryClient()
  const accountId = useActiveAccountId()
  const session = useDashboardSession()
  const caps = session.data?.capabilities
  const isAdmin = Boolean(caps?.isAdmin)
  const isAgency = caps?.organisationType === 'centre'

  const kavi = useKaviAvailability(isAdmin)
  const saveKaviMutation = useSaveKaviSettings()
  const showKavi = kavi.data?.configured !== false

  const requested = params.get('section')
  const visible = useMemo(() => new Set(visibleSettingsSections(isAdmin, showKavi).map((section) => section.id)), [isAdmin, showKavi])
  const asked = isSettingsSectionId(requested) ? requested : initialSection ?? null
  const section = asked && visible.has(asked) ? asked : null
  const rowParam = params.get('row')
  const [query, setQuery] = useState('')
  const highlight = rowParam
  const [pendingEmail, setPendingEmail] = useState<string | null>(null)

  const profile = useQuery({ queryKey: ['settings', 'profile', accountId], queryFn: fetchMyProfile, enabled: !session.isPending })
  const account = useQuery({ queryKey: ['settings', 'account', accountId], queryFn: fetchAccountSettings, enabled: isAdmin })
  const notifications = useQuery({ queryKey: ['settings', 'notifications', accountId], queryFn: fetchNotificationSettings, enabled: !session.isPending && Boolean(caps) })

  const go = useCallback((next: SettingsSectionId | null, row?: string) => {
    const search = new URLSearchParams()
    if (next) search.set('section', next)
    if (row) search.set('row', row)
    router.replace(`/dashboard/settings${search.size ? `?${search}` : ''}`, { scroll: false })
  }, [router])

  // A search result or a link from the global search highlights its row for two seconds.
  useEffect(() => {
    if (!rowParam) return
    const scroll = setTimeout(() => document.getElementById(`row-${rowParam}`)?.scrollIntoView({ behavior: 'smooth', block: 'center' }), 50)
    const clear = setTimeout(() => go(section), HIGHLIGHT_MS)
    return () => { clearTimeout(scroll); clearTimeout(clear) }
  }, [rowParam, section, go])

  useEffect(() => {
    if (params.get('email') === 'confirmed') toast.success('Your email has changed.')
  }, [params])

  const exportId = params.get('export')
  useEffect(() => {
    if (!exportId || session.isPending || !caps) return
    let active = true
    downloadRequestedExport(exportId).then((result) => {
      if (active) window.location.assign(result.data.url)
    }).catch(() => {
      if (active) toast.error('We couldn\'t open that export. Request a new one.')
    })
    return () => { active = false }
  }, [exportId, session.isPending, caps])

  const refreshAccount = () => queryClient.invalidateQueries({ queryKey: ['settings', 'account', accountId] })
  const refreshSession = () => queryClient.invalidateQueries({ queryKey: dashboardQueryKeys.capabilities })

  const saveSettings = useCallback(async (patch: Partial<AccountSettings>) => {
    await saveAccountSettings(patch)
    await refreshAccount()
    // The dashboard reads the classroom-open minutes and the name from the same place.
    await queryClient.invalidateQueries({ queryKey: dashboardQueryKeys.summary })
    if (patch.name !== undefined || patch.logo_url !== undefined) await refreshSession()
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [accountId, queryClient])

  const saveTeachingAnswers = useCallback(async (patch: Partial<TeachingAnswers>) => {
    await saveTeaching(patch)
    await refreshAccount()
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [accountId, queryClient])

  const saveNotification = useCallback(async (rowKey: string, channel: 'push' | 'email', value: boolean) => {
    await saveNotificationSetting(rowKey, channel, value)
    await queryClient.invalidateQueries({ queryKey: ['settings', 'notifications', accountId] })
  }, [accountId, queryClient])

  const pickRow = (row: SettingsRow) => { setQuery(''); go(row.section, row.id) }

  async function changePassword(current: string, next: string) {
    const email = profile.data?.email
    if (!email) throw new Error("Couldn't save. Try again.")
    const supabase = createClient()
    const signedIn = await supabase.auth.signInWithPassword({ email, password: current })
    if (signedIn.error) throw new Error(signedIn.error.status && signedIn.error.status >= 500 ? "Couldn't save. Try again." : 'WRONG_PASSWORD')
    const updated = await supabase.auth.updateUser({ password: next })
    if (updated.error) throw new Error(updated.error.message || "Couldn't save. Try again.")
  }

  async function signOutOthers() {
    const { error } = await createClient().auth.signOut({ scope: 'others' })
    if (error) throw error
  }

  if (session.isPending || (profile.isPending && !profile.data)) {
    return <div className="mx-auto w-full max-w-[1100px]"><SettingsSkeleton /></div>
  }

  let content: React.ReactNode
  const active: SettingsSectionId = section ?? (visibleSettingsSections(isAdmin, showKavi)[0]?.id ?? 'profile')
  const accountLoading = isAdmin && !account.data && !account.isError
  if (active === 'kavi') {
    if (kavi.isPending && !kavi.data) content = <SettingsSkeleton />
    else if (kavi.isError || !kavi.data) content = <ErrorState size="card" message="We couldn't load Kavi settings." onRetry={() => void kavi.refetch()} />
    else {
      content = (
        <KaviSection
          settings={kavi.data.settings}
          canManageSettings={kavi.data.can_manage_settings}
          save={(patch) => saveKaviMutation.mutateAsync(patch)}
          highlight={highlight}
        />
      )
    }
  } else if (active === 'profile' || active === 'security') {
    if (profile.isError || !profile.data) content = <ErrorState size="card" message="We couldn't load your profile." onRetry={() => void profile.refetch()} />
    else if (active === 'profile') {
      const mine = profile.data
      content = (
        <ProfileSection
          key={`${mine.first_name}|${mine.last_name}|${mine.display_name}|${mine.bio}|${mine.timezone}|${mine.whatsapp_number}`}
          profile={mine}
          highlight={highlight}
          onSave={async (values) => {
            await saveMyProfile({
              first_name: values.first_name, last_name: values.last_name, display_name: values.display_name,
              bio: values.bio, timezone: values.timezone, whatsapp_number: values.whatsapp_number,
            })
            await profile.refetch()
            await refreshSession()
            toast.success('Profile saved.')
          }}
          onPhoto={async (file) => {
            await uploadPublicImage('profile_photo', mine.id, file)
            await profile.refetch()
            await refreshSession()
          }}
        />
      )
    } else {
      content = (
        <SecuritySection
          email={profile.data.email ?? ''}
          pendingEmail={pendingEmail}
          highlight={highlight}
          onChangeEmail={async (input) => { await requestEmailChange(input); setPendingEmail(input.new_email.toLowerCase()); toast.info('We sent a link to the new address.') }}
          onChangePassword={changePassword}
          onSignOutOthers={signOutOthers}
        />
      )
    }
  } else if (active === 'notifications') {
    if (notifications.isPending && !notifications.data) content = <SettingsSkeleton />
    else if (notifications.isError || !notifications.data) content = <ErrorState size="card" message="We couldn't load your notification settings." onRetry={() => void notifications.refetch()} />
    else content = <NotificationsSection rows={notifications.data.rows} save={saveNotification} />
  } else if (active === 'availability') {
    content = <AvailabilitySection />
  } else if (accountLoading || account.isPending) {
    content = <SettingsSkeleton />
  } else if (account.isError || !account.data) {
    content = <ErrorState size="card" message="We couldn't load your settings." onRetry={() => void account.refetch()} />
  } else if (active === 'teach') {
    content = <TeachSection teaching={account.data.teaching} save={saveTeachingAnswers} highlight={highlight} />
  } else if (active === 'lessons') {
    content = <LessonsSection settings={account.data.settings} save={saveSettings} highlight={highlight} />
  } else if (active === 'general') {
    const current = account.data.settings
    content = (
      <GeneralSection
        key={`${current.name}|${current.country}|${current.currency}|${current.timezone}`}
        settings={current}
        showTeamLink={isAgency}
        highlight={highlight}
        onSave={async (patch) => { await saveSettings(patch); toast.success('Settings saved.') }}
        onLogo={async (file) => { await uploadPublicImage('logo', accountId ?? '', file); await refreshAccount(); await refreshSession() }}
      />
    )
  } else {
    content = <DataSection api={dataApi} highlight={highlight} onDeleted={(name) => toast.success(`${name}'s data was deleted.`)} />
  }

  if (!caps) return <PageLoadingState label="Loading settings" />
  return (
    <SettingsView isAdmin={isAdmin} showKavi={showKavi} section={section} onSelect={(next) => { setQuery(''); go(next) }} query={query} onQuery={setQuery} onPickRow={pickRow}>
      {content}
    </SettingsView>
  )
}
