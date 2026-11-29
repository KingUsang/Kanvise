'use client'

import { useCallback, useEffect, useRef, useState, type KeyboardEvent, type PointerEvent } from 'react'
import { wallParts } from '@/lib/lessons-format'
import type { CalendarLesson } from '@/lib/lessons-api'
import { minutesAtOffset, stepMove, targetAnnouncement, type CalendarViewId, type MoveTarget } from './calendar-model'

/*
 * Moving a lesson on the calendar (05 CAL-07), by mouse or by keyboard. Both
 * end the same way: `onCommit(lesson, target)` opens the Reschedule dialog
 * with the new time filled in, so the same rules, clash warning and Undo
 * apply as everywhere else. Nothing is saved here.
 */

export type MoveState = { lessonId: string; mode: 'keyboard' | 'drag'; origin: MoveTarget; target: MoveTarget }

const DRAG_THRESHOLD_PX = 5

const minutesOfTime = (time: string) => Number(time.slice(0, 2)) * 60 + Number(time.slice(3, 5))

/** Where the lesson starts now, in the calendar's zone. */
export function originOf(lesson: Pick<CalendarLesson, 'scheduled_at'>, zone: string): MoveTarget {
  const { date, time } = wallParts(lesson.scheduled_at, zone)
  return { date, minutes: minutesOfTime(time) }
}

const same = (a: MoveTarget, b: MoveTarget) => a.date === b.date && a.minutes === b.minutes

/** Finds the day column (or month cell) under the pointer. Day columns carry `data-drop-day` and `data-drop-kind`. */
export function targetAt(x: number, y: number, origin: MoveTarget, grabMinutes: number): MoveTarget | null {
  for (const element of document.querySelectorAll<HTMLElement>('[data-drop-day]')) {
    const box = element.getBoundingClientRect()
    if (x < box.left || x >= box.right) continue
    const date = element.dataset.dropDay as string
    if (element.dataset.dropKind === 'day') {
      if (y >= box.top && y < box.bottom) return { date, minutes: origin.minutes }
      continue
    }
    return { date, minutes: minutesAtOffset(y - box.top, grabMinutes) }
  }
  return null
}

export function useLessonMove({ view, zone, enabled, onCommit }: {
  view: CalendarViewId
  zone: string
  /** False while offline. */
  enabled: boolean
  onCommit: (lesson: CalendarLesson, target: MoveTarget) => void
}) {
  const [move, setMove] = useState<MoveState | null>(null)
  const [announcement, setAnnouncement] = useState('')
  const latest = useRef({ view, zone, enabled, onCommit, move })
  const suppressClick = useRef(false)
  const stopDrag = useRef<(() => void) | null>(null)

  useEffect(() => {
    latest.current = { view, zone, enabled, onCommit, move }
  })
  useEffect(() => () => stopDrag.current?.(), [])

  const cancel = useCallback((say = true) => {
    stopDrag.current?.()
    setMove(null)
    if (say) setAnnouncement('Move cancelled. The lesson has not changed.')
  }, [])

  const commit = useCallback((lesson: CalendarLesson, state: MoveState) => {
    setMove(null)
    if (same(state.origin, state.target)) {
      setAnnouncement('The lesson stays where it is.')
      return
    }
    setAnnouncement('Check the new time in the dialog, then reschedule.')
    latest.current.onCommit(lesson, state.target)
  }, [])

  /** Key handling for a focused lesson. Returns true when the key was used. */
  const onKeyDown = useCallback((event: KeyboardEvent, lesson: CalendarLesson, movable: boolean) => {
    const current = latest.current.move
    if (current && current.lessonId === lesson.id) {
      if (event.key === 'Escape') {
        event.preventDefault()
        event.stopPropagation()
        cancel()
        return true
      }
      if (event.key === 'Enter') {
        event.preventDefault()
        commit(lesson, current)
        return true
      }
      const next = stepMove(latest.current.view, current.target, event.key)
      if (next) {
        event.preventDefault()
        setMove({ ...current, target: next })
        setAnnouncement(targetAnnouncement(next, latest.current.view === 'week' || latest.current.view === 'day'))
        return true
      }
      return false
    }
    if ((event.key === 'm' || event.key === 'M') && !event.ctrlKey && !event.metaKey && !event.altKey) {
      if (!movable || !latest.current.enabled) return false
      event.preventDefault()
      const origin = originOf(lesson, latest.current.zone)
      setMove({ lessonId: lesson.id, mode: 'keyboard', origin, target: origin })
      setAnnouncement(`Moving ${lesson.title}. Now ${targetAnnouncement(origin, latest.current.view === 'week' || latest.current.view === 'day')}. Use the arrow keys to choose a new time, Enter to continue, Escape to cancel.`)
      return true
    }
    return false
  }, [cancel, commit])

  /** Leaving a lesson while moving it by keyboard drops the move. */
  const onBlur = useCallback((lesson: CalendarLesson) => {
    const current = latest.current.move
    if (current && current.mode === 'keyboard' && current.lessonId === lesson.id) cancel(false)
  }, [cancel])

  /** Mouse drag. Touch and pen never drag (CAL-07): it fights scrolling. */
  const onPointerDown = useCallback((event: PointerEvent, lesson: CalendarLesson, movable: boolean, grabMinutes: number) => {
    if (event.pointerType !== 'mouse' || event.button !== 0 || !movable || !latest.current.enabled) return
    const origin = originOf(lesson, latest.current.zone)
    const startX = event.clientX
    const startY = event.clientY
    let dragging = false
    const onMoveEvent = (moved: globalThis.PointerEvent) => {
      if (!dragging && Math.hypot(moved.clientX - startX, moved.clientY - startY) < DRAG_THRESHOLD_PX) return
      const target = targetAt(moved.clientX, moved.clientY, origin, grabMinutes)
      if (!target) return
      dragging = true
      setMove({ lessonId: lesson.id, mode: 'drag', origin, target })
      setAnnouncement(targetAnnouncement(target, latest.current.view === 'week' || latest.current.view === 'day'))
    }
    const finish = () => {
      window.removeEventListener('pointermove', onMoveEvent)
      window.removeEventListener('pointerup', onUp)
      window.removeEventListener('keydown', onKey, true)
      stopDrag.current = null
    }
    const onUp = (released: globalThis.PointerEvent) => {
      const target = dragging ? targetAt(released.clientX, released.clientY, origin, grabMinutes) : null
      finish()
      if (!dragging) return
      suppressClick.current = true
      window.setTimeout(() => { suppressClick.current = false }, 0)
      if (target) commit(lesson, { lessonId: lesson.id, mode: 'drag', origin, target })
      else cancel()
    }
    const onKey = (key: globalThis.KeyboardEvent) => {
      if (key.key !== 'Escape') return
      key.stopPropagation()
      finish()
      suppressClick.current = true
      window.setTimeout(() => { suppressClick.current = false }, 0)
      cancel()
    }
    window.addEventListener('pointermove', onMoveEvent)
    window.addEventListener('pointerup', onUp)
    window.addEventListener('keydown', onKey, true)
    stopDrag.current = finish
  }, [cancel, commit])

  /** True once after a drag, so the click that ends a drag does not also open the popover. */
  const consumeDragClick = useCallback(() => {
    const was = suppressClick.current
    suppressClick.current = false
    return was
  }, [])

  return { move, announcement, onKeyDown, onBlur, onPointerDown, consumeDragClick, cancel }
}
