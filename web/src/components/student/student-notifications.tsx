'use client'

import { useCallback, useEffect, useRef, useState } from 'react'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { useActiveAccountId } from '@/lib/account-preference'
import { fetchStudentNotifications, markStudentNotificationsRead, studentQueryKeys, type StudentNotificationList } from '@/lib/student-app-api'
import { StudentNotificationsView } from './student-notifications-view'

/** SA-09. Opening the list marks what is in it as read, so the bell count clears. */
export function StudentNotifications() {
  const queryClient = useQueryClient()
  const accountId = useActiveAccountId()
  const queryKey = studentQueryKeys.notifications(accountId)
  const query = useQuery({ queryKey, queryFn: fetchStudentNotifications })
  const marked = useRef(false)
  const markedAccount = useRef<string | null | undefined>(undefined)
  const marking = useRef(false)
  const [readError, setReadError] = useState(false)
  const unread = query.data?.unread_count ?? 0

  const markRead = useCallback(async () => {
    if (marking.current) return
    marking.current = true
    setReadError(false)
    try {
      await markStudentNotificationsRead()
      marked.current = true
      markedAccount.current = accountId
      queryClient.setQueryData(studentQueryKeys.notifications(accountId), (current: StudentNotificationList | undefined) => current ? { ...current, unread_count: 0 } : current)
    } catch {
      marked.current = false
      setReadError(true)
    } finally {
      marking.current = false
    }
  }, [accountId, queryClient])

  useEffect(() => {
    if (markedAccount.current !== accountId) {
      marked.current = false
      marking.current = false
      markedAccount.current = accountId
      setReadError(false)
    }
    if (!marked.current && !marking.current && unread > 0) void markRead()
  }, [accountId, markRead, unread])

  return <StudentNotificationsView items={query.data?.items ?? []} loading={query.isPending} error={query.isError && !query.data} onRetry={() => void query.refetch()} readError={readError} onRetryRead={() => void markRead()} />
}
