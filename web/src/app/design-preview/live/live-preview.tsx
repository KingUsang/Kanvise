'use client'

import { LiveLessonsView, type LiveLessonsState } from '@/components/dashboard/lessons/live-lessons-view'
import type { LiveLesson } from '@/lib/classroom-api'
import { ShellPreview } from '../shell/shell-preview'

const noop = () => undefined
const ZONE = 'Africa/Lagos'
const at = (hour: number, minute = 0) => new Date(Date.UTC(2037, 2, 2, hour, minute)).toISOString()

const LESSONS: LiveLesson[] = [
  {
    lesson_id: 'l-1', title: 'Quadratic equations', course_id: 'c-1', course_name: 'Algebra 1 Small Group', tutor_name: 'Priya Shah', scheduled_at: at(15), timezone: ZONE, started_at: at(15, 2),
    people: [
      { name: 'Priya Shah', role: 'tutor', deleted: false, joined: true },
      { name: 'Alex Thompson', role: 'student', deleted: false, joined: true },
      { name: 'Casey Davis', role: 'student', deleted: false, joined: false },
    ],
  },
  {
    lesson_id: 'l-2', title: 'Forces and motion', course_id: 'c-2', course_name: 'Physics Foundations', tutor_name: 'Sam Lee', scheduled_at: at(15, 30), timezone: ZONE, started_at: at(15, 31),
    people: [
      { name: 'Sam Lee', role: 'tutor', deleted: false, joined: true },
      { name: null, role: 'student', deleted: true, joined: true },
    ],
  },
]

/**
 * Live lessons (03 DB-09), agency admins only, with sample data. States: live live-empty live-loading live-error live-offline live-stale.
 */
export function LivePreview({ state }: { state: string }) {
  const online = state !== 'live-offline'
  const shown: LiveLessonsState = state === 'live-loading' ? { kind: 'loading' }
    : state === 'live-error' ? { kind: 'error' }
      : state === 'live-empty' ? { kind: 'ready', items: [], updatedAt: at(15, 40) }
        : { kind: 'ready', items: LESSONS, updatedAt: at(15, 40), refreshFailed: state === 'live-stale' }
  return (
    <ShellPreview
      options={{ role: 'admin', rail: false, long: false, read: true, pending: 0, signedOut: false, path: '/dashboard/lessons/live', badge: '0', connection: online ? undefined : 'offline' }}
      content={<LiveLessonsView state={shown} zone={ZONE} online={online} onRetry={noop} />}
    />
  )
}
