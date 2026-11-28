'use client'

import { useState, useSyncExternalStore } from 'react'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { AccountSwitcher, type AccountMembership } from '@/components/account/account-switcher'
import { SignInInvitation, type SignInInvitationData, type InvitationViewer } from '@/components/auth/sign-in-invitation'
import { InviteFrame, Recovery, acceptFailureMessage, invitationStatusMessage } from '@/components/auth/invite-frame'
import { StudentHomeView } from '@/components/student/student-home-view'
import { StudentShellFrame } from '@/components/student/student-shell-frame'
import { StudentsListView } from '@/components/dashboard/students/students-list-view'
import { setActiveAccountId } from '@/lib/account-preference'
import type { StudentFilters, StudentList, StudentListRow } from '@/lib/students-api'
import { PeoplePreview } from '../people/people-preview'
import { ShellPreview } from '../shell/shell-preview'

const noop = () => undefined
const NOW = new Date('2026-12-02T13:00:00Z')
const DAY = 86_400_000
const ago = (days: number) => new Date(Date.now() - days * DAY).toISOString()
const noSubscribe = () => () => undefined

const AGENCY = 'Science Students Academy'

/** The invitation each role sees, as /invite/preview would return it when the person must sign in to answer. */
const INVITATIONS: Record<'tutor' | 'admin' | 'student', SignInInvitationData & { status: string }> = {
  tutor: { role: 'tutor', email: 'michael.chen@example.com', school_name: AGENCY, status: 'pending' },
  admin: { role: 'admin', email: 'chidi.okafor@example.com', school_name: AGENCY, status: 'pending' },
  student: { role: 'student', email: 'casey.davis@example.com', school_name: 'Chen Maths', status: 'pending', metadata: { first_name: 'Casey', last_name: 'Davis', invited_by_name: 'Michael Chen' } },
}

const MATCH: InvitationViewer = { kind: 'match' }
const SIGNED_OUT: InvitationViewer = { kind: 'signed-out' }

function inviteRole(role: string, state: string): 'tutor' | 'admin' | 'student' {
  if (state === 'au-07-signed-in-team') return 'admin'
  if (state === 'au-07-signed-in-student' || state === 'au-07-signed-out-student') return 'student'
  return role === 'admin' ? 'admin' : role === 'student' ? 'student' : 'tutor'
}

/** AU-07 and SA-01 for a person who must sign in to answer. */
function InvitationStates({ role, state }: { role: string; state: string }) {
  const invitation = INVITATIONS[inviteRole(role, state)]
  const href = '/auth/login?redirect=%2Finvite%3Ftoken%3Dpreview'
  const draw = (viewer: InvitationViewer, extra: { accepting?: boolean; error?: string; conflict?: boolean } = {}) => (
    <SignInInvitation invitation={invitation} viewer={viewer} signInHref={href} onAccept={noop} onDecline={noop} onSignOut={noop} {...extra} />
  )
  const problem = (message: string, options: { noAction?: boolean; signedIn?: boolean } = {}) => (
    <InviteFrame invitation={invitation} unavailable><Recovery message={message} {...options} /></InviteFrame>
  )
  if (state === 'au-07-declined') return problem("You've declined this invitation.", { noAction: true })
  if (state === 'au-07-expired') return problem(invitationStatusMessage('expired', invitation))
  if (state === 'au-07-withdrawn') return problem(invitationStatusMessage('revoked', invitation))
  if (state === 'au-07-already-accepted') return problem(invitationStatusMessage('accepted', invitation))
  // Accept answers that trying again cannot change: the same message and screen the page shows for each API code.
  // The person is signed in (they pressed Accept), so there is no Sign in button.
  if (state === 'au-07-suspended') return problem(acceptFailureMessage('MEMBERSHIP_SUSPENDED') as string, { signedIn: true })
  if (state === 'au-07-agency-unavailable') return problem(acceptFailureMessage('ACCOUNT_UNAVAILABLE') as string, { signedIn: true })
  if (state === 'au-07-profile-not-ready') return problem(acceptFailureMessage('PERSON_NOT_FOUND') as string, { signedIn: true })
  if (state === 'au-07-link-gone') return problem(acceptFailureMessage('INVITATION_NOT_PENDING') as string, { signedIn: true })

  let content
  if (state === 'au-07-signed-out-sign-in' || state === 'au-07-signed-out-student') content = draw(SIGNED_OUT)
  else if (state === 'au-07-wrong-account') content = draw({ kind: 'other', email: 'alex.thompson@example.com' })
  else if (state === 'au-07-accepting') content = draw(MATCH, { accepting: true })
  else if (state === 'au-07-accept-error') content = draw(MATCH, { error: 'We could not accept this invitation right now. Try again.' })
  else if (state === 'au-07-conflict') content = draw(MATCH, { conflict: true })
  else content = draw(MATCH)
  return <InviteFrame invitation={invitation}>{content}</InviteFrame>
}

const STUDENT_MEMBERSHIPS: AccountMembership[] = [
    { id: 'm-1', school_id: '33333333-3333-4333-8333-333333333333', role: 'learner', joined_at: '2026-11-01T00:00:00.000Z', school: { id: '33333333-3333-4333-8333-333333333333', name: 'Chen Maths' }, active: true },
    { id: 'm-2', school_id: '11111111-1111-4111-8111-111111111111', role: 'tutor', joined_at: '2026-11-20T00:00:00.000Z', school: { id: '11111111-1111-4111-8111-111111111111', name: AGENCY }, active: false },
]

/** The student top bar with the account switcher, for a person who is a student in one account and a tutor in another (SH-07). */
function StudentTopBar() {
  // The switcher reads the selected account from a cookie, which only the browser has: draw it after mounting.
  const mounted = useSyncExternalStore(noSubscribe, () => true, () => false)
  const [client] = useState(() => {
    const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false, staleTime: Infinity } } })
    queryClient.setQueryData(['account-memberships'], STUDENT_MEMBERSHIPS)
    return queryClient
  })
  const [ready] = useState(() => {
    if (typeof document !== 'undefined') setActiveAccountId(STUDENT_MEMBERSHIPS[0].school_id, 'learner')
    return true
  })
  if (!mounted || !ready) return null
  return (
    <QueryClientProvider client={client}>
      <StudentShellFrame accountName="Chen Maths" personName="Casey Davis" unread={0} pathname="/dashboard/student" accountSwitcher={<AccountSwitcher compact onlyWithSeveral />}>
        <StudentHomeView firstName="Casey" tutor="Michael" today={NOW} timeZone="Africa/Lagos" reminder={null} />
      </StudentShellFrame>
    </QueryClientProvider>
  )
}

/** SH-07 for a person with more than one account. Admin: an agency and a second one as tutor. Tutor and student: a tutor in one account and a student in another. */
function TwoAccounts({ role }: { role: string }) {
  if (role === 'student') return <StudentTopBar />
  return (
    <ShellPreview
      options={{ role: role === 'tutor' ? 'tutor' : 'admin', open: 'switcher', rail: false, long: false, read: true, pending: 0, signedOut: false, badge: '0', studentAccount: role === 'tutor' }}
    />
  )
}

const COURSES = [{ id: 'course-algebra', name: 'Algebra 1 Small Group' }, { id: 'course-bio', name: 'Biology Basics' }]
const studentRow = (over: Partial<StudentListRow>): StudentListRow => ({
  id: 's-1', first_name: 'Casey', last_name: 'Davis', email: 'casey.davis@example.com', status: 'joined', invited_at: null,
  courses: [COURSES[0]], next_lesson_at: '2026-12-03T09:00:00Z', recording_consent: true, ...over,
})
/**
 * A person who has not accepted yet shows as Invited, with the name and email this account typed (never the
 * person's own profile), exactly like every other invited student. Nothing in the row or its dialogs tells
 * the account anything about the person.
 */
const WAITING_ROWS: StudentListRow[] = [
  studentRow({}),
  studentRow({ id: 'w-1', first_name: 'Wendy', last_name: 'Okoro', email: 'wendy.okoro@example.com', status: 'invited', invited_at: ago(1), courses: [COURSES[1]], next_lesson_at: null, recording_consent: false }),
  studentRow({ id: 's-2', first_name: 'Ada', last_name: 'Okonkwo', email: 'ada.okonkwo@example.com', courses: [COURSES[0], COURSES[1]], next_lesson_at: '2026-12-04T10:00:00Z' }),
  studentRow({ id: 's-3', first_name: 'Dana', last_name: 'Lee', email: 'dana.lee@example.com', status: 'invited', invited_at: ago(3), courses: [COURSES[1]], next_lesson_at: null, recording_consent: false }),
]
const waitingList: StudentList = { rows: WAITING_ROWS, total: WAITING_ROWS.length, page: 1, pageCount: 1, hasStudents: true }
const noFilters: StudentFilters = { status: 'all', q: '', course_id: '', tutor_id: '', page: 1 }

function WaitingStudent({ role }: { role: 'admin' | 'independent' }) {
  return (
    <ShellPreview
      options={{ role, rail: false, long: false, read: true, pending: 0, signedOut: false, path: '/dashboard/students', badge: '0' }}
      content={<StudentsListView
        state={{ kind: 'ready', list: waitingList }} filters={noFilters} canManage courses={COURSES}
        tutors={role === 'admin' ? [{ id: 't-1', name: 'Priya Shah' }] : []}
        pathname="/dashboard/students" search="" onFiltersChange={noop} onRetry={noop} onAdd={noop} onImport={noop} onExport={noop}
      />}
    />
  )
}

export function InvitePreview({ role, state }: { role: string; state: string }) {
  if (state.startsWith('au-07-')) return <InvitationStates role={role} state={state} />
  if (state === 'sh-07-two-accounts') return <TwoAccounts role={role} />
  if (state === 'stu-01-waiting') return <WaitingStudent role={role === 'independent' ? 'independent' : 'admin'} />
  if (state === 'stu-04-check-phone') return <PeoplePreview role={role === 'independent' ? 'independent' : 'admin'} state="stu-04-check" />
  return <InvitationStates role={role} state="au-07-signed-in-tutor" />
}
