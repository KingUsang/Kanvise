'use client'

import { BrowserPushSettings } from '@/components/pwa/browser-push-settings'
import type { NotificationSettingRow } from '@/lib/settings-api'
import type { BrowserPushState } from '@/lib/push-notifications'
import { AutoToggleRow, SettingsCard } from './setting-controls'

function lineFor(row: NotificationSettingRow) {
  if (row.note) return row.note
  if (row.channels.includes('push') && row.channels.includes('email')) return 'Push and email alerts for this update.'
  if (row.channels.includes('push')) return 'Push alerts for this update.'
  return row.email_label ? `Email: ${row.email_label}.` : 'Email alerts for this update.'
}

export function NotificationsSection({ rows, save, browserPushState, browserPushError }: {
  rows: NotificationSettingRow[]
  save: (rowKey: string, channel: 'push' | 'email', value: boolean) => Promise<unknown>
  browserPushState?: BrowserPushState
  browserPushError?: 'load' | 'save' | null
}) {
  return (
    <div className="space-y-6">
      <SettingsCard id="notifications" title="Notifications" details="Choose the updates you want in this tutoring account. Essential account and security messages are always sent.">
        {rows.map((row) => (
          <div key={row.key}>
            {row.push !== null ? <AutoToggleRow id={`${row.key}-push`} title={`${row.title} — Push`} line={lineFor(row)} value={row.push} save={(value) => save(row.key, 'push', value)} /> : null}
            {row.email !== null ? <AutoToggleRow id={`${row.key}-email`} title={`${row.title} — Email`} line={lineFor(row)} value={row.email} save={(value) => save(row.key, 'email', value)} /> : null}
          </div>
        ))}
        {!rows.length ? <p className="px-5 py-4 text-dashboard-small text-dashboard-muted sm:px-6">No optional notifications are available for this account.</p> : null}
      </SettingsCard>
      <BrowserPushSettings previewState={browserPushState} previewError={browserPushError} />
    </div>
  )
}
