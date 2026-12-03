import { supabase } from '../lib/supabase'
import { listCourseLearnerIds } from '../lib/student-course-access'
import { deliverNotification } from './service'
import { notificationPath } from './routes'
import type { NotificationRecipient, NotificationResult } from './types'

type Deliver = typeof deliverNotification
export type HomeworkQuizNotificationPayload = {
  schoolId: string
  kind: 'homework_set' | 'homework_due_changed' | 'homework_reminded' | 'homework_handed_in' | 'homework_marked' | 'homework_redo' | 'quiz_set' | 'quiz_finished'
  assignmentId?: string
  submissionId?: string
  submissionVersion?: number
  studentId?: string
  quizId?: string
  attemptId?: string
  /** A stable 30-minute bucket used for staff Page/Push grouping. */
  windowKey?: string
  windowStart?: string
  windowEnd?: string
  grouped?: boolean
}

function frontendUrl() {
  const value = process.env.FRONTEND_URL?.replace(/\/$/, '')
  if (!value) throw new Error('FRONTEND_URL is required for notification links')
  return value
}

function dayLabel(value: string | null | undefined) {
  if (!value) return 'the due date'
  return new Intl.DateTimeFormat('en-NG', { weekday: 'short', month: 'short', day: 'numeric' }).format(new Date(value))
}

async function query(table: string, select: string, filters: Array<[string, string, unknown]> = []) {
  let request: any = (supabase as any).from(table).select(select)
  for (const [method, column, value] of filters) {
    request = method === 'maybeSingle' ? request[method]() : request[method](column, value)
  }
  const result = await request
  if (result.error) throw result.error
  return result.data
}

async function activeCourseStudents(schoolId: string, courseId: string, requested: string[] | null | undefined) {
  const ids = await listCourseLearnerIds(schoolId, courseId)
  if (requested == null) return ids
  const requestedSet = new Set(requested)
  return ids.filter((id) => requestedSet.has(id))
}

async function courseStaff(schoolId: string, courseId: string) {
  const assignments = await query('tutor_course_assignments', 'tutor_id', [['eq', 'school_id', schoolId], ['eq', 'course_id', courseId]]) as Array<{ tutor_id: string }> || []
  const ids = [...new Set(assignments.map((row) => row.tutor_id).filter(Boolean))]
  if (!ids.length) return []
  const members = await query('account_memberships', 'person_id', [['eq', 'school_id', schoolId], ['eq', 'status', 'active'], ['eq', 'role', 'tutor'], ['in', 'person_id', ids]]) as Array<{ person_id: string }> || []
  return [...new Set(members.map((row) => row.person_id))]
}

async function personName(schoolId: string, personId: string | null | undefined) {
  if (!personId) return 'Your tutor'
  const rows = await query('user_profiles', 'first_name, last_name', [['eq', 'school_id', schoolId], ['eq', 'id', personId], ['maybeSingle', '', undefined]]) as { first_name?: string | null; last_name?: string | null } | null
  return [rows?.first_name, rows?.last_name].filter(Boolean).join(' ') || 'Your tutor'
}

async function assignment(schoolId: string, assignmentId: string) {
  const rows = await query('assignments', 'id, school_id, course_id, tutor_id, title, deadline_at, max_mark, is_published, for_student_ids', [['eq', 'school_id', schoolId], ['eq', 'id', assignmentId], ['maybeSingle', '', undefined]])
  return rows as { id: string; school_id: string; course_id: string; tutor_id: string | null; title: string; deadline_at: string | null; max_mark: number | null; is_published: boolean; for_student_ids: string[] | null } | null
}

async function courseName(schoolId: string, courseId: string) {
  const rows = await query('courses', 'name', [['eq', 'school_id', schoolId], ['eq', 'id', courseId], ['maybeSingle', '', undefined]]) as { name?: string } | null
  return rows?.name || 'your course'
}

async function deliverHomework(input: {
  assignment: NonNullable<Awaited<ReturnType<typeof assignment>>>
  kind: HomeworkQuizNotificationPayload['kind']
  studentIds: string[]
  tutorName: string
  courseName: string
  relatedEntityId?: string
  bodyOverride?: string
}, deliver: Deliver) {
  const { assignment: item, kind, studentIds, tutorName, courseName: name } = input
  if (!studentIds.length) return null
  const due = dayLabel(item.deadline_at)
  const homeworkUrl = `${frontendUrl()}${notificationPath('learnerHomework')}`
  const body = input.bodyOverride || (kind === 'homework_set'
    ? `New homework: ${item.title}, due ${due}.`
    : kind === 'homework_due_changed'
      ? `The due date for ${item.title} moved to ${due}.`
      : kind === 'homework_reminded'
        ? `${tutorName} is waiting for your ${item.title}.`
        : kind === 'homework_marked'
          ? `Your homework was marked: ${item.title}.`
      : `${tutorName} asked you to redo ${item.title}.`)
  const title = kind === 'homework_set' ? body : kind === 'homework_reminded' ? `${tutorName} is waiting for you` : kind === 'homework_marked' ? 'Homework marked' : kind === 'homework_redo' ? 'Homework to redo' : kind === 'homework_due_changed' ? 'Due date changed' : 'Homework handed in'
  const event = kind
  const request: any = {
    schoolId: item.school_id,
    event,
    recipients: { recipientIds: studentIds },
    title,
    body,
    relatedEntityType: 'assignment',
    relatedEntityId: input.relatedEntityId || item.id,
    push: { title: kind === 'homework_set' ? `New homework from ${tutorName}` : kind === 'homework_reminded' ? 'Homework reminder' : kind === 'homework_marked' ? 'Homework marked' : kind === 'homework_redo' ? 'Homework to redo' : title, body, url: homeworkUrl },
  }
  if (kind === 'homework_set') {
    request.emailInput = (recipient: NotificationRecipient) => ({
      firstName: recipient.firstName, tutorName, homeworkTitle: item.title, courseName: name,
      deadlineAt: item.deadline_at || new Date().toISOString(), homeworkUrl: `${frontendUrl()}${notificationPath('learnerHomework')}`,
    })
  } else request.channels = { email: false }
  return deliver(request)
}

export async function deliverHomeworkQuizNotification(payload: HomeworkQuizNotificationPayload, deliver: Deliver = deliverNotification): Promise<NotificationResult | null> {
  if (payload.kind.startsWith('homework_')) {
    if (!payload.assignmentId) return null
    const item = await assignment(payload.schoolId, payload.assignmentId)
    if (!item || !item.is_published) return null
    const name = await courseName(payload.schoolId, item.course_id)
    const tutor = await personName(payload.schoolId, item.tutor_id)
    if (payload.kind === 'homework_handed_in') {
      if (payload.grouped) {
        if (!payload.windowKey) return null
        const groupItems = await query('homework_quiz_notification_groups', 'student_id, item_key, occurred_at', [
          ['eq', 'school_id', payload.schoolId], ['eq', 'event_type', 'homework_handed_in'],
          ['eq', 'assignment_id', item.id], ['eq', 'window_key', payload.windowKey],
        ]) as Array<{ student_id: string; item_key: string; occurred_at: string }> || []
        const ordered = [...groupItems].sort((a, b) => a.occurred_at.localeCompare(b.occurred_at) || a.item_key.localeCompare(b.item_key))
        const laterItems = ordered.slice(1)
        if (!laterItems.length) return null
        const activeIds = new Set(await activeCourseStudents(payload.schoolId, item.course_id, laterItems.map((row) => row.student_id)))
        const eligible = laterItems.filter((row) => activeIds.has(row.student_id))
        const studentIds = [...new Set(eligible.map((row) => row.student_id))]
        if (!studentIds.length) return null
        const staffIds = await courseStaff(payload.schoolId, item.course_id)
        if (!staffIds.length) return null
        const body = `${studentIds.length} student${studentIds.length === 1 ? '' : 's'} handed in ${item.title}.`
        return deliver({ schoolId: payload.schoolId, event: 'homework_handed_in', recipients: { staffIds }, title: 'Homework handed in', body, relatedEntityType: 'assignment', relatedEntityId: `${item.id}:window:${payload.windowKey}`, channels: { email: false }, push: { title: 'Homework handed in', body, url: `${frontendUrl()}/dashboard/assignments/${item.id}/submissions` } } as any)
      }
      if (!payload.submissionId) return null
      const handIn = await query('submissions', 'id, student_id, submitted_at, version', [['eq', 'school_id', payload.schoolId], ['eq', 'id', payload.submissionId], ['eq', 'assignment_id', item.id], ['maybeSingle', '', undefined]]) as { id: string; student_id: string; submitted_at: string | null; version: number } | null
      if (!handIn?.submitted_at || !(await activeCourseStudents(payload.schoolId, item.course_id, [handIn.student_id])).length) return null
      const staffIds = await courseStaff(payload.schoolId, item.course_id)
      if (!staffIds.length) return null
      const student = await personName(payload.schoolId, handIn.student_id)
      const body = `${student} handed in ${item.title}.`
      const version = payload.submissionVersion ?? handIn.version
      return deliver({ schoolId: payload.schoolId, event: 'homework_handed_in', recipients: { staffIds }, title: 'Homework handed in', body, relatedEntityType: 'assignment', relatedEntityId: `${item.id}:event:${handIn.id}:${version}`, channels: { email: false }, push: { title: 'Homework handed in', body, url: `${frontendUrl()}/dashboard/assignments/${item.id}/submissions` } } as any)
    }
    if (payload.kind === 'homework_marked' || payload.kind === 'homework_redo') {
      if (!payload.submissionId) return null
      const rows = await query('submissions', 'id, student_id, assignment_id, reviewed_at, redo_asked_at, score', [['eq', 'school_id', payload.schoolId], ['eq', 'id', payload.submissionId], ['eq', 'assignment_id', item.id], ['maybeSingle', '', undefined]]) as { id: string; student_id: string; assignment_id: string; reviewed_at: string | null; redo_asked_at: string | null; score: number | null } | null
      if (!rows || (payload.kind === 'homework_marked' ? !rows.reviewed_at : !rows.redo_asked_at)) return null
      const studentIds = await activeCourseStudents(payload.schoolId, item.course_id, [rows.student_id])
      if (!studentIds.length) return null
      const body = payload.kind === 'homework_marked'
        ? rows.score == null ? `${tutor} marked your ${item.title}.` : `Your homework was marked: ${rows.score}/${item.max_mark ?? 10}.`
        : `${tutor} asked you to redo ${item.title}.`
      return deliverHomework({ assignment: item, kind: payload.kind, studentIds, tutorName: tutor, courseName: name, relatedEntityId: item.id, bodyOverride: body }, deliver)
    }
    let studentIds = await activeCourseStudents(payload.schoolId, item.course_id, item.for_student_ids)
    if (payload.studentId) studentIds = studentIds.filter((id) => id === payload.studentId)
    if (payload.kind === 'homework_reminded' || payload.kind === 'homework_due_changed') {
      const rows = await query('submissions', 'student_id, reviewed_at, submitted_at', [['eq', 'school_id', payload.schoolId], ['eq', 'assignment_id', item.id], ['in', 'student_id', studentIds]]) as Array<{ student_id: string; reviewed_at: string | null; submitted_at: string | null }> || []
      const byStudent = new Map(rows.map((row) => [row.student_id, row]))
      studentIds = studentIds.filter((id) => payload.kind === 'homework_due_changed' ? !byStudent.get(id)?.reviewed_at : !byStudent.get(id)?.submitted_at)
    }
    return deliverHomework({ assignment: item, kind: payload.kind, studentIds, tutorName: tutor, courseName: name }, deliver)
  }

  if (!payload.quizId) return null
  const quizzes = await query('quizzes', 'id, school_id, course_id, created_by, title, status, due_at', [['eq', 'school_id', payload.schoolId], ['eq', 'id', payload.quizId], ['maybeSingle', '', undefined]]) as { id: string; school_id: string; course_id: string; created_by: string | null; title: string; status: string; due_at: string | null } | null
  if (!quizzes || (payload.kind === 'quiz_set' && quizzes.status !== 'sent')) return null
  const name = await courseName(payload.schoolId, quizzes.course_id)
  const tutor = await personName(payload.schoolId, quizzes.created_by)
  if (payload.kind === 'quiz_set') {
    const rows = await query('quiz_students', 'student_id', [['eq', 'school_id', payload.schoolId], ['eq', 'quiz_id', quizzes.id]]) as Array<{ student_id: string }> || []
    const studentIds = await activeCourseStudents(payload.schoolId, quizzes.course_id, rows.map((row) => row.student_id))
    if (!studentIds.length) return null
    const body = `New quiz: ${quizzes.title}${quizzes.due_at ? `, due ${dayLabel(quizzes.due_at)}.` : '.'}`
    return deliver({ schoolId: payload.schoolId, event: 'quiz_set', recipients: { recipientIds: studentIds }, title: body, body, relatedEntityType: 'quiz', relatedEntityId: quizzes.id, channels: { email: false }, push: { title: `New quiz from ${tutor}`, body, url: notificationPath('learnerQuiz', quizzes.id) } } as any)
  }
  if (payload.grouped) {
    if (!payload.windowKey) return null
    const groupItems = await query('homework_quiz_notification_groups', 'student_id, item_key, occurred_at', [
      ['eq', 'school_id', payload.schoolId], ['eq', 'event_type', 'quiz_finished'],
      ['eq', 'quiz_id', quizzes.id], ['eq', 'window_key', payload.windowKey],
    ]) as Array<{ student_id: string; item_key: string; occurred_at: string }> || []
    const ordered = [...groupItems].sort((a, b) => a.occurred_at.localeCompare(b.occurred_at) || a.item_key.localeCompare(b.item_key))
    const laterItems = ordered.slice(1)
    if (!laterItems.length) return null
    const activeIds = new Set(await activeCourseStudents(payload.schoolId, quizzes.course_id, laterItems.map((row) => row.student_id)))
    const eligible = laterItems.filter((row) => activeIds.has(row.student_id))
    const studentIds = [...new Set(eligible.map((row) => row.student_id))]
    if (!studentIds.length) return null
    const staffIds = await courseStaff(payload.schoolId, quizzes.course_id)
    if (!staffIds.length) return null
    const body = `${studentIds.length} student${studentIds.length === 1 ? '' : 's'} finished ${quizzes.title}.`
    return deliver({ schoolId: payload.schoolId, event: 'quiz_finished', recipients: { staffIds }, title: 'Quiz finished', body, relatedEntityType: 'quiz', relatedEntityId: `${quizzes.id}:window:${payload.windowKey}`, channels: { email: false }, push: { title: 'Quiz finished', body, url: `${frontendUrl()}${notificationPath('learnerQuiz', quizzes.id)}` } } as any)
  }
  if (!payload.attemptId) return null
  const attempts = await query('quiz_attempts', 'id, student_id, finished_at, score, total', [['eq', 'school_id', payload.schoolId], ['eq', 'quiz_id', quizzes.id], ['eq', 'id', payload.attemptId], ['maybeSingle', '', undefined]]) as { id: string; student_id: string; finished_at: string | null; score: number | null; total: number | null } | null
  if (!attempts?.finished_at || !(await activeCourseStudents(payload.schoolId, quizzes.course_id, [attempts.student_id])).length) return null
  const staffIds = await courseStaff(payload.schoolId, quizzes.course_id)
  if (!staffIds.length) return null
  const student = await personName(payload.schoolId, attempts.student_id)
  const body = attempts.score == null || attempts.total == null
    ? `${student} finished ${quizzes.title}.`
    : `${student} finished ${quizzes.title}: ${attempts.score} out of ${attempts.total}.`
  return deliver({ schoolId: payload.schoolId, event: 'quiz_finished', recipients: { staffIds }, title: 'Quiz finished', body, relatedEntityType: 'quiz', relatedEntityId: `${quizzes.id}:event:${attempts.id}`, channels: { email: false }, push: { title: 'Quiz finished', body, url: `${frontendUrl()}${notificationPath('learnerQuiz', quizzes.id)}` } } as any)
}
