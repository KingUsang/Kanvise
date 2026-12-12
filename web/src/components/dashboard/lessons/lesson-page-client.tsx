'use client'

import { useEffect, useState } from 'react'
import { PaidChip, PaymentLinkCard } from '@/components/dashboard/payments/payment-link-card'
import { usePathname, useRouter, useSearchParams } from 'next/navigation'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { useActiveAccountId } from '@/lib/account-preference'
import { ApiRequestError } from '@/lib/api-request'
import { useDashboardSession } from '@/lib/dashboard-session'
import {
  fetchLesson, fetchLessonOptions, lessonQueryKeys, rescheduleLesson, restoreLessons, setLessonTopic, type LessonDetail,
} from '@/lib/lessons-api'
import { wallLocal } from '@/lib/lessons-format'
import { toast } from '@/lib/toast'
import { withSearchParams } from '@/lib/use-url-state'
import { CancelLessonDialog, movedToastText, RescheduleDialog, skippedText } from './lesson-dialogs'
import { duplicateStart } from './lesson-wizard-model'
import { NewLessonWizardContainer } from './new-lesson-wizard-container'
import { LessonSessionTab } from '@/components/dashboard/recordings/session-tab'
import { useOnline } from '@/lib/offline/use-online'
import { defaultLessonTab, LessonPageView, parseLessonTab, showsJoinLinks, type LessonPageState, type LessonTabId } from './lesson-page-view'
import { fetchSummary, markLessonMissed, reopenSummary, summaryQueryKeys } from '@/lib/lesson-summary-api'
import { takeCompletion } from '@/lib/lesson-summary-undo'
import { CloseWithoutSummaryDialog } from './summary/close-without-summary-dialog'
import { LessonReviewChanges } from './summary/lesson-review-changes'
import { MarkMissedDialog, SummaryBanner, SummaryTabContent, type SummaryQuery } from './summary/summary-panels'
import { SummaryPrint } from './summary/summary-print'
import { closeLessonWithoutSummary, undoCloseWithoutSummary } from '@/lib/lesson-summary-api'
import { ChangeLessonTutorDialog, EditLessonStudentsDialog } from './lesson-people-dialogs'
import { KaviLessonPlanPanel } from './kavi-lesson-plan-panel'
import { useLessonLinks } from './student-links'
import { LessonOpenLink } from './open-link'
import { createStudent, fetchAllStudents } from '@/lib/students-api'
import { SetHomeworkDialog } from '@/components/dashboard/homework/set-homework-dialog'
import { NewQuizDialog } from '@/components/dashboard/quizzes/new-quiz-dialog'

/** The lesson page at /dashboard/lessons/:id. The tab is in the URL (?tab=notes) so it can be shared. */
export function LessonPageClient({ lessonId }: { lessonId: string }) {
  const router = useRouter()
  const pathname = usePathname()
  const searchParams = useSearchParams()
  const queryClient = useQueryClient()
  const accountId = useActiveAccountId()
  const session = useDashboardSession()
  const search = searchParams.toString()
  const named = parseLessonTab(searchParams.get('tab'))
  const reviewRequested = searchParams.get('review') === '1'
  const key = lessonQueryKeys.detail(accountId, lessonId)
  const viewerId = session.data?.user.id ?? ''
  const viewerIsAdmin = Boolean(session.data?.capabilities.isAdmin && session.data.view.active === 'admin')

  const lessonQuery = useQuery({
    queryKey: key,
    queryFn: () => fetchLesson(lessonId),
    enabled: session.isSuccess,
    // A 4xx will not change by asking again; a network or server failure is tried twice more.
    retry: (count, error) => !(error instanceof ApiRequestError && error.status >= 400 && error.status < 500) && count < 2,
  })
  const lesson = lessonQuery.data
  // A one-off lesson's hidden course has no plan, students list or tutors to read.
  const courseId = lesson?.course && lesson.course.kind !== 'lesson_only' ? lesson.course.id : ''

  const hasSummary = Boolean(lesson && ['awaiting_summary', 'complete', 'missed'].includes(lesson.status))
  const summaryKey = summaryQueryKeys.detail(accountId, lessonId)
  const summaryQuery = useQuery({
    queryKey: summaryKey,
    queryFn: () => fetchSummary(lessonId),
    enabled: session.isSuccess && hasSummary,
    retry: (count, error) => !(error instanceof ApiRequestError && error.status >= 400 && error.status < 500) && count < 2,
  })
  const summaryState: SummaryQuery = summaryQuery.data ? { kind: 'ready', data: summaryQuery.data } : summaryQuery.isError ? { kind: 'error' } : { kind: 'loading' }
  const tab = named ?? (lesson ? defaultLessonTab(lesson.status) : 'plan')

  const [rescheduling, setRescheduling] = useState(false)
  // Sent here with ?review=1 by the editor: the sheet starts open (it shows once the summary has loaded and is complete).
  const [reviewing, setReviewing] = useState(reviewRequested)
  const [markingMissed, setMarkingMissed] = useState(false)
  const [closing, setClosing] = useState(false)
  const [printText, setPrintText] = useState<string | null>(null)
  const [cancelling, setCancelling] = useState(false)
  const [duplicating, setDuplicating] = useState(false)
  const [editingStudents, setEditingStudents] = useState(false)
  const [changingTutor, setChangingTutor] = useState(false)
  const [settingHomework, setSettingHomework] = useState(false)
  const [makingQuiz, setMakingQuiz] = useState(false)
  const online = useOnline()
  const links = useLessonLinks(lessonId, Boolean(lesson && showsJoinLinks(lesson.status) && lesson.permissions.can_edit_students), online, () => setEditingStudents(true))

  // The course's plan topics, students and tutors, read once the lesson is here.
  const options = useQuery({
    queryKey: lessonQueryKeys.options(accountId, courseId),
    queryFn: () => fetchLessonOptions(courseId),
    enabled: session.isSuccess && Boolean(courseId),
  })
  const optionCourse = options.data?.courses.find((course) => course.id === courseId)
  const optionState = options.isError && !options.data ? 'error' as const : options.data ? 'ready' as const : 'loading' as const

  // A one-off lesson has no course roster, so an admin picks from every student of the account.
  const oneOff = lesson?.course?.kind === 'lesson_only'
  const roster = useQuery({ queryKey: ['lesson-wizard-students', accountId], queryFn: () => fetchAllStudents(), enabled: editingStudents && oneOff && viewerIsAdmin })
  const anyStudent = oneOff && viewerIsAdmin

  const setLesson = (next: LessonDetail | null) => {
    if (next) queryClient.setQueryData(key, next)
    else void queryClient.invalidateQueries({ queryKey: key })
    void queryClient.invalidateQueries({ queryKey: lessonQueryKeys.all(accountId), predicate: (query) => query.queryKey[2] !== 'detail' && query.queryKey[2] !== 'options' })
    void queryClient.invalidateQueries({ queryKey: ['dashboard-summary'] })
  }

  const state: LessonPageState = session.isPending || lessonQuery.isPending
    ? { kind: 'loading' }
    : lessonQuery.isError
      ? (lessonQuery.error instanceof ApiRequestError && lessonQuery.error.status === 404 ? { kind: 'notFound' } : { kind: 'error' })
      : { kind: 'ready', lesson: lessonQuery.data }

  function setTab(next: LessonTabId) {
    const query = withSearchParams(search, { tab: next }, { tab: lesson ? defaultLessonTab(lesson.status) : 'plan' })
    router.replace(query ? `${pathname}?${query}` : pathname, { scroll: false })
  }

  async function undoCancel(ids: string[]) {
    try {
      await restoreLessons(ids)
      toast.success('Lesson restored')
    } catch (error) {
      toast.info(error instanceof Error ? error.message : "We couldn't undo the cancel. Try again.")
    }
    setLesson(null)
  }

  const refreshSummary = () => {
    void queryClient.invalidateQueries({ queryKey: summaryKey })
    setLesson(null)
  }

  // "Lesson complete." with Undo, left by the editor (08 SM-04). It shows after this page has loaded, because a
  // route change closes any Undo window.
  useEffect(() => {
    if (!lesson || lesson.status !== 'complete') return
    const done = takeCompletion(lessonId)
    if (!done) return
    const timer = setTimeout(() => {
      toast.undo({
        text: 'Lesson complete.',
        onUndo: () => {
          reopenSummary(lessonId)
            .then((result) => {
              setReviewing(false)
              toast.success(result.set_back > 0 ? `Lesson reopened. ${result.set_back} course plan ${result.set_back === 1 ? 'change was' : 'changes were'} set back.` : 'Lesson reopened.')
            })
            .catch((error) => toast.info(error instanceof Error && error.message ? error.message : "We couldn't undo that. The lesson stays complete."))
            .finally(refreshSummary)
        },
      })
    }, 100)
    return () => clearTimeout(timer)
    // The completion is taken once, when the page first shows the completed lesson.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [lesson?.status, lessonId])

  // The request is used once: take ?review=1 out of the address when the summary has loaded.
  useEffect(() => {
    if (!reviewRequested || !summaryQuery.data) return
    const query = withSearchParams(search, { review: '' }, {})
    router.replace(query ? `${pathname}?${query}` : pathname, { scroll: false })
    // Only the first time the page sees the request.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [reviewRequested, summaryQuery.data])

  const replacementHref = lesson?.course && lesson.course.kind !== 'lesson_only' ? `/dashboard/lessons?new=1&course=${lesson.course.id}` : '/dashboard/lessons?new=1'
  const studentNames = lesson ? lesson.students.items.map((student) => student.first_name).filter(Boolean).join(' and ') || 'your student' : ''

  async function copySummary(text: string) {
    try {
      await navigator.clipboard.writeText(text)
      toast.success('Summary copied.')
    } catch {
      toast.info("We couldn't copy the summary. Select the text and copy it instead.")
    }
  }

  return (
    <>
      <LessonPageView
        state={state}
        tab={named}
        onTab={setTab}
        plan={options.data?.plan ?? null}
        viewerIsAdmin={viewerIsAdmin}
        openLinkSlot={lesson && oneOff && showsJoinLinks(lesson.status) && lesson.permissions.can_edit_students ? <LessonOpenLink key={lesson.students.count > 0 ? 'joined' : 'empty'} lessonId={lesson.id} title={lesson.title} /> : undefined}
        paymentSlot={viewerIsAdmin && lessonId ? <PaymentLinkCard target={{ lessonId }} /> : undefined}
        paidChip={lessonId ? <PaidChip target={{ lessonId }} /> : undefined}
        links={lesson?.permissions.can_edit_students ? links : undefined}
        banner={lesson ? (
          <SummaryBanner
            lesson={lesson}
            summary={summaryState}
            replacementHref={replacementHref}
            onMarkMissed={() => setMarkingMissed(true)}
            onNoSummary={() => setClosing(true)}
          />
        ) : undefined}
        summary={lesson ? (
          <SummaryTabContent
            lesson={lesson}
            summary={summaryState}
            replacementHref={replacementHref}
            onRetry={() => void summaryQuery.refetch()}
            onReview={() => setReviewing(true)}
            onCopy={(text) => void copySummary(text)}
            onExportPdf={setPrintText}
            topicHref={(topicId) => (lesson.course && lesson.course.kind !== 'lesson_only' ? `/dashboard/courses/${lesson.course.id}?tab=plan#topic-${topicId}` : null)}
          />
        ) : undefined}
        session={lesson && tab === 'session' ? <LessonSessionTab lessonId={lesson.id} title={lesson.title} courseName={lesson.course?.name ?? null} scheduledAt={lesson.scheduled_at} zone={lesson.timezone} /> : undefined}
        lessonPlanSlot={lesson ? (
          <KaviLessonPlanPanel
            lessonId={lesson.id}
            canEdit={lesson.permissions.can_reschedule}
            hasLinkedTopic={Boolean(lesson.topic)}
          />
        ) : undefined}
        actions={{
          onReschedule: () => setRescheduling(true),
          onCancel: () => setCancelling(true),
          onDuplicate: () => setDuplicating(true),
          onUndo: () => void undoCancel([lessonId]),
          onEditStudents: () => setEditingStudents(true),
          onChangeTutor: () => setChangingTutor(true),
          // Work set from a lesson goes to the people in it, and works for a one-off lesson too.
          onSetHomework: lesson?.course ? () => setSettingHomework(true) : undefined,
          onMakeQuiz: lesson?.course ? () => setMakingQuiz(true) : undefined,
          onLinkTopic: async (topicId) => {
            setLesson(await setLessonTopic(lessonId, { plan_topic_id: topicId }))
          },
          onRetry: () => void lessonQuery.refetch(),
        }}
      />
      {lesson ? (
        <>
          <MarkMissedDialog
            open={markingMissed}
            names={studentNames}
            tutorName={lesson.tutor?.first_name || 'Your tutor'}
            onClose={() => setMarkingMissed(false)}
            onConfirm={async (letKnow) => {
              await markLessonMissed(lessonId, letKnow)
              setMarkingMissed(false)
              toast.success('Lesson marked as missed.')
              refreshSummary()
            }}
          />
          <CloseWithoutSummaryDialog
            open={closing}
            onClose={() => setClosing(false)}
            onConfirm={async (input) => {
              await closeLessonWithoutSummary(lessonId, input)
              setClosing(false)
              toast.undo({
                text: 'Lesson closed.',
                onUndo: () => {
                  undoCloseWithoutSummary(lessonId)
                    .then(() => toast.success('Lesson reopened.'))
                    .catch((error) => toast.info(error instanceof Error && error.message ? error.message : "We couldn't undo that. The lesson stays closed."))
                    .finally(refreshSummary)
                },
              })
              refreshSummary()
            }}
          />
          {lesson.course && lesson.course.kind !== 'lesson_only' ? (
            <LessonReviewChanges open={reviewing && summaryQuery.data?.state === 'complete'} courseId={lesson.course.id} lessonId={lessonId} group={lesson.students.count > 1} onClose={() => setReviewing(false)} />
          ) : null}
          {printText ? <SummaryPrint text={printText} onDone={() => setPrintText(null)} /> : null}
          {settingHomework && lesson.course ? (
            <SetHomeworkDialog
              open
              onClose={() => setSettingHomework(false)}
              onSuccess={() => {
                setSettingHomework(false)
                toast.success('Homework set.')
                setLesson(null)
              }}
              courseId={lesson.course.id}
              courseName={oneOff ? lesson.title : lesson.course.name}
              lessonId={lesson.id}
              lessonTitle={lesson.title}
              forStudentIds={lesson.students.items.map((student) => student.id)}
            />
          ) : null}
          {makingQuiz && lesson.course ? (
            <NewQuizDialog
              open
              onClose={() => setMakingQuiz(false)}
              onCreated={(id) => { setMakingQuiz(false); router.push(`/dashboard/quizzes/${id}`) }}
              courseId={lesson.course.id}
              courseName={oneOff ? lesson.title : lesson.course.name}
              lessonId={lesson.id}
              allowKavi={!oneOff}
            />
          ) : null}
          <RescheduleDialog
            open={rescheduling}
            lesson={lesson}
            viewerId={viewerId}
            onClose={() => setRescheduling(false)}
            onMoved={(next, scope, skipped) => {
              const before = { local: wallLocal(lesson.scheduled_at, lesson.timezone), minutes: lesson.duration_minutes }
              setLesson(next)
              if (scope === 'this') {
                toast.undo({
                  text: movedToastText(next, scope),
                  onUndo: () => {
                    rescheduleLesson(lesson.id, { starts_at_local: before.local, duration_minutes: before.minutes, scope: 'this' })
                      .then((result) => { setLesson(result.lesson); toast.success('Lesson moved back') })
                      .catch(() => toast.info("We couldn't undo that. The lesson stays at its new time."))
                  },
                })
              } else toast.success(movedToastText(next, scope, skipped))
            }}
          />
          <CancelLessonDialog
            open={cancelling}
            lesson={lesson}
            onClose={() => setCancelling(false)}
            onCancelled={(result, scope) => {
              setLesson(null)
              // A lesson that was never held is marked as cancelled for good, so there is nothing to undo.
              if (lesson.status === 'not_held') { toast.success('Lesson marked as cancelled.'); return }
              toast.undo({
                text: (scope === 'following' || result.lesson_ids.length > 1 ? `${result.lesson_ids.length} lessons cancelled.` : 'Lesson cancelled.') + skippedText(result.skipped ?? 0),
                onUndo: () => void undoCancel(result.lesson_ids),
              })
            }}
          />
          {duplicating && lesson.course ? (
            <NewLessonWizardContainer
              open
              onClose={() => setDuplicating(false)}
              onCreated={(result) => {
                setDuplicating(false)
                if (result.first_lesson_id) router.push(`/dashboard/lessons/${result.first_lesson_id}`)
              }}
              prefill={{
                courseId: lesson.course.id,
                studentIds: lesson.students.items.map((student) => student.id),
                tutorId: lesson.tutor?.id ?? '',
                topic: lesson.title,
                planTopicId: lesson.topic?.id ?? null,
                timezone: lesson.timezone,
                start: duplicateStart(lesson.scheduled_at, lesson.timezone),
                minutes: lesson.duration_minutes,
              }}
            />
          ) : null}
          <EditLessonStudentsDialog
            open={editingStudents}
            lesson={lesson}
            course={optionCourse}
            people={anyStudent ? (roster.data ?? []) : undefined}
            allowEmpty={oneOff}
            onCreateStudent={anyStudent ? async (input) => {
              const created = await createStudent({ ...input, phone: '', timezone: '', course_id: '', recording_consent: false, invite: false })
              await roster.refetch()
              return created.id
            } : undefined}
            state={anyStudent ? (roster.data ? 'ready' : roster.isError ? 'error' : 'loading') : optionState}
            onRetry={() => void (anyStudent ? roster.refetch() : options.refetch())}
            onClose={() => setEditingStudents(false)}
            onSaved={(next) => { setLesson(next); toast.success('Students saved.') }}
          />
          <ChangeLessonTutorDialog
            open={changingTutor}
            lesson={lesson}
            course={optionCourse}
            state={optionState}
            onRetry={() => void options.refetch()}
            onClose={() => setChangingTutor(false)}
            onSaved={(next) => { setLesson(next); toast.success('Tutor changed.') }}
          />
        </>
      ) : null}
    </>
  )
}
