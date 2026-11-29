'use client'

import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { usePathname, useRouter, useSearchParams } from 'next/navigation'
import { useQuery } from '@tanstack/react-query'
import { useActiveAccountId } from '@/lib/account-preference'
import { courseQueryKeys, fetchCourses, type CourseFilters, type CourseSort, type CourseStatusFilter } from '@/lib/courses-api'
import { useDashboardSession } from '@/lib/dashboard-session'
import { fetchAllStudents } from '@/lib/students-api'
import { fetchTutors, staffName } from '@/lib/team-api'
import { parsePageParam, withSearchParams } from '@/lib/use-url-state'
import { CoursesListSkeleton, CoursesListView } from './courses-list-view'
import { NewCourseWizardContainer } from './new-course-wizard-container'

const STATUSES: CourseStatusFilter[] = ['all', 'active', 'trial', 'archived']
const SORTS: CourseSort[] = ['course', '-course']

function readFilters(params: URLSearchParams): CourseFilters {
  const status = params.get('status') as CourseStatusFilter | null
  const sort = params.get('sort') as CourseSort | null
  return {
    q: params.get('q') ?? '',
    student_id: params.get('student_id') ?? '',
    tutor_id: params.get('tutor_id') ?? '',
    subject: params.get('subject') ?? '',
    status: status && STATUSES.includes(status) ? status : 'all',
    sort: sort && SORTS.includes(sort) ? sort : '',
    page: parsePageParam(params.get('page')),
  }
}

/** The Courses page (CRS-01, CRS-02). Search, filters, sort and page stay in the URL (16 R-04); ?new=1 opens the wizard. */
export function CoursesClient() {
  const router = useRouter()
  const pathname = usePathname()
  const searchParams = useSearchParams()
  const accountId = useActiveAccountId()
  const session = useDashboardSession()
  const search = searchParams.toString()
  const filters = useMemo(() => readFilters(new URLSearchParams(search)), [search])
  const caps = session.data?.capabilities
  const adminView = Boolean(caps?.isAdmin && session.data?.view.active === 'admin')
  const showTutors = adminView && caps?.organisationType === 'centre'

  const update = useCallback((patch: Partial<CourseFilters>) => {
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
    queryKey: courseQueryKeys.list(accountId, filters),
    queryFn: () => fetchCourses(filters),
    enabled: session.isSuccess,
    placeholderData: (previous) => previous,
  })
  // The filter lists load once there is something to filter.
  const hasCourses = Boolean(list.data?.hasCourses)
  const students = useQuery({ queryKey: ['students', accountId, 'all'], queryFn: fetchAllStudents, enabled: session.isSuccess && hasCourses })
  const tutors = useQuery({ queryKey: ['team-roster', accountId, 'tutors', 'active', ''], queryFn: () => fetchTutors({ status: 'active', q: '' }), enabled: showTutors && hasCourses })

  const wizardRequested = searchParams.get('new') === '1'
  const wizardOpen = adminView && wizardRequested
  // Someone without the right to create a course who follows a New course link just lands on the list.
  useEffect(() => {
    if (session.isSuccess && wizardRequested && !adminView) {
      const next = withSearchParams(search, { new: null })
      router.replace(next ? `${pathname}?${next}` : pathname, { scroll: false })
    }
  }, [adminView, pathname, router, search, session.isSuccess, wizardRequested])
  const setWizard = (open: boolean) => {
    const next = withSearchParams(search, { new: open ? '1' : null })
    router.replace(next ? `${pathname}?${next}` : pathname, { scroll: false })
  }

  if (session.isPending) return <CoursesListSkeleton />

  const state = list.isError && !list.data
    ? { kind: 'error' as const }
    : list.data
      ? { kind: 'ready' as const, list: list.data, refreshFailed: list.isError }
      : { kind: 'loading' as const }

  return (
    <>
      <CoursesListView
        state={state}
        filters={filters}
        canCreate={adminView}
        showTutors={showTutors}
        tutors={(tutors.data?.rows ?? []).filter((row) => row.kind === 'person' && row.status === 'active').map((row) => ({ id: row.id, name: staffName(row) }))}
        students={(students.data ?? []).map((student) => ({ id: student.id, name: [student.first_name, student.last_name].filter(Boolean).join(' ') || 'Student' }))}
        pathname={pathname}
        search={search}
        onFiltersChange={(patch) => {
          if ('q' in patch && Object.keys(patch).every((key) => key === 'q' || key === 'page')) setPendingQuery(patch.q ?? '')
          else update(patch)
        }}
        onRetry={() => void list.refetch()}
        onNew={() => setWizard(true)}
      />
      {adminView ? (
        <NewCourseWizardContainer
          open={wizardOpen}
          onClose={() => setWizard(false)}
          onCreated={(course) => router.push(`/dashboard/courses/${course.id}`)}
        />
      ) : null}
    </>
  )
}
