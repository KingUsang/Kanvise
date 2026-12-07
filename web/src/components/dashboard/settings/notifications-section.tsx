'use client'

import { BrowserPushSettings } from '@/components/pwa/browser-push-settings'
import type { NotificationSettingRow } from '@/lib/settings-api'
import type { BrowserPushState } from '@/lib/push-notifications'
import { RowStatusMark, SettingsCard, Toggle, useRowSave } from './setting-controls'

function lineFor(row: NotificationSettingRow) {
  if (row.note) return row.note
  if (row.channels.includes('push') && row.channels.includes('email')) return 'Push and email alerts for this update.'
  if (row.channels.includes('push')) return 'Push alerts for this update.'
  return row.email_label ? `Email: ${row.email_label}.` : 'Email alerts for this update.'
}

const CHANNEL_LABEL = { push: 'Push', email: 'Email' } as const

/** One channel's switch. The visible label shows on phones; from sm the column heading names it. */
function ChannelSwitch({ row, channel, save }: {
  row: NotificationSettingRow
  channel: 'push' | 'email'
  save: (rowKey: string, channel: 'push' | 'email', value: boolean) => Promise<unknown>
}) {
  const value = row[channel]
  const { status, shown, change } = useRowSave(value ?? false, (next: boolean) => save(row.key, channel, next))
  // A channel the event doesn't use keeps its column empty so the switches line up.
  if (value === null) return <span aria-hidden="true" className="hidden w-12 sm:block" />
  return (
    <span className="flex flex-col items-start gap-0.5 sm:items-center">
      <span className="flex items-center gap-2">
        <span aria-hidden="true" className="text-dashboard-small text-dashboard-muted sm:hidden">{CHANNEL_LABEL[channel]}</span>
        <Toggle checked={shown} label={`${row.title} — ${CHANNEL_LABEL[channel]}`} disabled={status === 'saving'} onChange={(next) => void change(next)} />
      </span>
      {status !== 'idle' ? <RowStatusMark status={status} /> : null}
    </span>
  )
}

/**
 * CFG-N: one row per event, with its Push and Email switches side by side
 * (12 CFG-N, as Bobbin's personal Notifications card).
 */
export function NotificationsSection({ rows, save, browserPushState, browserPushError }: {
  rows: NotificationSettingRow[]
  save: (rowKey: string, channel: 'push' | 'email', value: boolean) => Promise<unknown>
  browserPushState?: BrowserPushState
  browserPushError?: 'load' | 'save' | null
}) {
  return (
    <div className="space-y-6">
      <SettingsCard id="notifications" title="Notifications" details="Choose the updates you want in this tutoring account. Essential account and security messages are always sent.">
        {rows.length ? (
          <div aria-hidden="true" className="hidden items-center justify-end gap-6 border-b-0! px-6 pt-3 text-dashboard-small text-dashboard-muted sm:flex">
            <span className="w-12 text-center">Push</span>
            <span className="w-12 text-center">Email</span>
          </div>
        ) : null}
        {rows.map((row) => (
          <div key={row.key} id={`row-${row.key}`} className="flex flex-col gap-2 px-5 py-4 sm:flex-row sm:items-center sm:justify-between sm:gap-6 sm:px-6">
            <div className="min-w-0">
              <p className="text-sm font-medium text-dashboard-foreground">{row.title}</p>
              <p className="mt-0.5 text-dashboard-small text-dashboard-muted">{lineFor(row)}</p>
            </div>
            <div className="flex shrink-0 items-start gap-6">
              <ChannelSwitch row={row} channel="push" save={save} />
              <ChannelSwitch row={row} channel="email" save={save} />
            </div>
          </div>
        ))}
        {!rows.length ? <p className="px-5 py-4 text-dashboard-small text-dashboard-muted sm:px-6">No optional notifications are available for this account.</p> : null}
      </SettingsCard>
      <BrowserPushSettings previewState={browserPushState} previewError={browserPushError} />
    </div>
  )
}
