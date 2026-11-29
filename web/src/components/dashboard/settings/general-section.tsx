'use client'

/* The logo is served from the configured object-storage domain. */
/* eslint-disable @next/next/no-img-element */
import Link from 'next/link'
import { useRef, useState } from 'react'
import { ImagePlus, Loader2 } from 'lucide-react'
import { Field, fieldControlClassName } from '@/components/ui/field'
import { COUNTRY_OPTIONS, CURRENCY_OPTIONS, currencyForCountry } from '@/lib/settings-format'
import type { AccountSettings } from '@/lib/settings-api'
import { SaveFooter, SettingRow, SettingsCard } from './setting-controls'
import { TimezonePicker } from './timezone-picker'

type Values = { name: string; country: string; currency: string; timezone: string }

function valuesOf(settings: AccountSettings): Values {
  return { name: settings.name, country: settings.country ?? '', currency: settings.currency ?? '', timezone: settings.timezone ?? '' }
}

/**
 * CFG-A: General. The same four fields (Name, Logo, Country and currency,
 * Timezone) for an independent tutor and an agency admin (D-18, D-19): one
 * component, with no branch on the account type. Tutors and team members
 * moved to their own pages (CFG-TM), so a line points there for an agency.
 */
export function GeneralSection({ settings, onSave, onLogo, showTeamLink, highlight }: {
  settings: AccountSettings
  onSave: (patch: Partial<AccountSettings>) => Promise<void>
  onLogo: (file: File) => Promise<void>
  /** Agency admins only. Independent tutors have no team. */
  showTeamLink: boolean
  highlight?: string | null
}) {
  const saved = valuesOf(settings)
  const [values, setValues] = useState<Values>(saved)
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [uploading, setUploading] = useState(false)
  const [logoError, setLogoError] = useState<string | null>(null)
  const file = useRef<HTMLInputElement>(null)
  const dirty = (Object.keys(values) as Array<keyof Values>).some((key) => values[key].trim() !== saved[key])
  const hl = (id: string) => (highlight === id ? 'bg-dashboard-highlight' : '')

  async function save() {
    if (values.name.trim().length < 2) { setError('Add a name of at least 2 characters.'); return }
    setSaving(true)
    setError(null)
    try {
      await onSave({ name: values.name.trim(), country: values.country || null, currency: values.currency || null, timezone: values.timezone || null })
    } catch (failure) {
      setError(failure instanceof Error ? failure.message : "Couldn't save. Try again.")
    } finally {
      setSaving(false)
    }
  }

  async function pick(chosen?: File) {
    if (!chosen) return
    setUploading(true)
    setLogoError(null)
    try { await onLogo(chosen) } catch (failure) { setLogoError(failure instanceof Error ? failure.message : "We couldn't upload that image. Try again.") } finally {
      setUploading(false)
      if (file.current) file.current.value = ''
    }
  }

  return (
    <div className="space-y-6">
      <SettingsCard id="general" title="General" details="The name students see, your logo and the defaults Kanvise uses for times and billing.">
        <div id="row-account-name" className={`px-5 py-4 sm:px-6 ${hl('account-name')}`}>
          <Field label="Name" hint="The agency name, or the name of your tutoring, for example Alex Thompson Tutoring. It is what the sidebar's account card shows.">
            <input className={fieldControlClassName} value={values.name} maxLength={80} onChange={(event) => setValues({ ...values, name: event.target.value })} />
          </Field>
        </div>
        <SettingRow id="logo" title="Logo" line="Optional. Shown in the student app. Without one, your photo from My profile is shown." highlight={highlight === 'logo'}>
          <div className="flex items-center gap-3">
            {settings.logo_url ? <img src={settings.logo_url} alt="Your logo" className="size-14 rounded-dashboard-control border border-dashboard-outline object-contain" /> : null}
            <button type="button" disabled={uploading} onClick={() => file.current?.click()} className="inline-flex min-h-11 items-center gap-2 rounded-dashboard-control border border-dashboard-outline px-4 text-sm font-semibold disabled:opacity-50">
              {uploading ? <Loader2 aria-hidden="true" className="size-4 animate-spin" /> : <ImagePlus aria-hidden="true" className="size-4" />}{settings.logo_url ? 'Change logo' : 'Upload logo'}
            </button>
            <input ref={file} type="file" accept="image/jpeg,image/png,image/webp" className="sr-only" aria-label="Choose a logo" onChange={(event) => void pick(event.target.files?.[0])} />
          </div>
          {logoError ? <p role="alert" className="basis-full text-dashboard-small text-dashboard-danger">{logoError}</p> : null}
        </SettingRow>
        <div id="row-country" className={`grid gap-4 px-5 py-4 sm:grid-cols-2 sm:px-6 ${hl('country')}`}>
          <Field label="Country" hint="Used later for billing.">
            <select className={fieldControlClassName} value={values.country} onChange={(event) => setValues({ ...values, country: event.target.value, currency: values.currency || currencyForCountry(event.target.value) || '' })}>
              <option value="">Not set</option>
              {COUNTRY_OPTIONS.map((option) => <option key={option.value} value={option.value}>{option.label}</option>)}
            </select>
          </Field>
          <Field label="Currency">
            <select className={fieldControlClassName} value={values.currency} onChange={(event) => setValues({ ...values, currency: event.target.value })}>
              <option value="">Not set</option>
              {CURRENCY_OPTIONS.map((option) => <option key={option.value} value={option.value}>{option.label}</option>)}
            </select>
          </Field>
        </div>
        <div id="row-account-timezone" className={`px-5 py-4 sm:px-6 ${hl('account-timezone')}`}>
          <p className="mb-1.5 text-sm font-semibold">Timezone</p>
          <TimezonePicker label="Account timezone" value={values.timezone} onChange={(timezone) => setValues({ ...values, timezone })} />
          <p className="mt-1.5 text-xs text-dashboard-muted">Used for times in emails and as the starting timezone for new students.</p>
        </div>
        <SaveFooter dirty={dirty} saving={saving} error={error} onSave={() => void save()} />
      </SettingsCard>
      {showTeamLink ? (
        <p className="text-dashboard-small text-dashboard-muted">
          Tutors and team members are not managed here. They have their own pages: <Link href="/dashboard/tutors" className="inline-flex min-h-11 items-center font-semibold text-dashboard-primary underline">Tutors</Link> and <Link href="/dashboard/team" className="inline-flex min-h-11 items-center font-semibold text-dashboard-primary underline">Team</Link>.
        </p>
      ) : null}
    </div>
  )
}
