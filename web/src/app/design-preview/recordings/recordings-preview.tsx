'use client'

import { useState } from 'react'
import { AlertDialog, ModalDialog } from '@/components/ui/dialog'
import { AttendancePanelView, type AttendancePanelState } from '@/components/dashboard/recordings/attendance-panel'
import { PlayerFrame, type PlayerFrameState } from '@/components/dashboard/recordings/recording-player'
import { CHOICES, fixtureDetail, fixtureItem, fixtureList, filters as fixtureFilters } from '@/components/dashboard/recordings/recordings-fixtures'
import { RecordingsView, type RecordingsListState } from '@/components/dashboard/recordings/recordings-view'
import type { RecordingFilters, RecordingItem } from '@/lib/recordings-api'
import { playerSubtitle } from '@/lib/recordings-format'
import { ShellPreview } from '../shell/shell-preview'

type Role = 'admin' | 'independent' | 'tutor'

const noop = () => undefined
const ZONE = 'Africa/Lagos'
const at = (day: number, hour: number, minute = 0) => new Date(Date.UTC(2037, 2, day, hour, minute)).toISOString()

/** One row per recording state (17 REC-01), newest first. */
const ITEMS: RecordingItem[] = [
  fixtureItem({ lesson_id: 'l-0', title: 'Simultaneous equations', scheduled_at: at(4, 15), started_at: at(4, 15), ended_at: null, length_seconds: null, state: { kind: 'running' }, people: { kind: 'all_joined', count: 2 } }),
  fixtureItem(),
  fixtureItem({ lesson_id: 'l-2', title: 'Forces and motion', course_id: 'c-2', course_name: 'Physics Foundations', tutor_id: 't-2', tutor_name: 'Sam Lee', scheduled_at: at(1, 10), started_at: at(1, 10), ended_at: at(1, 10, 45), length_seconds: 2700, state: { kind: 'processing' }, people: { kind: 'students_missed', count: 1 } }),
  fixtureItem({ lesson_id: 'l-3', title: 'Indices and surds', scheduled_at: at(1, 8), started_at: at(1, 8), ended_at: at(1, 9), length_seconds: 3600, state: { kind: 'not_recorded_consent', missing_names: ['Casey Davis'] } }),
  fixtureItem({ lesson_id: 'l-4', title: 'Cell structure', course_id: 'c-2', course_name: 'Physics Foundations', scheduled_at: at(0, 15), started_at: at(0, 15), ended_at: at(0, 16), length_seconds: 3600, state: { kind: 'deleted', deleted_at: at(1, 12), reason: null, deleted_by_name: 'Chidi Okafor' } }),
  fixtureItem({ lesson_id: 'l-5', title: 'Essay planning', scheduled_at: at(0, 9), started_at: at(0, 9), ended_at: at(0, 9, 30), length_seconds: 1800, state: { kind: 'not_recorded_off' }, people: { kind: 'tutor_didnt_join' } }),
]

function listState(state: string, role: Role): RecordingsListState {
  const viewer = { can_delete: role !== 'tutor', can_filter_tutor: role === 'admin' }
  // An independent tutor teaches every lesson, so the rows carry their own name.
  const items = role === 'admin' ? ITEMS : ITEMS.map((item) => ({ ...item, tutor_id: 't-1', tutor_name: 'Priya Shah' }))
  if (state === 'rec-loading') return { kind: 'loading' }
  if (state === 'rec-error' || state === 'rec-offline') return { kind: 'error' }
  if (state === 'rec-empty') return { kind: 'ready', list: fixtureList([], { viewer }) }
  if (state === 'rec-no-match') return { kind: 'ready', list: fixtureList([], { viewer }) }
  return { kind: 'ready', list: fixtureList(items, { viewer, total: items.length }), refreshFailed: state === 'rec-stale' }
}

function panelState(state: string, role: Role): AttendancePanelState {
  if (state === 'rec-open-loading') return { kind: 'loading' }
  if (state === 'rec-open-error') return { kind: 'error' }
  const viewer = { can_delete: role !== 'tutor', can_consent_links: role !== 'tutor', can_change_recording_setting: role !== 'tutor' }
  if (state === 'rec-open-consent') {
    return { kind: 'ready', detail: fixtureDetail({ lesson_id: 'l-3', state: { kind: 'not_recorded_consent', missing_names: ['Casey Davis'] }, missing_students: [{ id: role === 'admin' ? 's-2' : null, name: 'Casey Davis' }], viewer }) }
  }
  return { kind: 'ready', detail: fixtureDetail({ viewer }) }
}

/**
 * Recordings (17 REC-01 to REC-07) with sample data. States: rec rec-empty rec-loading rec-error rec-offline rec-stale rec-no-match,
 * rec-open (who came, expanded) rec-open-consent rec-open-loading rec-open-error, rec-player rec-player-loading rec-player-error, rec-delete.
 */
export function RecordingsPreview({ role, state }: { role: Role; state: string }) {
  const [expanded, setExpanded] = useState<string | null>(state === 'rec-open-consent' ? 'l-3' : state.startsWith('rec-open') ? 'l-1' : null)
  const filters: RecordingFilters = state === 'rec-no-match' ? fixtureFilters({ course_id: 'c-2' }) : fixtureFilters()
  const online = state !== 'rec-offline'
  const playing = state.startsWith('rec-player')
  const player: PlayerFrameState = state === 'rec-player-error' ? { kind: 'error' } : { kind: 'loading' }
  const content = (
      <>
        <RecordingsView
          state={listState(state, role)}
          filters={filters}
          choices={role === 'admin' ? CHOICES : { ...CHOICES, tutors: [] }}
          zone={ZONE}
          pathname="/dashboard/recordings"
          search=""
          expandedId={expanded}
          onExpand={setExpanded}
          renderPanel={(item) => <AttendancePanelView state={panelState(state, role)} zone={ZONE} lessonId={item.lesson_id} onRetry={noop} onDelete={role === 'tutor' ? undefined : noop} online={online} />}
          onFiltersChange={noop}
          onRetry={noop}
          onWatch={noop}
          online={online}
        />
        <ModalDialog open={playing} onClose={noop} title="Quadratic equations" subtitle={playerSubtitle(fixtureItem(), ZONE)} size="lg" closeLabel="Close">
          <PlayerFrame state={player} onRetry={noop} />
        </ModalDialog>
        <AlertDialog
          open={state === 'rec-delete'}
          title="Delete this recording?"
          description="Students can no longer watch it and its transcript is deleted too. The lesson summary stays."
          confirmLabel="Delete recording"
          onCancel={noop}
          onConfirm={noop}
        />
      </>
  )
  return (
    <ShellPreview
      options={{ role, rail: false, long: false, read: true, pending: 0, signedOut: false, path: '/dashboard/recordings', badge: '0', connection: online ? undefined : 'offline' }}
      content={content}
    />
  )
}
