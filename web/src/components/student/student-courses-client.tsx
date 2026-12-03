'use client'

import { useEffect, useState } from 'react'
import { useRouter, usePathname, useSearchParams } from 'next/navigation'
import { useQuery } from '@tanstack/react-query'
import { ApiRequestError } from '@/lib/api-request'
import { useActiveAccountId } from '@/lib/account-preference'
import { useOnline } from '@/lib/offline/use-online'
import { listStudentCourseQuizzes, studentQuizKeys } from '@/lib/quizzes-api'
import { readTutorFilter, TUTOR_FILTER_EVENT, writeTutorFilter } from '@/lib/student-app-api'
import { fetchStudentCourse, fetchStudentCourses, openStudentFile, studentCourseKeys } from '@/lib/student-courses'
import { StudentCoursesView, type StudentCoursesState } from './student-courses-view'
import { parseStudentCourseTab, StudentCourseView, type StudentCourseQuizzesState, type StudentCourseState } from './student-course-view'

/** The tutor chosen in Me, kept in step with changes made there. */
function useTutorFilter() {
  const [selected, setSelected] = useState<string | null>(null)
  useEffect(() => {
    const read = () => setSelected(readTutorFilter())
    read()
    window.addEventListener(TUTOR_FILTER_EVENT, read)
    return () => window.removeEventListener(TUTOR_FILTER_EVENT, read)
  }, [])
  return [selected, (next: string | null) => writeTutorFilter(next)] as const
}

/** SA-07 at /dashboard/student/courses. */
export function StudentCoursesClient() {
  const online = useOnline()
  const [selected, select] = useTutorFilter()
  const query = useQuery({ queryKey: studentCourseKeys.list, queryFn: fetchStudentCourses })
  const state: StudentCoursesState = query.isPending ? { kind: 'loading' }
    : query.data ? { kind: 'ready', courses: query.data, refreshFailed: query.isError }
      : { kind: 'error' }
  return <StudentCoursesView state={state} selectedTutor={selected} onSelectTutor={select} onRetry={() => void query.refetch()} online={online} />
}

/** SA-08 at /dashboard/student/courses/:id. The tab is in the URL (?tab=resources). */
export function StudentCourseClient({ courseId }: { courseId: string }) {
  const accountId = useActiveAccountId()
  const online = useOnline()
  const router = useRouter()
  const pathname = usePathname()
  const params = useSearchParams()
  const query = useQuery({
    queryKey: studentCourseKeys.detail(courseId),
    queryFn: () => fetchStudentCourse(courseId),
    // A 4xx will not change by asking again.
    retry: (count, error) => !(error instanceof ApiRequestError && error.status >= 400 && error.status < 500) && count < 2,
  })
  const quizzesQuery = useQuery({
    queryKey: studentQuizKeys.course(accountId, courseId),
    queryFn: () => listStudentCourseQuizzes(courseId),
  })
  const state: StudentCourseState = query.isPending ? { kind: 'loading' }
    : query.data ? { kind: 'ready', data: query.data, refreshFailed: query.isError }
      : query.error instanceof ApiRequestError && query.error.status === 404 ? { kind: 'notFound' }
        : { kind: 'error' }
  const quizzes: StudentCourseQuizzesState = quizzesQuery.isPending ? { kind: 'loading' }
    : quizzesQuery.data ? { kind: 'ready', rows: quizzesQuery.data }
      : { kind: 'error', onRetry: () => void quizzesQuery.refetch() }
  return (
    <StudentCourseView
      state={state}
      quizzes={quizzes}
      tab={parseStudentCourseTab(params?.get('tab') ?? null)}
      onTab={(tab) => router.replace(tab === 'plan' ? pathname : `${pathname}?tab=${tab}`, { scroll: false })}
      onOpenFile={(file, download) => void openStudentFile(courseId, file, download)}
      onRetry={() => void query.refetch()}
      online={online}
    />
  )
}
