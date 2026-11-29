'use client'

import { useMemo } from 'react'
import { useQuery } from '@tanstack/react-query'
import { useActiveAccountId } from '@/lib/account-preference'
import { fetchLiveLessons } from '@/lib/classroom-api'
import { useDashboardSession } from '@/lib/dashboard-session'
import { viewerZone } from '@/lib/lessons-format'
import { useOnline } from '@/lib/offline/use-online'
import { LIVE_REFRESH_SECONDS, LiveLessonsSkeleton, LiveLessonsView } from './live-lessons-view'

/** Live lessons (03 DB-09): refreshes every 15 seconds while the page is open and online. */
export function LiveLessonsClient() {
  const accountId = useActiveAccountId()
  const session = useDashboardSession()
  const online = useOnline()
  const zone = useMemo(() => viewerZone(), [])
  const query = useQuery({
    queryKey: ['lessons', accountId ?? null, 'live'],
    queryFn: fetchLiveLessons,
    enabled: session.isSuccess,
    refetchInterval: online ? LIVE_REFRESH_SECONDS * 1000 : false,
    refetchIntervalInBackground: false,
    placeholderData: (previous) => previous,
  })
  if (session.isPending) return <LiveLessonsSkeleton />
  const state = query.data
    ? { kind: 'ready' as const, items: query.data.items, updatedAt: query.data.updated_at, refreshFailed: query.isError }
    : query.isError ? { kind: 'error' as const } : { kind: 'loading' as const }
  return <LiveLessonsView state={state} zone={zone} online={online} onRetry={() => void query.refetch()} />
}
