'use client'

import { useRef, useState, type KeyboardEvent } from 'react'
import { useQuery } from '@tanstack/react-query'
import { Loader2 } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { ModalDialog } from '@/components/ui/dialog'
import { fetchRecordingPlayback } from '@/lib/recordings-api'

export const SPEEDS = [1, 1.25, 1.5, 2] as const
const SKIP_SECONDS = 10

export type PlayerFrameState = { kind: 'loading' } | { kind: 'error' } | { kind: 'ready'; url: string }

/** The black 16:9 frame (17 REC-04): spinner while it loads, the message and Try again if it cannot play. */
export function PlayerFrame({ state, onRetry, onVideoError }: { state: PlayerFrameState; onRetry: () => void; onVideoError?: () => void }) {
  const video = useRef<HTMLVideoElement>(null)
  const [speed, setSpeed] = useState<(typeof SPEEDS)[number]>(1)
  const choose = (next: (typeof SPEEDS)[number]) => {
    setSpeed(next)
    if (video.current) video.current.playbackRate = next
  }
  const onKeyDown = (event: KeyboardEvent<HTMLDivElement>) => {
    const element = video.current
    if (!element || (event.target as HTMLElement).closest('button')) return
    if (event.key === ' ') {
      event.preventDefault()
      if (element.paused) void element.play(); else element.pause()
    } else if (event.key === 'ArrowRight' || event.key === 'ArrowLeft') {
      event.preventDefault()
      element.currentTime = Math.max(0, element.currentTime + (event.key === 'ArrowRight' ? SKIP_SECONDS : -SKIP_SECONDS))
    }
  }
  return (
    <div onKeyDown={onKeyDown} className="space-y-3">
      <div className="relative aspect-video w-full overflow-hidden rounded-dashboard-panel bg-black">
        {state.kind === 'loading' ? (
          <div role="status" aria-label="Loading the recording" className="absolute inset-0 flex items-center justify-center text-white">
            <Loader2 aria-hidden="true" className="size-8 animate-spin motion-reduce:animate-none" />
          </div>
        ) : state.kind === 'error' ? (
          <div role="alert" className="absolute inset-0 flex flex-col items-center justify-center gap-3 px-4 text-center text-white">
            <p>This recording couldn&apos;t play. Try again.</p>
            <Button variant="outline" onClick={onRetry}>Try again</Button>
          </div>
        ) : (
          <video
            ref={video}
            src={state.url}
            controls
            playsInline
            autoPlay
            preload="metadata"
            controlsList="nodownload noremoteplayback"
            disablePictureInPicture
            onContextMenu={(event) => event.preventDefault()}
            onError={onVideoError}
            aria-label="Lesson recording"
            className="size-full"
          />
        )}
      </div>
      {state.kind === 'ready' ? (
        <div role="group" aria-label="Playback speed" className="flex flex-wrap items-center gap-2">
          {SPEEDS.map((value) => (
            <button
              key={value}
              type="button"
              aria-pressed={speed === value}
              onClick={() => choose(value)}
              className={`inline-flex min-h-11 min-w-11 items-center justify-center rounded-dashboard-control border px-3 text-dashboard-small font-semibold focus-visible:outline-2 focus-visible:outline-dashboard-focus ${speed === value ? 'border-dashboard-primary bg-dashboard-surface-hover text-dashboard-primary' : 'border-dashboard-outline text-dashboard-foreground hover:bg-dashboard-surface-subtle'}`}
            >
              {value}×
            </button>
          ))}
        </div>
      ) : null}
    </div>
  )
}

/**
 * The player dialog (17 REC-04). It plays inside Kanvise only: no download, no share. Closing it removes the video,
 * which stops playback. On a phone the dialog is a full-screen sheet.
 */
export function RecordingPlayerDialog({ open, onClose, recordingId, title, subtitle }: {
  open: boolean
  onClose: () => void
  recordingId: string | null
  title: string
  subtitle: string
}) {
  const [videoFailed, setVideoFailed] = useState(false)
  const playback = useQuery({
    queryKey: ['recording-playback', recordingId],
    queryFn: () => fetchRecordingPlayback(recordingId as string),
    enabled: open && Boolean(recordingId),
    retry: false,
    gcTime: 0,
    staleTime: 0,
  })
  const state: PlayerFrameState = videoFailed || playback.isError ? { kind: 'error' } : playback.data ? { kind: 'ready', url: playback.data.url } : { kind: 'loading' }
  // A link that ran out of time or a file that will not play both end in Try again, which asks for a fresh link.
  const retry = () => { setVideoFailed(false); void playback.refetch() }
  return (
    <ModalDialog open={open} onClose={onClose} title={title} subtitle={subtitle} size="lg" closeLabel="Close">
      <PlayerFrame state={state} onRetry={retry} onVideoError={() => setVideoFailed(true)} />
    </ModalDialog>
  )
}
