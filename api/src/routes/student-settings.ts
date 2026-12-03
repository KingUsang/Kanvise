import { Hono } from 'hono'
import { supabase } from '../lib/supabase'
import { accountContextMiddleware, jwtVerificationMiddleware, profileResolutionMiddleware, requireMembershipRole, requireRole } from '../middleware/auth'
import { accountUserProjection } from '../middleware/account-projection'
import { publicFileUrl } from '../storage/r2'
import { validateStudentProfileUpdate } from '../domain/student-settings'
import { validateStudentSubjectCombination } from '../domain/student-subject-combination'
import { uuidSchema } from '../lib/api-contract'
import type { TenantVariables } from '../types'
import type { TablesUpdate } from '../lib/database.types'
import { notificationRows } from '../notifications/rows'

export const studentSettingsRouter = new Hono<{ Variables: TenantVariables }>()
// This router is mounted at `/`. Keep student auth on individual endpoints so
// it cannot run for unrelated centre-admin routes.

studentSettingsRouter.get('/students/me/settings', jwtVerificationMiddleware, profileResolutionMiddleware, accountContextMiddleware, requireMembershipRole('learner'), async c => {
  const user = c.get('user')
  const account = c.get('account')!
  const [{ data: profile, error }, { data: school, error: schoolError }] = await Promise.all([
    supabase.from('user_profiles').select('id, kanvise_user_id, first_name, last_name, email, phone, bio, timezone, profile_photo_key')
      .eq('id', user.id).maybeSingle(),
    supabase.from('schools').select('id, name').eq('id', account.id).maybeSingle(),
  ])
  if (error || schoolError) return c.json({ error: 'Could not load your settings', code: 'SETTINGS_LOAD_FAILED' }, 500)
  if (!profile) return c.json({ error: 'Student profile not found', code: 'NOT_FOUND' }, 404)
  const { profile_photo_key, ...safeProfile } = profile
  return c.json({ data: {
    profile: { ...safeProfile, profile_photo_url: profile_photo_key ? publicFileUrl(profile_photo_key) : null },
    school,
  } })
})

studentSettingsRouter.patch('/students/me/settings', jwtVerificationMiddleware, profileResolutionMiddleware, accountContextMiddleware, requireMembershipRole('learner'), async c => {
  const user = c.get('user')
  const body = await c.req.json()
  const { errors, updates } = validateStudentProfileUpdate(body)
  if (errors.length) return c.json({ error: 'Check your profile details', code: 'VALIDATION_ERROR', details: errors }, 400)
  if (!Object.keys(updates).length) return c.json({ error: 'No supported changes provided', code: 'NO_CHANGES' }, 400)
  const { data, error } = await supabase.from('user_profiles').update(updates as TablesUpdate<'user_profiles'>)
    .eq('id', user.id)
    .select('id, kanvise_user_id, first_name, last_name, email, phone, bio, timezone, profile_photo_key').maybeSingle()
  if (error) return c.json({ error: 'Could not update your profile', code: 'SETTINGS_UPDATE_FAILED' }, 500)
  if (!data) return c.json({ error: 'Student profile not found', code: 'NOT_FOUND' }, 404)
  const { profile_photo_key, ...safeProfile } = data
  return c.json({ data: { ...safeProfile, profile_photo_url: profile_photo_key ? publicFileUrl(profile_photo_key) : null } })
})

// 09 SA-10: the student's two switches, Push and Email reminders. They are
// saved per tutoring account (the notification_preferences row for this
// account) and fall back to the defaults in notificationRows.
const SWITCH_ROWS = { push: 'student_push', email_reminders: 'lesson_reminders' } as const

studentSettingsRouter.get('/students/me/notification-settings', jwtVerificationMiddleware, profileResolutionMiddleware, accountContextMiddleware, requireMembershipRole('learner'), async c => {
  const user = c.get('user')
  const account = c.get('account')!
  const { data, error } = await supabase.from('notification_preferences').select('row_key, push_on, email_on')
    .eq('person_id', user.id).eq('school_id', account.id).in('row_key', Object.values(SWITCH_ROWS))
  if (error) return c.json({ error: 'Could not load your notification settings', code: 'NOTIFICATION_SETTINGS_LOAD_FAILED' }, 500)
  const saved = new Map((data || []).map(row => [row.row_key, row]))
  return c.json({ data: {
    push: saved.get(SWITCH_ROWS.push)?.push_on ?? notificationRows.student_push.defaults.push,
    email_reminders: saved.get(SWITCH_ROWS.email_reminders)?.email_on ?? notificationRows.lesson_reminders.defaults.email,
  } })
})

studentSettingsRouter.patch('/students/me/notification-settings', jwtVerificationMiddleware, profileResolutionMiddleware, accountContextMiddleware, requireMembershipRole('learner'), async c => {
  const user = c.get('user')
  const account = c.get('account')!
  const body = await c.req.json().catch(() => null) as Record<string, unknown> | null
  const rows: Array<Record<string, unknown>> = []
  if (body && typeof body.push === 'boolean') rows.push({ person_id: user.id, school_id: account.id, row_key: SWITCH_ROWS.push, push_on: body.push, updated_at: new Date().toISOString() })
  if (body && typeof body.email_reminders === 'boolean') rows.push({ person_id: user.id, school_id: account.id, row_key: SWITCH_ROWS.email_reminders, email_on: body.email_reminders, updated_at: new Date().toISOString() })
  if (!rows.length) return c.json({ error: 'No supported changes provided', code: 'NO_CHANGES' }, 400)
  const { error } = await supabase.from('notification_preferences').upsert(rows as any, { onConflict: 'person_id,school_id,row_key' })
  if (error) return c.json({ error: "Couldn't save. Try again.", code: 'NOTIFICATION_SETTINGS_SAVE_FAILED' }, 500)
  return c.json({ data: { saved: true } })
})

// 09 SA-09: the bell. Newest first, with the unread count. Only the student's
// own notifications for the selected account are returned.
const NOTIFICATION_LIST_LIMIT = 50

studentSettingsRouter.get('/students/me/notifications', jwtVerificationMiddleware, profileResolutionMiddleware, accountContextMiddleware, requireMembershipRole('learner'), async c => {
  const user = c.get('user')
  const account = c.get('account')!
  const [list, unread] = await Promise.all([
    supabase.from('notifications').select('id, type, title, body, is_read, created_at, related_entity_type, related_entity_id')
      .eq('user_id', user.id).eq('school_id', account.id).order('created_at', { ascending: false }).limit(NOTIFICATION_LIST_LIMIT),
    supabase.from('notifications').select('id', { count: 'exact', head: true })
      .eq('user_id', user.id).eq('school_id', account.id).eq('is_read', false),
  ])
  if (list.error || unread.error) return c.json({ error: 'Could not load your notifications', code: 'NOTIFICATIONS_LOAD_FAILED' }, 500)
  return c.json({ data: { items: list.data || [], unread_count: unread.count ?? 0 } })
})

studentSettingsRouter.post('/students/me/notifications/read', jwtVerificationMiddleware, profileResolutionMiddleware, accountContextMiddleware, requireMembershipRole('learner'), async c => {
  const user = c.get('user')
  const account = c.get('account')!
  const { error } = await supabase.from('notifications').update({ is_read: true })
    .eq('user_id', user.id).eq('school_id', account.id).eq('is_read', false)
  if (error) return c.json({ error: "Couldn't save. Try again.", code: 'NOTIFICATIONS_UPDATE_FAILED' }, 500)
  return c.json({ data: { read: true } })
})

// A programme student keeps one explicit JAMB subject combination. Adaptive
// mocks use this record only when an attempt starts, then snapshot its
// questions so a later change cannot alter a live or submitted attempt.
studentSettingsRouter.get('/students/me/subject-combination', jwtVerificationMiddleware, profileResolutionMiddleware, accountContextMiddleware, accountUserProjection, requireRole('student'), async c => {
  const user = c.get('user')
  const programmeId = c.req.query('programme_id')
  if (!programmeId) return c.json({ error: 'programme_id is required', code: 'VALIDATION_ERROR' }, 400)
  if (!uuidSchema.safeParse(programmeId).success) {
    return c.json({ error: 'programme_id must be a valid UUID', code: 'VALIDATION_ERROR' }, 400)
  }
  const client = supabase as any
  const [{ data: enrolment, error: enrolmentError }, { data: selections, error: selectionError }] = await Promise.all([
    supabase.from('enrolments').select('id').eq('school_id', user.school_id).eq('student_id', user.id).eq('programme_id', programmeId).maybeSingle(),
    client.from('student_programme_subjects').select('course_id, course:courses(id, name)').eq('school_id', user.school_id)
      .eq('student_id', user.id).eq('programme_id', programmeId).order('created_at'),
  ])
  if (enrolmentError || selectionError) return c.json({ error: 'Could not load your subject combination', code: 'SUBJECT_COMBINATION_LOAD_FAILED' }, 500)
  if (!enrolment) return c.json({ error: 'You are not enrolled in this programme', code: 'PROGRAMME_ENROLMENT_REQUIRED' }, 403)
  return c.json({ data: { programme_id: programmeId, course_ids: (selections || []).map((item: any) => item.course_id), subjects: selections || [] } })
})

studentSettingsRouter.put('/students/me/subject-combination', jwtVerificationMiddleware, profileResolutionMiddleware, accountContextMiddleware, accountUserProjection, requireRole('student'), async c => {
  const user = c.get('user')
  const body = await c.req.json()
  const programmeId = typeof body.programme_id === 'string' && body.programme_id ? body.programme_id : null
  const validated = validateStudentSubjectCombination(body.course_ids)
  if (!programmeId || 'error' in validated) return c.json({ error: !programmeId ? 'programme_id is required' : validated.error, code: 'VALIDATION_ERROR' }, 400)
  if (!uuidSchema.safeParse(programmeId).success) {
    return c.json({ error: 'programme_id must be a valid UUID', code: 'VALIDATION_ERROR' }, 400)
  }
  if (validated.courseIds.some(courseId => !uuidSchema.safeParse(courseId).success)) {
    return c.json({ error: 'Each selected subject must use a valid UUID', code: 'VALIDATION_ERROR' }, 400)
  }

  const [{ data: enrolment, error: enrolmentError }, { data: programme, error: programmeError }, { data: subProgrammes, error: subProgrammeError }] = await Promise.all([
    supabase.from('enrolments').select('id').eq('school_id', user.school_id).eq('student_id', user.id).eq('programme_id', programmeId).maybeSingle(),
    supabase.from('programmes').select('id').eq('id', programmeId).eq('school_id', user.school_id).maybeSingle(),
    supabase.from('sub_programmes').select('id').eq('school_id', user.school_id).eq('programme_id', programmeId),
  ])
  if (enrolmentError || programmeError || subProgrammeError) return c.json({ error: 'Could not validate your subject combination', code: 'SUBJECT_COMBINATION_VALIDATION_FAILED' }, 500)
  if (!programme || !enrolment) return c.json({ error: 'You are not enrolled in this programme', code: 'PROGRAMME_ENROLMENT_REQUIRED' }, 403)

  const client = supabase as any
  let courseQuery = supabase.from('courses').select('id').eq('school_id', user.school_id).or(`programme_id.eq.${programmeId}${(subProgrammes || []).length ? `,sub_programme_id.in.(${(subProgrammes || []).map(item => item.id).join(',')})` : ''}`)
  const { data: courses, error: courseError } = await courseQuery.in('id', validated.courseIds)
  if (courseError) return c.json({ error: 'Could not validate your subjects', code: 'SUBJECT_COMBINATION_VALIDATION_FAILED' }, 500)
  if ((courses || []).length !== validated.courseIds.length) return c.json({ error: 'Choose subjects from your enrolled programme only', code: 'INVALID_PROGRAMME_SUBJECTS' }, 400)

  const { error: deleteError } = await client.from('student_programme_subjects').delete()
    .eq('school_id', user.school_id).eq('student_id', user.id).eq('programme_id', programmeId)
  if (deleteError) return c.json({ error: 'Could not save your subject combination', code: 'SUBJECT_COMBINATION_SAVE_FAILED' }, 500)
  const { data, error: insertError } = await client.from('student_programme_subjects').insert(validated.courseIds.map(course_id => ({
    school_id: user.school_id, student_id: user.id, programme_id: programmeId, course_id,
  }))).select('course_id, course:courses(id, name)')
  if (insertError) return c.json({ error: 'Could not save your subject combination', code: 'SUBJECT_COMBINATION_SAVE_FAILED' }, 500)
  return c.json({ data: { programme_id: programmeId, course_ids: validated.courseIds, subjects: data || [] } })
})
