'use client'

import { useState } from 'react'
import { CalendarView, type CalendarState } from '@/components/dashboard/calendar/calendar-view'
import { addMonths, monthOf } from '@/components/dashboard/calendar/calendar-model'
import { fixtureLesson } from '@/components/dashboard/lessons/lesson-fixtures'
import type { CalendarData, CalendarLesson, LessonRow } from '@/lib/lessons-api'
import { ShellPreview } from '../shell/shell-preview'

type Role = 'admin' | 'independent' | 'tutor'

const TODAY = '2037-03-04'
const ZONE = 'Africa/Lagos'
const SAM = { id: 't-2', first_name: 'Sam', last_name: 'Lee' }
const PHYSICS = { id: 'c-2', name: 'Physics Foundations', subject: 'Physics', colour: 'rose' }

function lesson(day: number, hourUtc: number, over: Partial<LessonRow> = {}): CalendarLesson {
  const start = new Date(Date.UTC(2037, 2, day, hourUtc)).toISOString()
  const end = new Date(Date.UTC(2037, 2, day, hourUtc + 1)).toISOString()
  return { ...fixtureLesson({ id: `l-${day}-${hourUtc}`, scheduled_at: start, ends_at: end, ...over }), day: `2037-03-${String(day).padStart(2, '0')}` }
}

const LESSONS: CalendarLesson[] = [
  lesson(2, 15, { title: 'Quadratic equations' }),
  lesson(4, 9, { title: 'Indices and surds', starting_soon: true }),
  lesson(4, 14, { title: 'Forces and motion', course: PHYSICS, tutor: SAM }),
  lesson(4, 16, { title: 'Cell structure', course: PHYSICS, tutor: SAM }),
  lesson(9, 10, { title: 'Essay planning', status: 'cancelled' }),
  lesson(11, 13, { title: 'Factorising' }),
]

function dataFor(selected: string, lessons: CalendarLesson[]): CalendarData {
  const days: Record<string, number> = {}
  for (const item of lessons) if (item.status !== 'cancelled') days[item.day] = (days[item.day] || 0) + 1
  return { timezone: ZONE, lessons, days, selectedDay: { date: selected, lessons: lessons.filter((item) => item.day === selected) }, truncated: false }
}

/** Dev-only preview of the calendar (05 CAL-01). One URL per state, for screenshots without a login. */
export function CalendarPreview({ role, state, connection }: { role: Role; state: string; connection?: string }) {
  const [month, setMonth] = useState('2037-03')
  const [selected, setSelected] = useState(state === 'cal-empty-day' ? '2037-03-20' : TODAY)
  const empty = state === 'cal-empty'
  const data = dataFor(selected, empty ? [] : LESSONS)
  const view: CalendarState = state === 'cal-loading' ? { kind: 'loading' }
    : state === 'cal-error' ? { kind: 'error' }
      : { kind: 'ready', data, refreshFailed: state === 'cal-stale' }
  return (
    <ShellPreview
      options={{ role, rail: false, long: false, read: true, pending: 0, signedOut: false, path: '/dashboard/schedule', badge: '0', connection }}
      content={(
        <CalendarView
          state={view}
          month={month}
          selected={selected}
          today={TODAY}
          zone={ZONE}
          online={connection !== 'offline'}
          showTutor={role === 'admin'}
          onMonthChange={(delta) => { const next = addMonths(month, delta); setMonth(next); setSelected(`${next}-01`) }}
          onSelect={(date) => { setSelected(date); setMonth(monthOf(date)) }}
          onToday={() => { setMonth(monthOf(TODAY)); setSelected(TODAY) }}
          onNew={() => undefined}
          onRetry={() => undefined}
        />
      )}
    />
  )
}
