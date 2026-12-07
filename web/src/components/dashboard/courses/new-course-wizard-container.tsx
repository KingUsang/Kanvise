'use client'

import { useMemo, useState } from 'react'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { AddTutorDialog } from '@/components/dashboard/tutors/tutor-dialogs'
import { useActiveAccountId } from '@/lib/account-preference'
import { courseQueryKeys, fetchCourseOptionList } from '@/lib/courses-api'
import { useDashboardSession } from '@/lib/dashboard-session'
import { onboardingQueryKeys, useOnboardingState } from '@/lib/onboarding-api'
import { browserTimezone, dialCodeFor } from '@/lib/student-format'
import { fetchAllStudents } from '@/lib/students-api'
import { fetchPayoutAccount, maskedAccount, paymentQueryKeys } from '@/lib/payments-api'
import { PayoutAccountDialog } from '../payments/payout-account-dialog'
import { fetchCourseChoices, fetchTutors, staffName } from '@/lib/team-api'
import { toast } from '@/lib/toast'
import { startsOneToOne, subjectOptions } from './course-wizard-model'
import { NewCourseWizard } from './new-course-wizard'

/**
 * The New course wizard wired to the account: students, tutors, onboarding
 * answers and the colours already in use are read when it opens. Add tutor
 * opens over the wizard and the wizard keeps everything typed.
 */
export function NewCourseWizardContainer({ open, onClose, onCreated }: {
  open: boolean
  onClose: () => void
  onCreated: (course: { id: string; name: string }) => void
}) {
  const queryClient = useQueryClient()
  const accountId = useActiveAccountId()
  const session = useDashboardSession()
  const independent = session.data?.capabilities.organisationType === 'independent'
  const askTutors = !independent
  const [addingTutor, setAddingTutor] = useState(false)
  const [justAdded, setJustAdded] = useState<string | null>(null)
  const [payoutOpen, setPayoutOpen] = useState(false)

  const students = useQuery({ queryKey: ['students', accountId, 'all'], queryFn: fetchAllStudents, enabled: open })
  const onboarding = useOnboardingState(open)
  const options = useQuery({ queryKey: [...courseQueryKeys.all(accountId), 'options'], queryFn: fetchCourseOptionList, enabled: open })
  const tutors = useQuery({ queryKey: ['team-roster', accountId, 'tutors', 'active', ''], queryFn: () => fetchTutors({ status: 'active', q: '' }), enabled: open && askTutors })
  const payoutQuery = useQuery({ queryKey: paymentQueryKeys.payout(accountId), queryFn: fetchPayoutAccount, enabled: open })
  const payout = payoutQuery.isError ? { state: 'error' as const } : payoutQuery.isPending ? { state: 'loading' as const } : payoutQuery.data ? { state: 'ready' as const, label: `${payoutQuery.data.business_name}, ${maskedAccount(payoutQuery.data.account_number)}` } : { state: 'none' as const }
  const courseChoices = useQuery({ queryKey: ['team-roster', accountId, 'courses'], queryFn: fetchCourseChoices, enabled: open && askTutors })

  const data = useMemo(() => ({
    students: (students.data ?? []).map((student) => ({ id: student.id, name: [student.first_name, student.last_name].filter(Boolean).join(' ') || 'Student', hasEmail: Boolean(student.email) })),
    studentsState: students.isError && !students.data ? 'error' as const : students.data ? 'ready' as const : 'loading' as const,
    tutors: (tutors.data?.rows ?? []).filter((row) => row.kind === 'person' && row.status === 'active').map((row) => ({ id: row.id, name: staffName(row) })),
    subjects: subjectOptions(onboarding.data?.answers?.subjects ?? [], (options.data ?? []).map((option) => option.subject).filter((subject): subject is string => Boolean(subject))),
    usedColours: (options.data ?? []).map((option) => option.colour),
    oneToOne: startsOneToOne(onboarding.data?.answers?.class_format),
    classFormat: onboarding.data?.answers?.class_format ?? null,
    justAddedTutorId: justAdded,
  }), [students.data, students.isError, tutors.data, onboarding.data, options.data, justAdded])

  // The colour is picked once when the wizard opens, so wait for the colours in use before showing it.
  const ready = !open || options.isSuccess || options.isError

  return (
    <>
      <NewCourseWizard
        open={open && ready}
        onClose={() => { setJustAdded(null); onClose() }}
        onCreated={(course) => {
          setJustAdded(null)
          void queryClient.invalidateQueries({ queryKey: courseQueryKeys.all(accountId) })
          void queryClient.invalidateQueries({ queryKey: onboardingQueryKeys.setup })
          void queryClient.invalidateQueries({ queryKey: ['students', accountId] })
          onCreated(course)
        }}
        independent={independent}
        data={data}
        defaultTimezone={browserTimezone()}
        defaultDialCode={dialCodeFor(browserTimezone())}
        onRetryStudents={() => void students.refetch()}
        onStudentAdded={() => {
          void queryClient.invalidateQueries({ queryKey: ['students', accountId] })
          void queryClient.invalidateQueries({ queryKey: onboardingQueryKeys.setup })
        }}
        onAddTutor={() => setAddingTutor(true)}
        payout={payout}
        onAddPayout={() => setPayoutOpen(true)}
        onRetryPayout={() => void payoutQuery.refetch()}
      />
      <PayoutAccountDialog open={open && payoutOpen} onClose={() => setPayoutOpen(false)} existing={payoutQuery.data ?? null} />
      {askTutors ? (
        <AddTutorDialog
          open={open && addingTutor}
          courses={courseChoices.data ?? []}
          defaultTimezone={browserTimezone()}
          agencyName={session.data?.account.name ?? ''}
          onClose={() => setAddingTutor(false)}
          onOpenPerson={() => setAddingTutor(false)}
          onAdded={(result) => {
            void queryClient.invalidateQueries({ queryKey: ['team-roster', accountId] })
            void queryClient.invalidateQueries({ queryKey: onboardingQueryKeys.setup })
            if (result.invited) toast.success("Tutor added and invited. You can put them on a course once they accept.")
            else {
              toast.success(result.is_self ? "You're now a tutor too." : 'Tutor added.')
              setJustAdded(result.id)
            }
          }}
        />
      ) : null}
    </>
  )
}
