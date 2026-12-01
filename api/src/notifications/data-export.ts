import { createHash } from 'node:crypto'
import { sendDataExportReadyNotice } from '../emails/send-data-export-ready-notice'
import { supabase } from '../lib/supabase'
import { buildPrivateFileKey, uploadPrivateObject } from '../storage/r2'

export const DATA_EXPORT_READY_JOB = 'prepare_data_export'
export const DATA_EXPORT_TTL_DAYS = 7
const db = supabase as any
const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i

const EXPORT_TABLES: Array<{ table: string; column: string; columns?: string }> = [
  { table: 'student_details', column: 'student_id' },
  { table: 'student_notes', column: 'student_id' },
  { table: 'enrolments', column: 'student_id' },
  { table: 'submissions', column: 'student_id' },
  { table: 'mock_attempts', column: 'student_id' },
  { table: 'attendance_records', column: 'student_id' },
  { table: 'reviews', column: 'student_id' },
  { table: 'mock_attempt_grants', column: 'student_id' },
  { table: 'telegram_identities', column: 'user_id' },
  { table: 'push_subscriptions', column: 'user_id', columns: 'id' },
  { table: 'avatar_configs', column: 'user_id' },
]

export function hashExportToken(token: string) {
  return createHash('sha256').update(token).digest('hex')
}

async function accountStudent(schoolId: string, studentId: string) {
  if (!UUID_PATTERN.test(studentId)) return null
  const { data: profile, error } = await db.from('user_profiles')
    .select('id, first_name, last_name, email, phone, timezone, created_at, role, school_id')
    .eq('id', studentId).maybeSingle()
  if (error) throw error
  if (!profile) return null
  if (profile.role === 'student' && profile.school_id === schoolId) return profile
  const { data: memberships, error: membershipError } = await db.from('account_memberships')
    .select('id').eq('person_id', studentId).eq('school_id', schoolId).eq('role', 'learner')
    .in('status', ['active', 'suspended']).limit(1)
  if (membershipError) throw membershipError
  return memberships?.length ? profile : null
}

export async function buildStudentExport(schoolId: string, studentId: string) {
  const student = await accountStudent(schoolId, studentId)
  if (!student) throw new Error('STUDENT_NOT_FOUND')
  const out: Record<string, unknown> = {
    exported_at: new Date().toISOString(),
    student: {
      id: student.id,
      first_name: student.first_name,
      last_name: student.last_name,
      email: student.email,
      phone: student.phone,
      timezone: student.timezone,
      created_at: student.created_at,
    },
  }
  for (const entry of EXPORT_TABLES) {
    const { data, error } = await db.from(entry.table).select(entry.columns || '*')
      .eq(entry.column, student.id).eq('school_id', schoolId).limit(5000)
    if (error) throw error
    out[entry.table] = data || []
  }
  return { out, email: String(student.email || '').trim().toLowerCase() }
}

export async function prepareDataExport(payload: { exportId: string; schoolId: string; exportToken: string }) {
  const { data: request, error: requestError } = await db.from('data_export_requests')
    .select('id, school_id, requester_id, student_id, status, file_key')
    .eq('id', payload.exportId).maybeSingle()
  if (requestError) throw requestError
  if (!request) throw new Error('DATA_EXPORT_REQUEST_NOT_FOUND')
  if (request.status !== 'ready') {
    const built = await buildStudentExport(request.school_id, request.student_id)
    if (!built.email) throw new Error('DATA_EXPORT_REQUESTER_EMAIL_MISSING')
    const fileKey = buildPrivateFileKey(request.school_id, 'data_export', request.id, 'json', request.id)
    await uploadPrivateObject({
      fileKey,
      schoolId: request.school_id,
      body: Buffer.from(JSON.stringify(built.out), 'utf8'),
      contentType: 'application/json',
    })
    const { error: updateError } = await db.from('data_export_requests').update({
      status: 'ready', file_key: fileKey, ready_at: new Date().toISOString(), error: null,
    }).eq('id', request.id).eq('status', 'pending')
    if (updateError) throw updateError
  }
  const { data: requester, error: requesterError } = await db.from('user_profiles')
    .select('email').eq('id', request.requester_id).maybeSingle()
  if (requesterError) throw requesterError
  if (!requester?.email) throw new Error('DATA_EXPORT_REQUESTER_EMAIL_MISSING')
  await sendDataExportReadyNotice({
    email: requester.email,
    exportToken: payload.exportToken,
    exportId: request.id,
  })
}
