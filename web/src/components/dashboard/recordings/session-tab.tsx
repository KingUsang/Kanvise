'use client'

import { useState } from 'react'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { AlertTriangle, Loader2, Play } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { AlertDialog } from '@/components/ui/dialog'
import { Card } from '@/components/ui/card'
import { Skeleton, SkeletonGroup } from '@/components/ui/skeleton'
import { ErrorState } from '@/components/dashboard/async-states'
import { useActiveAccountId } from '@/lib/account-preference'
import { formatClock } from '@/lib/lessons-format'
import { useOnline } from '@/lib/offline/use-online'
import { deleteRecordingFile, fetchLessonRecording, recordingQueryKeys, type LessonRecordingDetail } from '@/lib/recordings-api'
import { deletedText, keptUntilText, lengthText } from '@/lib/recordings-format'
import { toast } from '@/lib/toast'
import { AttendanceList } from './attendance-list'
import { RecordingNote } from './attendance-panel'
import { RecordingPlayerDialog } from './recording-player'

export type SessionTabState = { kind: 'loading' } | { kind: 'error' } | { kind: 'ready'; detail: LessonRecordingDetail }

/** "10:15 AM - 11:15 AM · 1 h · Recorded" (05 LP-02 Session tab). */
export function sessionLine(detail: Pick<LessonRecordingDetail, 'started_at' | 'ended_at' | 'state'>, zone: string) {
  const parts: string[] = []
  if (detail.started_at && detail.ended_at) {
    parts.push(`${formatClock(detail.started_at, zone)} - ${formatClock(detail.ended_at, zone)}`)
    parts.push(lengthText(Math.round((Date.parse(detail.ended_at) - Date.parse(detail.started_at)) / 1000)))
  } else if (detail.started_at) parts.push(`Started ${formatClock(detail.started_at, zone)}`)
  parts.push(detail.state.kind === 'ready' || detail.state.kind === 'processing' || detail.state.kind === 'deleted' || detail.state.kind === 'failed' ? 'Recorded' : detail.state.kind === 'running' ? 'In progress' : 'Not recorded')
  return parts.join(' · ')
}

/**
 * The lesson page's Session tab (05 LP-02, 17): attendance per person under Attendance, the line about the lesson,
 * and the recording in the same words as the Recordings page. The transcript is not built (it needs Kavi).
 */
export function SessionTabView({ state, zone, onRetry, onWatch, onDelete, online = true }: {
  state: SessionTabState
  zone: string
  onRetry: () => void
  onWatch: () => void
  onDelete?: () => void
  online?: boolean
}) {
  if (state.kind === 'loading') {
    return (
      <SkeletonGroup label="Loading the session" className="space-y-3">
        <Skeleton className="h-6 w-48" />
        {[0, 1, 2].map((row) => <Skeleton key={row} className="h-12 w-full" />)}
      </SkeletonGroup>
    )
  }
  if (state.kind === 'error') return <ErrorState size="card" message={online ? "We couldn't load this session." : "You're offline. Reconnect to see this session."} onRetry={onRetry} />
  const { detail } = state
  const recording = detail.state
  return (
    <div className="space-y-4">
      <Card aria-labelledby="session-attendance">
        <h3 id="session-attendance" className="text-dashboard-section-title font-semibold text-dashboard-foreground">Attendance</h3>
        <p className="mb-3 mt-0.5 text-dashboard-small text-dashboard-muted">{sessionLine(detail, zone)}</p>
        {recording.kind === 'running' && detail.rows.length === 0
          ? <p className="text-dashboard-small text-dashboard-muted">Attendance fills in as people join.</p>
          : <AttendanceList rows={detail.rows} zone={zone} />}
      </Card>
      <Card aria-labelledby="session-recording">
        <h3 id="session-recording" className="text-dashboard-section-title font-semibold text-dashboard-foreground">Recording</h3>
        <div className="mt-2 space-y-2">
          {recording.kind === 'ready' ? (
            <>
              <div className="flex flex-wrap items-center gap-3">
                <Button variant="outline" onClick={onWatch}><Play aria-hidden="true" className="size-4" />Watch</Button>
                <span className="text-dashboard-small text-dashboard-muted">{lengthText(recording.duration_seconds)}</span>
                {detail.viewer.can_delete && onDelete ? (
                  <Button variant="outline" onClick={onDelete} disabledReason={online ? undefined : "You're offline."} className="text-dashboard-danger">Delete recording</Button>
                ) : null}
              </div>
              <p className="text-dashboard-small text-dashboard-muted">{keptUntilText(recording.delete_after, detail.keep_days, zone)}</p>
            </>
          ) : recording.kind === 'processing' ? (
            <p className="inline-flex min-h-11 items-center gap-2 text-dashboard-small text-dashboard-muted">
              <Loader2 aria-hidden="true" className="size-4 animate-spin motion-reduce:animate-none" />
              Processing… Usually ready within 30 minutes of the lesson ending.
            </p>
          ) : recording.kind === 'failed' ? (
            <p className="flex items-start gap-2 rounded-dashboard-control bg-dashboard-danger/5 px-3 py-2 text-dashboard-small font-semibold text-dashboard-danger">
              <AlertTriangle aria-hidden="true" className="mt-0.5 size-4 shrink-0" />
              Recording failed. The recording didn&apos;t save.
            </p>
          ) : recording.kind === 'deleted' ? (
            <p className="text-dashboard-small text-dashboard-muted"><span className="font-semibold">Deleted.</span> {deletedText(recording, zone)}</p>
          ) : recording.kind === 'running' ? (
            <p className="text-dashboard-small text-dashboard-muted">The recording appears here after the lesson ends.</p>
          ) : (
            <>
              <p className="font-semibold text-dashboard-foreground">Not recorded</p>
              <RecordingNote detail={detail} zone={zone} />
            </>
          )}
        </div>
      </Card>
    </div>
  )
}

/** Loads the Session tab for one lesson, with the player and Delete recording. */
export function LessonSessionTab({ lessonId, title, courseName, scheduledAt, zone }: {
  lessonId: string
  title: string
  courseName: string | null
  scheduledAt: string
  zone: string
}) {
  const accountId = useActiveAccountId()
  const online = useOnline()
  const queryClient = useQueryClient()
  const query = useQuery({ queryKey: recordingQueryKeys.lesson(accountId, lessonId), queryFn: () => fetchLessonRecording(lessonId) })
  const [watching, setWatching] = useState(false)
  const [deleting, setDeleting] = useState(false)
  const remove = useMutation({
    mutationFn: (recordingId: string) => deleteRecordingFile(recordingId),
    onSuccess: async () => {
      setDeleting(false)
      toast.success('Recording deleted.')
      await queryClient.invalidateQueries({ queryKey: recordingQueryKeys.all(accountId) })
    },
    onError: () => { setDeleting(false); toast.info("We couldn't delete the recording. Try again.") },
  })
  const state: SessionTabState = query.data ? { kind: 'ready', detail: query.data } : query.isError ? { kind: 'error' } : { kind: 'loading' }
  const ready = query.data?.state.kind === 'ready' ? query.data.state : null
  const day = new Intl.DateTimeFormat('en-GB', { timeZone: zone, day: 'numeric', month: 'short' }).format(new Date(scheduledAt))
  return (
    <>
      <SessionTabView state={state} zone={zone} online={online} onRetry={() => void query.refetch()} onWatch={() => setWatching(true)} onDelete={() => setDeleting(true)} />
      <RecordingPlayerDialog open={watching && Boolean(ready)} onClose={() => setWatching(false)} recordingId={ready?.recording_id ?? null} title={title} subtitle={`${courseName ? `${courseName} · ` : ''}${day}, ${formatClock(scheduledAt, zone)}`} />
      <AlertDialog
        open={deleting}
        title="Delete this recording?"
        description="Students can no longer watch it and its transcript is deleted too. The lesson summary stays."
        confirmLabel="Delete recording"
        pending={remove.isPending}
        onCancel={() => setDeleting(false)}
        onConfirm={() => { if (ready) remove.mutate(ready.recording_id) }}
      />
    </>
  )
}
