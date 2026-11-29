'use client'

import Link from 'next/link'
import { useQuery } from '@tanstack/react-query'
import { MoreHorizontal } from 'lucide-react'
import { Menu } from '@/components/ui/menu'
import { Skeleton, SkeletonGroup } from '@/components/ui/skeleton'
import { ErrorState } from '@/components/dashboard/async-states'
import { useActiveAccountId } from '@/lib/account-preference'
import { useOnline } from '@/lib/offline/use-online'
import { fetchLessonRecording, recordingQueryKeys, type LessonRecordingDetail } from '@/lib/recordings-api'
import { deletedText, keptUntilText, recordingNote } from '@/lib/recordings-format'
import { AttendanceList } from './attendance-list'

export type AttendancePanelState = { kind: 'loading' } | { kind: 'error' } | { kind: 'ready'; detail: LessonRecordingDetail }

/** One line about the recording under the attendance (17 REC-02). Null for a lesson that is still running. */
export function RecordingNote({ detail, zone }: { detail: LessonRecordingDetail; zone: string }) {
  const { state, viewer } = detail
  const names = state.kind === 'not_recorded_consent' ? state.missing_names : []
  const withLinks = state.kind === 'not_recorded_consent' && viewer.can_consent_links
  if (state.kind === 'ready') return <p className="text-dashboard-small text-dashboard-muted">{keptUntilText(state.delete_after, detail.keep_days, zone)}</p>
  if (state.kind === 'deleted') return <p className="text-dashboard-small text-dashboard-muted">{deletedText(state, zone)}</p>
  if (state.kind === 'processing') return <p className="text-dashboard-small text-dashboard-muted">Processing. The recording is usually ready within 30 minutes of the lesson ending.</p>
  if (withLinks && detail.missing_students.length === names.length) {
    // Names link to the student page's Lesson recording card; agency tutors see the names without links.
    return (
      <p className="text-dashboard-small text-dashboard-muted">
        Not recorded:{' '}
        {detail.missing_students.map((student, index) => (
          <span key={`${student.id}-${index}`}>
            {index > 0 ? (index === detail.missing_students.length - 1 ? ' and ' : ', ') : ''}
            {student.id ? <Link href={`/dashboard/students/${student.id}`} className="font-semibold text-dashboard-primary hover:underline">{student.name}</Link> : student.name}
          </span>
        ))}{' '}
        {names.length === 1 ? "hasn't" : "haven't"} consented.
      </p>
    )
  }
  const note = recordingNote(state, viewer.can_change_recording_setting)
  if (!note) return null
  return (
    <p className="text-dashboard-small text-dashboard-muted">
      {note}
      {state.kind === 'not_recorded_off' && viewer.can_change_recording_setting
        ? <> <Link href="/dashboard/settings?section=lessons&row=record-lessons" className="font-semibold text-dashboard-primary hover:underline">Change</Link></>
        : null}
    </p>
  )
}

/**
 * The expanded part of a lesson row (17 REC-02): the attendance, the recording line, Open lesson, and ⋯ with Delete
 * recording for admins when there is one.
 */
export function AttendancePanelView({ state, zone, lessonId, onRetry, onDelete, online = true }: {
  state: AttendancePanelState
  zone: string
  lessonId: string
  onRetry: () => void
  onDelete?: () => void
  online?: boolean
}) {
  if (state.kind === 'loading') {
    return (
      <SkeletonGroup label="Loading who came" className="space-y-2">
        {[0, 1, 2].map((row) => <Skeleton key={row} className="h-10 w-full" />)}
      </SkeletonGroup>
    )
  }
  if (state.kind === 'error') return <ErrorState size="card" message={online ? "We couldn't load who came." : "You're offline. Reconnect to see who came."} onRetry={onRetry} />
  const { detail } = state
  const canDelete = detail.viewer.can_delete && detail.state.kind === 'ready' && onDelete
  return (
    <div className="space-y-3">
      <AttendanceList rows={detail.rows} zone={zone} />
      <RecordingNote detail={detail} zone={zone} />
      <div className="flex items-center justify-end gap-2">
        <Link href={`/dashboard/lessons/${lessonId}`} className="inline-flex min-h-11 items-center font-semibold text-dashboard-primary hover:underline focus-visible:outline-2 focus-visible:outline-dashboard-focus">Open lesson →</Link>
        {canDelete ? (
          <Menu
            label="More for this recording"
            trigger={<MoreHorizontal aria-hidden="true" className="size-5" />}
            items={[{ label: 'Delete recording', tone: 'danger', onSelect: onDelete, disabled: !online, reason: online ? undefined : "You're offline." }]}
          />
        ) : null}
      </div>
    </div>
  )
}

/** Loads one lesson's attendance and shows it. */
export function LessonAttendancePanel({ lessonId, zone, onDelete }: { lessonId: string; zone: string; onDelete?: () => void }) {
  const accountId = useActiveAccountId()
  const online = useOnline()
  const query = useQuery({ queryKey: recordingQueryKeys.lesson(accountId, lessonId), queryFn: () => fetchLessonRecording(lessonId) })
  const state: AttendancePanelState = query.data ? { kind: 'ready', detail: query.data } : query.isError ? { kind: 'error' } : { kind: 'loading' }
  return <AttendancePanelView state={state} zone={zone} lessonId={lessonId} onRetry={() => void query.refetch()} onDelete={onDelete} online={online} />
}
