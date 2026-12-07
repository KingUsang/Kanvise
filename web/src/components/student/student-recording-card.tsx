'use client'

import { useState } from 'react'
import { useQuery } from '@tanstack/react-query'
import { Play } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Card } from '@/components/ui/card'
import { Skeleton, SkeletonGroup } from '@/components/ui/skeleton'
import { ErrorState } from '@/components/dashboard/async-states'
import { RecordingPlayerDialog } from '@/components/dashboard/recordings/recording-player'
import { formatClock } from '@/lib/lessons-format'
import { useActiveAccountId } from '@/lib/account-preference'
import { useOnline } from '@/lib/offline/use-online'
import { fetchMyLessonRecording, recordingQueryKeys, type MyLessonRecording } from '@/lib/recordings-api'
import { lengthText } from '@/lib/recordings-format'

export type StudentRecordingState = { kind: 'loading' } | { kind: 'error' } | { kind: 'ready'; data: MyLessonRecording }

/** "You joined at 4:02 PM · 56 min" or "You missed this lesson." Only the student's own attendance (17 REC-08). */
export function attendanceLine(data: MyLessonRecording, zone: string) {
  if (!data.attendance) return null
  if (!data.attendance.joined || !data.attendance.joined_at) return 'You missed this lesson.'
  return `You joined at ${formatClock(data.attendance.joined_at, zone)} · ${lengthText(data.attendance.seconds)}`
}

/**
 * What a student sees about a past lesson (17 REC-08): their own attendance and the recording when they may watch it.
 * A recording they cannot watch, was never made or was deleted all read the same: "No recording for this lesson." It
 * never names other students or says why.
 */
export function StudentRecordingCardView({ state, zone, online = true, onRetry, onWatch }: {
  state: StudentRecordingState
  zone: string
  online?: boolean
  onRetry: () => void
  onWatch: () => void
}) {
  if (state.kind === 'loading') {
    return (
      <SkeletonGroup label="Loading the recording" className="space-y-2">
        <Skeleton className="h-6 w-40" />
        <Skeleton className="h-11 w-full rounded-dashboard-panel" />
      </SkeletonGroup>
    )
  }
  if (state.kind === 'error') return <ErrorState size="card" message={online ? "We couldn't load the recording." : "You're offline. Reconnect to see the recording."} onRetry={onRetry} />
  const { data } = state
  const line = attendanceLine(data, zone)
  return (
    <Card aria-labelledby="student-recording" className="space-y-3">
      <h2 id="student-recording" className="text-dashboard-section-title font-medium text-dashboard-foreground">Recording</h2>
      {line ? <p className="text-dashboard-small text-dashboard-foreground">{line}</p> : null}
      {data.recording ? (
        <div className="flex flex-wrap items-center gap-3">
          <Button variant="outline" onClick={onWatch} disabledReason={online ? undefined : "You're offline."}><Play aria-hidden="true" className="size-4" />Watch</Button>
          <span className="text-dashboard-small text-dashboard-muted">{lengthText(data.recording.duration_seconds)}</span>
        </div>
      ) : data.processing ? (
        <p className="text-dashboard-small text-dashboard-muted">The recording will be here soon.</p>
      ) : (
        <p className="text-dashboard-small text-dashboard-muted">No recording for this lesson.</p>
      )}
    </Card>
  )
}

export function StudentRecordingCard({ lessonId, title, courseName, scheduledAt, zone }: { lessonId: string; title: string; courseName: string | null; scheduledAt: string; zone: string }) {
  const accountId = useActiveAccountId()
  const online = useOnline()
  const [watching, setWatching] = useState(false)
  const query = useQuery({ queryKey: recordingQueryKeys.mine(accountId, lessonId), queryFn: () => fetchMyLessonRecording(lessonId) })
  const state: StudentRecordingState = query.data ? { kind: 'ready', data: query.data } : query.isError ? { kind: 'error' } : { kind: 'loading' }
  const day = new Intl.DateTimeFormat('en-GB', { timeZone: zone, day: 'numeric', month: 'short' }).format(new Date(scheduledAt))
  return (
    <>
      <StudentRecordingCardView state={state} zone={zone} online={online} onRetry={() => void query.refetch()} onWatch={() => setWatching(true)} />
      <RecordingPlayerDialog open={watching && Boolean(query.data?.recording)} onClose={() => setWatching(false)} recordingId={query.data?.recording?.id ?? null} title={title} subtitle={`${courseName ? `${courseName} · ` : ''}${day}, ${formatClock(scheduledAt, zone)}`} />
    </>
  )
}
