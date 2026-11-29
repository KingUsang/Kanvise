import { supabase } from './supabase'
import { getEmailConfig } from '../emails/config'
import { sendEmail } from '../emails/provider-router'
import { firstNames, type ClassroomLesson } from './lesson-classroom'

/*
 * Report a concern (07 CR-13). It is sent by email to the chosen people, with the lesson, the time and who sent it. It is
 * not shown to anyone in the lesson and the lesson keeps running. A concern a student raises never reaches the tutor.
 */

const db = supabase as any

export type ConcernTarget = 'admins' | 'support'
export type Reporter = { id: string; role: 'tutor' | 'admin' | 'student' }

const supportEmail = () => process.env.SUPPORT_EMAIL?.trim() || 'hello@kanvise.com'
const escapeHtml = (value: string) => value.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;').replace(/'/g, '&#39;')

/** The agency's admins who can read it. Never the sender, and never the lesson's tutor when a student raised it. */
export async function concernAdmins(schoolId: string, excludeIds: string[]): Promise<string[]> {
  const { data, error } = await db.from('account_memberships').select('person_id').eq('school_id', schoolId).eq('role', 'admin').eq('status', 'active')
  if (error) throw error
  const ids = [...new Set((data || []).map((row: { person_id: string }) => row.person_id))].filter((id) => !excludeIds.includes(id as string)) as string[]
  if (ids.length === 0) return []
  const { data: people, error: peopleError } = await db.from('user_profiles').select('email').in('id', ids)
  if (peopleError) throw peopleError
  return (people || []).map((row: { email: string | null }) => row.email).filter((email: string | null): email is string => Boolean(email))
}

export async function sendConcern(input: { lesson: ClassroomLesson; reporter: Reporter; text: string; sendTo: ConcernTarget; reportId: string }) {
  const { lesson, reporter } = input
  // The tutor never learns of a student's concern. Admins who are the sender are left out so nobody mails themselves.
  const admins = input.sendTo === 'admins' ? await concernAdmins(lesson.school_id, reporter.role === 'student' ? [lesson.tutor_id] : [reporter.id]) : []
  const toSupport = input.sendTo === 'support' || admins.length === 0
  const to = toSupport ? [supportEmail()] : admins
  const names = await firstNames([reporter.id])
  const when = new Intl.DateTimeFormat('en-GB', { dateStyle: 'medium', timeStyle: 'short', timeZone: lesson.timezone || 'UTC' }).format(new Date(lesson.scheduled_at))
  const who = names.get(reporter.id) || 'Someone'
  const config = getEmailConfig()
  const lines = [`Lesson: ${lesson.title}`, `Time: ${when}`, `Sent by: ${who} (${reporter.role})`, '', input.text]
  await sendEmail({
    from: config.from, to, subject: `Concern raised in a lesson: ${lesson.title}`,
    html: lines.map((line) => `<p>${escapeHtml(line) || '&nbsp;'}</p>`).join(''), text: lines.join('\n'),
  }, { event: 'lesson_concern', idempotencyKey: `lesson-concern:${input.reportId}` })
  return { sent_to: toSupport ? ('support' as const) : ('admins' as const) }
}
