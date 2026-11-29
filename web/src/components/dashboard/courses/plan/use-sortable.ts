'use client'

import { useCallback, useEffect, useRef, useState, type CSSProperties, type KeyboardEvent, type PointerEvent } from 'react'

/*
 * Reordering a short vertical list by its handle (04 CRS-04): drag with a
 * mouse, a finger or a pen (pointer events, so it works on touch), or press
 * the arrow keys on the focused handle. No drag library is installed, so this
 * is the whole implementation. The moved row follows the pointer and the rows
 * it passes make room; with reduced motion the rows jump without sliding.
 *
 * The hook never changes the list. It calls `onMove(id, toIndex)` once, when
 * the drop happens or a key is pressed, and the caller saves the new order.
 */

type Drag = { id: string; from: number; to: number; delta: number }

export type Sortable = {
  /** The id being dragged, or null. */
  draggingId: string | null
  /** Spread on each row. */
  itemProps: (id: string) => { ref: (element: HTMLElement | null) => void; style: CSSProperties; 'data-dragging'?: '' }
  /** Spread on the handle button. */
  handleProps: (id: string) => {
    onPointerDown: (event: PointerEvent<HTMLElement>) => void
    onPointerMove: (event: PointerEvent<HTMLElement>) => void
    onPointerUp: (event: PointerEvent<HTMLElement>) => void
    onPointerCancel: (event: PointerEvent<HTMLElement>) => void
    onKeyDown: (event: KeyboardEvent<HTMLElement>) => void
    style: CSSProperties
  }
}

/** Where the dragged row would land: the first row whose middle it has not passed. */
export function dropIndex(mids: number[], from: number, centre: number) {
  let to = from
  for (let index = from + 1; index < mids.length; index += 1) if (centre > mids[index]) to = index
  for (let index = from - 1; index >= 0; index -= 1) if (centre < mids[index]) to = index
  return to
}

export function useSortable({ ids, onMove, disabled = false }: {
  ids: string[]
  /** Called with the 0-based place the row moved to. */
  onMove: (id: string, toIndex: number, reason: 'drag' | 'keyboard') => void
  disabled?: boolean
}): Sortable {
  const elements = useRef(new Map<string, HTMLElement>())
  const rects = useRef<DOMRect[]>([])
  const startY = useRef(0)
  const [drag, setDrag] = useState<Drag | null>(null)
  const dragRef = useRef<Drag | null>(null)
  const idsRef = useRef(ids)
  idsRef.current = ids
  const moveRef = useRef(onMove)
  moveRef.current = onMove

  const update = useCallback((next: Drag | null) => {
    dragRef.current = next
    setDrag(next)
  }, [])

  // Escape puts a dragged row back.
  useEffect(() => {
    if (!drag) return
    const onKey = (event: globalThis.KeyboardEvent) => {
      if (event.key === 'Escape') update(null)
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [drag, update])

  const itemProps: Sortable['itemProps'] = (id) => {
    const style: CSSProperties = {}
    let dragging = false
    if (drag) {
      const index = ids.indexOf(id)
      if (id === drag.id) {
        dragging = true
        style.transform = `translateY(${drag.delta}px)`
        style.zIndex = 20
        style.position = 'relative'
        style.transition = 'none'
      } else {
        const list = rects.current
        if (drag.from < drag.to && index > drag.from && index <= drag.to && list[index - 1] && list[index]) style.transform = `translateY(${list[index - 1].top - list[index].top}px)`
        else if (drag.to < drag.from && index >= drag.to && index < drag.from && list[index + 1] && list[index]) style.transform = `translateY(${list[index + 1].top - list[index].top}px)`
      }
    }
    return {
      ref: (element) => {
        if (element) elements.current.set(id, element)
        else elements.current.delete(id)
      },
      style,
      ...(dragging ? { 'data-dragging': '' as const } : {}),
    }
  }

  const handleProps: Sortable['handleProps'] = (id) => ({
    style: { touchAction: 'none' },
    onPointerDown: (event) => {
      if (disabled || (event.pointerType === 'mouse' && event.button !== 0)) return
      const from = idsRef.current.indexOf(id)
      if (from < 0 || idsRef.current.length < 2) return
      rects.current = idsRef.current.map((itemId) => elements.current.get(itemId)?.getBoundingClientRect() ?? new DOMRect())
      startY.current = event.clientY
      try { event.currentTarget.setPointerCapture(event.pointerId) } catch { /* not supported in every test or old browser */ }
      update({ id, from, to: from, delta: 0 })
    },
    onPointerMove: (event) => {
      const current = dragRef.current
      if (!current || current.id !== id) return
      const delta = event.clientY - startY.current
      const box = rects.current[current.from]
      const centre = box.top + box.height / 2 + delta
      const to = dropIndex(rects.current.map((rect) => rect.top + rect.height / 2), current.from, centre)
      update({ ...current, to, delta })
    },
    onPointerUp: (event) => {
      const current = dragRef.current
      if (!current || current.id !== id) return
      try { event.currentTarget.releasePointerCapture(event.pointerId) } catch { /* already released */ }
      update(null)
      if (current.to !== current.from) moveRef.current(id, current.to, 'drag')
    },
    onPointerCancel: () => {
      if (dragRef.current?.id === id) update(null)
    },
    onKeyDown: (event) => {
      if (disabled) return
      const from = idsRef.current.indexOf(id)
      const last = idsRef.current.length - 1
      let to = from
      if (event.key === 'ArrowUp') to = from - 1
      else if (event.key === 'ArrowDown') to = from + 1
      else if (event.key === 'Home') to = 0
      else if (event.key === 'End') to = last
      else return
      event.preventDefault()
      to = Math.max(0, Math.min(last, to))
      if (to !== from) moveRef.current(id, to, 'keyboard')
    },
  })

  return { draggingId: drag?.id ?? null, itemProps, handleProps }
}
