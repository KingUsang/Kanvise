'use client'

import { useEffect, useRef, useState } from 'react'
import { Maximize2, Pause, Play, RotateCcw, X } from 'lucide-react'
import type { HelpImageMedia, HelpMedia, HelpMediaHighlight, HelpVideoMedia } from '@/content/help'

function HighlightOverlay({ highlights }: { highlights: HelpMediaHighlight[] }) {
  return (
    <>
      {highlights.map((item, idx) => {
        const hasBox = typeof item.width === 'number' && typeof item.height === 'number'
        const pos = item.labelPosition ?? 'right'
        const horizAlign =
          item.x > 65
            ? 'right-0'
            : item.x < 18
              ? 'left-0'
              : 'left-1/2 -translate-x-1/2'
        const labelPlacement =
          pos === 'top'
            ? `bottom-full ${horizAlign} mb-2`
            : pos === 'bottom'
              ? `top-full ${horizAlign} mt-2`
              : pos === 'left'
                ? 'right-full top-1/2 mr-2.5 -translate-y-1/2'
                : 'left-full top-1/2 ml-2.5 -translate-y-1/2'

        if (hasBox) {
          return (
            <div
              key={idx}
              aria-hidden="true"
              style={{
                left: `${item.x}%`,
                top: `${item.y}%`,
                width: `${item.width}%`,
                height: `${item.height}%`,
              }}
              className="pointer-events-none absolute rounded-lg border-2 border-[#c26627] bg-[#c26627]/10 shadow-[0_0_0_2px_rgba(255,255,255,0.92)]"
            >
              {item.label || item.number ? (
                <span
                  className={`absolute ${labelPlacement} inline-flex items-center gap-1.5 whitespace-nowrap rounded-full bg-[#1d1940] px-2.5 py-1 text-[11px] font-medium text-white shadow-md ring-2 ring-white`}
                >
                  {item.number ? (
                    <span className="inline-flex size-4 items-center justify-center rounded-full bg-[#c26627] text-[10px] font-medium text-white">
                      {item.number}
                    </span>
                  ) : null}
                  {item.label ? <span>{item.label}</span> : null}
                </span>
              ) : null}
            </div>
          )
        }

        return (
          <span
            key={idx}
            aria-hidden="true"
            style={{ left: `${item.x}%`, top: `${item.y}%` }}
            className="pointer-events-none absolute -translate-x-1/2 -translate-y-1/2"
          >
            <span className="inline-flex items-center gap-1.5 whitespace-nowrap rounded-full bg-[#1d1940] px-2.5 py-1 text-[11px] font-medium text-white shadow-md ring-2 ring-white">
              {item.number ? (
                <span className="inline-flex size-4 items-center justify-center rounded-full bg-[#c26627] text-[10px] font-medium text-white">
                  {item.number}
                </span>
              ) : null}
              {item.label ? <span>{item.label}</span> : null}
            </span>
          </span>
        )
      })}
    </>
  )
}

function ImageFigure({ media }: { media: HelpImageMedia }) {
  const [zoomed, setZoomed] = useState(false)
  const isMobile = media.frame === 'mobile'
  const highlights = media.highlights ?? []

  useEffect(() => {
    if (!zoomed) return
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setZoomed(false)
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [zoomed])

  return (
    <>
      <figure className="my-4">
        <div
          className={
            isMobile
              ? 'relative flex justify-center rounded-xl border border-dashboard-outline bg-dashboard-page px-4 py-5'
              : 'group relative overflow-hidden rounded-xl border border-dashboard-outline bg-dashboard-surface shadow-sm'
          }
        >
          <button
            type="button"
            onClick={() => setZoomed(true)}
            aria-label={`Zoom screenshot: ${media.alt}`}
            className={
              isMobile
                ? 'group relative block w-full max-w-[300px] cursor-zoom-in overflow-hidden rounded-[22px] border border-dashboard-outline-strong bg-dashboard-surface shadow-md focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-dashboard-focus'
                : 'relative block w-full cursor-zoom-in text-left focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-dashboard-focus'
            }
          >
            {/* eslint-disable-next-line @next/next/no-img-element -- static local full-context product screenshot */}
            <img
              src={media.src}
              alt={media.alt}
              width={media.width}
              height={media.height}
              loading="lazy"
              decoding="async"
              className="block h-auto w-full select-none"
            />
            {highlights.length > 0 ? <HighlightOverlay highlights={highlights} /> : null}
            <span className="pointer-events-none absolute bottom-2 right-2 inline-flex items-center gap-1 rounded-lg bg-[#1d1940]/80 p-1.5 text-[11px] font-medium text-white opacity-85 shadow-sm backdrop-blur-xs transition group-hover:opacity-100 sm:bottom-2.5 sm:right-2.5 sm:px-2.5 sm:py-1">
              <Maximize2 aria-hidden="true" className="size-3.5 sm:size-3" />
              <span className="hidden sm:inline">Tap to zoom</span>
            </span>
          </button>
        </div>
        {media.caption ? (
          <figcaption className="mt-2 text-xs leading-5 text-dashboard-muted">
            {media.caption}
          </figcaption>
        ) : null}
      </figure>

      {zoomed ? (
        <div
          role="dialog"
          aria-modal="true"
          aria-label="Zoomed screenshot"
          onClick={() => setZoomed(false)}
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 p-3 backdrop-blur-xs sm:p-6"
        >
          <div
            onClick={(event) => event.stopPropagation()}
            className="relative max-h-[92dvh] w-full max-w-6xl overflow-auto rounded-2xl bg-dashboard-surface p-2 shadow-2xl sm:p-3"
          >
            <button
              type="button"
              onClick={() => setZoomed(false)}
              aria-label="Close zoomed screenshot"
              className="sticky top-2 z-10 ml-auto mb-2 flex size-10 items-center justify-center rounded-full bg-[#1d1940] text-white shadow-md hover:bg-[#241f60] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-white"
            >
              <X aria-hidden="true" className="size-5" />
            </button>
            <div className={isMobile ? 'mx-auto max-w-[380px] relative' : 'relative w-full'}>
              {/* eslint-disable-next-line @next/next/no-img-element -- zoomed local screenshot */}
              <img
                src={media.src}
                alt={media.alt}
                width={media.width}
                height={media.height}
                className="block h-auto w-full rounded-lg"
              />
              {highlights.length > 0 ? <HighlightOverlay highlights={highlights} /> : null}
            </div>
            {media.caption ? (
              <p className="mt-3 px-1 text-center text-sm text-dashboard-muted">{media.caption}</p>
            ) : null}
          </div>
        </div>
      ) : null}
    </>
  )
}

function VideoFigure({ media }: { media: HelpVideoMedia }) {
  const videoRef = useRef<HTMLVideoElement>(null)
  const [playing, setPlaying] = useState(false)

  function togglePlay() {
    const el = videoRef.current
    if (!el) return
    if (el.paused) {
      void el.play()
      setPlaying(true)
    } else {
      el.pause()
      setPlaying(false)
    }
  }

  function replay() {
    const el = videoRef.current
    if (!el) return
    el.currentTime = 0
    void el.play()
    setPlaying(true)
  }

  return (
    <figure className="my-4">
      <div className="overflow-hidden rounded-xl border border-dashboard-outline bg-dashboard-surface shadow-sm">
        <div className="flex items-center justify-between gap-2 border-b border-dashboard-outline bg-dashboard-page px-3.5 py-2 text-xs text-dashboard-muted">
          <span className="inline-flex items-center gap-1.5 font-medium text-dashboard-foreground">
            <Play aria-hidden="true" className="size-3.5 text-dashboard-primary" />
            Quick walkthrough · {media.durationLabel}
          </span>
          <div className="flex items-center gap-1.5">
            <button
              type="button"
              onClick={togglePlay}
              className="inline-flex min-h-8 items-center gap-1 rounded-md border border-dashboard-outline bg-dashboard-surface px-2.5 text-xs font-medium text-dashboard-foreground hover:bg-dashboard-surface-hover focus-visible:outline-2 focus-visible:outline-dashboard-focus"
            >
              {playing ? <Pause aria-hidden="true" className="size-3" /> : <Play aria-hidden="true" className="size-3" />}
              {playing ? 'Pause' : 'Play'}
            </button>
            <button
              type="button"
              onClick={replay}
              aria-label="Replay walkthrough"
              className="inline-flex size-8 items-center justify-center rounded-md border border-dashboard-outline bg-dashboard-surface text-dashboard-muted hover:bg-dashboard-surface-hover hover:text-dashboard-foreground focus-visible:outline-2 focus-visible:outline-dashboard-focus"
            >
              <RotateCcw aria-hidden="true" className="size-3.5" />
            </button>
          </div>
        </div>
        <div className="relative bg-dashboard-page">
          <video
            ref={videoRef}
            src={media.src}
            poster={media.poster}
            width={media.width}
            height={media.height}
            muted
            loop
            playsInline
            preload="metadata"
            aria-label={media.alt}
            onPlay={() => setPlaying(true)}
            onPause={() => setPlaying(false)}
            onClick={togglePlay}
            className="block h-auto w-full cursor-pointer"
          />
          {!playing ? (
            <button
              type="button"
              onClick={togglePlay}
              aria-label={`Play walkthrough: ${media.alt}`}
              className="absolute inset-0 flex items-center justify-center bg-[#1d1940]/15 transition hover:bg-[#1d1940]/25"
            >
              <span className="inline-flex items-center gap-2 rounded-full bg-[#2e2877] px-4 py-2.5 text-sm font-medium text-white shadow-lg ring-4 ring-white/85">
                <Play aria-hidden="true" className="size-4 fill-current" />
                Watch ({media.durationLabel})
              </span>
            </button>
          ) : null}
        </div>
      </div>
      {media.caption ? (
        <figcaption className="mt-2 text-xs leading-5 text-dashboard-muted">
          {media.caption}
        </figcaption>
      ) : null}
    </figure>
  )
}

export function HelpMediaFigure({ media }: { media: HelpMedia }) {
  if (media.kind === 'video') return <VideoFigure media={media} />
  return <ImageFigure media={media} />
}
