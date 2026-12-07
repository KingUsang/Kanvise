'use client'

import { useMemo, useState } from 'react'
import { PaidChip, PaymentLinkCard } from '@/components/dashboard/payments/payment-link-card'
import { usePathname, useRouter, useSearchParams } from 'next/navigation'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { AddTutorDialog } from '@/components/dashboard/tutors/tutor-dialogs'
import { useActiveAccountId } from '@/lib/account-preference'
import { ApiRequestError } from '@/lib/api-request'
import {
  addCourseStudents, addCourseTutors, archiveCourse, courseQueryKeys, deleteCourse, deleteSampleCourse, fetchCourse, removeCourseStudent,
  removeCourseTutor, restoreCourse, futureLessonsOf, type CourseDetail,
} from '@/lib/courses-api'
import { personName } from '@/lib/courses-api'
import { useDashboardSession } from '@/lib/dashboard-session'
import { onboardingQueryKeys, useOnboardingState } from '@/lib/onboarding-api'
import { browserTimezone, dialCodeFor } from '@/lib/student-format'
import { fetchAllStudents } from '@/lib/students-api'
import { fetchCourseChoices, fetchTutors, staffName } from '@/lib/team-api'
import { toast } from '@/lib/toast'
import { withSearchParams } from '@/lib/use-url-state'
import { AddStudentsDialog, AddTutorsDialog, archiveFailureMessage, CourseConfirmDialog, EditCourseDialog, type CourseConfirmation } from './course-dialogs'
import { CourseResourcesTab } from '@/components/dashboard/resources/course-resources'
import { useCoursePlan } from './plan/use-course-plan'
import { CourseHomeworkTab } from './course-homework-tab'
import { CourseQuizzesTab } from './course-quizzes-tab'
import { HandOffLessonsDialog } from '@/components/dashboard/lessons/hand-off-lessons-dialog'
import { NewLessonWizardContainer } from '@/components/dashboard/lessons/new-lesson-wizard-container'
import { subjectOptions } from './course-wizard-model'
import { CoursePageView, parseCourseTab, type CoursePageState, type CourseTab } from './course-page-view'
import { StartingCheckCard } from './starting-check-tutor'

/** The course page at /dashboard/courses/:id. The tab is in the URL (?tab=plan) so it can be shared. */
export function CoursePageClient({ courseId }: { courseId: string }) {
  const router = useRouter()
  const pathname = usePathname()
  const searchParams = useSearchParams()
  const queryClient = useQueryClient()
  const accountId = useActiveAccountId()
  const session = useDashboardSession()
  const search = searchParams.toString()
  const tab = parseCourseTab(searchParams.get('tab'))
  const key = courseQueryKeys.detail(accountId, courseId)
  const independent = session.data?.capabilities.organisationType === 'independent'
  const viewerIsAdmin = Boolean(session.data?.capabilities.isAdmin && session.data.view.active === 'admin')

  const course = useQuery({
    queryKey: key,
    queryFn: () => fetchCourse(courseId),
    enabled: session.isSuccess,
    // A 4xx will not change by asking again; a network or server failure is tried twice more.
    retry: (count, error) => !(error instanceof ApiRequestError && error.status >= 400 && error.status < 500) && count < 2,
  })
  const detail = course.data
  const canTutors = Boolean(detail?.permissions.can_manage_tutors) && !independent
  const canStudents = Boolean(detail?.permissions.can_manage_students)

  const [editing, setEditing] = useState(false)
  const [confirmation, setConfirmation] = useState<CourseConfirmation | null>(null)
  const [failure, setFailure] = useState<string | null>(null)
  /** Archive was refused for lessons still to come: the number, so the question can offer Cancel them and archive. */
  const [futureLessons, setFutureLessons] = useState<number | null>(null)
  const [pending, setPending] = useState(false)
  const [addingTutors, setAddingTutors] = useState(false)
  const [addingTutor, setAddingTutor] = useState(false)
  const [addingStudents, setAddingStudents] = useState(false)
  /** A tutor who still has lessons: they are handed to another tutor, then the removal is tried again (4b). */
  const [handingOff, setHandingOff] = useState<{ id: string; first_name: string; last_name: string } | null>(null)

  const students = useQuery({ queryKey: ['students', accountId, 'all'], queryFn: fetchAllStudents, enabled: canStudents && addingStudents })
  const tutors = useQuery({ queryKey: ['team-roster', accountId, 'tutors', 'active', ''], queryFn: () => fetchTutors({ status: 'active', q: '' }), enabled: canTutors && addingTutors })
  const courseChoices = useQuery({ queryKey: ['team-roster', accountId, 'courses'], queryFn: fetchCourseChoices, enabled: canTutors && addingTutor })
  const onboarding = useOnboardingState(editing)

  const setCourse = (next: CourseDetail) => {
    queryClient.setQueryData(key, next)
    void queryClient.invalidateQueries({ queryKey: courseQueryKeys.all(accountId), predicate: (query) => query.queryKey[2] !== 'detail' })
    void queryClient.invalidateQueries({ queryKey: ['students', accountId], predicate: (query) => query.queryKey[2] !== 'all' })
  }

  const state: CoursePageState = session.isPending || course.isPending
    ? { kind: 'loading' }
    : course.isError
      ? (course.error instanceof ApiRequestError && course.error.status === 404 ? { kind: 'notFound' } : { kind: 'error' })
      : { kind: 'ready', course: course.data }

  const onCourse = useMemo(() => new Set((detail?.students ?? []).map((student) => student.id)), [detail?.students])
  const onCourseTutors = useMemo(() => new Set((detail?.tutors ?? []).map((tutor) => tutor.id)), [detail?.tutors])

  function setTab(next: CourseTab) {
    const query = withSearchParams(search, { tab: next }, { tab: 'summary' })
    router.replace(query ? `${pathname}?${query}` : pathname, { scroll: false })
  }

  function closeConfirmation() {
    setConfirmation(null)
    setFailure(null)
    setFutureLessons(null)
  }

  async function confirm() {
    if (!confirmation || !detail) return
    setPending(true)
    setFailure(null)
    try {
      if (confirmation.kind === 'archive') {
        const cancelling = futureLessons !== null
        setCourse(await archiveCourse(detail.id, { cancelLessons: cancelling }))
        toast.success(cancelling ? 'Lessons cancelled and course archived.' : 'Course archived.')
      } else if (confirmation.kind === 'delete') {
        await deleteCourse(detail.id)
        toast.success('Course deleted.')
        void queryClient.invalidateQueries({ queryKey: courseQueryKeys.all(accountId) })
        void queryClient.invalidateQueries({ queryKey: onboardingQueryKeys.setup })
        router.replace('/dashboard/courses')
      } else if (confirmation.kind === 'deleteSample') {
        await deleteSampleCourse()
        toast.success('Sample data deleted.')
        void queryClient.invalidateQueries({ queryKey: courseQueryKeys.all(accountId) })
        void queryClient.invalidateQueries({ queryKey: onboardingQueryKeys.setup })
        router.replace('/dashboard/courses')
      } else if (confirmation.kind === 'removeStudent') {
        setCourse(await removeCourseStudent(detail.id, confirmation.student.id))
        toast.success(`${confirmation.student.first_name || personName(confirmation.student)} removed from ${detail.name}.`)
      } else {
        setCourse(await removeCourseTutor(detail.id, confirmation.tutor.id))
        toast.success(`${confirmation.tutor.first_name || personName(confirmation.tutor)} removed from ${detail.name}.`)
      }
      setConfirmation(null)
      setFutureLessons(null)
    } catch (error) {
      if (confirmation.kind === 'archive' && futureLessonsOf(error) !== null) {
        // The question changes to Cancel them and archive, with the count.
        setFutureLessons(futureLessonsOf(error))
        setFailure(null)
        setPending(false)
        return
      }
      if (confirmation.kind === 'removeTutor' && error instanceof ApiRequestError && error.code === 'TUTOR_HAS_LESSONS') {
        // Not a dead end: the lessons move to another tutor first.
        setHandingOff(confirmation.tutor)
        closeConfirmation()
        return
      }
      if (confirmation.kind === 'archive') setFailure(archiveFailureMessage(error))
      else if (confirmation.kind === 'delete' && error instanceof ApiRequestError && error.code === 'COURSE_HAS_TAUGHT_LESSONS') {
        // Someone else taught a lesson meanwhile: show the menu reason by reloading.
        void course.refetch()
        setFailure(error.message)
      } else setFailure(error instanceof Error ? error.message : "We couldn't do that. Try again.")
    } finally {
      setPending(false)
    }
  }

  async function restore() {
    if (!detail) return
    try {
      setCourse(await restoreCourse(detail.id))
      toast.success('Course restored.')
    } catch (error) {
      toast.info(error instanceof Error ? error.message : "We couldn't restore this course. Try again.")
    }
  }

  const [newLesson, setNewLesson] = useState(false)
  const coursePlan = useCoursePlan({ course: detail, active: true, onOpenPlan: () => setTab('plan') })

  const everyone = (students.data ?? []).map((student) => ({ id: student.id, name: [student.first_name, student.last_name].filter(Boolean).join(' ') || 'Student', hasEmail: Boolean(student.email) }))
  const availableTutors = (tutors.data?.rows ?? [])
    .filter((row) => row.kind === 'person' && row.status === 'active' && !onCourseTutors.has(row.id))
    .map((row) => ({ id: row.id, name: staffName(row) }))

  return (
    <>
      <CoursePageView
        state={state}
        tab={tab}
        onTab={setTab}
        viewerIsAdmin={viewerIsAdmin}
        paymentSlot={viewerIsAdmin && courseId ? <PaymentLinkCard target={{ courseId }} /> : undefined}
        paidChip={courseId ? <PaidChip target={{ courseId }} /> : undefined}
        independent={independent}
        plan={coursePlan}
        resources={detail ? <CourseResourcesTab courseId={detail.id} courseName={detail.name} canEdit={detail.permissions.can_edit} active={tab === 'resources'} /> : undefined}
        homework={detail ? <CourseHomeworkTab courseId={detail.id} active={tab === 'homework'} /> : undefined}
        quizzes={detail ? <CourseQuizzesTab courseId={detail.id} active={tab === 'quizzes'} /> : undefined}
        startingCheck={detail && detail.plan_status === 'active' && !detail.is_sample && detail.plan_outline && detail.plan_outline.topics > 0 ? <StartingCheckCard courseId={detail.id} courseName={detail.name} students={detail.students} disabled={!detail.permissions.can_edit} /> : undefined}
        actions={{
          onEdit: () => setEditing(true),
          onArchive: () => setConfirmation({ kind: 'archive' }),
          onRestore: () => void restore(),
          onDelete: () => setConfirmation({ kind: 'delete' }),
          onDeleteSample: () => setConfirmation({ kind: 'deleteSample' }),
          onAddTutors: () => setAddingTutors(true),
          onAddStudents: () => setAddingStudents(true),
          onRemoveStudent: (student) => setConfirmation({ kind: 'removeStudent', student }),
          onRemoveTutor: (tutor) => setConfirmation({ kind: 'removeTutor', tutor }),
          onRetry: () => void course.refetch(),
          onNewLesson: () => setNewLesson(true),
        }}
      />
      {detail ? (
        <>
          {coursePlan.dialogs}
          <NewLessonWizardContainer
            open={newLesson}
            lockedCourseId={detail.id}
            onClose={() => setNewLesson(false)}
            onCreated={(result) => {
              setNewLesson(false)
              void course.refetch()
              if (result.first_lesson_id) router.push(`/dashboard/lessons/${result.first_lesson_id}`)
            }}
          />
          <EditCourseDialog
            open={editing}
            course={detail}
            subjects={subjectOptions(onboarding.data?.answers?.subjects ?? [], detail.subject ? [detail.subject] : [])}
            onClose={() => setEditing(false)}
            onSaved={setCourse}
          />
          {handingOff ? (
            <HandOffLessonsDialog
              open
              course={detail}
              tutor={handingOff}
              otherTutors={detail.tutors.filter((tutor) => tutor.id !== handingOff.id).map((tutor) => ({ id: tutor.id, name: personName(tutor) }))}
              onClose={() => setHandingOff(null)}
              onMoved={async () => {
                setCourse(await removeCourseTutor(detail.id, handingOff.id))
                void queryClient.invalidateQueries({ queryKey: ['lessons', accountId] })
                toast.success(`${handingOff.first_name || personName(handingOff)} removed from ${detail.name}.`)
              }}
            />
          ) : null}
          <CourseConfirmDialog confirmation={confirmation} course={detail} pending={pending} failure={failure} futureLessons={futureLessons} onConfirm={() => void confirm()} onCancel={closeConfirmation} />
          <AddStudentsDialog
            open={addingStudents}
            students={everyone.filter((student) => !onCourse.has(student.id))}
            state={students.isError && !students.data ? 'error' : students.data ? 'ready' : 'loading'}
            onRetry={() => void students.refetch()}
            onClose={() => setAddingStudents(false)}
            onAdd={async (ids) => {
              setCourse(await addCourseStudents(detail.id, ids))
              toast.success(ids.length === 1 ? 'Student added.' : `${ids.length} students added.`)
            }}
            defaultTimezone={browserTimezone()}
            defaultDialCode={dialCodeFor(browserTimezone())}
            independent={independent}
            onStudentCreated={() => {
              void queryClient.invalidateQueries({ queryKey: ['students', accountId] })
              void queryClient.invalidateQueries({ queryKey: onboardingQueryKeys.setup })
            }}
          />
          {canTutors ? (
            <>
              <AddTutorsDialog
                open={addingTutors}
                tutors={availableTutors}
                onClose={() => setAddingTutors(false)}
                onAddTutor={() => setAddingTutor(true)}
                onAdd={async (ids) => {
                  setCourse(await addCourseTutors(detail.id, ids))
                  toast.success(ids.length === 1 ? 'Tutor added.' : `${ids.length} tutors added.`)
                }}
              />
              <AddTutorDialog
                open={addingTutor}
                courses={courseChoices.data ?? []}
                defaultTimezone={browserTimezone()}
                agencyName={session.data?.account.name ?? ''}
                onClose={() => setAddingTutor(false)}
                onOpenPerson={() => setAddingTutor(false)}
                onAdded={(result) => {
                  void queryClient.invalidateQueries({ queryKey: ['team-roster', accountId] })
                  void queryClient.invalidateQueries({ queryKey: onboardingQueryKeys.setup })
                  toast.success(result.invited ? "Tutor added and invited. You can put them on this course once they accept." : 'Tutor added.')
                }}
              />
            </>
          ) : null}
        </>
      ) : null}
    </>
  )
}
