import { randomUUID } from 'node:crypto'
import { createClient } from '@supabase/supabase-js'
import { Hono } from 'hono'
import { z } from 'zod'
import { supabase } from '../lib/supabase'
import {
  accountContextMiddleware,
  jwtVerificationMiddleware,
  profileResolutionMiddleware,
  requireMembershipRole,
} from '../middleware/auth'
import { sendEmailChangeNotice } from '../emails/send-email-change-notice'
import { createPresignedDownload } from '../storage/r2'
import { DATA_EXPORT_TTL_DAYS } from '../notifications/data-export'
import {
  accountSettingsSchema,
  resolveAccountSettings,
  SCHOOL_SETTINGS_COLUMNS,
  teachingSchema,
} from '../lib/account-settings'
import { ONBOARDING_DEFAULTS, resolveOnboardingAnswers, type Audience } from '../lib/onboarding'
import { containsPattern } from '../lib/global-search'
import { syncSignInHint } from '../lib/account-hint'
import type { AccountContext, TenantVariables } from '../types'
import { deleteAnalyticsPerson } from '../lib/analytics'
import { notificationRows, type NotificationRow, type NotificationRowKey } from '../notifications/rows'

/*
 * Settings (12). Personal settings (profile, email) are open to every staff
 * member and use /auth/me. Account settings, How you teach and Data and
 * privacy are for independent tutors and agency admins in the Admin view.
 */

export const settingsRouter = new Hono<{ Variables: TenantVariables }>()

settingsRouter.use('*', jwtVerificationMiddleware, profileResolutionMiddleware, accountContextMiddleware)

const staff = requireMembershipRole('admin', 'tutor')
// Students change their own email from Me (09 SA-10) the same way (06 STU-07).
const anyone = requireMembershipRole('admin', 'tutor', 'learner')
const adminOnly = requireMembershipRole('admin')
const db = supabase as any
const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i

const unavailable = (c: any, error: unknown, what: string) => {
  console.error(`settings.${what}_failed`, { code: (error as { code?: string } | null)?.code })
  return c.json({ error: "We couldn't load your settings. Try again.", code: 'SETTINGS_UNAVAILABLE' }, 503)
}
const saveFailed = (c: any, error: unknown, what: string) => {
  console.error(`settings.${what}_failed`, { code: (error as { code?: string } | null)?.code })
  return c.json({ error: "Couldn't save. Try again.", code: 'SETTINGS_SAVE_FAILED' }, 503)
}

async function loadTeaching(accountId: string) {
  return db.from('account_onboarding_answers').select('audience, class_format, subjects').eq('school_id', accountId).maybeSingle()
}

const notificationPreferencePatchSchema = z.object({
  row_key: z.string().trim().min(1).max(64),
  channel: z.enum(['push', 'email']),
  value: z.boolean(),
}).strict()

function visibleStaffNotificationRows(account: AccountContext) {
  const teaches = account.role === 'tutor' || (account.role === 'admin' && account.canTeach)
  return (Object.entries(notificationRows) as Array<[NotificationRowKey, NotificationRow]>)
    .filter(([, row]) => row.screen === 'CFG-N')
    .filter(([, row]) => {
      if (row.audience === 'teaches' || row.audience === 'agency_tutor_or_teaching_admin') return teaches
      return row.audience === 'agency_admin' && account.role === 'admin'
    })
}

function notificationView(rows: ReturnType<typeof visibleStaffNotificationRows>, saved: Array<{ row_key: string; push_on: boolean | null; email_on: boolean | null }>) {
  const byKey = new Map(saved.map((row) => [row.row_key, row]))
  return rows.map(([key, row]) => {
    const stored = byKey.get(key)
    return {
      key,
      title: row.title,
      email_label: row.emailLabel,
      channels: row.channels,
      note: row.note ?? null,
      push: row.channels.includes('push') ? (stored?.push_on ?? row.defaults.push) : null,
      email: row.channels.includes('email') ? (stored?.email_on ?? row.defaults.email) : null,
    }
  })
}

// CFG-N: staff notification preferences are account-scoped and use the
// verified active membership context. The event catalogue remains the single
// source of row names, channels and defaults.
settingsRouter.get('/notifications', staff, async (c) => {
  const account = c.get('account') as AccountContext
  const rows = visibleStaffNotificationRows(account)
  const keys = rows.map(([key]) => key)
  const result = await db.from('notification_preferences').select('row_key, push_on, email_on')
    .eq('person_id', c.get('user').id).eq('school_id', account.id).in('row_key', keys)
  if (result.error) return unavailable(c, result.error, 'notifications_load')
  return c.json({ data: { rows: notificationView(rows, result.data || []) } })
})

settingsRouter.patch('/notifications', staff, async (c) => {
  const account = c.get('account') as AccountContext
  const parsed = notificationPreferencePatchSchema.safeParse(await c.req.json().catch(() => null))
  if (!parsed.success) return c.json({ error: 'That notification setting is not valid.', code: 'VALIDATION_ERROR' }, 400)
  const rows = visibleStaffNotificationRows(account)
  const row = rows.find(([key]) => key === parsed.data.row_key)
  if (!row || !row[1].channels.includes(parsed.data.channel)) {
    return c.json({ error: 'That notification setting is not available for your account.', code: 'NOTIFICATION_SETTING_UNAVAILABLE' }, 400)
  }
  const values = {
    person_id: c.get('user').id,
    school_id: account.id,
    row_key: parsed.data.row_key,
    ...(parsed.data.channel === 'push' ? { push_on: parsed.data.value } : { email_on: parsed.data.value }),
    updated_at: new Date().toISOString(),
  }
  const { error } = await db.from('notification_preferences').upsert(values, { onConflict: 'person_id,school_id,row_key' })
  if (error) return saveFailed(c, error, 'notifications_save')
  return c.json({ data: { saved: true } })
})

// CFG-L, CFG-A, CFG-T: everything the Admin view of Settings reads.
settingsRouter.get('/account', adminOnly, async (c) => {
  const account = c.get('account') as AccountContext
  const [school, teaching] = await Promise.all([
    db.from('schools').select(`${SCHOOL_SETTINGS_COLUMNS}, account_type`).eq('id', account.id).maybeSingle(),
    loadTeaching(account.id),
  ])
  if (school.error || !school.data) return unavailable(c, school.error, 'account_load')
  if (teaching.error) return unavailable(c, teaching.error, 'teaching_load')
  const answers = teaching.data as { audience: Audience; class_format: string; subjects: string[] } | null
  return c.json({
    data: {
      account_type: school.data.account_type === 'independent' ? 'independent' : 'centre',
      settings: resolveAccountSettings(school.data, answers?.audience ?? null),
      teaching: {
        audience: answers?.audience ?? ONBOARDING_DEFAULTS.audience,
        class_format: answers?.class_format ?? ONBOARDING_DEFAULTS.class_format,
        subjects: answers?.subjects ?? [],
      },
    },
  })
})

settingsRouter.patch('/account', adminOnly, async (c) => {
  const account = c.get('account') as AccountContext
  const parsed = accountSettingsSchema.safeParse(await c.req.json().catch(() => null))
  if (!parsed.success || !Object.keys(parsed.data).length) {
    return c.json({ error: 'Check the highlighted settings and try again.', code: 'VALIDATION_ERROR' }, 400)
  }
  const { error } = await db.from('schools').update({ ...parsed.data, updated_at: new Date().toISOString() }).eq('id', account.id)
  if (error) return saveFailed(c, error, 'account_save')
  return c.json({ data: { saved: true } })
})

// CFG-T: the onboarding answers, editable. The account type is never changed here (02 ONB-02).
settingsRouter.patch('/teaching', adminOnly, async (c) => {
  const account = c.get('account') as AccountContext
  const parsed = teachingSchema.safeParse(await c.req.json().catch(() => null))
  if (!parsed.success || !Object.keys(parsed.data).length) {
    return c.json({ error: 'Check your answers and try again.', code: 'VALIDATION_ERROR' }, 400)
  }
  const existing = await loadTeaching(account.id)
  if (existing.error) return saveFailed(c, existing.error, 'teaching_load')
  const base = existing.data ?? resolveOnboardingAnswers({ use_defaults: true })
  const subjects = parsed.data.subjects
    ? parsed.data.subjects.filter((subject, index, all) => all.findIndex((other) => other.toLowerCase() === subject.toLowerCase()) === index)
    : undefined
  const { error } = existing.data
    ? await db.from('account_onboarding_answers').update({ ...parsed.data, ...(subjects ? { subjects } : {}), updated_at: new Date().toISOString() }).eq('school_id', account.id)
    : await db.from('account_onboarding_answers').insert({
      school_id: account.id,
      teaching_mode: base.teaching_mode,
      has_students: base.has_students,
      used_defaults: true,
      skipped_steps: [],
      answered_by: c.get('user').id,
      audience: parsed.data.audience ?? base.audience,
      class_format: parsed.data.class_format ?? base.class_format,
      subjects: subjects ?? [],
    })
  if (error) return saveFailed(c, error, 'teaching_save')
  return c.json({ data: { saved: true } })
})

// ---- CFG-S: change email ----

const emailChangeSchema = z.object({
  new_email: z.string().trim().toLowerCase().email().max(254),
  current_password: z.string().min(1).max(200),
}).strict()

const EMAIL_CHANGE_LIMIT = 8
const EMAIL_CHANGE_WINDOW_MS = 15 * 60_000
const emailChangeAttempts = new Map<string, number[]>()

function tooManyEmailChanges(personId: string, now = Date.now()) {
  // Drop people whose attempts have all aged out, so the map cannot grow without bound.
  for (const [id, attempts] of emailChangeAttempts) {
    if (!attempts.some((at) => now - at < EMAIL_CHANGE_WINDOW_MS)) emailChangeAttempts.delete(id)
  }
  const recent = (emailChangeAttempts.get(personId) || []).filter((at) => now - at < EMAIL_CHANGE_WINDOW_MS)
  recent.push(now)
  emailChangeAttempts.set(personId, recent)
  return recent.length > EMAIL_CHANGE_LIMIT
}

function isEmailTaken(error: { code?: string; message?: string; status?: number }) {
  return error.code === 'email_exists' || error.code === 'user_already_exists' || /already (been )?registered|already exists/i.test(error.message || '')
}

/**
 * "Change your email": checks the password, asks Supabase to email a link to
 * the new address, and sends the old address the NTF-112 notice. The reply is
 * the same whether or not the new address already has an account, so nobody
 * can use it to find out who is registered. The old address keeps working
 * until the new one is confirmed. Needs "Secure email change" off in Supabase
 * (supabase/config.toml), so the old address gets only Kanvise's own notice.
 */
settingsRouter.post('/email-change', anyone, async (c) => {
  const user = c.get('user')
  const isStudent = (c.get('account') as AccountContext).role === 'learner'
  const parsed = emailChangeSchema.safeParse(await c.req.json().catch(() => null))
  if (!parsed.success) return c.json({ error: 'Enter a valid email address.', code: 'VALIDATION_ERROR' }, 400)
  const profile = await db.from('user_profiles').select('email').eq('id', user.id).maybeSingle()
  if (profile.error) return unavailable(c, profile.error, 'email_change_lookup')
  const oldEmail = String(profile.data?.email || '').trim().toLowerCase()
  if (!oldEmail) return c.json({ error: "This account can't change its email here.", code: 'EMAIL_CHANGE_UNAVAILABLE' }, 400)
  if (parsed.data.new_email === oldEmail) return c.json({ error: 'That is already your email.', code: 'SAME_EMAIL' }, 400)
  if (tooManyEmailChanges(user.id)) return c.json({ error: 'Too many tries. Wait a few minutes and try again.', code: 'RATE_LIMITED' }, 429)

  // A separate client, so the person's session never touches the service-role client.
  const person = createClient(process.env.SUPABASE_URL!, process.env.SUPABASE_SERVICE_ROLE_KEY!, {
    auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false },
  })
  try {
    const signedIn = await person.auth.signInWithPassword({ email: oldEmail, password: parsed.data.current_password })
    if (signedIn.error || !signedIn.data.session) {
      const status = signedIn.error?.status
      if (status === 429) return c.json({ error: 'Too many tries. Wait a few minutes and try again.', code: 'RATE_LIMITED' }, 429)
      if (status && status >= 500) return c.json({ error: "We couldn't check your password. Try again.", code: 'EMAIL_CHANGE_UNAVAILABLE' }, 503)
      return c.json({ error: "That password isn't right.", code: 'WRONG_PASSWORD' }, 400)
    }
    const frontend = (process.env.FRONTEND_URL || '').replace(/\/$/, '')
    const changed = await person.auth.updateUser(
      { email: parsed.data.new_email },
      { emailRedirectTo: isStudent ? `${frontend}/dashboard/student/me?email=confirmed` : `${frontend}/dashboard/settings?section=security&email=confirmed` },
    )
    if (changed.error && !isEmailTaken(changed.error)) {
      console.error('settings.email_change_failed', { code: changed.error.code })
      return c.json({ error: "We couldn't send the link. Try again.", code: 'EMAIL_CHANGE_UNAVAILABLE' }, 503)
    }
  } catch (error) {
    console.error('settings.email_change_failed', { error: error instanceof Error ? error.message.slice(0, 200) : 'unknown' })
    return c.json({ error: "We couldn't send the link. Try again.", code: 'EMAIL_CHANGE_UNAVAILABLE' }, 503)
  } finally {
    await person.auth.signOut({ scope: 'local' }).catch(() => undefined)
  }

  try {
    await sendEmailChangeNotice({ oldEmail, requestId: randomUUID() })
  } catch (error) {
    // The change itself was asked for; a failed notice is logged, not shown.
    console.error('settings.email_change_notice_failed', { error: error instanceof Error ? error.message.slice(0, 200) : 'unknown' })
  }
  return c.json({ data: { requested: true } })
})

// ---- CFG-D: Data and privacy (06 STU-11) ----

// Tables that hold a student's own records, for the export and the counts.
// Only tables that erasure deletes are counted, so the numbers shown match what goes.
// Every read is limited to this account, because the student may belong to others.
const STUDENT_TABLES: Array<{ table: string; column: string; label: string }> = [
  { table: 'student_notes', column: 'student_id', label: 'notes' },
  { table: 'enrolments', column: 'student_id', label: 'courses' },
  { table: 'submissions', column: 'student_id', label: 'homework' },
  { table: 'mock_attempts', column: 'student_id', label: 'quizzes' },
]

// The export holds everything erasure deletes, plus attendance (kept, but about the student).
// Push subscriptions hold device keys, so only their ids are listed.
const EXPORT_TABLES: Array<{ table: string; column: string; columns?: string }> = [
  { table: 'student_details', column: 'student_id' },
  ...STUDENT_TABLES,
  { table: 'attendance_records', column: 'student_id' },
  { table: 'reviews', column: 'student_id' },
  { table: 'mock_attempt_grants', column: 'student_id' },
  { table: 'telegram_identities', column: 'user_id' },
  { table: 'push_subscriptions', column: 'user_id', columns: 'id' },
  { table: 'avatar_configs', column: 'user_id' },
]

type StudentRow = {
  id: string
  first_name: string
  last_name: string
  email: string | null
  phone: string | null
  timezone: string | null
  created_at: string
  supabase_auth_id: string | null
  school_id: string | null
  role: string | null
}

/**
 * A student of this account, found the way erase_student_data finds them: the
 * person whose home is this account, or anyone with an active or paused
 * learner membership here. The answer is the same whether or not the person
 * also belongs to other accounts.
 */
async function accountStudent(accountId: string, studentId: string): Promise<StudentRow | null> {
  if (!UUID_PATTERN.test(studentId)) return null
  const { data, error } = await db.from('user_profiles')
    .select('id, first_name, last_name, email, phone, timezone, created_at, supabase_auth_id, school_id, role')
    .eq('id', studentId).maybeSingle()
  if (error) throw error
  const profile = data as StudentRow | null
  if (!profile) return null
  if (profile.role === 'student' && profile.school_id === accountId) return profile
  const { data: memberships, error: membershipError } = await db.from('account_memberships')
    .select('id').eq('person_id', studentId).eq('school_id', accountId).eq('role', 'learner').in('status', ['active', 'suspended']).limit(1)
  if (membershipError) throw membershipError
  return (memberships || []).length > 0 ? profile : null
}

/** The person's own details as shown in the export. Never the sign-in id or the account pointers. */
const studentDetails = (row: StudentRow) => ({
  id: row.id,
  first_name: row.first_name,
  last_name: row.last_name,
  email: row.email,
  phone: row.phone,
  timezone: row.timezone,
  created_at: row.created_at,
})

const nameOf = (row: { first_name: string; last_name: string }) => `${row.first_name} ${row.last_name}`.trim()

const SEARCH_LIMIT = 8
// Each membership query is cut at this many rows before the merge sorts by name and keeps eight, so it is kept well above eight.
// The order below makes the cut the same on every call.
const MEMBER_QUERY_LIMIT = 200

settingsRouter.get('/data/students', adminOnly, async (c) => {
  const account = c.get('account') as AccountContext
  const term = String(c.req.query('q') || '').trim().replace(/\s+/g, ' ').slice(0, 100)
  if (term.length < 2) return c.json({ data: { students: [] } })
  const pattern = containsPattern(term)
  // Students whose home is this account, and students who have a learner membership here
  // (their home may be another account). Each source is limited to this account.
  const home = db.from('user_profiles')
    .select('id, first_name, last_name, email')
    .eq('school_id', account.id).eq('role', 'student').eq('is_active', true)
    .or(`first_name.ilike.${quoteFilter(pattern)},last_name.ilike.${quoteFilter(pattern)},email.ilike.${quoteFilter(pattern)}`)
    .order('first_name', { ascending: true }).limit(SEARCH_LIMIT)
  const members = (column: string) => db.from('account_memberships')
    .select('person:user_profiles!account_memberships_person_id_fkey!inner(id, first_name, last_name, email)')
    .eq('school_id', account.id).eq('role', 'learner').in('status', ['active', 'suspended'])
    .eq('person.is_active', true)
    .ilike(`person.${column}`, pattern)
    .order('joined_at', { ascending: false })
    .order('person_id', { ascending: true })
    .limit(MEMBER_QUERY_LIMIT)
  const [homeResult, ...memberResults] = await Promise.all([home, members('first_name'), members('last_name'), members('email')])
  const failed = [homeResult, ...memberResults].find((result: any) => result.error)
  if (failed) return unavailable(c, failed.error, 'student_search')
  const found = new Map<string, { id: string; first_name: string; last_name: string; email: string | null }>()
  for (const row of (homeResult.data || []) as any[]) found.set(row.id, row)
  for (const result of memberResults) {
    for (const row of (result.data || []) as any[]) {
      const person = Array.isArray(row.person) ? row.person[0] : row.person
      if (person && !found.has(person.id)) found.set(person.id, person)
    }
  }
  const students = [...found.values()]
    .sort((left, right) => (left.first_name || '').localeCompare(right.first_name || ''))
    .slice(0, SEARCH_LIMIT)
  return c.json({ data: { students: students.map((row) => ({ id: row.id, name: nameOf(row), email: row.email })) } })
})

/** A value for a PostgREST `or()` filter, quoted so commas and parentheses in typed text stay literal. */
function quoteFilter(value: string) {
  return `"${value.replace(/\\/g, '\\\\').replace(/"/g, '\\"')}"`
}

async function countRows(table: string, column: string, id: string, accountId: string) {
  const { count, error } = await db.from(table).select('id', { count: 'exact', head: true }).eq(column, id).eq('school_id', accountId)
  if (error) throw error
  return (count as number | null) ?? 0
}

settingsRouter.get('/data/students/:id/preview', adminOnly, async (c) => {
  const account = c.get('account') as AccountContext
  try {
    const student = await accountStudent(account.id, c.req.param('id') as string)
    if (!student) return c.json({ error: "We couldn't find that student.", code: 'NOT_FOUND' }, 404)
    const counts: Record<string, number> = {}
    for (const entry of STUDENT_TABLES) {
      counts[entry.label] = await countRows(entry.table, entry.column, student.id, account.id)
    }
    return c.json({ data: { student: { id: student.id, name: nameOf(student) }, counts } })
  } catch (error) {
    return unavailable(c, error, 'student_preview')
  }
})

// "Export Casey's data first": everything held about the student, as one JSON file.
settingsRouter.get('/data/students/:id/export', adminOnly, async (c) => {
  const account = c.get('account') as AccountContext
  try {
    const student = await accountStudent(account.id, c.req.param('id') as string)
    if (!student) return c.json({ error: "We couldn't find that student.", code: 'NOT_FOUND' }, 404)
    const out: Record<string, unknown> = { exported_at: new Date().toISOString(), student: studentDetails(student) }
    // A table that cannot be read fails the whole export, so a file that looks complete never leaves data out.
    for (const entry of EXPORT_TABLES) {
      const { data, error } = await db.from(entry.table).select(entry.columns || '*').eq(entry.column, student.id).eq('school_id', account.id).limit(5000)
      if (error) throw error
      out[entry.table] = data || []
    }
    c.header('Content-Disposition', 'attachment; filename="student-data.json"')
    c.header('Cache-Control', 'no-store')
    return c.json(out)
  } catch (error) {
    return unavailable(c, error, 'student_export')
  }
})

// NTF-115: queue preparation rather than claiming that the synchronous legacy
// download is the ready export. The SQL function inserts the request and its
// durable job together, so a successful response cannot lose the work item.
settingsRouter.post('/data/students/:id/export', adminOnly, async (c) => {
  const account = c.get('account') as AccountContext
  try {
    const student = await accountStudent(account.id, c.req.param('id') as string)
    if (!student) return c.json({ error: "We couldn't find that student.", code: 'NOT_FOUND' }, 404)
    const { data: exportId, error } = await db.rpc('request_data_export', {
      p_school_id: account.id,
      p_requester_id: c.get('user').id,
      p_student_id: student.id,
    })
    if (error || !exportId) return unavailable(c, error || new Error('missing export id'), 'student_export_request')
    return c.json({ data: { requested: true, export_id: String(exportId), expires_in_days: DATA_EXPORT_TTL_DAYS } }, 202)
  } catch (error) {
    return unavailable(c, error, 'student_export_request')
  }
})

// The emailed link carries only the request UUID; it still requires the
// verified requester and active account. A different signed-in person receives
// the same not-found response as an expired or unknown export.
settingsRouter.get('/data/exports/:exportId', adminOnly, async (c) => {
  const account = c.get('account') as AccountContext
  const exportId = c.req.param('exportId')
  if (typeof exportId !== 'string' || !UUID_PATTERN.test(exportId)) return c.json({ error: 'This export link has expired.', code: 'EXPORT_EXPIRED' }, 410)
  const { data: request, error } = await db.from('data_export_requests')
    .select('id, status, file_key, expires_at')
    .eq('school_id', account.id).eq('requester_id', c.get('user').id)
    .eq('id', exportId).maybeSingle()
  if (error) return unavailable(c, error, 'student_export_download')
  if (!request || (request.expires_at && new Date(request.expires_at).getTime() <= Date.now())) {
    return c.json({ error: 'This export link has expired.', code: 'EXPORT_EXPIRED' }, 410)
  }
  if (request.status === 'pending') return c.json({ error: 'Your export is still being prepared.', code: 'EXPORT_PENDING', retryable: true }, 202)
  if (request.status !== 'ready' || !request.file_key) return c.json({ error: "We couldn't prepare that export. Request a new one.", code: 'EXPORT_UNAVAILABLE' }, 503)
  try {
    const url = await createPresignedDownload(request.file_key, account.id, DATA_EXPORT_TTL_DAYS * 24 * 60 * 60, {
      responseCacheControl: 'private, no-store',
      responseContentDisposition: 'attachment; filename="kanvise-export.json"',
    })
    return c.json({ data: { url } })
  } catch (downloadError) {
    return unavailable(c, downloadError, 'student_export_download')
  }
})

const deleteSchema = z.object({ confirm_name: z.string().trim().min(1).max(200) }).strict()

settingsRouter.post('/data/students/:id/delete', adminOnly, async (c) => {
  const account = c.get('account') as AccountContext
  const parsed = deleteSchema.safeParse(await c.req.json().catch(() => null))
  if (!parsed.success) return c.json({ error: "Type the student's name to confirm.", code: 'VALIDATION_ERROR' }, 400)
  let student
  try {
    student = await accountStudent(account.id, c.req.param('id') as string)
  } catch (error) {
    return unavailable(c, error, 'student_delete_lookup')
  }
  if (!student) return c.json({ error: "We couldn't find that student.", code: 'NOT_FOUND' }, 404)
  if (parsed.data.confirm_name.toLowerCase() !== nameOf(student).toLowerCase()) {
    return c.json({ error: "That isn't the student's name. Type it as shown.", code: 'NAME_MISMATCH' }, 400)
  }
  const { data, error } = await db.rpc('erase_student_data', {
    p_school_id: account.id,
    p_student_id: student.id,
    p_deleted_by: c.get('user').id,
  })
  // A function that answers without counts did not erase anything (for example an older version that refuses), so it is never reported as done.
  if (error || !data?.found || !data.counts) return saveFailed(c, error, 'student_delete')
  // Topic statuses, their history and proposals are not in erase_student_data's list
  // (the profile is updated, not deleted, so no cascade runs). Idempotent, so a retry is safe.
  const { error: courseError } = await db.rpc('erase_student_course_data', { p_school_id: account.id, p_student_id: student.id })
  if (courseError) return saveFailed(c, courseError, 'student_course_data_delete')
  // Lesson rows (who was on a lesson) are student-keyed too, and no cascade runs for the same reason.
  const { error: lessonError } = await db.rpc('erase_student_lesson_data', { p_school_id: account.id, p_student_id: student.id })
  if (lessonError) return saveFailed(c, lessonError, 'student_lesson_data_delete')
  if (data.supabase_auth_id) {
    // Nothing else in Kanvise depends on this person, so the sign-in goes too.
    const { error: authError } = await supabase.auth.admin.deleteUser(data.supabase_auth_id)
    if (authError && authError.status !== 404) {
      // The data is already gone; the sign-in is removed by hand if this fails.
      console.error('settings.student_sign_in_delete_failed', { code: authError.code, auth_user_id: data.supabase_auth_id })
    }
    // The person is gone from Kanvise, so their analytics person, events and
    // recordings go too. A person who stays in another account keeps theirs.
    const analyticsResult = await deleteAnalyticsPerson(data.supabase_auth_id)
    if (analyticsResult === 'failed') console.error('settings.student_analytics_delete_failed', { auth_user_id: data.supabase_auth_id })
  } else {
    // The person stays in another account. Their sign-in stays, and its account hint must not
    // keep pointing at this one. The tutor sees the same answer either way.
    await syncSignInHint('settings', student.supabase_auth_id, data.remaining_school_id ?? null)
  }
  // A student with no sign-in is known to analytics by their profile id (a link student or booking guest). Once nothing
  // else keeps their profile, that person goes too.
  if (!student.supabase_auth_id && !data.remaining_school_id) {
    const analyticsResult = await deleteAnalyticsPerson(student.id)
    if (analyticsResult === 'failed') console.error('settings.student_analytics_delete_failed', { person_id: student.id })
  }
  // The avatar belongs to the shared profile, and an older database function counted it only when the profile was cleared.
  // Leaving it out keeps every value in the answer the same whether or not the person is in another account.
  const counts = Object.fromEntries(Object.entries(data.counts as Record<string, number>).filter(([table]) => table !== 'avatar_configs'))
  return c.json({ data: { deleted: true, counts } })
})
