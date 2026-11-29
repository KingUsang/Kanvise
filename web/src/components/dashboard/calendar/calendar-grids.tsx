'use client'

import { useLayoutEffect, useMemo, useRef, useState, type KeyboardEvent, type PointerEvent } from 'react'
import { ArrowUp } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { CourseSwatch, courseColorOf } from '@/components/ui/course-swatch'
import { StatusChip } from '@/components/ui/status-chip'
import type { CalendarLesson } from '@/lib/lessons-api'
import { chipStatus, DAY_LABELS, formatClock, lessonRangeText, statusWord } from '@/lib/lessons-format'
import { studentsText } from './calendar-popover'
import {
  agendaDayLabel, dayNumber, dayTitle, drawnSegment, GRID_PX, HOUR_PX, hourLabel, initialScroll, layoutLanes, MIN_BLOCK_PX,
  monthGrid, monthOf, segmentsOf, targetAnnouncement, weekdayShort, type Segment,
} from './calendar-model'
import type { useLessonMove } from './use-lesson-move'

type Mover = ReturnType<typeof useLessonMove>

export type GridShared = {
  zone: string
  today: string
  /** The calendar's wall clock now, `YYYY-MM-DDTHH:mm`, for the now line. */
  nowLocal: string
  lessons: CalendarLesson[]
  showTutor: boolean
  mover: Mover
  canMove: (lesson: CalendarLesson) => boolean
  onOpen: (lesson: CalendarLesson) => void
}

const MOVE_HELP_ID = 'calendar-move-help'

/** Said to people using a keyboard or a screen reader, once per calendar. */
export function MoveHelp() {
  return <p id={MOVE_HELP_ID} className="sr-only">Press Enter to open a lesson. Press the arrow keys to go to the next lesson. To move a lesson, press M, then the arrow keys, then Enter to continue or Escape to cancel.</p>
}

function useChipHandlers({ mover, canMove, onOpen }: Pick<GridShared, 'mover' | 'canMove' | 'onOpen'>) {
  return (lesson: CalendarLesson, grab: (event: PointerEvent) => number = () => 0) => ({
    'data-lesson-chip': lesson.id,
    'aria-describedby': MOVE_HELP_ID,
    'aria-keyshortcuts': canMove(lesson) ? 'M' : undefined,
    onClick: () => { if (!mover.consumeDragClick()) onOpen(lesson) },
    onBlur: () => mover.onBlur(lesson),
    onPointerDown: (event: PointerEvent) => mover.onPointerDown(event, lesson, canMove(lesson), grab(event)),
    onKeyDown: (event: KeyboardEvent<HTMLElement>) => {
      if (mover.onKeyDown(event, lesson, canMove(lesson))) return
      const forward = event.key === 'ArrowDown' || event.key === 'ArrowRight'
      const back = event.key === 'ArrowUp' || event.key === 'ArrowLeft'
      if (!forward && !back) return
      const chips = [...(event.currentTarget.closest('[data-chips]')?.querySelectorAll<HTMLElement>('[data-lesson-chip]') ?? [])]
      const next = chips[chips.indexOf(event.currentTarget) + (forward ? 1 : -1)]
      if (next) {
        event.preventDefault()
        next.focus()
      }
    },
  })
}

const chipLabel = (lesson: CalendarLesson, zone: string) => `${lesson.title}, ${lessonRangeText(lesson.scheduled_at, lesson.ends_at, zone)}, ${statusWord(lesson)}${lesson.course ? `, ${lesson.course.name}` : ''}`

/* ------------------------------------------------------------------------ */
/* Week and Day: the 24 hour grid                                             */
/* ------------------------------------------------------------------------ */

type Block = { item: CalendarLesson; segment: Segment }

export function TimeGrid({ days, view, selected, onOpenDay, onNewAt, loading, empty, ...shared }: GridShared & {
  days: string[]
  view: 'week' | 'day'
  selected: string
  onOpenDay: (date: string) => void
  /** An empty slot was pressed. */
  onNewAt: (date: string, time: string) => void
  loading: boolean
  empty: boolean
}) {
  const { zone, today, nowLocal, lessons, mover, showTutor } = shared
  const chip = useChipHandlers(shared)
  const scroller = useRef<HTMLDivElement>(null)
  const [scrollTop, setScrollTop] = useState(0)

  const blocks = new Map<string, Block[]>()
  for (const lesson of lessons) {
    for (const segment of segmentsOf(lesson, zone)) {
      if (!days.includes(segment.date)) continue
      blocks.set(segment.date, [...(blocks.get(segment.date) ?? []), { item: lesson, segment: drawnSegment(segment) }])
    }
  }

  // The whole day is there; it opens on 7 AM, or on the earliest lesson if that is earlier (CAL-02).
  let earliest: number | null = null
  for (const list of blocks.values()) for (const { segment } of list) earliest = earliest === null ? segment.top : Math.min(earliest, segment.top)
  const anchor = days[0]
  useLayoutEffect(() => {
    if (scroller.current) scroller.current.scrollTop = initialScroll(earliest)
    // Scroll again only when the days change, not for every refetch.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [anchor, view])

  let above = 0
  for (const list of blocks.values()) for (const { segment } of list) if (!segment.continued && ((segment.top + segment.length) / 60) * HOUR_PX <= scrollTop) above += 1

  const columns = `3.5rem repeat(${days.length}, minmax(0, 1fr))`
  const nowDate = nowLocal.slice(0, 10)
  const nowMinutes = Number(nowLocal.slice(11, 13)) * 60 + Number(nowLocal.slice(14, 16))
  const target = mover.move?.target

  return (
    <div className="relative rounded-dashboard-panel border border-dashboard-outline bg-dashboard-surface" data-chips="" role="group" aria-label={view === 'week' ? 'Week' : dayTitle(selected)}>
      <div className="grid border-b border-dashboard-outline" style={{ gridTemplateColumns: columns }}>
        <span aria-hidden="true" />
        {days.map((date) => {
          const isToday = date === today
          return (
            <div key={date} className={`min-w-0 border-l border-dashboard-outline px-1 py-2 text-center ${view === 'day' ? 'text-left sm:px-3' : ''}`}>
              <button
                type="button"
                onClick={() => onOpenDay(date)}
                aria-label={`${dayTitle(date)}${isToday ? ', today' : ''}`}
                aria-current={isToday ? 'date' : undefined}
                disabled={view === 'day'}
                className="inline-flex min-h-11 flex-col items-center justify-center rounded-dashboard-control px-2 text-dashboard-small font-semibold uppercase text-dashboard-muted enabled:hover:bg-dashboard-surface-subtle focus-visible:outline-2 focus-visible:outline-dashboard-focus disabled:cursor-default"
              >
                <span aria-hidden="true">{view === 'day' ? new Intl.DateTimeFormat('en-GB', { weekday: 'long', timeZone: 'UTC' }).format(new Date(`${date}T12:00:00Z`)) : weekdayShort(date)}</span>
                <span aria-hidden="true" className={`inline-flex min-w-7 items-center justify-center rounded-full px-1 text-base normal-case ${isToday ? 'border-2 border-dashboard-location text-dashboard-foreground' : 'text-dashboard-foreground'}`}>{dayNumber(date)}</span>
              </button>
              {view === 'day' ? <span className="ml-2 text-dashboard-small text-dashboard-muted">{isToday ? <span className="font-semibold text-dashboard-location-text">Today</span> : null}</span> : null}
            </div>
          )
        })}
      </div>

      <div className="relative">
        {above > 0 ? (
          <button
            type="button"
            onClick={() => scroller.current?.scrollTo({ top: Math.max(0, initialScroll(earliest) - HOUR_PX), behavior: 'auto' })}
            className="absolute left-1/2 top-2 z-20 inline-flex min-h-11 -translate-x-1/2 items-center gap-1 rounded-full border border-dashboard-outline bg-dashboard-surface px-3 text-dashboard-small font-semibold text-dashboard-foreground shadow-dashboard-card focus-visible:outline-2 focus-visible:outline-dashboard-focus"
          >
            <ArrowUp aria-hidden="true" className="size-4" />
            {above} earlier {above === 1 ? 'lesson' : 'lessons'}
          </button>
        ) : null}
        <div
          ref={scroller}
          onScroll={(event) => setScrollTop(event.currentTarget.scrollTop)}
          tabIndex={0}
          aria-label="Lessons by hour"
          className={`relative max-h-[60dvh] overflow-y-auto focus-visible:outline-2 focus-visible:outline-dashboard-focus ${loading ? 'opacity-80' : ''}`}
        >
          <div className="grid" style={{ gridTemplateColumns: columns, height: GRID_PX }}>
            <div aria-hidden="true" className="relative">
              {Array.from({ length: 24 }, (_, hour) => (
                <span key={hour} className="absolute right-2 -translate-y-1/2 text-dashboard-secondary text-dashboard-muted" style={{ top: hour * HOUR_PX + (hour === 0 ? 8 : 0) }}>{hourLabel(hour)}</span>
              ))}
            </div>
            {days.map((date) => {
              const list = layoutLanes(blocks.get(date) ?? [])
              return (
                <div
                  key={date}
                  data-drop-day={date}
                  data-drop-kind="time"
                  data-testid={`column-${date}`}
                  className={`relative border-l border-dashboard-outline ${target?.date === date ? 'bg-dashboard-surface-subtle' : ''}`}
                  onClick={(event) => {
                    if (event.target !== event.currentTarget) return
                    const box = event.currentTarget.getBoundingClientRect()
                    const minutes = Math.min(1410, Math.max(0, Math.floor((((event.clientY - box.top) / HOUR_PX) * 60) / 30) * 30))
                    onNewAt(date, `${String(Math.floor(minutes / 60)).padStart(2, '0')}:${String(minutes % 60).padStart(2, '0')}`)
                  }}
                >
                  {Array.from({ length: 24 }, (_, hour) => (
                    <span key={hour} aria-hidden="true" className="pointer-events-none absolute inset-x-0 border-t border-dashboard-outline/70" style={{ top: hour * HOUR_PX }}>
                      <span className="absolute inset-x-0 border-t border-dashed border-dashboard-outline/40" style={{ top: HOUR_PX / 2 }} />
                    </span>
                  ))}
                  {list.map(({ item, segment, lane, lanes }) => {
                    const lesson = item
                    const height = Math.max(MIN_BLOCK_PX, (segment.length / 60) * HOUR_PX - 2)
                    const style = { top: (segment.top / 60) * HOUR_PX, height, left: `calc(${(lane / lanes) * 100}% + 2px)`, width: `calc(${100 / lanes}% - 4px)` }
                    const moving = mover.move?.lessonId === lesson.id
                    if (segment.continued) {
                      return (
                        <div key={`${lesson.id}-next`} aria-hidden="true" data-continued={lesson.id} style={style} className="pointer-events-none absolute z-10 overflow-hidden rounded-dashboard-control border border-dashed border-dashboard-outline-strong bg-dashboard-surface-subtle px-1.5 py-0.5 text-dashboard-secondary text-dashboard-muted">
                          <span className="block truncate">Continues: {lesson.title} until {formatClock(lesson.ends_at, zone)}</span>
                        </div>
                      )
                    }
                    const handlers = chip(lesson, (event) => {
                      const box = (event.currentTarget as HTMLElement).getBoundingClientRect()
                      return ((event.clientY - box.top) / HOUR_PX) * 60
                    })
                    return (
                      <button
                        key={lesson.id}
                        type="button"
                        style={style}
                        aria-label={chipLabel(lesson, zone)}
                        {...handlers}
                        className={`absolute z-10 flex select-none flex-col items-stretch overflow-hidden rounded-dashboard-control border border-dashboard-outline-strong bg-dashboard-surface-subtle px-1.5 py-0.5 text-left text-dashboard-secondary text-dashboard-foreground hover:bg-dashboard-surface-hover focus-visible:z-20 focus-visible:outline-2 focus-visible:outline-dashboard-focus ${moving ? 'opacity-50' : ''} ${shared.canMove(lesson) && !loading ? 'cursor-grab' : ''}`}
                      >
                        <span className={`flex min-w-0 items-center gap-1 font-semibold ${lesson.status === 'cancelled' ? 'line-through' : ''}`}>
                          {lesson.course ? <CourseSwatch color={courseColorOf({ id: lesson.course.id, colour: lesson.course.colour })} size="sm" /> : null}
                          <span className="truncate">{lesson.title}</span>
                        </span>
                        {height >= 40 ? <span className="truncate text-dashboard-muted">{statusWord(lesson)}{segment.endsNextDay ? `, ends ${formatClock(lesson.ends_at, zone)} next day` : ''}</span> : null}
                        {height >= 62 && (lesson.students.count > 0 || (showTutor && lesson.tutor)) ? <span className="truncate text-dashboard-muted">{view === 'day' && lesson.course ? `${lesson.course.name} · ` : ''}{studentsText(lesson)}</span> : null}
                      </button>
                    )
                  })}
                  {date === nowDate ? (
                    <span aria-hidden="true" data-now-line="" className="pointer-events-none absolute inset-x-0 z-10 border-t-2 border-dashboard-danger" style={{ top: (nowMinutes / 60) * HOUR_PX }}>
                      <span className="absolute -left-1 -top-[5px] size-2 rounded-full bg-dashboard-danger" />
                    </span>
                  ) : null}
                  {target && target.date === date && mover.move ? <Ghost lessons={lessons} move={mover.move} /> : null}
                </div>
              )
            })}
          </div>
        </div>
        {empty && !loading ? (
          <p className="pointer-events-none absolute inset-x-0 top-1/3 z-20 text-center text-dashboard-small font-semibold text-dashboard-muted">{view === 'week' ? 'No lessons this week.' : 'No lessons this day.'}</p>
        ) : null}
        {loading ? <p role="status" className="pointer-events-none absolute inset-x-0 top-1/3 z-20 text-center text-dashboard-small font-semibold text-dashboard-muted">Loading lessons…</p> : null}
      </div>
    </div>
  )
}

function Ghost({ lessons, move }: { lessons: CalendarLesson[]; move: NonNullable<Mover['move']> }) {
  const lesson = lessons.find((item) => item.id === move.lessonId)
  if (!lesson) return null
  const height = Math.max(MIN_BLOCK_PX, (lesson.duration_minutes / 60) * HOUR_PX - 2)
  return (
    <div aria-hidden="true" data-ghost="" className="pointer-events-none absolute inset-x-1 z-30 rounded-dashboard-control border-2 border-dashed border-dashboard-primary bg-dashboard-surface/90 px-1.5 py-0.5 text-dashboard-secondary font-semibold text-dashboard-foreground" style={{ top: (move.target.minutes / 60) * HOUR_PX, height }}>
      <span className="block truncate">{targetAnnouncement(move.target, true).split(', ').pop()}</span>
    </div>
  )
}

/* ------------------------------------------------------------------------ */
/* Month                                                                      */
/* ------------------------------------------------------------------------ */

const MONTH_LINES = 3

export function MonthGrid({ month, selected, onSelect, onOpenDay, loading, ...shared }: GridShared & {
  month: string
  selected: string
  onSelect: (date: string) => void
  onOpenDay: (date: string) => void
  loading: boolean
}) {
  const { zone, today, lessons, mover } = shared
  const chip = useChipHandlers(shared)
  const byDay = useMemo(() => {
    const map = new Map<string, CalendarLesson[]>()
    for (const lesson of lessons) map.set(lesson.day, [...(map.get(lesson.day) ?? []), lesson])
    return map
  }, [lessons])
  const weeks = monthGrid(month)
  const target = mover.move?.target
  return (
    <div className={`grid grid-cols-7 border-l border-t border-dashboard-outline ${loading ? 'opacity-80' : ''}`} data-chips="" role="group" aria-label={`Days of ${month}`}>
      {DAY_LABELS.map((label) => (
        <span key={label} className="border-b border-r border-dashboard-outline bg-dashboard-surface-subtle py-1 text-center text-dashboard-secondary font-semibold uppercase text-dashboard-muted">{label}</span>
      ))}
      {weeks.flat().map((date) => {
        const list = byDay.get(date) ?? []
        const isToday = date === today
        const outside = monthOf(date) !== month
        const isSelected = date === selected
        const label = `${dayTitle(date)}${isToday ? ', today' : ''}, ${list.length} ${list.length === 1 ? 'lesson' : 'lessons'}`
        return (
          <div
            key={date}
            data-drop-day={date}
            data-drop-kind="day"
            onClick={(event) => { if (event.target === event.currentTarget) onSelect(date) }}
            className={`flex min-h-28 min-w-0 flex-col items-stretch gap-1 border-b border-r border-dashboard-outline p-1 sm:p-2 ${target?.date === date ? 'bg-dashboard-surface-hover outline-2 -outline-offset-2 outline-dashboard-primary' : isSelected ? 'bg-dashboard-surface-hover' : outside ? 'bg-dashboard-surface-subtle' : 'bg-dashboard-surface'}`}
          >
            <button
              type="button"
              aria-label={label}
              aria-pressed={isSelected}
              aria-current={isToday ? 'date' : undefined}
              onClick={() => onSelect(date)}
              className="inline-flex min-h-11 min-w-11 items-center justify-start self-start rounded-dashboard-control focus-visible:outline-2 focus-visible:outline-dashboard-focus"
            >
              <span aria-hidden="true" className={`inline-flex size-7 items-center justify-center rounded-full text-dashboard-small font-semibold ${isToday ? 'border-2 border-dashboard-location text-dashboard-foreground' : outside ? 'text-dashboard-muted' : 'text-dashboard-foreground'}`}>{dayNumber(date)}</span>
            </button>
            {list.slice(0, MONTH_LINES).map((lesson) => (
              <button
                key={lesson.id}
                type="button"
                aria-label={chipLabel(lesson, zone)}
                {...chip(lesson)}
                className={`flex min-h-6 min-w-0 select-none items-center gap-1 rounded text-left text-dashboard-secondary text-dashboard-foreground hover:bg-dashboard-surface-subtle focus-visible:outline-2 focus-visible:outline-dashboard-focus ${lesson.status === 'cancelled' ? 'line-through' : ''} ${mover.move?.lessonId === lesson.id ? 'opacity-50' : ''}`}
              >
                {lesson.course ? <CourseSwatch color={courseColorOf({ id: lesson.course.id, colour: lesson.course.colour })} size="sm" /> : null}
                <span className="truncate">{formatClock(lesson.scheduled_at, zone)} {lesson.title}</span>
              </button>
            ))}
            {list.length > MONTH_LINES ? (
              <button type="button" onClick={() => onOpenDay(date)} aria-label={`${list.length - MONTH_LINES} more on ${dayTitle(date)}`} className="min-h-6 self-start rounded text-dashboard-secondary font-semibold text-dashboard-primary hover:underline focus-visible:outline-2 focus-visible:outline-dashboard-focus">+{list.length - MONTH_LINES} more</button>
            ) : null}
          </div>
        )
      })}
    </div>
  )
}

/* ------------------------------------------------------------------------ */
/* Agenda                                                                     */
/* ------------------------------------------------------------------------ */

export function AgendaList({ lessons, today, zone, showTutor, onOpen, from, loading, canShowMore, onShowMore, onNew, online, filtered, onClearFilters }: {
  lessons: CalendarLesson[]
  today: string
  zone: string
  showTutor: boolean
  onOpen: (lesson: CalendarLesson) => void
  from: string
  loading: boolean
  canShowMore: boolean
  onShowMore: () => void
  onNew: () => void
  online: boolean
  filtered: boolean
  onClearFilters: () => void
}) {
  const groups = useMemo(() => {
    const map = new Map<string, CalendarLesson[]>()
    for (const lesson of [...lessons].sort((a, b) => a.scheduled_at.localeCompare(b.scheduled_at))) {
      if (lesson.day < from) continue
      map.set(lesson.day, [...(map.get(lesson.day) ?? []), lesson])
    }
    return [...map.entries()]
  }, [lessons, from])

  return (
    <div aria-busy={loading} className={loading ? 'opacity-80' : undefined}>
      {loading && groups.length === 0 ? <p role="status" className="py-6 text-center text-dashboard-small text-dashboard-muted">Loading lessons…</p> : null}
      {!loading && groups.length === 0 ? (
        <div className="rounded-dashboard-panel border border-dashed border-dashboard-outline bg-dashboard-surface px-4 py-8 text-center">
          <p className="font-semibold text-dashboard-foreground">{filtered ? 'No lessons match these filters.' : 'No lessons in the next two weeks.'}</p>
          <div className="mt-3">
            {filtered
              ? <Button variant="outline" onClick={onClearFilters}>Clear filters</Button>
              : <Button variant="primary" disabledReason={online ? undefined : "You're offline. You can schedule a lesson when you're back online."} onClick={onNew}>New lesson</Button>}
          </div>
        </div>
      ) : (
        <ol className="space-y-4">
          {groups.map(([date, list]) => (
            <li key={date}>
              <h2 className="text-dashboard-small font-semibold text-dashboard-foreground">{agendaDayLabel(date, today)}</h2>
              <ul className="mt-1 divide-y divide-dashboard-outline rounded-dashboard-panel border border-dashboard-outline bg-dashboard-surface">
                {list.map((lesson) => (
                  <li key={lesson.id}>
                    <button
                      type="button"
                      onClick={() => onOpen(lesson)}
                      aria-label={chipLabel(lesson, zone)}
                      className="flex min-h-11 w-full items-start gap-3 px-3 py-3 text-left hover:bg-dashboard-surface-subtle focus-visible:outline-2 focus-visible:outline-dashboard-focus"
                    >
                      <span className="w-16 shrink-0 text-dashboard-small font-semibold text-dashboard-foreground">{formatClock(lesson.scheduled_at, zone)}</span>
                      <span className="min-w-0 flex-1">
                        <span className="flex min-w-0 items-center gap-2">
                          {lesson.course ? <CourseSwatch color={courseColorOf({ id: lesson.course.id, colour: lesson.course.colour })} size="sm" /> : null}
                          <span className={`truncate font-semibold text-dashboard-foreground ${lesson.status === 'cancelled' ? 'line-through' : ''}`}>{lesson.title}</span>
                        </span>
                        <span className="mt-0.5 block truncate text-dashboard-small text-dashboard-muted">{[studentsText(lesson), showTutor && lesson.tutor ? `with ${lesson.tutor.first_name} ${lesson.tutor.last_name}`.trim() : null].filter(Boolean).join(' · ')}</span>
                      </span>
                      <StatusChip status={chipStatus(lesson)} label={statusWord(lesson)} />
                    </button>
                  </li>
                ))}
              </ul>
            </li>
          ))}
        </ol>
      )}
      {canShowMore ? (
        <div className="mt-4 text-center">
          <Button variant="outline" onClick={onShowMore}>Show later lessons</Button>
        </div>
      ) : null}
    </div>
  )
}
