'use client'

import { useEffect, useId, useLayoutEffect, useRef, useState, useSyncExternalStore } from 'react'
import { createPortal } from 'react-dom'
import { computeAnchoredPosition } from '@/components/ui/anchored-position'
import type { TourStop } from '@/lib/tour'

const PHONE = '(max-width: 767px)'
const subscribePhone = (listener: () => void) => {
  const query = window.matchMedia?.(PHONE)
  query?.addEventListener?.('change', listener)
  return () => query?.removeEventListener?.('change', listener)
}
const isPhone = () => window.matchMedia?.(PHONE).matches ?? false

/** The first match that is actually on screen (the sidebar also exists, hidden, on phones). */
function visibleMatch(selector: string) {
  return Array.from(document.querySelectorAll<HTMLElement>(selector)).find((element) => element.getClientRects().length > 0) ?? null
}

type Box = { top: number; left: number; width: number; height: number }
const PAD = 6

/**
 * TOUR-02: a short walk-through. On wide screens it spotlights the real control,
 * which stays clickable; on phones it is a card at the bottom that names it. A
 * non-modal dialog: focus moves to it, Escape or Skip ends it. A `press` stop
 * blurs everything but the control and ends when the person presses it.
 */
export function CoachMarks({ stops, onDone }: { stops: TourStop[]; onDone: (reason: 'finished' | 'skipped') => void }) {
  const phone = useSyncExternalStore(subscribePhone, isPhone, () => false)
  // Stops whose control is not on this person's screen are left out, decided once.
  const [shown] = useState(() => (typeof document === 'undefined' || isPhone() ? stops : stops.filter((stop) => stop.press || visibleMatch(stop.selector))))
  const [index, setIndex] = useState(0)
  const [box, setBox] = useState<Box | null>(null)
  const [position, setPosition] = useState<{ top: number; left: number } | null>(null)
  const panel = useRef<HTMLDivElement>(null)
  const titleId = useId()
  const bodyId = useId()
  const stop = shown[index]
  const last = index === shown.length - 1

  useEffect(() => {
    if (!stop) onDone('finished')
  }, [stop, onDone])

  useLayoutEffect(() => {
    if (!stop || (phone && !stop.press)) return setBox(null)
    const measure = () => {
      const target = visibleMatch(stop.selector)
      if (!target) return setBox(null)
      const rect = target.getBoundingClientRect()
      setBox({ top: rect.top - PAD, left: rect.left - PAD, width: rect.width + PAD * 2, height: rect.height + PAD * 2 })
    }
    visibleMatch(stop.selector)?.scrollIntoView?.({ block: stop.press ? 'center' : 'nearest' })
    measure()
    window.addEventListener('resize', measure)
    window.addEventListener('scroll', measure, true)
    return () => {
      window.removeEventListener('resize', measure)
      window.removeEventListener('scroll', measure, true)
    }
  }, [stop, phone])

  useLayoutEffect(() => {
    const node = panel.current
    if (!node || !box || phone) return setPosition(null)
    // The old position stays until the new one is known, so there is something to glide from.
    // A narrow control at the left edge is a menu item: sit beside it, not over the rest of the menu.
    const beside = box.left + box.width + 12
    if (box.left < 40 && box.width < 320 && beside + node.offsetWidth <= window.innerWidth - 8) {
      return setPosition({ top: Math.max(8, Math.min(box.top, window.innerHeight - node.offsetHeight - 8)), left: beside })
    }
    const { top, left } = computeAnchoredPosition({
      anchor: { top: box.top, bottom: box.top + box.height + 8, left: box.left, right: box.left + box.width },
      panel: { width: node.offsetWidth, height: node.offsetHeight },
      viewport: { width: window.innerWidth, height: window.innerHeight },
      placement: 'bottom-start',
    })
    setPosition({ top, left })
  }, [box, phone, index])

  useEffect(() => {
    panel.current?.focus()
  }, [index])

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => { if (event.key === 'Escape') onDone('skipped') }
    document.addEventListener('keydown', onKey)
    return () => document.removeEventListener('keydown', onKey)
  }, [onDone])

  useEffect(() => {
    if (!stop?.press) return
    const onClick = (event: MouseEvent) => {
      // After the control's own handler, which this must not get in the way of.
      if (visibleMatch(stop.selector)?.contains(event.target as Node)) window.setTimeout(() => onDone('finished'), 0)
    }
    document.addEventListener('click', onClick, true)
    return () => document.removeEventListener('click', onClick, true)
  }, [stop, onDone])

  if (!stop || typeof document === 'undefined') return null
  return createPortal(
    <div data-keep-interactive="">
      {box && stop.press ? [
        { top: 0, left: 0, right: 0, height: Math.max(0, box.top) },
        { top: box.top + box.height, left: 0, right: 0, bottom: 0 },
        { top: box.top, left: 0, width: Math.max(0, box.left), height: box.height },
        { top: box.top, left: box.left + box.width, right: 0, height: box.height },
      ].map((style, side) => (
        <div key={side} aria-hidden="true" data-tour-blur="" className="animate-dashboard-scrim-in fixed z-[60] bg-[rgba(20,16,58,0.55)] backdrop-blur-[3px]" style={style} />
      )) : null}
      {box ? (
        <div
          aria-hidden="true"
          className="pointer-events-none fixed z-[60] rounded-2xl ring-2 ring-dashboard-location transition-all duration-300 ease-out motion-reduce:transition-none"
          style={{ ...box, boxShadow: stop.press ? '0 0 0 4px rgba(255,255,255,0.35)' : '0 0 0 9999px rgba(20,16,58,0.55)' }}
        />
      ) : null}
      <div
        ref={panel}
        role="dialog"
        aria-modal="false"
        aria-labelledby={titleId}
        aria-describedby={bodyId}
        tabIndex={-1}
        className={`fixed z-[61] bg-[#231d63] p-5 text-white shadow-dashboard-overlay outline-none animate-dashboard-chip-in transition-[top,left] duration-500 ease-[cubic-bezier(0.22,1,0.36,1)] motion-reduce:transition-none ${phone || !box ? 'inset-x-3 bottom-[calc(var(--shell-bottom-offset,0px)+env(safe-area-inset-bottom)+0.75rem)] mx-auto max-w-sm rounded-2xl' : 'w-80 rounded-2xl'}`}
        style={phone || !box ? undefined : position ?? { top: 0, left: 0, visibility: 'hidden' }}
      >
        <div key={index} className="animate-dashboard-step-forward">
          {stop.press ? null : <p className="text-dashboard-secondary text-white/70">{index + 1} of {shown.length}</p>}
          <h2 id={titleId} className="mt-1 text-dashboard-section-title font-medium">{stop.title}</h2>
          <p id={bodyId} className="mt-1 text-dashboard-small text-white/85">{stop.body}{phone ? ` ${stop.phone}` : ''}</p>
        </div>
        {stop.press ? (
          <div className="mt-3 flex justify-end">
            <button type="button" onClick={() => onDone('skipped')} className="inline-flex min-h-11 items-center px-2 text-dashboard-small font-medium text-white/80 hover:text-white">Not now</button>
          </div>
        ) : <div className="mt-4 flex items-center gap-3">
          <span aria-hidden="true" className="flex flex-1 gap-1.5">
            {shown.map((item, dot) => <span key={item.title} className={`h-1.5 rounded-full transition-all motion-reduce:transition-none ${dot === index ? 'w-5 bg-dashboard-location' : 'w-1.5 bg-white/35'}`} />)}
          </span>
          {!last ? <button type="button" onClick={() => onDone('skipped')} className="inline-flex min-h-11 items-center px-2 text-dashboard-small font-medium text-white/80 hover:text-white">Skip tour</button> : null}
          <button type="button" onClick={() => (last ? onDone('finished') : setIndex(index + 1))} className="inline-flex min-h-11 items-center rounded-dashboard-control bg-white px-4 text-dashboard-small font-medium text-[#231d63] hover:bg-white/90 focus-visible:outline-2 focus-visible:outline-white">{last ? 'Got it' : 'Next'}</button>
        </div>}
      </div>
    </div>,
    document.body,
  )
}
