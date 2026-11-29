'use client'

import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { usePathname, useRouter, useSearchParams } from 'next/navigation'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { PageLoadingState } from '@/components/dashboard/async-states'
import { useActiveAccountId } from '@/lib/account-preference'
import { apiRequest } from '@/lib/api-request'
import { getApiUrl } from '@/config/api'
import { onboardingQueryKeys } from '@/lib/onboarding-api'
import { useDashboardSession } from '@/lib/dashboard-session'
import { downloadStudentRosterCsv } from '@/lib/student-roster'
import { browserTimezone, dialCodeFor } from '@/lib/student-format'
import { fetchCourseOptions, fetchStudentExport, fetchStudents, type StudentFilters, type StudentStatus } from '@/lib/students-api'
import { parsePageParam, withSearchParams } from '@/lib/use-url-state'
import { toast } from '@/lib/toast'
import { AddStudentDialog, type AddStudentTab } from './add-student-dialog'
import { StudentsListView } from './students-list-view'

const STATUSES: Array<StudentFilters['status']> = ['all', 'joined', 'invited', 'no_email']

function readFilters(params: URLSearchParams): StudentFilters {
  const status = params.get('status') as StudentFilters['status'] | null
  return {
    status: status && STATUSES.includes(status) ? status : 'all',
    q: params.get('q') ?? '',
    course_id: params.get('course_id') ?? '',
    tutor_id: params.get('tutor_id') ?? '',
    page: parsePageParam(params.get('page')),
  }
}

/** The Students page: search, filters and the page number stay in the URL (16 R-04). */
export function StudentsClient() {
  const router = useRouter()
  const pathname = usePathname()
  const searchParams = useSearchParams()
  const queryClient = useQueryClient()
  const accountId = useActiveAccountId()
  const session = useDashboardSession()
  const search = searchParams.toString()
  const filters = useMemo(() => readFilters(new URLSearchParams(search)), [search])
  const caps = session.data?.capabilities
  const canManage = Boolean(caps?.isAdmin)
  const independent = caps?.organisationType === 'independent'

  const update = useCallback((patch: Partial<StudentFilters>) => {
    const next = withSearchParams(search, { ...patch }, { status: 'all', page: '1' })
    router.replace(next ? `${pathname}?${next}` : pathname, { scroll: false })
  }, [pathname, router, search])

  // Typing waits a moment before it reaches the URL and the server.
  const typed = useRef(filters.q)
  const [pendingQuery, setPendingQuery] = useState<string | null>(null)
  useEffect(() => {
    if (pendingQuery === null || pendingQuery === typed.current) return
    const timer = setTimeout(() => { typed.current = pendingQuery; update({ q: pendingQuery, page: 1 }) }, 300)
    return () => clearTimeout(timer)
  }, [pendingQuery, update])

  const list = useQuery({
    queryKey: ['students', accountId, filters],
    queryFn: () => fetchStudents(filters),
    enabled: session.isSuccess,
    placeholderData: (previous) => previous,
  })
  const courses = useQuery({ queryKey: ['students', accountId, 'courses'], queryFn: fetchCourseOptions, enabled: session.isSuccess })
  const showTutorFilter = Boolean(caps?.isAdmin && caps.organisationType === 'centre')
  const tutors = useQuery({
    queryKey: ['students', accountId, 'tutors'],
    enabled: showTutorFilter,
    queryFn: async () => {
      const body = await apiRequest<{ data?: Array<{ id: string; first_name: string; last_name: string }> }>(`${getApiUrl()}/users/tutors?limit=200`, "We couldn't load your tutors.")
      return (body.data || []).map((tutor) => ({ id: tutor.id, name: `${tutor.first_name} ${tutor.last_name}`.trim() }))
    },
  })

  const [dialog, setDialog] = useState<AddStudentTab | null>(null)
  const [highlightId, setHighlightId] = useState<string | null>(null)
  const requested = searchParams.get('add')
  useEffect(() => {
    // Setup opens Add student on its Import a list tab for people who said they have students (02 ONB-06).
    if (canManage && (requested === 'one' || requested === 'import')) {
      setDialog(requested)
      const params = new URLSearchParams(search)
      params.delete('add')
      const rest = params.toString()
      router.replace(rest ? `${pathname}?${rest}` : pathname, { scroll: false })
    }
  }, [canManage, pathname, requested, router, search])

  async function exportCsv() {
    try {
      const rows = await fetchStudentExport(filters)
      if (downloadStudentRosterCsv(rows)) toast.success('Export ready.')
      else toast.info('There are no students to export.')
    } catch {
      toast.info("We couldn't export your students. Try again.")
    }
  }

  if (session.isPending) return <PageLoadingState label="Loading students" />

  const state = list.isError && !list.data
    ? { kind: 'error' as const }
    : list.data
      ? { kind: 'ready' as const, list: list.data }
      : { kind: 'loading' as const }

  return (
    <>
      <StudentsListView
        state={state}
        filters={filters}
        canManage={canManage}
        tutors={tutors.data}
        courses={courses.data ?? []}
        pathname={pathname}
        search={search}
        highlightId={highlightId}
        onFiltersChange={(patch) => {
          if ('q' in patch && Object.keys(patch).every((key) => key === 'q' || key === 'page')) setPendingQuery(patch.q ?? '')
          else update(patch)
        }}
        onRetry={() => void list.refetch()}
        onAdd={() => setDialog('one')}
        onImport={() => setDialog('import')}
        onExport={() => void exportCsv()}
      />
      {canManage ? (
        <AddStudentDialog
          open={dialog !== null}
          tab={dialog ?? 'one'}
          onTabChange={setDialog}
          onClose={() => { setDialog(null); void queryClient.invalidateQueries({ queryKey: ['students', accountId] }) }}
          onAdded={(id) => { setHighlightId(id); void queryClient.invalidateQueries({ queryKey: ['students', accountId] }); void queryClient.invalidateQueries({ queryKey: onboardingQueryKeys.setup }) }}
          courses={courses.data ?? []}
          defaultTimezone={browserTimezone()}
          defaultDialCode={dialCodeFor(browserTimezone())}
          independent={independent}
        />
      ) : null}
    </>
  )
}

export type { StudentStatus }
