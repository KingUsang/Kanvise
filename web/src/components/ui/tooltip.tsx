'use client'

import { cloneElement, useCallback, useEffect, useId, useLayoutEffect, useRef, useState, useSyncExternalStore, type ReactElement, type ReactNode } from 'react'
import { createPortal } from 'react-dom'

type TriggerProps = {
  'aria-describedby'?: string
  onFocus?: (event: React.FocusEvent<HTMLElement>) => void
  onBlur?: (event: React.FocusEvent<HTMLElement>) => void
  onPointerDown?: (event: React.PointerEvent<HTMLElement>) => void
}

type TooltipSide = 'top' | 'bottom' | 'right'

const TAP_VISIBLE_MS = 2500
const GAP = 8
const EDGE = 8
const subscribeNothing = () => () => {}

/**
 * Short hint shown on hover, keyboard focus and tap (SH-12). Escape hides it.
 * Portalled to document.body so scrollable containers (such as the collapsed
 * sidebar rail) never clip it.
 * Never put the only copy of important information here. Use
 * `describes={false}` when the text already is the trigger's accessible name
 * (for example the collapsed sidebar rail), so it is not read twice.
 */
export function Tooltip({ content, children, side = 'top', describes = true, className = '' }: {
  content: ReactNode
  children: ReactElement<TriggerProps>
  side?: TooltipSide
  describes?: boolean
  /** Wrapper classes, for example `flex w-full` around a full-width link. */
  className?: string
}) {
  const id = useId()
  const [open, setOpen] = useState(false)
  // Counts taps so each tap restarts the auto-hide timer.
  const [tap, setTap] = useState(0)
  const [coords, setCoords] = useState<{ top: number; left: number } | null>(null)
  const wrapperRef = useRef<HTMLSpanElement>(null)
  const tipRef = useRef<HTMLSpanElement>(null)
  const canPortal = useSyncExternalStore(subscribeNothing, () => true, () => false)

  const updatePosition = useCallback(() => {
    const anchor = wrapperRef.current
    const tip = tipRef.current
    if (!anchor || !tip) return
    const rect = anchor.getBoundingClientRect()
    const tipW = tip.offsetWidth
    const tipH = tip.offsetHeight
    const vw = document.documentElement.clientWidth || window.innerWidth
    const vh = window.innerHeight
    let top = 0
    let left = 0
    if (side === 'right') {
      top = rect.top + (rect.height - tipH) / 2
      left = rect.right + GAP
    } else if (side === 'bottom') {
      top = rect.bottom + GAP
      left = rect.left + (rect.width - tipW) / 2
    } else {
      top = rect.top - GAP - tipH
      left = rect.left + (rect.width - tipW) / 2
    }
    const clampedTop = Math.max(EDGE, Math.min(top, vh - EDGE - tipH))
    const clampedLeft = Math.max(EDGE, Math.min(left, vw - EDGE - tipW))
    setCoords((prev) => (prev && prev.top === clampedTop && prev.left === clampedLeft ? prev : { top: clampedTop, left: clampedLeft }))
  }, [side])

  useLayoutEffect(() => {
    if (!open) return
    updatePosition()
    window.addEventListener('resize', updatePosition)
    window.addEventListener('scroll', updatePosition, true)
    return () => {
      window.removeEventListener('resize', updatePosition)
      window.removeEventListener('scroll', updatePosition, true)
    }
  }, [open, updatePosition])

  useEffect(() => {
    if (!open) return
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setOpen(false)
    }
    document.addEventListener('keydown', onKeyDown)
    return () => document.removeEventListener('keydown', onKeyDown)
  }, [open])

  useEffect(() => {
    if (tap === 0) return
    const timer = setTimeout(() => setOpen(false), TAP_VISIBLE_MS)
    return () => clearTimeout(timer)
  }, [tap])

  const trigger = cloneElement(children, {
    'aria-describedby': describes ? [children.props['aria-describedby'], id].filter(Boolean).join(' ') : children.props['aria-describedby'],
    onFocus: (event) => {
      children.props.onFocus?.(event)
      setOpen(true)
    },
    onBlur: (event) => {
      children.props.onBlur?.(event)
      setOpen(false)
    },
    onPointerDown: (event) => {
      children.props.onPointerDown?.(event)
      if (event.pointerType !== 'touch') return
      setOpen(true)
      setTap((count) => count + 1)
    },
  })

  const tip = (
    <span
      ref={tipRef}
      id={id}
      role="tooltip"
      aria-hidden={describes ? undefined : true}
      hidden={!open}
      style={coords ? { top: coords.top, left: coords.left } : undefined}
      className="pointer-events-none fixed z-[100001] w-max max-w-60 rounded-dashboard-control bg-dashboard-primary px-2.5 py-1.5 text-dashboard-secondary font-medium text-white shadow-dashboard-overlay"
    >
      {content}
    </span>
  )

  return (
    <span ref={wrapperRef} className={`relative ${className || 'inline-flex'}`} onMouseEnter={() => setOpen(true)} onMouseLeave={() => setOpen(false)}>
      {trigger}
      {canPortal ? createPortal(tip, document.body) : tip}
    </span>
  )
}
