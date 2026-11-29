'use client'

import { useQuery } from '@tanstack/react-query'
import { useActiveAccountId } from '@/lib/account-preference'
import { courseQueryKeys, emptyCourseFilters, fetchCourses, fetchSampleCourse } from '@/lib/courses-api'

/**
 * The sample course (Algebra 1 Small Group) for an admin: whether the account
 * has one, and whether it also has a real course yet. The dashboard banner
 * (03 DB-02) needs both; Setup's right column (02) needs only the first.
 * Agency tutors never get a sample, so they never ask.
 */
export function useSampleCourse(enabled: boolean) {
  const accountId = useActiveAccountId()
  const sample = useQuery({
    queryKey: courseQueryKeys.sample(accountId),
    queryFn: fetchSampleCourse,
    enabled,
    staleTime: 60_000,
    retry: 1,
  })
  return { sample: sample.data ?? null, loading: enabled && sample.isPending, isError: sample.isError }
}

/** Whether the account has a real (non-sample) course. Only asked once a sample exists. */
export function useHasRealCourse(enabled: boolean) {
  const accountId = useActiveAccountId()
  const list = useQuery({
    queryKey: courseQueryKeys.list(accountId, emptyCourseFilters),
    queryFn: () => fetchCourses(emptyCourseFilters),
    enabled,
    staleTime: 30_000,
  })
  return { hasCourse: list.data?.hasCourses ?? null, firstCourseToPlan: pickCourseToPlan(list.data?.rows ?? []), loading: enabled && list.isPending }
}

/** The course Setup's Build plan opens: the first one with no plan yet, else the first. */
export function pickCourseToPlan<T extends { id: string; plan: unknown }>(rows: T[]): T | null {
  return rows.find((row) => !row.plan) ?? rows[0] ?? null
}
