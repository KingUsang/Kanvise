'use client'

import { useCallback, useMemo, useState } from 'react'
import { usePathname, useRouter, useSearchParams } from 'next/navigation'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { AlertDialog } from '@/components/ui/dialog'
import { useActiveAccountId } from '@/lib/account-preference'
import { useDashboardSession } from '@/lib/dashboard-session'
import { useOnline } from '@/lib/offline/use-online'
import { viewerZone } from '@/lib/lessons-format'
import { deleteRecordingFile, emptyRecordingFilters, fetchRecordingChoices, fetchRecordings, recordingQueryKeys, type RecordingFilters, type RecordingItem } from '@/lib/recordings-api'
import { playerSubtitle } from '@/lib/recordings-format'
import { toast } from '@/lib/toast'
import { parsePageParam, withSearchParams } from '@/lib/use-url-state'
import { LessonAttendancePanel } from './attendance-panel'
import { RecordingPlayerDialog } from './recording-player'
import { RecordingsSkeleton, RecordingsView } from './recordings-view'

const DATE = /^\d{4}-\d{2}-\d{2}$/

function readFilters(params: URLSearchParams): RecordingFilters {
  const from = params.get('from') ?? ''
  const to = params.get('to') ?? ''
  return {
    ...emptyRecordingFilters,
    course_id: params.get('course_id') ?? '',
    student_id: params.get('student_id') ?? '',
    tutor_id: params.get('tutor_id') ?? '',
    from: DATE.test(from) ? from : '',
    to: DATE.test(to) ? to : '',
    sort: params.get('sort') === 'oldest' ? 'oldest' : 'newest',
    page: parsePageParam(params.get('page')),
  }
}

/** The Recordings page. Filters, sort and page stay in the URL so a filtered view can be bookmarked (17 REC-01). */
export function RecordingsClient() {
  const router = useRouter()
  const pathname = usePathname()
  const searchParams = useSearchParams()
  const accountId = useActiveAccountId()
  const session = useDashboardSession()
  const online = useOnline()
  const queryClient = useQueryClient()
  const search = searchParams.toString()
  const filters = useMemo(() => readFilters(new URLSearchParams(search)), [search])
  const zone = useMemo(() => viewerZone(), [])
  const [expandedId, setExpandedId] = useState<string | null>(null)
  const [watching, setWatching] = useState<RecordingItem | null>(null)
  const [deleting, setDeleting] = useState<RecordingItem | null>(null)

  const update = useCallback((patch: Partial<RecordingFilters>) => {
    const next = withSearchParams(search, { ...patch }, { sort: 'newest', page: '1' })
    setExpandedId(null)
    router.replace(next ? `${pathname}?${next}` : pathname, { scroll: false })
  }, [pathname, router, search])

  const list = useQuery({
    queryKey: recordingQueryKeys.list(accountId, filters),
    queryFn: () => fetchRecordings(filters),
    enabled: session.isSuccess,
    placeholderData: (previous) => previous,
  })
  const choices = useQuery({ queryKey: recordingQueryKeys.choices(accountId), queryFn: fetchRecordingChoices, enabled: session.isSuccess })

  const remove = useMutation({
    mutationFn: (item: RecordingItem) => (item.state.kind === 'ready' ? deleteRecordingFile(item.state.recording_id) : Promise.reject(new Error('No recording'))),
    onSuccess: async () => {
      setDeleting(null)
      toast.success('Recording deleted.')
      await queryClient.invalidateQueries({ queryKey: recordingQueryKeys.all(accountId) })
    },
    onError: () => {
      setDeleting(null)
      toast.info("We couldn't delete the recording. Try again.")
    },
  })

  if (session.isPending) return <RecordingsSkeleton />
  const state = list.isError && !list.data
    ? { kind: 'error' as const }
    : list.data
      ? { kind: 'ready' as const, list: list.data, refreshFailed: list.isError }
      : { kind: 'loading' as const }
  const watchingReady = watching?.state.kind === 'ready' ? watching.state : null

  return (
    <>
      <RecordingsView
        state={state}
        filters={filters}
        choices={choices.data ?? { courses: [], students: [], tutors: [] }}
        zone={zone}
        pathname={pathname}
        search={search}
        expandedId={expandedId}
        onExpand={setExpandedId}
        renderPanel={(item) => <LessonAttendancePanel lessonId={item.lesson_id} zone={zone} onDelete={() => setDeleting(item)} />}
        onFiltersChange={update}
        onRetry={() => void list.refetch()}
        onWatch={setWatching}
        online={online}
      />
      <RecordingPlayerDialog
        open={Boolean(watching && watchingReady)}
        onClose={() => setWatching(null)}
        recordingId={watchingReady?.recording_id ?? null}
        title={watching?.title ?? 'Recording'}
        subtitle={watching ? playerSubtitle(watching, zone) : ''}
      />
      <AlertDialog
        open={Boolean(deleting)}
        title="Delete this recording?"
        description="Students can no longer watch it and its transcript is deleted too. The lesson summary stays."
        confirmLabel="Delete recording"
        pending={remove.isPending}
        onCancel={() => setDeleting(null)}
        onConfirm={() => { if (deleting) remove.mutate(deleting) }}
      />
    </>
  )
}
