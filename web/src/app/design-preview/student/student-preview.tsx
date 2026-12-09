'use client'

import type { ReactNode } from 'react'
import { useState } from 'react'
import Link from 'next/link'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { ErrorState, PageLoadingState } from '@/components/dashboard/async-states'
import { StudentHomeworkDetailClient } from '@/components/student/student-homework-detail-client'
import { studentHomeworkKeys, type StudentHomeworkDetail } from '@/lib/homework-api'
import { STUDENT_COURSE_NO_FILES, STUDENT_COURSE_NO_PLAN, STUDENT_COURSE_PAGE, STUDENT_COURSES, STUDENT_COURSES_ONE_TUTOR } from '@/components/student/student-courses-fixtures'
import { StudentCoursesView, type StudentCoursesState } from '@/components/student/student-courses-view'
import { StudentCourseView, type StudentCourseState } from '@/components/student/student-course-view'
import { listOf, PAST, STUDENT_LESSONS_NOW, UPCOMING, detailOf } from '@/components/student/student-lessons-fixtures'
import { StudentLessonsView, type StudentLessonsState } from '@/components/student/student-lessons-view'
import { StudentLessonView, type StudentLessonState } from '@/components/student/student-lesson-view'
import { StudentRecordingCardView, type StudentRecordingState } from '@/components/student/student-recording-card'
import { StudentHomeView, type StudentHomeLessons } from '@/components/student/student-home-view'
import { StudentSetPassword, StudentWelcome } from '@/components/student/student-invitation-flow'
import { StudentMeView, type StudentMeViewProps } from '@/components/student/student-me-view'
import { StudentNotificationsView } from '@/components/student/student-notifications-view'
import { StudentShellFrame } from '@/components/student/student-shell-frame'
import { AuthHeading, authPrimaryButtonClass } from '@/components/auth/auth-ui'
import { AuthMethodDivider } from '@/components/auth/google-auth-button'
import type { StudentNotification } from '@/lib/student-app-api'
import { studentExpiredMessage, studentInvitationLine, studentInvitationTitle } from '@/lib/student-invitation'

const NOW = new Date('2026-12-02T13:00:00Z')
const noop = () => undefined
const resolved = () => Promise.resolve()

const PROFILE = { id: 'casey', kanvise_user_id: 'KV-1', first_name: 'Casey', last_name: 'Davis', email: 'casey.davis@example.com', phone: '+2348012345678', bio: null, timezone: 'Africa/Lagos', profile_photo_url: null }

const NOTIFICATIONS: StudentNotification[] = [
  { id: 'n1', type: 'class_cancelled', title: 'Your lesson on Mon was cancelled.', body: 'Physics with Michael', is_read: false, created_at: '2026-12-02T12:40:00Z' },
  { id: 'n2', type: 'live_class_reminder', title: 'Your lesson starts in 30 minutes.', body: 'Algebra with Michael', is_read: false, created_at: '2026-12-02T08:30:00Z' },
  { id: 'n3', type: 'mock_published', title: 'New quiz: Simultaneous equations check.', body: '', is_read: true, created_at: '2026-12-01T15:00:00Z' },
  { id: 'n4', type: 'submission_graded', title: 'Your homework was marked: 8/10.', body: 'Simultaneous equations worksheet', is_read: true, created_at: '2026-11-28T10:00:00Z' },
]

function Card({ children }: { children: ReactNode }) {
  return (
    <main className="flex min-h-screen items-center justify-center bg-white px-4 py-6 text-[#1b1c1c] sm:bg-[#f7f7f9] sm:px-8 sm:py-8">
      <section className="w-full max-w-[500px] rounded-[20px] border border-[#e1e0e6] bg-white px-5 py-8 sm:rounded-[24px] sm:px-10 sm:py-11 lg:px-12">
        {/* eslint-disable-next-line @next/next/no-img-element -- static brand mark */}
        <span className="mx-auto mb-9 flex w-fit items-center justify-center"><img src="/brand/kanvise-symbol-indigo.svg" alt="" className="h-11 w-auto object-contain" /></span>
        {children}
      </section>
    </main>
  )
}

function Invitation({ state }: { state: string }) {
  if (state === 'sa-01-welcome') return <Card><StudentWelcome firstName="Casey" tutor="Michael" onContinue={noop} /></Card>
  if (state === 'sa-01-expired') {
    return <Card><div className="py-5 text-center"><h1 className="text-[1.75rem] font-medium tracking-[-.03em] text-[#211969]">Invitation unavailable</h1><p className="mx-auto mt-3 max-w-sm text-sm leading-6 text-[#625e6e]">{studentExpiredMessage('Michael')}</p><Link href="/auth/login" className={`${authPrimaryButtonClass} mt-7`}>Back to sign in</Link></div></Card>
  }
  if (state === 'sa-01-password' || state === 'sa-01-password-error') {
    return (
      <Card>
        <StudentSetPassword
          email="casey.davis@example.com"
          fullName="Casey Davis"
          onFullName={noop}
          password={state === 'sa-01-password-error' ? 'Secret123' : ''}
          onPassword={noop}
          error={state === 'sa-01-password-error' ? "We couldn't finish accepting this invitation right now. Try again." : undefined}
          saving={false}
          valid={state === 'sa-01-password-error'}
          onSubmit={(event) => event.preventDefault()}
        />
      </Card>
    )
  }
  return (
    <Card>
      <div className="mx-auto max-w-[430px]">
        <div className="text-center [&_p]:mx-auto"><AuthHeading title={studentInvitationTitle('Michael')} description={<>{studentInvitationLine('Michael')} Continue with <span className="font-medium text-[#302c39]">casey.davis@example.com</span>.</>} /></div>
        <span className="flex min-h-12 w-full items-center justify-center rounded-xl border border-[#d7d5df] text-sm font-medium">Continue with Google</span>
        <AuthMethodDivider />
        <span className={authPrimaryButtonClass}>Continue with email</span>
      </div>
    </Card>
  )
}

function CoursesPreview({ state }: { state: string }) {
  const ready = (courses: typeof STUDENT_COURSES): StudentCoursesState => ({ kind: 'ready', courses })
  const list: StudentCoursesState = state === 'sa-07-loading' ? { kind: 'loading' }
    : state === 'sa-07-error' || state === 'sa-07-offline-error' ? { kind: 'error' }
      : state === 'sa-07-empty' ? ready([])
        : state === 'sa-07-one-tutor' ? ready(STUDENT_COURSES_ONE_TUTOR)
          : state === 'sa-07-refresh-failed' ? { kind: 'ready', courses: STUDENT_COURSES, refreshFailed: true }
            : ready(STUDENT_COURSES)
  return <StudentCoursesView state={list} selectedTutor={state === 'sa-07-filtered' ? 's2' : null} onSelectTutor={noop} onRetry={noop} online={!state.startsWith('sa-07-offline')} />
}

function CoursePreview({ state }: { state: string }) {
  const page: StudentCourseState = state === 'sa-08-loading' ? { kind: 'loading' }
    : state === 'sa-08-error' || state === 'sa-08-offline-error' ? { kind: 'error' }
      : state === 'sa-08-not-found' ? { kind: 'notFound' }
        : { kind: 'ready', data: state.startsWith('sa-08-plan-empty') ? STUDENT_COURSE_NO_PLAN : state === 'sa-08-resources-empty' ? STUDENT_COURSE_NO_FILES : STUDENT_COURSE_PAGE }
  const tab = state.startsWith('sa-08-resources') ? 'resources' : 'plan'
  return <StudentCourseView state={page} tab={tab} onOpenFile={noop} onRetry={noop} online={!state.includes('offline')} />
}

const ZONE = 'Africa/Lagos'
/** A zone saved in Me (I23). The lesson times follow it, not the device. */
const SAVED_ZONE = 'America/New_York'

function LessonsPreview({ state }: { state: string }) {
  const past = state.startsWith('sa-04-past')
  const list: StudentLessonsState = state === 'sa-04-loading' ? { kind: 'loading' }
    : state === 'sa-04-error' || state === 'sa-04-offline-error' ? { kind: 'error' }
      : state === 'sa-04-empty' ? { kind: 'ready', list: listOf([], { upcoming: 0, past: 0 }) }
        : state === 'sa-04-upcoming-empty' ? { kind: 'ready', list: listOf([], { upcoming: 0, past: PAST.length }) }
          : state === 'sa-04-past-empty' ? { kind: 'ready', list: listOf([], { upcoming: UPCOMING.length, past: 0 }) }
            : { kind: 'ready', list: listOf(past ? PAST : UPCOMING), refreshFailed: state === 'sa-04-refresh-failed' }
  return <StudentLessonsView state={list} tab={past ? 'past' : 'upcoming'} onTab={noop} onRetry={noop} online={!state.startsWith('sa-04-offline')} now={STUDENT_LESSONS_NOW} zone={state === 'sa-04-saved-zone' ? SAVED_ZONE : ZONE} tutor="Michael" />
}

function LessonPreview({ state }: { state: string }) {
  const by = (index: number, extra = {}) => ({ kind: 'ready', lesson: detailOf(index < 3 ? UPCOMING[index] : PAST[index - 3], extra) }) as StudentLessonState
  const lesson: StudentLessonState = state === 'sa-05-loading' ? { kind: 'loading' }
    : state === 'sa-05-error' || state === 'sa-05-offline-error' ? { kind: 'error' }
      : state === 'sa-05-not-found' ? { kind: 'notFound' }
        : state === 'sa-05-done' || state.startsWith('sa-05-rec') ? by(3)
          : state === 'sa-05-not-held' ? by(5)
            : state === 'sa-05-cancelled' ? by(6, { cancelled_at: '2026-11-22T10:00:00Z', cancel_reason: 'Michael is unwell. He will send a new time.' })
              : state === 'sa-05-missed' ? by(7)
                : state === 'sa-05-other-zone' ? { kind: 'ready', lesson: detailOf(UPCOMING[0], { timezone: 'America/New_York' }) }
                  : by(0)
  return <StudentLessonView state={lesson} onRetry={noop} online={!state.startsWith('sa-05-offline')} zone={ZONE} recording={recordingCard(state)} />
}

/** The Recording card on a past lesson (17 REC-08): only the student's own attendance, and the recording if they may watch it. */
function recordingCard(state: string) {
  if (!state.startsWith('sa-05-rec')) return undefined
  const joined = { joined: true, joined_at: '2026-11-20T15:02:00Z', seconds: 3360 }
  const card: StudentRecordingState = state === 'sa-05-rec-loading' ? { kind: 'loading' }
    : state === 'sa-05-rec-error' || state === 'sa-05-rec-offline' ? { kind: 'error' }
      : state === 'sa-05-rec-none' ? { kind: 'ready', data: { recording: null, processing: false, attendance: joined, timezone: ZONE } }
        : state === 'sa-05-rec-processing' ? { kind: 'ready', data: { recording: null, processing: true, attendance: joined, timezone: ZONE } }
          : state === 'sa-05-rec-missed' ? { kind: 'ready', data: { recording: { id: 'r-1', duration_seconds: 3480 }, processing: false, attendance: { joined: false, joined_at: null, seconds: 0 }, timezone: ZONE } }
            : { kind: 'ready', data: { recording: { id: 'r-1', duration_seconds: 3480 }, processing: false, attendance: joined, timezone: ZONE } }
  return <StudentRecordingCardView state={card} zone={ZONE} online={state !== 'sa-05-rec-offline'} onRetry={noop} onWatch={noop} />
}

function meProps(state: string): StudentMeViewProps {
  const base: StudentMeViewProps = {
    profile: PROFILE,
    email: PROFILE.email,
    onSaveProfile: resolved,
    onPhoto: resolved,
    onChangeEmail: resolved,
    onChangePassword: resolved,
    switches: { push: true, email_reminders: true },
    onSwitch: resolved,
    device: { state: 'disabled', working: false, onToggle: noop },
    tutors: [{ id: 'm1', school_id: 's1', name: 'Chen Maths' }],
    selectedTutor: null,
    onSelectTutor: noop,
    install: null,
    onSignOut: noop,
  }
  if (state === 'sa-10-me-phone') return { ...base, profile: { ...PROFILE, phone: null } }
  if (state === 'sa-10-me-tutors') return { ...base, tutors: [...base.tutors, { id: 'm2', school_id: 's2', name: 'Bright Minds Academy' }], selectedTutor: 's1' }
  if (state === 'sa-10-me-install') return { ...base, install: { ios: false, onInstall: noop } }
  if (state === 'sa-10-me-iphone') return { ...base, install: { ios: true, onInstall: noop } }
  if (state === 'sa-10-me-device-on') return { ...base, device: { state: 'enabled', working: false, onToggle: noop } }
  if (state === 'sa-10-me-device-blocked') return { ...base, device: { state: 'blocked', working: false, onToggle: noop } }
  return base
}

const DEMO_HOMEWORK: StudentHomeworkDetail = {
  id: 'hw-demo',
  course_id: 'c-1',
  title: 'Simultaneous equations worksheet',
  description: 'Complete questions 1 to 6 in your notebook. Show every step clearly and upload clear photos of your working.',
  deadline_at: new Date(Date.now() + 3 * 86_400_000).toISOString(),
  status: 'open',
  hand_in_mode: 'both',
  marking_mode: 'mark',
  max_mark: 10,
  attachment_file_key: null,
  attachment_file_name: null,
  files: [],
  submission_status: 'not_handed_in',
  submission: null,
}

function StudentHomeworkPreview() {
  const [client] = useState(() => {
    const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false, staleTime: Infinity, refetchOnMount: false, refetchOnWindowFocus: false } } })
    queryClient.setQueryData(studentHomeworkKeys.detail(null, 'hw-demo'), DEMO_HOMEWORK)
    return queryClient
  })
  return (
    <QueryClientProvider client={client}>
      <StudentHomeworkDetailClient homeworkId="hw-demo" />
    </QueryClientProvider>
  )
}

/** Student app states (09), one URL per state ID, for screenshots and tests. */
export function StudentPreview({ state }: { state: string }) {
  if (state.startsWith('sa-01')) return <Invitation state={state} />

  let pathname = '/dashboard/student'
  let content: ReactNode
  let unread = 2
  if (state === 'sa-06-homework') {
    pathname = '/dashboard/student/homework/hw-demo'
    content = <StudentHomeworkPreview />
    unread = 0
  } else if (state.startsWith('sa-09')) {
    pathname = '/dashboard/student/notifications'
    content = state === 'sa-09-empty' ? <StudentNotificationsView items={[]} />
      : state === 'sa-09-loading' ? <StudentNotificationsView items={[]} loading />
        : state === 'sa-09-error' ? <StudentNotificationsView items={[]} error onRetry={noop} />
          : <StudentNotificationsView items={NOTIFICATIONS} now={NOW} />
    if (state !== 'sa-09-list') unread = 0
  } else if (state.startsWith('sa-04')) {
    pathname = '/dashboard/student/lessons'
    content = <LessonsPreview state={state} />
    unread = 0
  } else if (state.startsWith('sa-05')) {
    pathname = '/dashboard/student/lessons/l1'
    content = <LessonPreview state={state} />
    unread = 0
  } else if (state.startsWith('sa-07')) {
    pathname = '/dashboard/student/courses'
    content = <CoursesPreview state={state} />
    unread = 0
  } else if (state.startsWith('sa-08')) {
    pathname = '/dashboard/student/courses/c1'
    content = <CoursePreview state={state} />
    unread = 0
  } else if (state.startsWith('sa-10')) {
    pathname = '/dashboard/student/me'
    content = <StudentMeView {...meProps(state)} />
    unread = 0
  } else if (state === 'sa-03-home-loading') {
    content = <div className="mx-auto max-w-3xl px-dashboard-gutter py-6"><PageLoadingState label="Loading Home" /></div>
  } else if (state === 'sa-03-home-error') {
    content = <div className="mx-auto max-w-3xl px-dashboard-gutter py-8"><ErrorState message="We couldn't load Home." onRetry={noop} /></div>
  } else {
    const reminder = state === 'sa-03-home-answered' ? null : { onTurnOn: noop, onNotNow: noop }
    const lessons: StudentHomeLessons = state === 'sa-03-home-live' ? { kind: 'ready', next: { ...UPCOMING[0], status: 'live' }, more: UPCOMING.slice(1, 3) }
      : state === 'sa-03-home-lessons' ? { kind: 'ready', next: UPCOMING[0], more: UPCOMING.slice(1, 3) }
      : state === 'sa-03-home-lessons-loading' ? { kind: 'loading' }
        : state === 'sa-03-home-lessons-error' ? { kind: 'error', onRetry: noop }
          : { kind: 'ready', next: null, more: [] }
    content = <StudentHomeView firstName="Casey" tutor={state === 'sa-03-home-second-account' ? 'Ada' : 'Michael'} today={STUDENT_LESSONS_NOW} timeZone="Africa/Lagos" reminder={state === 'sa-03-home-lessons' || state === 'sa-03-home-live' ? null : reminder} lessons={lessons} />
    if (state === 'sa-03-home-answered') unread = 0
  }
  return <StudentShellFrame accountName="Chen Maths" personName="Casey Davis" unread={unread} pathname={pathname}>{content}</StudentShellFrame>
}
