import { beforeEach, describe, expect, it, vi } from 'vitest'
import { readFileSync } from 'node:fs'

const { from } = vi.hoisted(() => ({ from: vi.fn() }))
vi.mock('../lib/supabase', () => ({ supabase: { from } }))

import {
  notifyAccountAccessRemoved,
  notifyCourseAssigned,
  notifyCourseTutorChanged,
  notifyStaffInvitationAccepted,
  notifyStudentInvitationAccepted,
  notifyStudentInvitationReminder,
} from './account-lifecycle'

const result = {
  event: 'course_assigned' as const,
  recipients: 1,
  inAppCreated: 1,
  emailsSent: 1,
  emailsAlreadySent: 0,
  skippedNoEmail: 0,
  pushSent: 1,
  pushAlreadySent: 0,
  pushSkipped: 0,
  switchedOff: 0,
  failures: [],
}

const migration = readFileSync(new URL('../../../supabase/migrations/20261226090000_step9_account_invitation_assignment_notifications.sql', import.meta.url), 'utf8')

beforeEach(() => {
  process.env.FRONTEND_URL = 'https://kanvise.test'
  from.mockReset()
})
describe('NTF-101–111 account lifecycle contracts', () => {
  it('keeps lifecycle intent in the same transaction as invitation, membership and assignment writes', () => {
    expect(migration).toContain('account_invitation_notification_outbox')
    expect(migration).toContain('account_membership_notification_outbox')
    expect(migration).toContain('profile_detach_membership_notification')
    expect(migration).toContain('course_assignment_notification_outbox')
    expect(migration).toContain("'notify_account_lifecycle'")
    expect(migration).toContain("'student_invitation_accepted'")
    expect(migration).toContain("'course_tutor_changed'")
  })

  it('sends accepted-student alerts to the inviter and current course Tutors only', async () => {
    const deliver = vi.fn(async () => ({ ...result, event: 'student_invitation_accepted' as const }))
    await notifyStudentInvitationAccepted({
      schoolId: 'school-1', invitationId: 'inv-1', recipientIds: ['admin-1', 'tutor-1'], studentName: 'Ada Student',
    }, deliver as any)
    expect(deliver).toHaveBeenCalledWith(expect.objectContaining({
      event: 'student_invitation_accepted',
      recipients: { staffIds: ['admin-1', 'tutor-1'] },
      relatedEntityId: 'inv-1',
      channels: { push: false, email: false },
    }))
  })

  it('keeps staff acceptance and access removal account-scoped', async () => {
    const deliver = vi.fn(async () => ({ ...result, event: 'staff_invitation_accepted' as const }))
    await notifyStaffInvitationAccepted({ schoolId: 'school-1', invitationId: 'inv-2', inviterId: 'admin-1', personName: 'Tunde Tutor' }, deliver as any)
    expect(deliver).toHaveBeenCalledWith(expect.objectContaining({ event: 'staff_invitation_accepted', recipients: { staffIds: ['admin-1'] } }))

    const removalDeliver = vi.fn(async () => ({ ...result, event: 'account_access_removed' as const }))
    await notifyAccountAccessRemoved({ schoolId: 'school-1', personId: 'tutor-1', schoolName: 'K School', firstName: 'Tunde' }, removalDeliver as any)
    expect(removalDeliver).toHaveBeenCalledWith(expect.objectContaining({
      event: 'account_access_removed', recipients: { formerStaffIds: ['tutor-1'] }, channels: { inApp: false, push: false },
    }))
  })

  it('keeps invitation reminders email-only and requires a trusted reissue URL', async () => {
    const deliver = vi.fn(async () => ({ ...result, event: 'student_invitation_reminder' as const }))
    await notifyStudentInvitationReminder({
      schoolId: 'school-1', invitationId: 'inv-3', recipientIds: ['student-1'], invitedByName: 'Ada Admin',
      schoolName: 'K School', programmeName: 'Physics', inviteUrl: 'https://kanvise.test/invite?token=one-time', expiresAt: '2026-12-08T00:00:00Z',
    }, deliver as any)
    const request = deliver.mock.calls[0][0] as any
    expect(request).toMatchObject({
      event: 'student_invitation_reminder', recipients: { recipientIds: ['student-1'] },
      channels: { inApp: false, push: false, email: true },
    })
    expect(request.emailInput({ id: 'student-1', schoolId: 'school-1', email: 'student@example.com', firstName: 'Sam' })).toMatchObject({
      inviteUrl: 'https://kanvise.test/invite?token=one-time', programmeName: 'Physics',
    })
  })

  it('uses the configurable course-assignment row and preserves course links', async () => {
    const deliver = vi.fn(async () => result)
    await notifyCourseAssigned({ schoolId: 'school-1', courseId: 'course-1', tutorIds: ['tutor-1'], courseName: 'Physics', lessonCount: 3, schoolName: 'K School' }, deliver as any)
    const request = deliver.mock.calls[0][0] as any
    expect(request).toMatchObject({
      event: 'course_assigned', recipients: { staffIds: ['tutor-1'] }, channelRules: undefined,
      push: { url: '/dashboard/courses/course-1' },
    })
    expect(request.emailInput({ id: 'tutor-1', schoolId: 'school-1', email: 'tutor@example.com', firstName: 'Tunde' })).toMatchObject({
      courseName: 'Physics', courseUrl: 'https://kanvise.test/dashboard/courses/course-1', lessonCount: 3,
    })
  })

  it('notifies enrolled Students when a Tutor changes without exposing other accounts', async () => {
    const deliver = vi.fn(async () => ({ ...result, event: 'course_tutor_changed' as const }))
    await notifyCourseTutorChanged({ schoolId: 'school-1', courseId: 'course-1', studentIds: ['student-1'], tutorName: 'Tunde Tutor', courseName: 'Physics' }, deliver as any)
    expect(deliver).toHaveBeenCalledWith(expect.objectContaining({
      event: 'course_tutor_changed', recipients: { recipientIds: ['student-1'] }, relatedEntityId: 'course-1',
    }))
  })
})
