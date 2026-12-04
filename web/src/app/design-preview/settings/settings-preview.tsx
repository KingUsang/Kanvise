'use client'

import { useState, type ReactNode } from 'react'
import { ErrorState } from '@/components/dashboard/async-states'
import { DataSection, DeleteStudentDataDialog, type DataApi } from '@/components/dashboard/settings/data-section'
import { GeneralSection } from '@/components/dashboard/settings/general-section'
import { KaviSection } from '@/components/dashboard/settings/kavi-section'
import type { KaviAccountSettings } from '@/lib/kavi/types'
import { NotificationsSection } from '@/components/dashboard/settings/notifications-section'
import { ProfileSection } from '@/components/dashboard/settings/profile-section'
import { ChangeEmailDialog, SecuritySection } from '@/components/dashboard/settings/security-section'
import { SettingsSkeleton } from '@/components/dashboard/settings/settings-skeleton'
import { SettingsView } from '@/components/dashboard/settings/settings-view'
import { LessonsSection, TeachSection } from '@/components/dashboard/settings/teach-and-lessons-sections'
import type { AccountSettings, MyProfile, NotificationSettingRow, StudentChoice, TeachingAnswers } from '@/lib/settings-api'
import type { BrowserPushState } from '@/lib/push-notifications'
import type { SettingsRow, SettingsSectionId } from '@/lib/settings-catalogue'
import { ShellPreview } from '../shell/shell-preview'

type Role = 'admin' | 'independent' | 'tutor'

const noop = () => undefined
const resolved = () => Promise.resolve()

const PROFILE: MyProfile = {
  id: 'me', first_name: 'Chidi', last_name: 'Okafor', email: 'chidi.okafor@example.com', bio: 'Maths and physics tutor for 9 years.',
  display_name: 'Mr Okafor', whatsapp_number: '+2348012345678', timezone: 'Africa/Lagos', profile_photo_url: null,
}
const SETTINGS: AccountSettings = {
  default_lesson_minutes: 60, classroom_opens_minutes: 15, remind_students_24h: false, end_lessons_automatically: true, auto_end_minutes: 10,
  record_lessons: true, students_can_watch_recordings: true, keep_recordings_days: 90,
  name: 'Science Students Academy', logo_url: null, country: 'NG', currency: 'NGN', timezone: 'Africa/Lagos',
}
const INDEPENDENT_NAME = 'Alex Thompson Tutoring'
const TEACHING: TeachingAnswers = { audience: 'children_teens', class_format: 'both', subjects: ['Maths', 'Physics'] }
const CASEY: StudentChoice = { id: 'casey', name: 'Casey Davis', email: 'casey.davis@example.com' }
const NOTIFICATION_ROWS: NotificationSettingRow[] = [
  { key: 'lesson_not_started', title: "My lesson hasn't started on time", email_label: 'late lesson', channels: ['push', 'email'], note: 'When a lesson you teach is 5 minutes late and nobody has joined.', push: true, email: true },
  { key: 'lesson_reminders', title: 'Lesson reminder before my lesson', email_label: 'lesson reminder', channels: ['push', 'email'], note: '30 minutes before each lesson you teach.', push: true, email: true },
  { key: 'student_waiting', title: 'A student is waiting for my lesson', email_label: null, channels: ['push'], note: 'When a student is in the classroom before you.', push: true, email: null },
]

const api = (over: Partial<DataApi> = {}): DataApi => ({
  search: async () => [CASEY],
  preview: async () => ({ student: { id: CASEY.id, name: CASEY.name }, counts: { notes: 4, courses: 2, homework: 12, quizzes: 3 } }),
  download: resolved,
  remove: resolved,
  ...over,
})

const SECTION_OF: Record<string, SettingsSectionId> = {
  'cfg-p': 'profile', 'cfg-s': 'security', 'cfg-n': 'notifications', 'cfg-t': 'teach', 'cfg-l': 'lessons', 'cfg-a': 'general', 'cfg-d': 'data', 'cfg-k': 'kavi',
}

function pushStateFor(state: string): BrowserPushState {
  const value = state.replace('cfg-n-', '')
  if (value === 'error') return 'unavailable'
  if (value === 'blocked' || value === 'unsupported' || value === 'enabled' || value === 'loading' || value === 'unavailable') return value
  return 'disabled'
}

const KAVI_SETTINGS: KaviAccountSettings = { writing_style: 'structured', language: 'en-GB', level_scheme: 'jss_ss', audience: 'children_teens', draft_lesson_summaries: true, dashboard_suggestions: true, read_handed_in_work: false }

function sectionFor(state: string): SettingsSectionId | null {
  if (state === 'cfg-list') return null
  const key = Object.keys(SECTION_OF).find((id) => state === id || state.startsWith(`${id}-`))
  if (key) return SECTION_OF[key]
  if (state === 'cfg-highlight') return 'lessons'
  return 'profile'
}

function Frame({ role, children }: { role: Role; children: ReactNode }) {
  return (
    <ShellPreview
      options={{ role, rail: false, long: false, read: true, pending: 0, signedOut: false, path: '/dashboard/settings', badge: '0' }}
      content={children}
    />
  )
}

/** Settings states (12), one URL per state ID, for screenshots and tests. */
export function SettingsPreview({ role, state }: { role: Role; state: string }) {
  const isAdmin = role !== 'tutor'
  const [section, setSection] = useState<SettingsSectionId | null>(sectionFor(state))
  const [query, setQuery] = useState(state === 'cfg-search' ? 'record' : state === 'cfg-search-empty' ? 'zoom' : '')
  const settings = { ...SETTINGS, name: role === 'independent' ? INDEPENDENT_NAME : SETTINGS.name }
  const pickRow = (row: SettingsRow) => { setQuery(''); setSection(row.section) }

  let content: ReactNode
  if (state === 'cfg-loading') content = <SettingsSkeleton />
  else if (state === 'cfg-error') content = <ErrorState size="card" message="We couldn't load your settings." onRetry={noop} />
  else {
    const active = section ?? 'profile'
    if (active === 'profile') content = <ProfileSection profile={PROFILE} onSave={resolved} onPhoto={resolved} />
    else if (active === 'security') {
      content = (
        <>
          <SecuritySection
            email={PROFILE.email ?? ''}
            pendingEmail={state === 'cfg-s-email-sent' ? 'chidi@newschool.example.com' : null}
            onChangeEmail={resolved}
            onChangePassword={resolved}
            onSignOutOthers={resolved}
          />
          {state === 'cfg-s-email-wrong' ? (
            <ChangeEmailDialog open email={PROFILE.email ?? ''} onClose={noop} onSend={() => Promise.reject(Object.assign(new Error('wrong'), { code: 'WRONG_PASSWORD' }))} />
          ) : state === 'cfg-s-email' ? (
            <ChangeEmailDialog open email={PROFILE.email ?? ''} onClose={noop} onSend={resolved} />
          ) : null}
        </>
      )
    } else if (active === 'notifications') content = <NotificationsSection rows={NOTIFICATION_ROWS} save={resolved} browserPushState={pushStateFor(state)} browserPushError={state === 'cfg-n-error' ? 'load' : state === 'cfg-n-save-error' ? 'save' : null} />
    else if (active === 'teach') content = <TeachSection teaching={TEACHING} save={resolved} />
    else if (active === 'lessons') content = <LessonsSection settings={settings} save={resolved} highlight={state === 'cfg-highlight' ? 'record-lessons' : null} />
    else if (active === 'kavi') content = <KaviSection settings={KAVI_SETTINGS} canManageSettings={isAdmin} save={resolved} />
    else if (active === 'general') content = <GeneralSection settings={settings} onSave={resolved} onLogo={resolved} showTeamLink={role === 'admin'} />
    else {
      content = (
        <>
          <DataSection api={api()} />
          {state.startsWith('cfg-d-delete') ? (
            <DeleteStudentDataDialog
              open
              student={CASEY}
              api={api()}
              initialFailure={state === 'cfg-d-delete-error' ? "We couldn't delete the data. Nothing was deleted. Try again." : undefined}
              onClose={noop}
              onDeleted={noop}
              initialTyped={state === 'cfg-d-delete' ? '' : CASEY.name}
            />
          ) : null}
        </>
      )
    }
  }

  return (
    <Frame role={role}>
      <SettingsView isAdmin={isAdmin} section={section} onSelect={setSection} query={query} onQuery={setQuery} onPickRow={pickRow}>
        {content}
      </SettingsView>
    </Frame>
  )
}
