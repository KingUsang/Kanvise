'use client'

import { useState } from 'react'
import { CalendarView, type CalendarState } from '@/components/dashboard/calendar/calendar-view'
import { canMoveLesson, emptyCalendarFilters, monthOf, shiftAnchor, type CalendarFilters, type CalendarViewId } from '@/components/dashboard/calendar/calendar-model'
import { fixtureLesson } from '@/components/dashboard/lessons/lesson-fixtures'
import type { CalendarData, CalendarLesson, LessonRow } from '@/lib/lessons-api'
import { ShellPreview } from '../shell/shell-preview'

type Role = 'admin' | 'independent' | 'tutor'

const TODAY = '2037-03-04'
const NOW = '2037-03-04T11:30'
const ZONE = 'Africa/Lagos'
const SAM = { id: 't-2', first_name: 'Sam', last_name: 'Lee' }
const PHYSICS = { id: 'c-2', name: 'Physics Foundations', subject: 'Physics', colour: 'rose' }
const CHOICES = {
  courses: [{ id: 'c-1', name: 'Algebra 1' }, { id: 'c-2', name: 'Physics Foundations' }],
  students: [{ id: 's-1', name: 'Alex Thompson' }],
  tutors: [{ id: 't-1', name: 'Priya Shah' }, { id: 't-2', name: 'Sam Lee' }],
}

/** A lesson at a UTC hour (Lagos is one hour ahead), of `minutes` length. */
function lesson(day: number, hourUtc: number, over: Partial<LessonRow> & { minutes?: number; minute?: number } = {}): CalendarLesson {
  const { minutes = 60, minute = 0, ...rest } = over
  const start = new Date(Date.UTC(2037, 2, day, hourUtc, minute))
  const end = new Date(start.getTime() + minutes * 60_000)
  const local = new Date(start.getTime() + 3_600_000)
  return {
    ...fixtureLesson({ id: `l-${day}-${hourUtc}`, scheduled_at: start.toISOString(), ends_at: end.toISOString(), duration_minutes: minutes, ...rest }),
    day: local.toISOString().slice(0, 10),
  }
}

const LESSONS: CalendarLesson[] = [
  lesson(2, 15, { title: 'Quadratic equations' }),
  lesson(4, 9, { title: 'Indices and surds', starting_soon: true }),
  lesson(4, 14, { title: 'Forces and motion', course: PHYSICS, tutor: SAM }),
  lesson(4, 14, { id: 'l-4-14b', title: 'Waves', course: PHYSICS, tutor: SAM, minute: 30 }),
  lesson(4, 16, { title: 'Cell structure', course: PHYSICS, tutor: SAM }),
  lesson(4, 22, { title: 'Late revision', minutes: 120 }),
  lesson(5, 1, { title: 'Early start', minutes: 45 }),
  lesson(9, 10, { title: 'Essay planning', status: 'cancelled' }),
  lesson(11, 13, { title: 'Factorising' }),
]

function dataFor(selected: string, lessons: CalendarLesson[]): CalendarData {
  const days: Record<string, number> = {}
  for (const item of lessons) if (item.status !== 'cancelled') days[item.day] = (days[item.day] || 0) + 1
  return { timezone: ZONE, lessons, days, selectedDay: { date: selected, lessons: lessons.filter((item) => item.day === selected) }, truncated: false }
}

const VIEWS: Record<string, CalendarViewId> = { 'cal-week': 'week', 'cal-day': 'day', 'cal-agenda': 'agenda', 'cal-overnight': 'week', 'cal-popover': 'week', 'cal-filter': 'week', 'cal-filter-course': 'week' }

/**
 * Dev-only preview of the calendar (05 CAL-01 to CAL-09). One URL per state, for screenshots without a login.
 * States: cal (Month), cal-week, cal-day, cal-agenda, cal-overnight (a lesson from 11 PM to 1 AM, Week),
 * cal-popover, cal-filter, cal-filter-course, cal-empty, cal-empty-day, cal-loading, cal-error, cal-stale.
 */
export function CalendarPreview({ role, state, connection }: { role: Role; state: string; connection?: string }) {
  const [view, setView] = useState<CalendarViewId>(VIEWS[state] ?? 'month')
  const [selected, setSelected] = useState(state === 'cal-empty-day' ? '2037-03-20' : TODAY)
  const [filters, setFilters] = useState<CalendarFilters>(emptyCalendarFilters)
  const empty = state === 'cal-empty'
  const month = monthOf(selected)
  const data = dataFor(selected, empty ? [] : LESSONS)
  const ready: CalendarState = { kind: 'ready', data, refreshFailed: state === 'cal-stale' }
  const current: CalendarState = state === 'cal-loading' ? { kind: 'loading' } : state === 'cal-error' ? { kind: 'error' } : ready
  return (
    <ShellPreview
      options={{ role, rail: false, long: false, read: true, pending: 0, signedOut: false, path: '/dashboard/schedule', badge: '0', connection }}
      content={(
        <CalendarView
          state={current}
          view={view}
          views={state === 'cal-agenda' ? ['agenda', 'day'] : ['day', 'week', 'month']}
          month={month}
          selected={selected}
          today={TODAY}
          zone={ZONE}
          nowLocal={NOW}
          online={connection !== 'offline'}
          showTutor={role === 'admin'}
          filters={filters}
          choices={CHOICES}
          canMove={(item) => canMoveLesson(item, { id: 't-1', isAdmin: role === 'admin' })}
          onViewChange={setView}
          onNavigate={(delta) => setSelected(shiftAnchor(view, selected, delta))}
          onSelect={setSelected}
          onToday={() => setSelected(TODAY)}
          onOpenDay={(date) => { setSelected(date); setView('day') }}
          onNew={() => undefined}
          onRetry={() => undefined}
          onFiltersChange={setFilters}
          preview={{ popoverLessonId: state === 'cal-popover' ? 'l-4-9' : undefined, filter: state === 'cal-filter' ? true : state === 'cal-filter-course' ? 'course' : undefined }}
        />
      )}
    />
  )
}
