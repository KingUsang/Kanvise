'use client'

import { useMemo } from 'react'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { useActiveAccountId } from '@/lib/account-preference'
import { acceptProposals, fetchProposals } from '@/lib/course-plan-api'
import { coursePlanQueryKeys } from '@/lib/course-plan-query-keys'
import { useOnline } from '@/lib/offline/use-online'
import { toast } from '@/lib/toast'
import { REVIEW_OFFLINE_REASON, ReviewChangesSheet } from '@/components/dashboard/courses/plan/review-changes-sheet'
import { summaryQueryKeys } from '@/lib/lesson-summary-api'

/**
 * The Review changes sheet (04 CRS-08) opened from a lesson's summary (08 SM-04): only this summary's rows, each
 * unticked. Accept applies the ticked rows; Not now leaves "N changes to review" on the Summary tab.
 */
export function LessonReviewChanges({ open, courseId, lessonId, group, onClose }: { open: boolean; courseId: string; lessonId: string; group: boolean; onClose: () => void }) {
  const queryClient = useQueryClient()
  const accountId = useActiveAccountId()
  const online = useOnline()
  const keys = coursePlanQueryKeys(accountId)
  const proposals = useQuery({ queryKey: keys.proposals(courseId), queryFn: () => fetchProposals(courseId), enabled: open && Boolean(courseId) })
  const rows = useMemo(() => (proposals.data?.rows ?? []).filter((row) => row.source === 'lesson_summary' && row.source_id === lessonId), [proposals.data, lessonId])
  return (
    <ReviewChangesSheet
      open={open}
      state={proposals.isError && !proposals.data ? 'error' : proposals.data ? 'ready' : 'loading'}
      rows={rows}
      group={group}
      onRetry={() => void proposals.refetch()}
      onClose={onClose}
      onAccept={async (ids) => {
        const result = await acceptProposals(courseId, ids)
        toast.success('Course plan updated.')
        void queryClient.invalidateQueries({ queryKey: keys.proposals(courseId) })
        void queryClient.invalidateQueries({ queryKey: keys.course(courseId) })
        void queryClient.invalidateQueries({ queryKey: summaryQueryKeys.detail(accountId, lessonId) })
        onClose()
        return result
      }}
      offlineReason={online ? undefined : REVIEW_OFFLINE_REASON}
    />
  )
}
