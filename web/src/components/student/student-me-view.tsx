'use client'

/* Profile photos are served from the configured object-storage domain. */
/* eslint-disable @next/next/no-img-element */
import Link from 'next/link'
import { useRef, useState } from 'react'
import { Bell, BellOff, Camera, Download, Loader2, LogOut, Share2 } from 'lucide-react'
import { FeedbackDialog } from '@/components/feedback/feedback-dialog'
import { SaveFooter, SettingRow, SettingsCard, AutoToggleRow } from '@/components/dashboard/settings/setting-controls'
import { SecuritySection } from '@/components/dashboard/settings/security-section'
import { TimezonePicker } from '@/components/dashboard/settings/timezone-picker'
import { Button } from '@/components/ui/button'
import { Field, fieldControlClassName } from '@/components/ui/field'
import { phoneToSend, validateStudentForm } from '@/lib/student-form'
import type { BrowserPushState } from '@/lib/push-notifications'
import type { NotificationSwitches, StudentTutor } from '@/lib/student-app-api'
import type { StudentSettings } from '@/lib/student-settings'

export const LESSON_TIMES_LINE = 'Lesson times are shown in this timezone.'
export const ALL_TUTORS = 'All tutors'

type Profile = StudentSettings['profile']
type ProfileValues = { first_name: string; last_name: string; phone: string; timezone: string }
// The phone is sent only when the student changed it.
type ProfileSave = Omit<ProfileValues, 'phone'> & { phone?: string }

function valuesOf(profile: Profile): ProfileValues {
  return { first_name: profile.first_name ?? '', last_name: profile.last_name ?? '', phone: profile.phone ?? '', timezone: profile.timezone ?? '' }
}

function ProfileCard({ profile, onSave, onPhoto }: {
  profile: Profile
  onSave: (values: ProfileSave) => Promise<void>
  onPhoto: (file: File) => Promise<void>
}) {
  const saved = valuesOf(profile)
  const [values, setValues] = useState<ProfileValues>(saved)
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [phoneError, setPhoneError] = useState<string | null>(null)
  const [uploading, setUploading] = useState(false)
  const [photoError, setPhotoError] = useState<string | null>(null)
  const file = useRef<HTMLInputElement>(null)
  const dirty = (Object.keys(values) as Array<keyof ProfileValues>).some((key) => values[key].trim() !== saved[key])
  const set = (patch: Partial<ProfileValues>) => setValues((current) => ({ ...current, ...patch }))

  async function save() {
    setPhoneError(null)
    if (!values.first_name.trim() || !values.last_name.trim()) { setError('Add your first and last name.'); return }
    // A number the student did not touch is neither checked nor sent. An older number that does not fit
    // today's rules must not stop them saving their name or timezone.
    const phoneChanged = values.phone.trim() !== saved.phone
    const phoneProblem = phoneChanged ? validateStudentForm({ first_name: 'x', last_name: 'x', email: '', phone: values.phone }).phone : undefined
    if (phoneProblem) { setError(null); setPhoneError(phoneProblem); return }
    setSaving(true)
    setError(null)
    try {
      await onSave({
        first_name: values.first_name.trim(),
        last_name: values.last_name.trim(),
        ...(phoneChanged ? { phone: phoneToSend(values.phone) } : {}),
        timezone: values.timezone,
      })
    } catch (failure) {
      setError(failure instanceof Error ? failure.message : "Couldn't save. Try again.")
    } finally {
      setSaving(false)
    }
  }

  async function pick(chosen?: File) {
    if (!chosen) return
    setUploading(true)
    setPhotoError(null)
    try { await onPhoto(chosen) } catch (failure) { setPhotoError(failure instanceof Error ? failure.message : "We couldn't upload that image. Try again.") } finally {
      setUploading(false)
      if (file.current) file.current.value = ''
    }
  }

  return (
    <SettingsCard id="profile" title="Your details">
      <SettingRow id="photo" title="Photo" line="Your tutor sees it next to your name.">
        <div className="flex items-center gap-3">
          <span className="flex size-14 items-center justify-center overflow-hidden rounded-full bg-dashboard-highlight text-lg font-medium text-dashboard-primary">
            {profile.profile_photo_url ? <img src={profile.profile_photo_url} alt="Your photo" className="size-full object-cover" /> : (profile.first_name || '?').charAt(0).toUpperCase()}
          </span>
          <button type="button" disabled={uploading} onClick={() => file.current?.click()} className="inline-flex min-h-11 items-center gap-2 rounded-dashboard-control border border-dashboard-outline px-4 text-sm font-medium disabled:opacity-50">
            {uploading ? <Loader2 aria-hidden="true" className="size-4 animate-spin" /> : <Camera aria-hidden="true" className="size-4" />}{profile.profile_photo_url ? 'Change photo' : 'Upload photo'}
          </button>
          <input ref={file} type="file" accept="image/jpeg,image/png,image/webp" className="sr-only" aria-label="Choose a photo" onChange={(event) => void pick(event.target.files?.[0])} />
        </div>
        {photoError ? <p role="alert" className="basis-full text-dashboard-small text-dashboard-danger">{photoError}</p> : null}
      </SettingRow>
      <div className="grid gap-4 px-5 py-4 sm:grid-cols-2 sm:px-6">
        <Field label="First name"><input className={fieldControlClassName} value={values.first_name} onChange={(event) => set({ first_name: event.target.value })} maxLength={80} autoComplete="given-name" /></Field>
        <Field label="Last name"><input className={fieldControlClassName} value={values.last_name} onChange={(event) => set({ last_name: event.target.value })} maxLength={80} autoComplete="family-name" /></Field>
      </div>
      <div className="px-5 py-4 sm:px-6">
        <Field label="Phone (optional)" error={phoneError ?? undefined} hint="Your tutor can use it to message you on WhatsApp.">
          <input type="tel" inputMode="tel" className={fieldControlClassName} value={values.phone} onChange={(event) => set({ phone: event.target.value })} maxLength={32} autoComplete="tel" />
        </Field>
      </div>
      <div className="space-y-1 px-5 py-4 sm:px-6">
        <p className="text-sm font-medium text-dashboard-foreground">Timezone</p>
        <TimezonePicker value={values.timezone} onChange={(zone) => set({ timezone: zone })} />
        <p className="text-dashboard-small text-dashboard-muted">{LESSON_TIMES_LINE}</p>
      </div>
      <SaveFooter dirty={dirty} saving={saving} error={error} onSave={() => void save()} />
    </SettingsCard>
  )
}

const deviceText: Record<BrowserPushState, string> = {
  loading: 'Checking this device…',
  unsupported: 'This browser can\'t show notifications. On iPhone and iPad, add Kanvise to your Home Screen first.',
  blocked: 'Notifications are blocked. Allow them in your browser or device settings, then come back.',
  disabled: 'Turn on notifications to hear about lessons on this device.',
  enabled: 'This device will get your reminders, even when Kanvise is closed.',
  unavailable: 'Notifications are not available right now.',
}

export type StudentMeViewProps = {
  profile: Profile
  email: string
  pendingEmail?: string | null
  onSaveProfile: (values: ProfileSave) => Promise<void>
  onPhoto: (file: File) => Promise<void>
  onChangeEmail: (input: { new_email: string; current_password: string }) => Promise<void>
  onChangePassword: (current: string, next: string) => Promise<void>
  switches: NotificationSwitches
  onSwitch: (patch: Partial<NotificationSwitches>) => Promise<unknown>
  device?: { state: BrowserPushState; working: boolean; error?: string | null; onToggle: () => void } | null
  /** Only for students with more than one tutor or agency (D-05). */
  tutors: StudentTutor[]
  selectedTutor: string | null
  onSelectTutor: (schoolId: string | null) => void
  install?: { ios: boolean; onInstall: () => void } | null
  onSignOut: () => void
}

/** SA-10 Me. Report a concern joins Help when its page ships (07 CR-13, step 5). */
export function StudentMeView(props: StudentMeViewProps) {
  const { device, install, tutors } = props
  return (
    <div className="w-full max-w-3xl space-y-6 px-dashboard-gutter py-6 sm:py-8">
      <h1 className="text-dashboard-page-title font-medium text-dashboard-foreground md:text-dashboard-page-title-desktop">Me</h1>

      <ProfileCard key={`${props.profile.first_name}|${props.profile.last_name}|${props.profile.phone ?? ''}|${props.profile.timezone}`} profile={props.profile} onSave={props.onSaveProfile} onPhoto={props.onPhoto} />

      <SecuritySection
        email={props.email}
        pendingEmail={props.pendingEmail}
        onChangeEmail={props.onChangeEmail}
        onChangePassword={props.onChangePassword}
        onSignOutOthers={async () => undefined}
        hideDevices
      />

      <SettingsCard id="notifications" title="Notifications">
        <AutoToggleRow id="push" title="Push" line="Lesson reminders and updates on your phone." value={props.switches.push} save={(next) => props.onSwitch({ push: next })} />
        <AutoToggleRow id="email-reminders" title="Email reminders" line="A reminder email before each lesson." value={props.switches.email_reminders} save={(next) => props.onSwitch({ email_reminders: next })} />
        {device ? (
          <SettingRow id="device" title="This device" line={deviceText[device.state]}>
            {device.state === 'enabled' || device.state === 'disabled' ? (
              <Button variant={device.state === 'enabled' ? 'outline' : 'primary'} pending={device.working} onClick={device.onToggle}>
                {device.state === 'enabled' ? <BellOff aria-hidden="true" className="size-4" /> : <Bell aria-hidden="true" className="size-4" />}
                {device.state === 'enabled' ? 'Turn off on this device' : 'Turn on notifications'}
              </Button>
            ) : null}
            {device.error ? <p role="alert" className="basis-full text-dashboard-small text-dashboard-danger">{device.error}</p> : null}
          </SettingRow>
        ) : null}
      </SettingsCard>

      {tutors.length > 1 ? (
        <SettingsCard id="tutors" title="Your tutors" details="Choose a tutor to see only their courses. You still have one Kanvise account.">
          <fieldset className="px-5 py-3 sm:px-6">
            <legend className="sr-only">Your tutors</legend>
            {[{ school_id: null as string | null, name: ALL_TUTORS }, ...tutors].map((tutor) => (
              <label key={tutor.school_id ?? 'all'} className="flex min-h-11 cursor-pointer items-center gap-3 text-sm text-dashboard-foreground">
                <input type="radio" name="tutor-filter" checked={props.selectedTutor === tutor.school_id} onChange={() => props.onSelectTutor(tutor.school_id)} className="size-4 accent-[var(--dashboard-primary)]" />
                {tutor.name}
              </label>
            ))}
          </fieldset>
        </SettingsCard>
      ) : null}

      {install ? (
        <SettingsCard id="install" title="Install Kanvise on your phone">
          <SettingRow id="install" title="Add Kanvise to your home screen" line={install.ios ? 'Open Share, then choose "Add to Home Screen".' : 'Open Kanvise like an app, with one tap.'}>
            {install.ios
              ? <span className="inline-flex items-center gap-2 rounded-dashboard-control bg-dashboard-highlight px-4 py-2.5 text-sm font-medium text-dashboard-primary"><Share2 aria-hidden="true" className="size-4" />Share</span>
              : <Button onClick={install.onInstall}><Download aria-hidden="true" className="size-4" />Install</Button>}
          </SettingRow>
        </SettingsCard>
      ) : null}

      <SettingsCard id="help" title="Help">
        <SettingRow id="join-guide" title="How to join a lesson" line="Step-by-step guide to joining lessons and handing in homework.">
          <Link href="/help/share/join-your-lesson?from=student_me" className="inline-flex min-h-11 items-center text-sm font-medium text-dashboard-primary underline">Read guide</Link>
        </SettingRow>
        <SettingRow id="classroom-help" title="Camera or microphone not working?" line="Quick fixes for sound, video and join links.">
          <Link href="/help/classroom-help?from=student_me" className="inline-flex min-h-11 items-center text-sm font-medium text-dashboard-primary underline">Classroom help</Link>
        </SettingRow>
        <SettingRow id="problem" title="Something not working?" line="Tell the Kanvise team what went wrong.">
          <FeedbackDialog compact />
        </SettingRow>
        <SettingRow id="privacy" title="Privacy policy" line="How Kanvise looks after your details.">
          <Link href="/privacy" className="inline-flex min-h-11 items-center text-sm font-medium text-dashboard-primary underline">Read it</Link>
        </SettingRow>
      </SettingsCard>

      <div>
        <Button variant="outline" onClick={props.onSignOut}><LogOut aria-hidden="true" className="size-4" />Sign out</Button>
      </div>
    </div>
  )
}
