'use client'

import { viewerZone } from '@/lib/time-zone'
import { useEffect, useState } from 'react'
import { ErrorState, PageLoadingState } from '@/components/dashboard/async-states'
import { enableBrowserPush, getBrowserPushState } from '@/lib/push-notifications'
import { getCurrentAccessToken } from '@/lib/auth-session'
import { createClient } from '@/lib/supabase/client'
import { useQuery } from '@tanstack/react-query'
import { fetchStudentCourses, studentCourseKeys, tutorFirstName } from '@/lib/student-courses'
import { fetchStudentLessons, studentLessonKeys, tutorFirst } from '@/lib/student-lessons'
import { dueDateLabel, listStudentHomework, studentHomeworkKeys } from '@/lib/homework-api'
import { listStudentQuizzes, studentQuizKeys } from '@/lib/quizzes-api'
import { useStudentDashboard } from './student-shell'
import { StudentHomeView, type StudentHomeTodoItem, type StudentHomeTodos } from './student-home-view'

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
  // I22: the tutor's name comes from the selected account, not from whichever account comes first.
  const accountId = dashboard.data?.school?.id ?? null
  const homeworkQuery = useQuery({
    queryKey: studentHomeworkKeys.list(accountId, 'to_do'),
    queryFn: () => listStudentHomework('to_do'),
    enabled: Boolean(dashboard.data),
  })
  const quizzesQuery = useQuery({
    queryKey: studentQuizKeys.list(accountId, 'to_take'),
    queryFn: () => listStudentQuizzes('to_take'),
    enabled: Boolean(dashboard.data),
  })
  if (dashboard.isPending) return <PageLoadingState label="Loading Home" />
  if (dashboard.isError || !dashboard.data) return <div className="w-full max-w-6xl px-dashboard-gutter py-8"><ErrorState message="We couldn't load Home." onRetry={() => void dashboard.refetch()} /></div>
  const inAccount = <T extends { account: { id: string } }>(items: T[] | undefined) => (items ?? []).filter((item) => !accountId || item.account.id === accountId)
  const accountLessons = inAccount(lessons.data?.rows)
  const accountCourses = inAccount(courses.data)
  const tutor = tutorFirst(accountLessons.find((row) => row.tutor)?.tutor ?? null, '') || tutorFirstName(accountCourses.find((course) => course.tutors.length)?.tutors ?? [], '') || dashboard.data.school?.name || 'Your tutor'
  const ready = lessons.data
  const view = lessons.isPending ? { kind: 'loading' as const }
    : ready ? { kind: 'ready' as const, next: ready.rows[0] ?? null, more: ready.rows.slice(1, 3) }
      : { kind: 'error' as const, onRetry: () => void lessons.refetch() }
  const todoItems: StudentHomeTodoItem[] = [
    ...(homeworkQuery.data ?? []).map((hw) => {
      const due = dueDateLabel(hw.deadline_at)
      return {
        kind: 'homework' as const,
        id: hw.id,
        courseId: hw.course_id,
        courseName: hw.course_name,
        courseColour: hw.course_colour,
        title: hw.title,
        meta: hw.submission_status === 'redo_asked' ? 'Redo asked' : due.text,
        href: `/dashboard/student/homework/${hw.id}`,
        urgent: due.overdue,
      }
    }),
    ...(quizzesQuery.data ?? []).map((q) => ({
      kind: 'quiz' as const,
      id: q.id,
      courseId: q.course_id,
      courseName: q.course_name ?? '',
      courseColour: q.course_colour ?? null,
      title: q.title,
      meta: q.attempt?.started_at ? 'Quiz in progress' : 'Quiz to take',
      href: `/dashboard/student/quizzes/${q.id}`,
      urgent: Boolean(q.due_at && new Date(q.due_at).getTime() < Date.now()),
    })),
  ]
  const todos: StudentHomeTodos = homeworkQuery.isPending && quizzesQuery.isPending
    ? { kind: 'loading' }
    : homeworkQuery.isError && quizzesQuery.isError
      ? { kind: 'error', onRetry: () => { void homeworkQuery.refetch(); void quizzesQuery.refetch() } }
      : {
          kind: 'ready',
          items: todoItems,
          partialError: homeworkQuery.isError || quizzesQuery.isError
            ? () => {
                if (homeworkQuery.isError) void homeworkQuery.refetch()
                if (quizzesQuery.isError) void quizzesQuery.refetch()
              }
            : undefined,
        }
  return <StudentHomeView firstName={dashboard.data.student.first_name} tutor={tutor} today={new Date()} timeZone={viewerZone()} reminder={reminder} lessons={view} todos={todos} />
}
