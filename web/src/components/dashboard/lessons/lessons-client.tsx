'use client'

import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { usePathname, useRouter, useSearchParams } from 'next/navigation'
import { useQuery } from '@tanstack/react-query'
import { useActiveAccountId } from '@/lib/account-preference'
import { useDashboardSession } from '@/lib/dashboard-session'
import { emptyLessonFilters, fetchLessonOptions, fetchLessons, lessonPersonName, lessonQueryKeys, type LessonFilters, type LessonSort, type LessonTab } from '@/lib/lessons-api'
import { LESSON_TABS } from '@/lib/lessons-format'
import { parsePageParam, withSearchParams } from '@/lib/use-url-state'
import { LessonsListSkeleton, LessonsListView } from './lessons-list-view'
import { BookingLinks } from '@/components/dashboard/booking/booking-links'
import { NewLessonWizardContainer } from './new-lesson-wizard-container'

const SORTS: LessonSort[] = ['date', '-date', 'lesson', '-lesson', 'students', '-students', 'status', '-status']
const DATE = /^\d{4}-\d{2}-\d{2}$/

function readFilters(params: URLSearchParams): LessonFilters {
  const tab = params.get('tab') as LessonTab | null
  const sort = params.get('sort') as LessonSort | null
  const from = params.get('from') ?? ''
  const to = params.get('to') ?? ''
  return {
    ...emptyLessonFilters,
    tab: tab && LESSON_TABS.some((item) => item.id === tab) ? tab : 'all',
    q: params.get('q') ?? '',
    student_id: params.get('student_id') ?? '',
    course_id: params.get('course_id') ?? '',
    tutor_id: params.get('tutor_id') ?? '',
    from: DATE.test(from) ? from : '',
    to: DATE.test(to) ? to : '',
    sort: sort && SORTS.includes(sort) ? sort : '',
    page: parsePageParam(params.get('page')),
  }
}

/**
 * The Lessons page (LL-01). Tab, search, filters, sort and page stay in the
 * URL (16 R-04); ?new=1 opens the New lesson wizard, and ?course=… with it
 * opens it on that course, locked.
 */
export function LessonsClient() {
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

  const update = useCallback((patch: Partial<LessonFilters>) => {
    const next = withSearchParams(search, { ...patch }, { tab: 'all', page: '1' })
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
    queryKey: lessonQueryKeys.list(accountId, filters),
    queryFn: () => fetchLessons(filters),
    enabled: session.isSuccess,
    placeholderData: (previous) => previous,
  })
  // Courses, students and tutors for the filters come from the wizard's options once there are lessons to filter.
  const options = useQuery({ queryKey: lessonQueryKeys.options(accountId), queryFn: () => fetchLessonOptions(), enabled: session.isSuccess })

  const courses = useMemo(() => options.data?.courses ?? [], [options.data])
  const students = useMemo(() => {
    const seen = new Map<string, string>()
    for (const course of courses) for (const student of course.students) if (student.state === 'enrolled') seen.set(student.id, lessonPersonName(student))
    return [...seen.entries()].map(([id, name]) => ({ id, name })).sort((a, b) => a.name.localeCompare(b.name))
  }, [courses])
  const tutors = useMemo(() => {
    const seen = new Map<string, string>()
    for (const course of courses) for (const tutor of course.tutors) seen.set(tutor.id, lessonPersonName(tutor))
    return [...seen.entries()].map(([id, name]) => ({ id, name })).sort((a, b) => a.name.localeCompare(b.name))
  }, [courses])

  const wizardOpen = searchParams.get('new') === '1'
  const lockedCourseId = searchParams.get('course') && wizardOpen ? (searchParams.get('course') as string) : undefined
  const view = searchParams.get('view') === 'links' ? 'links' as const : 'lessons' as const
  const replaceParams = (patch: Record<string, string | null>) => {
    const next = withSearchParams(search, patch)
    router.replace(next ? `${pathname}?${next}` : pathname, { scroll: false })
  }
  // From the Booking links tab, New lesson opens on "The student".
  const setWizard = (open: boolean) => replaceParams(open ? { new: '1', who: view === 'links' ? 'student' : null } : { new: null, course: null, who: null })
  // People who teach, and agency admins who make links for their tutors.
  const hasLinks = Boolean(session.data?.capabilities.isTutor || session.data?.view.canTeach || (adminView && session.data?.capabilities.organisationType === 'centre'))

  if (session.isPending) return <LessonsListSkeleton />

  const state = list.isError && !list.data
    ? { kind: 'error' as const }
    : list.data
      ? { kind: 'ready' as const, list: list.data, refreshFailed: list.isError }
      : { kind: 'loading' as const }

  return (
    <>
      <LessonsListView
        state={state}
        bookingLinks={hasLinks ? <BookingLinks onNew={() => setWizard(true)} /> : null}
        view={view}
        onViewChange={(next) => replaceParams({ view: next === 'links' ? 'links' : null })}
        filters={filters}
        // An admin can always schedule: with no course the wizard opens as a one-off lesson.
        canSchedule={adminView || Boolean(list.data?.hasCourses) || (hasLinks && caps?.canAddStudents !== false)}
        canCreateCourse={adminView}
        showTutors={showTutors}
        tutors={tutors}
        students={students}
        courses={courses.map((course) => ({ id: course.id, name: course.name }))}
        pathname={pathname}
        search={search}
        onFiltersChange={(patch) => {
          if ('q' in patch && Object.keys(patch).every((key) => key === 'q' || key === 'page')) setPendingQuery(patch.q ?? '')
          else update(patch)
        }}
        onRetry={() => void list.refetch()}
        onNew={() => setWizard(true)}
      />
      <NewLessonWizardContainer
        open={wizardOpen}
        onClose={() => setWizard(false)}
        lockedCourseId={lockedCourseId}
        startWho={searchParams.get('who') === 'student' ? 'student' : 'me'}
        onCreated={(result) => {
          setWizard(false)
          if (result.first_lesson_id) router.push(`/dashboard/lessons/${result.first_lesson_id}`)
        }}
      />
    </>
  )
}
