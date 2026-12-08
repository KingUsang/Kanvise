import { beforeEach, describe, expect, it, vi } from 'vitest'
import { readFileSync } from 'node:fs'

const { from, rpc, listCourseLearnerIds, deliverNotification } = vi.hoisted(() => ({
  from: vi.fn(), rpc: vi.fn(), listCourseLearnerIds: vi.fn(), deliverNotification: vi.fn(),
}))
vi.mock('../lib/supabase', () => ({ supabase: { from, rpc } }))
vi.mock('../lib/student-course-access', () => ({ listCourseLearnerIds }))
vi.mock('./service', () => ({ deliverNotification }))

import {
  notifyAccountAccessRemoved,
  notifyCourseAssigned,
  notifyCourseTutorChanged,
  deliverAccountLifecycleJob,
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
const reminderMigration = readFileSync(new URL('../../../supabase/migrations/20261228090000_step9_invitation_lifecycle_completion.sql', import.meta.url), 'utf8')

beforeEach(() => {
  process.env.FRONTEND_URL = 'https://kanvise.test'
  from.mockReset()
  rpc.mockReset()
  listCourseLearnerIds.mockReset()
  deliverNotification.mockReset()
  deliverNotification.mockResolvedValue(result)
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
    expect(migration).toContain('REFERENCING NEW TABLE AS new_rows')
    expect(migration).toContain('assigned_by')
    expect(migration).toContain("'assignmentIds'")
  })

  it('keeps Tutor assignment and Student Tutor-change enqueue paths separate and idempotent', () => {
    const assignmentStart = migration.indexOf('CREATE OR REPLACE FUNCTION public.queue_course_assignment_notification()')
    const tutorChangeStart = migration.indexOf('CREATE OR REPLACE FUNCTION public.queue_course_tutor_changed_notification()')
    const assignmentTrigger = migration.slice(assignmentStart, tutorChangeStart)
    const tutorChangeTrigger = migration.slice(tutorChangeStart)

    expect(assignmentTrigger).toContain("'course_assigned'")
    expect(assignmentTrigger).toContain('REFERENCING NEW TABLE AS new_rows')
    expect(assignmentTrigger).toContain('tutor_id IS DISTINCT FROM assigned_by')
    expect(assignmentTrigger).not.toContain("'course_tutor_changed'")

    expect(tutorChangeTrigger).toContain('course_tutor_changed_notification_outbox')
    expect(tutorChangeTrigger).toContain('REFERENCING NEW TABLE AS new_tutor_rows')
    expect(tutorChangeTrigger).toContain('tutor_id IS DISTINCT FROM inserted.assigned_by')
    expect(tutorChangeTrigger).toContain('NOT EXISTS')
    expect(tutorChangeTrigger).toContain('current_insert.id = prior.id')
    expect(tutorChangeTrigger).toContain("'course_tutor_changed:'")
    expect(tutorChangeTrigger).toContain("'course_tutor_changed'")
    expect(tutorChangeTrigger).toContain("'courseId', v_group.course_id")
    expect(tutorChangeTrigger).toContain("'tutorId', v_group.tutor_id")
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

  it('does not deliver acceptance or removal events without canonical membership/invitation proof', async () => {
    const rows: Record<string, unknown> = {
      account_invitations: { id: 'inv-1', school_id: 'school-1', invited_by: 'admin-1', role: 'student', status: 'accepted', student_profile_id: 'student-1' },
      user_profiles: { id: 'person-1', first_name: 'Tunde', last_name: 'Tutor', supabase_auth_id: 'auth-1' },
      schools: { name: 'K School' },
    }
    from.mockImplementation((table: string) => {
      const query: any = {
        select: () => query, eq: () => query, in: () => query, limit: () => query,
        maybeSingle: () => Promise.resolve({ data: table === 'account_memberships' ? null : rows[table] || null, error: null }),
        then: (resolve: (value: unknown) => unknown) => Promise.resolve(resolve({ data: [], error: null })),
      }
      return query
    })

    await expect(deliverAccountLifecycleJob({ kind: 'student_invitation_accepted', schoolId: 'school-1', invitationId: 'inv-1' })).resolves.toBeNull()
    await expect(deliverAccountLifecycleJob({ kind: 'account_access_removed', schoolId: 'school-1', personId: 'person-1' })).resolves.toBeNull()
    expect(deliverNotification).not.toHaveBeenCalled()
  })

  it('keeps invitation reminders email-only and accepts a one-time reissue URL', async () => {
    const deliver = vi.fn(async () => ({ ...result, event: 'student_invitation_reminder' as const }))
    await notifyStudentInvitationReminder({
      schoolId: 'school-1', invitationId: 'inv-3', studentId: 'student-1', invitedByName: 'Ada Admin',
      schoolName: 'K School', programmeName: 'Physics', inviteUrl: 'https://kanvise.test/invite?token=one-time', expiresAt: '2026-12-08T00:00:00Z',
    }, deliver as any)
    const request = deliver.mock.calls[0][0] as any
    expect(request).toMatchObject({
      event: 'student_invitation_reminder', recipients: { pendingStudentInvitation: { invitationId: 'inv-3', studentId: 'student-1' } },
      channels: { inApp: false, push: false, email: true },
    })
    expect(request.emailInput({ id: 'student-1', schoolId: 'school-1', email: 'student@example.com', firstName: 'Sam' })).toMatchObject({
      inviteUrl: 'https://kanvise.test/invite?token=one-time', programmeName: 'Physics',
    })
  })

  it('queues NTF-102 for emailed Student invitations without persisting a raw token', () => {
    expect(reminderMigration).toContain("NEW.created_at + interval '72 hours'")
    expect(reminderMigration).toContain('prepare_student_invitation_reminder')
    expect(reminderMigration).toContain('p_token_hash')
    expect(reminderMigration).toContain('email_deliveries')
    expect(reminderMigration).not.toContain('reminder_url')
    expect(reminderMigration).not.toContain('durable_jobs.payload')
  })

  it('rotates the Student invitation token in-process and marks the reminder after accepted delivery', async () => {
    const invitation = {
      id: 'inv-4', school_id: 'school-1', invited_by: 'admin-1', role: 'student', status: 'pending',
      expires_at: '2099-01-01T00:00:00Z', reminder_sent_at: null, student_profile_id: 'student-1',
      email: 'student@example.com', metadata: { programme_name: 'Physics' },
    }
    const values: Record<string, unknown> = {
      account_invitations: invitation,
      user_profiles: { first_name: 'Ada', last_name: 'Admin' },
      schools: { name: 'K School' },
    }
    rpc.mockResolvedValue({ data: { already_sent: false }, error: null })
    const calls: string[] = []
    from.mockImplementation((table: string) => {
      const query: any = {
        select: () => query,
        update: (value: unknown) => { calls.push(JSON.stringify(value)); return query },
        eq: () => query,
        is: () => query,
        maybeSingle: () => Promise.resolve({ data: values[table] || null, error: null }),
        then: (resolve: (value: unknown) => unknown) => Promise.resolve(resolve({ data: null, error: null })),
      }
      return query
    })

    await deliverAccountLifecycleJob({ kind: 'student_invitation_reminder', schoolId: 'school-1', invitationId: 'inv-4' })

    expect(rpc).toHaveBeenCalledWith('prepare_student_invitation_reminder', expect.objectContaining({
      p_invitation_id: 'inv-4', p_token_hash: expect.stringMatching(/^[a-f0-9]{64}$/),
    }))
    const request = deliverNotification.mock.calls[0][0] as any
    expect(request).toMatchObject({ event: 'student_invitation_reminder', recipients: { pendingStudentInvitation: { invitationId: 'inv-4', studentId: 'student-1' } } })
    expect(request.emailInput({ id: 'student-1', schoolId: 'school-1', email: invitation.email, firstName: 'Ada' }).inviteUrl)
      .toMatch(/^https:\/\/kanvise\.test\/invite\?token=[A-Za-z0-9_-]{43}$/)
    expect(calls.some((call) => call.includes('reminder_sent_at'))).toBe(true)
  })

  it('uses the configurable course-assignment row and preserves course links', async () => {
    const deliver = vi.fn(async () => result)
    await notifyCourseAssigned({ schoolId: 'school-1', tutorIds: ['tutor-1'], courses: [{ courseId: 'course-1', courseName: 'Physics', lessonCount: 3 }], schoolName: 'K School' }, deliver as any)
    const request = deliver.mock.calls[0][0] as any
    expect(request).toMatchObject({
      event: 'course_assigned', recipients: { staffIds: ['tutor-1'] },
      push: { url: '/dashboard/courses/course-1' },
    })
    expect(request.emailInput({ id: 'tutor-1', schoolId: 'school-1', email: 'tutor@example.com', firstName: 'Tunde' })).toMatchObject({
      courseName: 'Physics', courseUrl: 'https://kanvise.test/dashboard/courses/course-1', lessonCount: 3,
    })
  })

  it('batches one multi-course action into one Courses notification', async () => {
    const deliver = vi.fn(async () => result)
    await notifyCourseAssigned({
      schoolId: 'school-1', tutorIds: ['tutor-1'], schoolName: 'K School', courses: [
        { courseId: 'course-1', courseName: 'Physics', lessonCount: 2 },
        { courseId: 'course-2', courseName: 'Biology', lessonCount: 1 },
      ],
    }, deliver as any)
    const request = deliver.mock.calls[0][0] as any
    expect(request).toMatchObject({
      title: 'New courses assigned',
      body: 'K School gave you 2 courses: Physics and Biology.',
      push: { url: '/dashboard/courses' },
      relatedEntityType: 'course_assignment_action',
    })
    expect(request.emailInput({ id: 'tutor-1', schoolId: 'school-1', email: 'tutor@example.com', firstName: 'Tunde' })).toMatchObject({
      courseName: 'Physics and Biology', courseCount: 2, courseUrl: 'https://kanvise.test/dashboard/courses', lessonCount: 3,
    })
  })

  it('notifies enrolled Students when a Tutor changes without exposing other accounts', async () => {
    const deliver = vi.fn(async () => ({ ...result, event: 'course_tutor_changed' as const }))
    await notifyCourseTutorChanged({ schoolId: 'school-1', courseId: 'course-1', studentIds: ['student-1'], tutorName: 'Tunde Tutor', courseName: 'Physics' }, deliver as any)
    expect(deliver).toHaveBeenCalledWith(expect.objectContaining({
      event: 'course_tutor_changed', recipients: { recipientIds: ['student-1'] }, relatedEntityId: 'course-1',
    }))
  })

  it('uses canonical active-course learners for Tutor-change delivery', async () => {
    listCourseLearnerIds.mockResolvedValue(['student-active'])
    const rows: Record<string, unknown> = {
      tutor_course_assignments: [{ id: 'assignment-1', tutor_id: 'tutor-1', course_id: 'course-1', assigned_by: 'admin-1' }],
      account_memberships: [{ person_id: 'tutor-1' }],
      courses: [{ id: 'course-1', name: 'Physics', status: 'active', is_sample: false }],
      live_classes: null,
      schools: { name: 'K School' },
      user_profiles: { first_name: 'Tunde', last_name: 'Tutor' },
    }
    from.mockImplementation((table: string) => {
      const value: any = {
        select: () => value, eq: () => value, in: () => value, gte: () => value,
        maybeSingle: () => value,
        then: (resolve: (result: unknown) => unknown) => Promise.resolve(resolve({
          data: rows[table] ?? [], error: null, count: table === 'live_classes' ? 0 : undefined,
        })),
      }
      return value
    })
    await deliverAccountLifecycleJob({ kind: 'course_tutor_changed', schoolId: 'school-1', courseId: 'course-1', tutorId: 'tutor-1' })
    // The worker must source this list from the canonical helper; a raw
    // enrolments query would also include the revoked learner fixture.
    expect(listCourseLearnerIds).toHaveBeenCalledWith('school-1', 'course-1')
    expect(deliverNotification).toHaveBeenCalledWith(expect.objectContaining({
      event: 'course_tutor_changed', recipients: { recipientIds: ['student-active'] },
    }))
  })

  describe('a one-off lesson, whose hidden course has no page', () => {
    const rows = (over: Record<string, unknown> = {}): Record<string, unknown> => ({
      tutor_course_assignments: [{ id: 'assignment-1', tutor_id: 'tutor-1', course_id: 'course-1', assigned_by: 'admin-1' }],
      account_memberships: [{ person_id: 'tutor-1' }],
      courses: [{ id: 'course-1', name: 'Trial', kind: 'lesson_only', status: 'active', is_sample: false }],
      live_classes: [{ id: 'lesson-1', title: 'Trial', scheduled_at: '2027-01-06T09:00:00Z', timezone: 'Africa/Lagos' }],
      ...over,
    })
    const run = async (data: Record<string, unknown>) => {
      deliverNotification.mockReset()
      deliverNotification.mockResolvedValue({})
      listCourseLearnerIds.mockResolvedValue(['student-active'])
      from.mockImplementation((table: string) => {
        let one = false
        const value: any = {
          select: () => value, eq: () => value, in: () => value, gte: () => value, order: () => value, limit: () => value,
          maybeSingle: () => { one = true; return value },
          then: (resolve: (result: unknown) => unknown) => {
            const found = (data[table] ?? []) as unknown[]
            return Promise.resolve(resolve({ data: one && Array.isArray(found) ? found[0] ?? null : found, error: null }))
          },
        }
        return value
      })
      for (const kind of ['course_assigned', 'course_tutor_changed'] as const) {
        await deliverAccountLifecycleJob({ kind, schoolId: 'school-1', courseId: 'course-1', tutorId: 'tutor-1' })
      }
    }

    it('tells a tutor an admin gave it to about the lesson, and says nothing about a course', async () => {
      await run(rows())
      expect(deliverNotification).toHaveBeenCalledTimes(1)
      expect(deliverNotification).toHaveBeenCalledWith(expect.objectContaining({
        title: 'New lesson: Trial', relatedEntityType: 'lesson', relatedEntityId: 'lesson-1', recipients: { staffIds: ['tutor-1'] },
        push: expect.objectContaining({ url: '/dashboard/lessons/lesson-1' }),
      }))
    })

    it('stays quiet when a student booked it, since the booking email already told the tutor', async () => {
      await run(rows({ lesson_bookings: [{ lesson_id: 'lesson-1' }] }))
      expect(deliverNotification).not.toHaveBeenCalled()
    })
  })
})
