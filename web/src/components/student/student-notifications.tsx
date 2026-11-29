'use client'

import { useEffect, useRef } from 'react'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { fetchStudentNotifications, markStudentNotificationsRead, studentQueryKeys } from '@/lib/student-app-api'
import { StudentNotificationsView } from './student-notifications-view'

/** SA-09. Opening the list marks what is in it as read, so the bell count clears. */
export function StudentNotifications() {
  const queryClient = useQueryClient()
  const query = useQuery({ queryKey: studentQueryKeys.notifications, queryFn: fetchStudentNotifications })
  const marked = useRef(false)
  const unread = query.data?.unread_count ?? 0

  useEffect(() => {
    if (marked.current || unread === 0) return
    marked.current = true
    void markStudentNotificationsRead()
      .then(() => queryClient.setQueryData(studentQueryKeys.notifications, (current: typeof query.data) => current ? { ...current, unread_count: 0 } : current))
      .catch(() => { marked.current = false })
  // The effect depends only on the count; the query object changes every render.
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [unread, queryClient])

  return <StudentNotificationsView items={query.data?.items ?? []} loading={query.isPending} error={query.isError && !query.data} onRetry={() => void query.refetch()} />
}
