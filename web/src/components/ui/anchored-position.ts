'use client'

import { useCallback, useLayoutEffect, useState, type RefObject } from 'react'

export type AnchorPlacement = 'bottom-end' | 'bottom-start' | 'top-start' | 'top-end'

export type AnchoredPosition = { top: number; left: number; maxHeight: number }

const GAP = 4
const EDGE = 8

/**
 * Where to put a panel of `panel` size next to `anchor`, inside a viewport of
 * `viewport` size. The panel opens on the side asked for and flips to the other
 * side when it does not fit there but fits (or has more room) on the other.
 * It then shifts sideways so it stays inside the viewport. Pure, so it can be
 * tested without a layout engine.
 */
export function computeAnchoredPosition({ anchor, panel, viewport, placement }: {
  anchor: { top: number; bottom: number; left: number; right: number }
  panel: { width: number; height: number }
  viewport: { width: number; height: number }
  placement: AnchorPlacement
}): AnchoredPosition {
  const wantsTop = placement.startsWith('top')
  const spaceBelow = viewport.height - anchor.bottom - GAP - EDGE
  const spaceAbove = anchor.top - GAP - EDGE
  const fitsWanted = panel.height <= (wantsTop ? spaceAbove : spaceBelow)
  const fitsOther = panel.height <= (wantsTop ? spaceBelow : spaceAbove)
  const roomier = (wantsTop ? spaceBelow : spaceAbove) > (wantsTop ? spaceAbove : spaceBelow)
  const onTop = fitsWanted ? wantsTop : fitsOther || roomier ? !wantsTop : wantsTop

  const space = Math.max(0, onTop ? spaceAbove : spaceBelow)
  const height = Math.min(panel.height, space)
  const top = onTop ? anchor.top - GAP - height : anchor.bottom + GAP

  const alignEnd = placement.endsWith('end')
  const rawLeft = alignEnd ? anchor.right - panel.width : anchor.left
  const maxLeft = viewport.width - EDGE - panel.width
  const left = Math.max(EDGE, Math.min(rawLeft, maxLeft))

  return { top, left, maxHeight: Math.max(0, viewport.height - 2 * EDGE) }
}

/**
 * Keeps a portalled, fixed-position panel next to its trigger. Measures after
 * render (before paint) and again on resize and on scroll of any ancestor, so
 * the panel follows the trigger and never leaves the viewport.
 */
export function useAnchoredPosition(
  open: boolean,
  anchorRef: RefObject<HTMLElement | null>,
  panelRef: RefObject<HTMLElement | null>,
  placement: AnchorPlacement,
) {
  const [position, setPosition] = useState<AnchoredPosition | null>(null)

  const update = useCallback(() => {
    const anchor = anchorRef.current
    const panel = panelRef.current
    if (!anchor || !panel) return
    const rect = anchor.getBoundingClientRect()
    setPosition((previous) => {
      const next = computeAnchoredPosition({
        anchor: rect,
        panel: { width: panel.offsetWidth, height: panel.scrollHeight || panel.offsetHeight },
        viewport: { width: document.documentElement.clientWidth || window.innerWidth, height: window.innerHeight },
        placement,
      })
      return previous && previous.top === next.top && previous.left === next.left && previous.maxHeight === next.maxHeight ? previous : next
    })
  }, [anchorRef, panelRef, placement])

  useLayoutEffect(() => {
    if (!open) {
      setPosition(null)
      return
    }
    update()
    window.addEventListener('resize', update)
    window.addEventListener('scroll', update, true)
    return () => {
      window.removeEventListener('resize', update)
      window.removeEventListener('scroll', update, true)
    }
  }, [open, update])

  return position
}
