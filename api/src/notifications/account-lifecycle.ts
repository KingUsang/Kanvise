import { supabase } from '../lib/supabase'
import { listCourseLearnerIds } from '../lib/student-course-access'
import { createInvitationToken, invitationTokenHash, INVITATION_TTL_MS } from '../lib/account-invitations'
import { notificationPath } from './routes'
import { deliverNotification } from './service'
import type { NotificationRecipient, NotificationRequest, NotificationResult } from './types'

/** Account and roster notifications covered by redesign/18 (NTF-101..111). */
export type AccountLifecycleJob = {
  kind: 'student_invitation_reminder' | 'student_invitation_accepted' | 'staff_invitation_accepted'
    | 'account_access_removed' | 'course_assigned' | 'course_tutor_changed'
  schoolId: string
  invitationId?: string
  personId?: string
  authUserId?: string
  courseId?: string
  tutorId?: string
  assignmentIds?: string[]
  role?: 'student' | 'tutor' | 'admin'
}

const db = supabase as any

function frontendUrl() {
  const value = process.env.FRONTEND_URL?.replace(/\/$/, '')
  if (!value) throw new Error('FRONTEND_URL is required for account notification links')
  return value
}

function name(row: { first_name?: string | null; last_name?: string | null } | null | undefined, fallback: string) {
  return [row?.first_name, row?.last_name].filter(Boolean).join(' ').trim() || fallback
}

export function notifyStudentInvitationAccepted(input: {
  schoolId: string; invitationId: string; recipientIds: string[]; studentName: string
}, deliver = deliverNotification): Promise<NotificationResult> {
  const body = `${input.studentName} accepted their invitation.`
  return deliver({
    schoolId: input.schoolId, event: 'student_invitation_accepted', recipients: { staffIds: input.recipientIds },
    title: 'Student joined', body, relatedEntityType: 'account_invitation', relatedEntityId: input.invitationId,
    channels: { push: false, email: false }, push: { body, url: '/dashboard/students' },
  })
}

export function notifyStaffInvitationAccepted(input: {
  schoolId: string; invitationId: string; inviterId: string; personName: string
}, deliver = deliverNotification): Promise<NotificationResult> {
  const body = `${input.personName} accepted your invitation.`
  return deliver({
    schoolId: input.schoolId, event: 'staff_invitation_accepted', recipients: { staffIds: [input.inviterId] },
    title: 'Invitation accepted', body, relatedEntityType: 'account_invitation', relatedEntityId: input.invitationId,
    channels: { push: false, email: false }, push: { body, url: '/dashboard/team' },
  })
}

export function notifyAccountAccessRemoved(input: {
  schoolId: string; personId: string; schoolName: string; firstName: string
}, deliver = deliverNotification): Promise<NotificationResult> {
  const body = `You no longer have access to ${input.schoolName} on Kanvise.`
  return deliver({
    schoolId: input.schoolId, event: 'account_access_removed', recipients: { formerStaffIds: [input.personId] },
    title: 'Account access changed', body, relatedEntityType: 'account_membership', relatedEntityId: input.personId,
    emailInput: (recipient: NotificationRecipient) => ({ firstName: recipient.firstName || input.firstName, schoolName: input.schoolName }),
    channels: { inApp: false, push: false }, push: { body, url: '/auth/login' },
  })
}

export function notifyStudentInvitationReminder(input: {
  schoolId: string; invitationId: string; studentId: string; invitedByName: string; schoolName: string
  programmeName: string; inviteUrl: string; expiresAt: string
}, deliver = deliverNotification): Promise<NotificationResult> {
  const body = `${input.invitedByName} is still waiting for you to join ${input.schoolName} on Kanvise.`
  return deliver({
    schoolId: input.schoolId, event: 'student_invitation_reminder',
    recipients: { pendingStudentInvitation: { invitationId: input.invitationId, studentId: input.studentId } },
    title: 'Your Kanvise invitation is still waiting', body,
    relatedEntityType: 'account_invitation', relatedEntityId: input.invitationId,
    emailInput: (recipient: NotificationRecipient) => ({
      firstName: recipient.firstName, invitedByName: input.invitedByName, schoolName: input.schoolName,
      programmeName: input.programmeName, inviteUrl: input.inviteUrl, expiresAt: input.expiresAt,
    }),
    channels: { inApp: false, push: false, email: true },
    push: { body, url: '/auth/login' },
  })
}

export function notifyCourseAssigned(input: {
  schoolId: string; tutorIds: string[]; courses: Array<{ courseId: string; courseName: string; lessonCount: number }>; schoolName: string
}, deliver = deliverNotification): Promise<NotificationResult> {
  const courses = input.courses
  if (!courses.length) return Promise.resolve({
    event: 'course_assigned', recipients: 0, inAppCreated: 0, emailsSent: 0, emailsAlreadySent: 0,
    skippedNoEmail: 0, pushSent: 0, pushAlreadySent: 0, pushSkipped: 0, switchedOff: 0, failures: [],
  })
  const names = courses.map((course) => course.courseName)
  const courseName = names.length > 1 ? names.join(' and ') : names[0]
  const lessonCount = courses.reduce((total, course) => total + course.lessonCount, 0)
  const multi = courses.length > 1
  const body = multi
    ? `${input.schoolName} gave you ${courses.length} courses: ${courseName}.`
    : lessonCount > 0
      ? `${input.schoolName} gave you ${courseName}, with ${lessonCount} upcoming lessons.`
      : `${input.schoolName} gave you ${courseName}.`
  const courseId = courses.length === 1 ? courses[0].courseId : undefined
  const destination = courseId ? notificationPath('course', courseId) : '/dashboard/courses'
  const title = multi ? 'New courses assigned' : `New course: ${courseName}`
  return deliver({
    schoolId: input.schoolId, event: 'course_assigned', recipients: { staffIds: input.tutorIds },
    title, body, relatedEntityType: multi ? 'course_assignment_action' : 'course', relatedEntityId: courseId || courses.map((course) => course.courseId).join(','),
    emailInput: (recipient: NotificationRecipient) => ({
      firstName: recipient.firstName, courseName, courseCount: courses.length,
      courseUrl: `${frontendUrl()}${destination}`, lessonCount,
    }),
    push: { title, body, url: destination },
  })
}

export function notifyCourseTutorChanged(input: {
  schoolId: string; courseId: string; studentIds: string[]; tutorName: string; courseName: string
}, deliver = deliverNotification): Promise<NotificationResult> {
  const body = `${input.tutorName} is now your tutor for ${input.courseName}.`
  return deliver({
    schoolId: input.schoolId, event: 'course_tutor_changed', recipients: { recipientIds: input.studentIds },
    title: `New tutor for ${input.courseName}`, body, relatedEntityType: 'course', relatedEntityId: input.courseId,
    emailInput: (recipient: NotificationRecipient) => ({
      firstName: recipient.firstName, tutorName: input.tutorName, courseName: input.courseName,
      courseUrl: `${frontendUrl()}${notificationPath('course', input.courseId)}`,
    }),
    push: { title: `New tutor for ${input.courseName}`, body, url: notificationPath('course', input.courseId) },
  })
}

async function readInvitation(payload: AccountLifecycleJob) {
  if (!payload.invitationId) return null
  const { data, error } = await db.from('account_invitations')
    .select('id, school_id, invited_by, role, status, expires_at, created_at, reminder_sent_at, student_profile_id, email, metadata')
    .eq('id', payload.invitationId).eq('school_id', payload.schoolId).maybeSingle()
  if (error) throw error
  return data as any
}

async function prepareStudentInvitationReminder(invitationId: string) {
  const token = createInvitationToken()
  const expiresAt = new Date(Date.now() + INVITATION_TTL_MS).toISOString()
  const { data, error } = await db.rpc('prepare_student_invitation_reminder', {
    p_invitation_id: invitationId,
    p_token_hash: invitationTokenHash(token),
    p_expires_at: expiresAt,
  })
  if (error) throw error
  if (!data || data.already_sent) return null
  return { token, expiresAt }
}

async function activeStaff(schoolId: string, ids: string[]): Promise<string[]> {
  if (!ids.length) return []
  const { data, error } = await db.from('account_memberships').select('person_id')
    .eq('school_id', schoolId).eq('status', 'active').in('role', ['admin', 'tutor']).in('person_id', ids)
  if (error) throw error
  return [...new Set<string>((data || [])
    .map((row: any) => row.person_id)
    .filter((id: unknown): id is string => typeof id === 'string'))]
}

async function hasActiveLearnerMembership(schoolId: string, personId: string) {
  const { data, error } = await db.from('account_memberships').select('person_id')
    .eq('school_id', schoolId).eq('person_id', personId).eq('role', 'learner').eq('status', 'active').maybeSingle()
  if (error) throw error
  return Boolean(data)
}

async function hasAcceptedStaffInvitation(schoolId: string, profile: any) {
  if (!profile?.supabase_auth_id) return false
  const { data, error } = await db.from('account_invitations').select('id')
    .eq('school_id', schoolId).eq('supabase_auth_id', profile.supabase_auth_id)
    .eq('status', 'accepted').in('role', ['admin', 'tutor']).limit(1)
  if (error) throw error
  return Boolean(data?.length)
}

async function loadAcceptedStudent(payload: AccountLifecycleJob, invitation: any) {
  if (!invitation || invitation.role !== 'student' || invitation.status !== 'accepted' || !invitation.student_profile_id) return null
  if (!await hasActiveLearnerMembership(payload.schoolId, invitation.student_profile_id)) return null
  const [{ data: profile, error: profileError }, { data: enrolments, error: enrolmentError }] = await Promise.all([
    db.from('user_profiles').select('first_name, last_name').eq('id', invitation.student_profile_id).maybeSingle(),
    db.from('enrolments').select('course_id').eq('school_id', payload.schoolId).eq('student_id', invitation.student_profile_id),
  ])
  if (profileError) throw profileError
  if (enrolmentError) throw enrolmentError
  const courseIds = [...new Set((enrolments || [])
    .map((row: any) => row.course_id)
    .filter((id: unknown): id is string => typeof id === 'string'))]
  const tutorIds = new Set<string>()
  for (const courseId of courseIds) {
    const { data, error } = await db.from('tutor_course_assignments').select('tutor_id')
      .eq('school_id', payload.schoolId).eq('course_id', courseId)
    if (error) throw error
    for (const row of data || []) if (typeof row.tutor_id === 'string') tutorIds.add(row.tutor_id)
  }
  const staffIds = [invitation.invited_by, ...tutorIds]
    .filter((id: unknown): id is string => typeof id === 'string')
  const recipients = await activeStaff(payload.schoolId, staffIds)
  return { invitationId: invitation.id, recipientIds: recipients, studentName: name(profile, 'A student') }
}

type CourseAssignmentInput = {
  courses: Array<{ courseId: string; courseName: string; lessonCount: number }>
  tutorIds: string[]
  schoolName: string
}

async function readAssignments(payload: AccountLifecycleJob): Promise<Array<{ id: string; tutor_id: string; course_id: string; assigned_by: string }>> {
  const assignmentIds = Array.isArray(payload.assignmentIds) ? payload.assignmentIds.filter((id): id is string => typeof id === 'string') : []
  if (!assignmentIds.length && (!payload.courseId || !payload.tutorId)) return []
  const query = db.from('tutor_course_assignments').select('id, tutor_id, course_id, assigned_by').eq('school_id', payload.schoolId)
  const { data, error } = await (assignmentIds.length ? query.in('id', assignmentIds) : query.eq('course_id', payload.courseId).eq('tutor_id', payload.tutorId))
  if (error) throw error
  return data || []
}

/** A student who booked this themselves: the booking has already emailed the tutor. */
async function wasBooked(lessonId: string) {
  const found = await Promise.all([
    db.from('lesson_bookings').select('lesson_id').eq('lesson_id', lessonId).limit(1),
    db.from('payment_orders').select('lesson_id').eq('lesson_id', lessonId).eq('status', 'successful').limit(1),
    db.from('calendly_blocks').select('lesson_id').eq('lesson_id', lessonId).eq('source', 'calendly').limit(1),
  ])
  for (const result of found) if (result.error) throw result.error
  return found.some((result) => result.data?.length)
}

/**
 * A one-off lesson sits on a hidden course with no page of its own. A tutor someone
 * else gave it to is told about the lesson instead of a "new course".
 */
async function notifyOneOffLessons(payload: AccountLifecycleJob, deliver = deliverNotification) {
  const given = (await readAssignments(payload)).filter((assignment) => assignment.tutor_id !== assignment.assigned_by)
  let sent: NotificationResult | null = null
  for (const assignment of given) {
    const course = await db.from('courses').select('kind').eq('school_id', payload.schoolId).eq('id', assignment.course_id).maybeSingle()
    if (course.error) throw course.error
    if (course.data?.kind !== 'lesson_only') continue
    const found = await db.from('live_classes').select('id, title, scheduled_at, timezone').eq('school_id', payload.schoolId)
      .eq('course_id', assignment.course_id).eq('status', 'scheduled').gte('scheduled_at', new Date().toISOString()).order('scheduled_at').limit(1)
    if (found.error) throw found.error
    const lesson = found.data?.[0]
    if (!lesson || await wasBooked(lesson.id)) continue
    const tutorIds = await activeStaff(payload.schoolId, [assignment.tutor_id])
    if (!tutorIds.length) continue
    const zone = lesson.timezone || 'Africa/Lagos'
    const when = new Intl.DateTimeFormat('en-GB', { weekday: 'long', day: 'numeric', month: 'long', hour: 'numeric', minute: '2-digit', hour12: true, timeZone: zone }).format(new Date(lesson.scheduled_at))
    const path = notificationPath('lesson', lesson.id)
    const title = `New lesson: ${lesson.title}`
    const body = `${lesson.title} on ${when}.`
    sent = await deliver({
      schoolId: payload.schoolId, event: 'course_assigned', recipients: { staffIds: tutorIds },
      title, body, relatedEntityType: 'lesson', relatedEntityId: lesson.id,
      emailInput: (recipient: NotificationRecipient) => ({ firstName: recipient.firstName, courseName: lesson.title, courseUrl: `${frontendUrl()}${path}`, lessonCount: 1, lessonWhen: when }),
      push: { title, body, url: path },
    })
  }
  return sent
}

async function loadCourseAssignments(payload: AccountLifecycleJob): Promise<CourseAssignmentInput | null> {
  const assignmentIds = Array.isArray((payload as any).assignmentIds)
    ? (payload as any).assignmentIds.filter((id: unknown): id is string => typeof id === 'string')
    : []
  if (!assignmentIds.length && (!payload.courseId || !payload.tutorId)) return null
  let assignmentQuery = db.from('tutor_course_assignments')
    .select('id, tutor_id, course_id, assigned_by').eq('school_id', payload.schoolId)
  assignmentQuery = assignmentIds.length
    ? assignmentQuery.in('id', assignmentIds)
    : assignmentQuery.eq('course_id', payload.courseId).eq('tutor_id', payload.tutorId)
  const { data: assignments, error: assignmentError } = await assignmentQuery
  if (assignmentError) throw assignmentError
  const eligibleAssignments = (assignments || []).filter((assignment: any) => assignment.tutor_id !== assignment.assigned_by)
  if (!eligibleAssignments.length) return null
  const tutorIds = [...new Set<string>(eligibleAssignments
    .map((assignment: any) => assignment.tutor_id)
    .filter((id: unknown): id is string => typeof id === 'string'))]
  const activeTutorIds = await activeStaff(payload.schoolId, tutorIds)
  if (!activeTutorIds.length) return null
  const courseIds = [...new Set(eligibleAssignments
    .map((assignment: any) => assignment.course_id)
    .filter((id: unknown): id is string => typeof id === 'string'))]
  const { data: courses, error: courseError } = await db.from('courses').select('id, name, kind, status, is_sample')
    .eq('school_id', payload.schoolId).in('id', courseIds)
  if (courseError) throw courseError
  // Hidden one-off courses are handled by notifyOneOffLessons.
  const availableCourses = (courses || []).filter((course: any): course is { id: string; name: string; status?: string; is_sample?: boolean } =>
    typeof course.id === 'string' && typeof course.name === 'string' && course.status !== 'archived' && !course.is_sample && (course as any).kind !== 'lesson_only')
  if (!availableCourses.length) return null
  const courseInputs = await Promise.all(availableCourses.map(async (course: any) => {
    const { count, error } = await db.from('live_classes').select('id', { count: 'exact', head: true })
      .eq('school_id', payload.schoolId).eq('course_id', course.id).eq('status', 'scheduled').gte('scheduled_at', new Date().toISOString())
    if (error) throw error
    return { courseId: course.id, courseName: course.name, lessonCount: count || 0 }
  }))
  const { data: school, error: schoolError } = await db.from('schools').select('name').eq('id', payload.schoolId).maybeSingle()
  if (schoolError) throw schoolError
  return { courses: courseInputs, tutorIds: activeTutorIds, schoolName: school?.name || 'Your agency' }
}

export async function deliverAccountLifecycleJob(payload: AccountLifecycleJob) {
  if (payload.kind === 'student_invitation_reminder') {
    const invitation = await readInvitation(payload)
    if (!invitation || invitation.role !== 'student' || invitation.status !== 'pending' || invitation.reminder_sent_at
      || new Date(invitation.expires_at).getTime() <= Date.now() || !invitation.student_profile_id) return null
    const prepared = await prepareStudentInvitationReminder(invitation.id)
    if (!prepared) return null
    const inviteUrl = `${frontendUrl()}/invite?token=${encodeURIComponent(prepared.token)}`
    const [{ data: inviter, error: inviterError }, { data: school, error: schoolError }] = await Promise.all([
      db.from('user_profiles').select('first_name, last_name').eq('id', invitation.invited_by).maybeSingle(),
      db.from('schools').select('name').eq('id', payload.schoolId).maybeSingle(),
    ])
    if (inviterError) throw inviterError
    if (schoolError) throw schoolError
    const recipientIds = invitation.student_profile_id ? [invitation.student_profile_id] : []
    if (!recipientIds.length) return null
    const delivery = await notifyStudentInvitationReminder({
      schoolId: payload.schoolId,
      invitationId: invitation.id,
      studentId: recipientIds[0],
      invitedByName: name(inviter, 'Your Tutor'),
      schoolName: school?.name || 'your tutoring agency',
      programmeName: typeof invitation.metadata?.programme_name === 'string' ? invitation.metadata.programme_name : 'your class',
      inviteUrl,
      expiresAt: prepared.expiresAt,
    })
    if (!delivery.failures.length) {
      const { error } = await db.from('account_invitations').update({ reminder_sent_at: new Date().toISOString() })
        .eq('id', invitation.id).eq('status', 'pending').is('reminder_sent_at', null)
      if (error) throw error
    }
    return delivery
  }
  if (payload.kind === 'student_invitation_accepted') {
    const invitation = await readInvitation(payload)
    const input = await loadAcceptedStudent(payload, invitation)
    return input ? notifyStudentInvitationAccepted({ schoolId: payload.schoolId, ...input }) : null
  }
  if (payload.kind === 'staff_invitation_accepted') {
    const invitation = await readInvitation(payload)
    if (!invitation || invitation.status !== 'accepted' || !['admin', 'tutor'].includes(invitation.role)) return null
    const recipients = await activeStaff(payload.schoolId, [invitation.invited_by])
    if (!recipients.length) return null
    let profile: any = null
    let error: any = null
    if (payload.personId) {
      const result = await db.from('user_profiles').select('id, first_name, last_name, supabase_auth_id').eq('id', payload.personId).maybeSingle()
      profile = result.data
      error = result.error
    }
    if (!profile && payload.authUserId) {
      const result = await db.from('user_profiles').select('id, first_name, last_name, supabase_auth_id').eq('supabase_auth_id', payload.authUserId).maybeSingle()
      profile = result.data
      error = result.error
    }
    if (!profile && invitation.email) {
      const result = await db.from('user_profiles').select('id, first_name, last_name, supabase_auth_id').eq('email', invitation.email).maybeSingle()
      profile = result.data
      error = result.error
    }
    if (error) throw error
    if (!profile || !await hasAcceptedStaffInvitation(payload.schoolId, profile)) return null
    if (!(await activeStaff(payload.schoolId, [profile.id])).length) return null
    const [inviterId] = recipients
    if (!inviterId) return null
    return notifyStaffInvitationAccepted({ schoolId: payload.schoolId, invitationId: invitation.id, inviterId, personName: name(profile, 'A team member') })
  }
  if (payload.kind === 'course_assigned') {
    const oneOff = await notifyOneOffLessons(payload)
    if (oneOff) return oneOff
    const input = await loadCourseAssignments(payload)
    return input ? notifyCourseAssigned({ schoolId: payload.schoolId, ...input }) : null
  }
  if (payload.kind === 'course_tutor_changed') {
    if (!payload.courseId || !payload.tutorId) return null
    const input = await loadCourseAssignments(payload)
    if (!input) return null
    const studentIds = await listCourseLearnerIds(payload.schoolId, payload.courseId)
    if (!studentIds.length) return null
    const { data: tutor, error: tutorError } = await db.from('user_profiles').select('first_name, last_name').eq('id', payload.tutorId).maybeSingle()
    if (tutorError) throw tutorError
    return notifyCourseTutorChanged({ schoolId: payload.schoolId, courseId: payload.courseId, studentIds, tutorName: name(tutor, 'Your tutor'), courseName: input.courses[0]?.courseName || 'your course' })
  }
  if (payload.kind === 'account_access_removed') {
    if (!payload.personId) return null
    const { data: school, error: schoolError } = await db.from('schools').select('name').eq('id', payload.schoolId).maybeSingle()
    if (schoolError) throw schoolError
    const { data: profile, error: profileError } = await db.from('user_profiles').select('first_name, supabase_auth_id').eq('id', payload.personId).maybeSingle()
    if (profileError) throw profileError
    if (!await hasAcceptedStaffInvitation(payload.schoolId, profile)) return null
    return notifyAccountAccessRemoved({ schoolId: payload.schoolId, personId: payload.personId, schoolName: school?.name || 'your agency', firstName: profile?.first_name || 'there' })
  }
  // NTF-102 is intentionally kept as a durable marker until the invitation's
  // one-time token can be reissued atomically. Never send a reminder with a
  // guessed or reusable URL; the worker records the source state instead.
  return null
}

export type { NotificationRequest }
