'use client'

/* Profile photos are served from the configured object-storage domain. */
/* eslint-disable @next/next/no-img-element */
import { useRef, useState } from 'react'
import { Camera, Loader2 } from 'lucide-react'
import { Field, fieldControlClassName } from '@/components/ui/field'
import type { MyProfile } from '@/lib/settings-api'
import { SaveFooter, SettingRow, SettingsCard } from './setting-controls'
import { TimezonePicker } from './timezone-picker'

export const BIO_MAX = 300

type Values = { first_name: string; last_name: string; display_name: string; bio: string; timezone: string; whatsapp_number: string }

function valuesOf(profile: MyProfile): Values {
  return {
    first_name: profile.first_name ?? '',
    last_name: profile.last_name ?? '',
    display_name: profile.display_name ?? '',
    bio: profile.bio ?? '',
    timezone: profile.timezone ?? '',
    whatsapp_number: profile.whatsapp_number ?? '',
  }
}

/** CFG-P: My profile. One form card with Save changes, disabled until something changes. */
export function ProfileSection({ profile, onSave, onPhoto, highlight }: {
  profile: MyProfile
  onSave: (values: Values) => Promise<void>
  onPhoto: (file: File) => Promise<void>
  highlight?: string | null
}) {
  const saved = valuesOf(profile)
  const [values, setValues] = useState<Values>(saved)
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [uploading, setUploading] = useState(false)
  const [photoError, setPhotoError] = useState<string | null>(null)
  const file = useRef<HTMLInputElement>(null)
  const dirty = (Object.keys(values) as Array<keyof Values>).some((key) => values[key].trim() !== saved[key])
  const set = (patch: Partial<Values>) => setValues((current) => ({ ...current, ...patch }))
  const hl = (id: string) => (highlight === id ? 'bg-dashboard-highlight' : '')
  const nameMissing = !values.first_name.trim() || !values.last_name.trim()

  async function save() {
    if (nameMissing) { setError('Add your first and last name.'); return }
    setSaving(true)
    setError(null)
    try {
      await onSave({ ...values, first_name: values.first_name.trim(), last_name: values.last_name.trim() })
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
    <SettingsCard id="details" title="Your details" details="This is how you appear to the people you teach and work with. Changes apply everywhere in Kanvise.">
      <SettingRow id="photo" title="Photo" line="Shown to students in their app." highlight={highlight === 'photo'}>
        <div className="flex items-center gap-3">
          <span className="flex size-14 items-center justify-center overflow-hidden rounded-full bg-dashboard-highlight text-lg font-semibold text-dashboard-primary">
            {profile.profile_photo_url ? <img src={profile.profile_photo_url} alt="Your photo" className="size-full object-cover" /> : (profile.first_name || '?').charAt(0).toUpperCase()}
          </span>
          <button type="button" disabled={uploading} onClick={() => file.current?.click()} className="inline-flex min-h-11 items-center gap-2 rounded-dashboard-control border border-dashboard-outline px-4 text-sm font-semibold disabled:opacity-50 sm:min-h-10">
            {uploading ? <Loader2 aria-hidden="true" className="size-4 animate-spin" /> : <Camera aria-hidden="true" className="size-4" />}{profile.profile_photo_url ? 'Change photo' : 'Upload photo'}
          </button>
          <input ref={file} type="file" accept="image/jpeg,image/png,image/webp" className="sr-only" aria-label="Choose a photo" onChange={(event) => void pick(event.target.files?.[0])} />
        </div>
        {photoError ? <p role="alert" className="basis-full text-dashboard-small text-dashboard-danger">{photoError}</p> : null}
      </SettingRow>
      <div className={`grid gap-4 px-5 py-4 sm:grid-cols-2 sm:px-6 ${hl('name')}`} id="row-name" data-highlight={highlight === 'name' ? 'true' : undefined}>
        <Field label="First name"><input className={fieldControlClassName} value={values.first_name} onChange={(event) => set({ first_name: event.target.value })} maxLength={100} autoComplete="given-name" /></Field>
        <Field label="Last name"><input className={fieldControlClassName} value={values.last_name} onChange={(event) => set({ last_name: event.target.value })} maxLength={100} autoComplete="family-name" /></Field>
        <p className="text-dashboard-small text-dashboard-muted sm:col-span-2">This is the name shown to others in Kanvise.</p>
      </div>
      <div id="row-display-name" className={`space-y-1 px-5 py-4 sm:px-6 ${hl('display-name')}`} data-highlight={highlight === 'display-name' ? 'true' : undefined}>
        <Field label="Display name for students" hint="What your students see. Leave blank to use your name.">
          <input className={fieldControlClassName} placeholder="e.g. Mr Chen" value={values.display_name} onChange={(event) => set({ display_name: event.target.value })} maxLength={60} />
        </Field>
      </div>
      <div id="row-bio" className={`px-5 py-4 sm:px-6 ${hl('bio')}`} data-highlight={highlight === 'bio' ? 'true' : undefined}>
        <Field label="Short bio (optional)" hint="Shown on the student's course page.">
          <textarea className={`${fieldControlClassName} min-h-24`} value={values.bio} maxLength={BIO_MAX} onChange={(event) => set({ bio: event.target.value })} />
        </Field>
        <p className="mt-1 text-right text-xs text-dashboard-muted">{values.bio.length}/{BIO_MAX}</p>
      </div>
      <div id="row-timezone" className={`px-5 py-4 sm:px-6 ${hl('timezone')}`} data-highlight={highlight === 'timezone' ? 'true' : undefined}>
        <p className="mb-1.5 text-sm font-semibold">Timezone</p>
        <TimezonePicker value={values.timezone} onChange={(timezone) => set({ timezone })} />
        <p className="mt-1.5 text-xs text-dashboard-muted">Lesson times are shown in this timezone.</p>
      </div>
      <div id="row-whatsapp" className={`px-5 py-4 sm:px-6 ${hl('whatsapp')}`} data-highlight={highlight === 'whatsapp' ? 'true' : undefined}>
        <Field label="WhatsApp number (optional)" hint="Used for the WhatsApp buttons you see. Never shown to students unless you share it.">
          <input type="tel" inputMode="tel" className={fieldControlClassName} placeholder="+234 801 234 5678" value={values.whatsapp_number} onChange={(event) => set({ whatsapp_number: event.target.value })} autoComplete="tel" />
        </Field>
      </div>
      <SaveFooter dirty={dirty} saving={saving} error={error} onSave={() => void save()} />
    </SettingsCard>
  )
}
