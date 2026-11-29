'use client'

import { usePathname, useRouter, useSearchParams } from 'next/navigation'
import { useQuery } from '@tanstack/react-query'
import { ApiRequestError } from '@/lib/api-request'
import { useOnline } from '@/lib/offline/use-online'
import { fetchStudentLesson, fetchStudentLessons, studentLessonKeys, tutorFirst } from '@/lib/student-lessons'
import { parseStudentLessonTab, StudentLessonsView, type StudentLessonsState } from './student-lessons-view'
import { StudentLessonView, type StudentLessonState } from './student-lesson-view'

/** SA-04 at /dashboard/student/lessons. Tab and page are in the URL (?tab=past&page=2). */
export function StudentLessonsClient() {
  const online = useOnline()
  const router = useRouter()
  const pathname = usePathname()
  const params = useSearchParams()
  const tab = parseStudentLessonTab(params?.get('tab') ?? null)
  const page = Math.max(1, Number(params?.get('page')) || 1)
  const query = useQuery({ queryKey: studentLessonKeys.list(tab, page), queryFn: () => fetchStudentLessons(tab, page) })
  const state: StudentLessonsState = query.isPending ? { kind: 'loading' }
    : query.data ? { kind: 'ready', list: query.data, refreshFailed: query.isError }
      : { kind: 'error' }
  const tutor = tutorFirst(query.data?.rows.find((row) => row.tutor)?.tutor ?? null)
  return (
    <StudentLessonsView
      state={state}
      tab={tab}
      onTab={(next) => router.replace(next === 'upcoming' ? pathname : `${pathname}?tab=${next}`, { scroll: false })}
      onRetry={() => void query.refetch()}
      online={online}
      now={new Date()}
      tutor={tutor}
      pathname={pathname}
      search={tab === 'upcoming' ? '' : `tab=${tab}`}
    />
  )
}

/** SA-05 at /dashboard/student/lessons/:id. */
export function StudentLessonClient({ lessonId }: { lessonId: string }) {
  const online = useOnline()
  const query = useQuery({
    queryKey: studentLessonKeys.detail(lessonId),
    queryFn: () => fetchStudentLesson(lessonId),
    retry: (count, error) => !(error instanceof ApiRequestError && error.status >= 400 && error.status < 500) && count < 2,
  })
  const state: StudentLessonState = query.isPending ? { kind: 'loading' }
    : query.data ? { kind: 'ready', lesson: query.data, refreshFailed: query.isError }
      : query.error instanceof ApiRequestError && query.error.status === 404 ? { kind: 'notFound' }
        : { kind: 'error' }
  return <StudentLessonView state={state} onRetry={() => void query.refetch()} online={online} />
}
