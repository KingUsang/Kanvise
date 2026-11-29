'use client'

import { useState } from 'react'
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
import { LessonPageView, parseLessonTab, showsJoinLinks, type LessonPageState, type LessonTabId } from './lesson-page-view'
import { ChangeLessonTutorDialog, EditLessonStudentsDialog } from './lesson-people-dialogs'
import { useLessonLinks } from './student-links'

/** The lesson page at /dashboard/lessons/:id. The tab is in the URL (?tab=notes) so it can be shared. */
export function LessonPageClient({ lessonId }: { lessonId: string }) {
  const router = useRouter()
  const pathname = usePathname()
  const searchParams = useSearchParams()
  const queryClient = useQueryClient()
  const accountId = useActiveAccountId()
  const session = useDashboardSession()
  const search = searchParams.toString()
  const tab = parseLessonTab(searchParams.get('tab'))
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
  const courseId = lesson?.course?.id ?? ''

  const [rescheduling, setRescheduling] = useState(false)
  const [cancelling, setCancelling] = useState(false)
  const [duplicating, setDuplicating] = useState(false)
  const [editingStudents, setEditingStudents] = useState(false)
  const [changingTutor, setChangingTutor] = useState(false)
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
    const query = withSearchParams(search, { tab: next }, { tab: 'plan' })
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

  return (
    <>
      <LessonPageView
        state={state}
        tab={tab}
        onTab={setTab}
        plan={options.data?.plan ?? null}
        viewerIsAdmin={viewerIsAdmin}
        links={lesson?.permissions.can_edit_students ? links : undefined}
        session={lesson && tab === 'session' ? <LessonSessionTab lessonId={lesson.id} title={lesson.title} courseName={lesson.course?.name ?? null} scheduledAt={lesson.scheduled_at} zone={lesson.timezone} /> : undefined}
        actions={{
          onReschedule: () => setRescheduling(true),
          onCancel: () => setCancelling(true),
          onDuplicate: () => setDuplicating(true),
          onUndo: () => void undoCancel([lessonId]),
          onEditStudents: () => setEditingStudents(true),
          onChangeTutor: () => setChangingTutor(true),
          onLinkTopic: async (topicId) => {
            setLesson(await setLessonTopic(lessonId, { plan_topic_id: topicId }))
          },
          onRetry: () => void lessonQuery.refetch(),
        }}
      />
      {lesson ? (
        <>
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
            state={optionState}
            onRetry={() => void options.refetch()}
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
