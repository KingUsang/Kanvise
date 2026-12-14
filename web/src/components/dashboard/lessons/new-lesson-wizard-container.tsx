'use client'

import { useMemo, useState } from 'react'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { useActiveAccountId } from '@/lib/account-preference'
import { dashboardQueryKeys, useDashboardSession } from '@/lib/dashboard-session'
import { fetchLessonOptions, lessonQueryKeys } from '@/lib/lessons-api'
import { fetchAllStudents } from '@/lib/students-api'
import { addMeAsTutor, fetchCourseChoices, fetchTutors, staffName } from '@/lib/team-api'
import { AddTutorDialog } from '@/components/dashboard/tutors/tutor-dialogs'
import { browserTimezone } from '@/lib/student-format'
import { toast } from '@/lib/toast'
import { fetchPayoutAccount, maskedAccount, paymentQueryKeys } from '@/lib/payments-api'
import { PayoutAccountDialog } from '../payments/payout-account-dialog'
import { onboardingQueryKeys } from '@/lib/onboarding-api'
import { bookingPageKeys, fetchBookingPages } from '@/lib/booking-pages-api'
import type { WhoPicks } from './who-picks'
import { NewLessonWizard } from './new-lesson-wizard'
import type { WizardPrefill } from './lesson-wizard-model'

/**
 * The New lesson wizard wired to the account: courses with their students and
 * tutors are read when it opens, and the plan of the chosen course when one is
 * picked. Opened from the Lessons list, a course page and (FEAT-004) the
 * dashboard and calendar.
 */
export function NewLessonWizardContainer({ open, onClose, onCreated, lockedCourseId, slot, prefill, startWho }: {
  open: boolean
  onClose: () => void
  onCreated: (result: { first_lesson_id: string | null; count: number }) => void
  lockedCourseId?: string
  slot?: { date: string; start: string }
  /** Duplicate: the wizard opens on Topic and time with another lesson's details. */
  prefill?: WizardPrefill
  /** Opens on "The student" picks the time, from the Booking links tab. */
  startWho?: WhoPicks
}) {
  const queryClient = useQueryClient()
  const accountId = useActiveAccountId()
  const session = useDashboardSession()
  const caps = session.data?.capabilities
  const adminView = Boolean(caps?.isAdmin && session.data?.view.active === 'admin')
  const [planCourse, setPlanCourse] = useState('')
  const [payoutOpen, setPayoutOpen] = useState(false)
  const [addingTutor, setAddingTutor] = useState(false)

  const options = useQuery({ queryKey: lessonQueryKeys.options(accountId), queryFn: () => fetchLessonOptions(), enabled: open && session.isSuccess })
  // Only admins schedule a lesson with no course, and only they need the whole student list.
  const canOneOff = adminView && !lockedCourseId && !prefill
  const students = useQuery({
    queryKey: ['lesson-wizard-students', accountId],
    queryFn: () => fetchAllStudents(),
    enabled: open && session.isSuccess && canOneOff,
  })
  // People who teach make booking links for their own time; agency admins also for their tutors.
  // Whoever books becomes a student, so only those who may add students make one (admins today).
  const teaches = Boolean(caps?.isTutor || session.data?.view.canTeach)
  const forTutors = adminView && caps?.organisationType === 'centre'
  const canBook = (teaches || forTutors) && caps?.canAddStudents !== false
  const tutors = useQuery({ queryKey: ['lesson-wizard-tutors', accountId], queryFn: () => fetchTutors({ status: 'active', q: '' }), enabled: open && session.isSuccess && forTutors, retry: false })
  // Add tutor needs the courses a new tutor can be put on.
  const courseChoices = useQuery({ queryKey: ['team-roster', accountId, 'courses'], queryFn: fetchCourseChoices, enabled: open && addingTutor && forTutors })
  const teamTutors = forTutors && canOneOff
    ? (tutors.data?.rows ?? []).filter((row) => row.kind !== 'invitation' && row.status !== 'removed').map((row) => ({ id: row.id, first_name: row.first_name, last_name: row.last_name }))
    : undefined
  const teamTutorsState = tutors.isError && !tutors.data ? 'error' as const : tutors.data ? 'ready' as const : 'loading' as const
  const refreshTeam = () => {
    void queryClient.invalidateQueries({ queryKey: ['lesson-wizard-tutors', accountId] })
    void queryClient.invalidateQueries({ queryKey: ['team-roster', accountId] })
    void queryClient.invalidateQueries({ queryKey: onboardingQueryKeys.setup })
    void queryClient.invalidateQueries({ queryKey: dashboardQueryKeys.capabilities })
  }
  const bookingPages = useQuery({ queryKey: bookingPageKeys.list(accountId), queryFn: fetchBookingPages, enabled: open && session.isSuccess && canBook, retry: false, staleTime: 60_000 })
  // Only admins set prices, so only they read the payout account (agency tutors never see it).
  const payoutQuery = useQuery({
    queryKey: paymentQueryKeys.payout(accountId),
    queryFn: fetchPayoutAccount,
    enabled: open && session.isSuccess && Boolean(caps?.isAdmin && (adminView || canBook)),
  })
  const payout = payoutQuery.isError ? { state: 'error' as const } : payoutQuery.isPending ? { state: 'loading' as const } : payoutQuery.data ? { state: 'ready' as const, label: `${payoutQuery.data.business_name}, ${maskedAccount(payoutQuery.data.account_number)}` } : { state: 'none' as const }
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
    students: (students.data ?? []).map((row) => ({ id: row.id, first_name: row.first_name, last_name: row.last_name, email: row.email })),
    studentsState: students.isError && !students.data ? 'error' as const : students.data ? 'ready' as const : 'loading' as const,
  }), [options.data, options.isError, plan.data, plan.isError, students.data, students.isError])

  // Agency admins choose the tutor; an independent tutor and an agency tutor are the tutor.
  const askTutor = adminView && caps?.organisationType === 'centre'

  return (
    <>
    <NewLessonWizard
      open={open}
      onClose={onClose}
      onCreated={(result) => {
        void queryClient.invalidateQueries({ queryKey: lessonQueryKeys.all(accountId) })
        void queryClient.invalidateQueries({ queryKey: ['lesson-wizard-students', accountId] })
        void queryClient.invalidateQueries({ queryKey: onboardingQueryKeys.setup })
        void queryClient.invalidateQueries({ queryKey: dashboardQueryKeys.summary })
        onCreated(result)
      }}
      data={data}
      viewerId={session.data?.user?.id ?? options.data?.defaults.tutor_id ?? ''}
      askTutor={askTutor}
      canCreateCourse={adminView}
      canOneOff={canOneOff}
      canPrice={adminView}
      canBook={canBook}
      bookingTutors={forTutors ? (tutors.data?.rows ?? []).map((row) => ({ id: row.id, name: staffName(row) })) : undefined}
      startWho={startWho}
      bookingHours={bookingPages.data?.hours}
      canChargeBooking={Boolean(caps?.isAdmin)}
      onBookingCreated={() => {
        void queryClient.invalidateQueries({ queryKey: bookingPageKeys.all })
        void queryClient.invalidateQueries({ queryKey: onboardingQueryKeys.setup })
      }}
      payout={payout}
      onAddPayout={() => setPayoutOpen(true)}
      onRetryPayout={() => void payoutQuery.refetch()}
      onRetryStudents={() => void students.refetch()}
      onStudentAdded={() => {
        void queryClient.invalidateQueries({ queryKey: ['lesson-wizard-students', accountId] })
        void queryClient.invalidateQueries({ queryKey: ['students', accountId] })
        void queryClient.invalidateQueries({ queryKey: onboardingQueryKeys.setup })
      }}
      lockedCourseId={lockedCourseId}
      slot={slot}
      prefill={prefill}
      onCourseChange={setPlanCourse}
      onRetryCourses={() => void options.refetch()}
      teamTutors={teamTutors}
      teamTutorsState={teamTutorsState}
      onRetryTeamTutors={() => void tutors.refetch()}
      onAddMeAsTutor={forTutors ? async () => {
        await addMeAsTutor()
        toast.success("You're now a tutor too.")
        refreshTeam()
        await tutors.refetch()
      } : undefined}
      onAddTutor={forTutors ? () => setAddingTutor(true) : undefined}
    />
    {forTutors ? (
      <AddTutorDialog
        open={open && addingTutor}
        courses={courseChoices.data ?? []}
        defaultTimezone={browserTimezone()}
        agencyName={session.data?.account?.name ?? ''}
        onClose={() => setAddingTutor(false)}
        onOpenPerson={() => setAddingTutor(false)}
        onAdded={(result) => {
          refreshTeam()
          if (result.invited) toast.success('Tutor added and invited. You can give them lessons once they accept.')
          else toast.success(result.is_self ? "You're now a tutor too." : 'Tutor added.')
        }}
      />
    ) : null}
    <PayoutAccountDialog open={payoutOpen} onClose={() => setPayoutOpen(false)} existing={payoutQuery.data ?? null} />
    </>
  )
}
