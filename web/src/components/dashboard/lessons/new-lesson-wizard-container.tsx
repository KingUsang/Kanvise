'use client'

import { useMemo, useState } from 'react'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { useActiveAccountId } from '@/lib/account-preference'
import { dashboardQueryKeys, useDashboardSession } from '@/lib/dashboard-session'
import { fetchLessonOptions, lessonQueryKeys } from '@/lib/lessons-api'
import { onboardingQueryKeys } from '@/lib/onboarding-api'
import { NewLessonWizard } from './new-lesson-wizard'
import type { WizardPrefill } from './lesson-wizard-model'

/**
 * The New lesson wizard wired to the account: courses with their students and
 * tutors are read when it opens, and the plan of the chosen course when one is
 * picked. Opened from the Lessons list, a course page and (FEAT-004) the
 * dashboard and calendar.
 */
export function NewLessonWizardContainer({ open, onClose, onCreated, lockedCourseId, slot, prefill }: {
  open: boolean
  onClose: () => void
  onCreated: (result: { first_lesson_id: string | null; count: number }) => void
  lockedCourseId?: string
  slot?: { date: string; start: string }
  /** Duplicate: the wizard opens on Topic and time with another lesson's details. */
  prefill?: WizardPrefill
}) {
  const queryClient = useQueryClient()
  const accountId = useActiveAccountId()
  const session = useDashboardSession()
  const caps = session.data?.capabilities
  const adminView = Boolean(caps?.isAdmin && session.data?.view.active === 'admin')
  const [planCourse, setPlanCourse] = useState('')

  const options = useQuery({ queryKey: lessonQueryKeys.options(accountId), queryFn: () => fetchLessonOptions(), enabled: open && session.isSuccess })
  const plan = useQuery({
    queryKey: lessonQueryKeys.options(accountId, planCourse),
    queryFn: () => fetchLessonOptions(planCourse),
    enabled: open && Boolean(planCourse),
  })

  const data = useMemo(() => ({
    coursesState: options.isError && !options.data ? 'error' as const : options.data ? 'ready' as const : 'loading' as const,
    courses: options.data?.courses ?? [],
    defaults: options.data?.defaults ?? null,
    plan: plan.data?.plan ?? null,
    planState: plan.isError ? 'error' as const : plan.data ? 'ready' as const : 'loading' as const,
  }), [options.data, options.isError, plan.data, plan.isError])

  // Agency admins choose the tutor; an independent tutor and an agency tutor are the tutor.
  const askTutor = adminView && caps?.organisationType === 'centre'

  return (
    <NewLessonWizard
      open={open}
      onClose={onClose}
      onCreated={(result) => {
        void queryClient.invalidateQueries({ queryKey: lessonQueryKeys.all(accountId) })
        void queryClient.invalidateQueries({ queryKey: onboardingQueryKeys.setup })
        void queryClient.invalidateQueries({ queryKey: dashboardQueryKeys.summary })
        onCreated(result)
      }}
      data={data}
      viewerId={session.data?.user?.id ?? options.data?.defaults.tutor_id ?? ''}
      askTutor={askTutor}
      canCreateCourse={adminView}
      lockedCourseId={lockedCourseId}
      slot={slot}
      prefill={prefill}
      onCourseChange={setPlanCourse}
      onRetryCourses={() => void options.refetch()}
    />
  )
}
