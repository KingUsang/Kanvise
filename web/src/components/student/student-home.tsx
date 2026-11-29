'use client'

import { useEffect, useState } from 'react'
import { ErrorState, PageLoadingState } from '@/components/dashboard/async-states'
import { enableBrowserPush, getBrowserPushState } from '@/lib/push-notifications'
import { getCurrentAccessToken } from '@/lib/auth-session'
import { createClient } from '@/lib/supabase/client'
import { useQuery } from '@tanstack/react-query'
import { fetchStudentCourses, studentCourseKeys, tutorFirstName } from '@/lib/student-courses'
import { fetchStudentLessons, studentLessonKeys, tutorFirst } from '@/lib/student-lessons'
import { useStudentDashboard } from './student-shell'
import { StudentHomeView } from './student-home-view'

/** The card is shown once: after Turn on notifications or Not now it never comes back. */
export const REMINDER_ANSWERED_KEY = 'kanvise-student-reminder-card'

function useReminderCard() {
  const [visible, setVisible] = useState(false)
  const [pending, setPending] = useState(false)
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    let live = true
    async function check() {
      try {
        if (window.localStorage.getItem(REMINDER_ANSWERED_KEY)) return
        const token = await getCurrentAccessToken(createClient())
        if (!token) return
        // Only a device that can still be asked sees the card.
        if (await getBrowserPushState(token) === 'disabled' && live) setVisible(true)
      } catch {
        // No card when push can't be checked; Me still has the switch.
      }
    }
    void check()
    return () => { live = false }
  }, [])

  const answer = () => {
    try { window.localStorage.setItem(REMINDER_ANSWERED_KEY, '1') } catch { /* the card may show again next time */ }
    setVisible(false)
  }
  async function turnOn() {
    setPending(true)
    setError(null)
    try {
      const token = await getCurrentAccessToken(createClient())
      if (!token) throw new Error("Couldn't turn on notifications. Try again.")
      await enableBrowserPush(token)
      answer()
    } catch (failure) {
      setError(failure instanceof Error ? failure.message : "Couldn't turn on notifications. Try again.")
    } finally {
      setPending(false)
    }
  }
  return visible ? { onTurnOn: () => void turnOn(), onNotNow: answer, pending, error } : null
}

/** SA-03 Home. */
export function StudentHome() {
  const dashboard = useStudentDashboard()
  const reminder = useReminderCard()
  const lessons = useQuery({ queryKey: studentLessonKeys.next, queryFn: () => fetchStudentLessons('upcoming', 1) })
  // The tutor's name for the empty lines, when no lesson names one yet.
  const courses = useQuery({ queryKey: studentCourseKeys.list, queryFn: fetchStudentCourses })
  if (dashboard.isPending) return <PageLoadingState label="Loading Home" />
  if (dashboard.isError || !dashboard.data) return <div className="mx-auto max-w-3xl px-dashboard-gutter py-8"><ErrorState message="We couldn't load Home." onRetry={() => void dashboard.refetch()} /></div>
  // I22: the tutor's name comes from the selected account, not from whichever account comes first.
  const accountId = dashboard.data.school?.id ?? null
  const inAccount = <T extends { account: { id: string } }>(items: T[] | undefined) => (items ?? []).filter((item) => !accountId || item.account.id === accountId)
  const accountLessons = inAccount(lessons.data?.rows)
  const accountCourses = inAccount(courses.data)
  const tutor = tutorFirst(accountLessons.find((row) => row.tutor)?.tutor ?? null, '') || tutorFirstName(accountCourses.find((course) => course.tutors.length)?.tutors ?? [], '') || dashboard.data.school?.name || 'Your tutor'
  const ready = lessons.data
  const view = lessons.isPending ? { kind: 'loading' as const }
    : ready ? { kind: 'ready' as const, next: ready.rows[0] ?? null, more: ready.rows.slice(1, 3) }
      : { kind: 'error' as const, onRetry: () => void lessons.refetch() }
  return <StudentHomeView firstName={dashboard.data.student.first_name} tutor={tutor} today={new Date()} timeZone={dashboard.data.timezone} reminder={reminder} lessons={view} />
}
