'use client'

import { useEffect, useState } from 'react'
import { ErrorState, PageLoadingState } from '@/components/dashboard/async-states'
import { enableBrowserPush, getBrowserPushState } from '@/lib/push-notifications'
import { getCurrentAccessToken } from '@/lib/auth-session'
import { createClient } from '@/lib/supabase/client'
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
  if (dashboard.isPending) return <PageLoadingState label="Loading Home" />
  if (dashboard.isError || !dashboard.data) return <div className="mx-auto max-w-3xl px-dashboard-gutter py-8"><ErrorState message="We couldn't load Home." onRetry={() => void dashboard.refetch()} /></div>
  return <StudentHomeView firstName={dashboard.data.student.first_name} tutor={dashboard.data.school?.name || 'Your tutor'} today={new Date()} reminder={reminder} />
}
