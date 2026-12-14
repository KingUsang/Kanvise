import { supabase } from '../lib/supabase'
import { sendEmail } from '../emails/provider-router'
import { getEmailConfig } from '../emails/config'
import { renderEmail } from '../emails/render-email'
import { buildUnsubscribeLinks } from '../emails/footer'
import { DEFAULT_ACCOUNT_TIME_ZONE } from '../emails/format-email-time'
import { issueUnsubscribeToken } from '../notifications/unsubscribe'
import { holdSentClaim, retryWrite } from '../lib/retry-write'
import { decideNudge, localTime, NUDGE_STEPS, type NudgeStep, type SentNudge, type TutorFacts } from './nudge-rules'
import { MODEL_LESSON_FILTER } from '../lib/one-off-lessons'

const db = supabase as any
const MAX_ATTEMPTS = 5
const BATCH_SIZE = 500
const WEEK = 7 * 24 * 60 * 60 * 1000
const UPCOMING_STATUSES = ['scheduled', 'starting', 'ready', 'live']

const LINKS: Record<NudgeStep, string> = {
  setup_questions: '/onboarding',
  first_lesson: '/dashboard/lessons?new=1',
  classroom_check: '/class/test',
  next_lesson: '/dashboard/lessons?new=1',
  your_week: '/dashboard/lessons',
}

type Membership = { school_id: string; person_id: string; role: 'admin' | 'tutor' }
type Person = { id: string; email: string | null; first_name: string | null; timezone: string | null; created_at: string; is_active: boolean | null }

function read<T>(result: { data: T; error: unknown }): T {
  if (result.error) throw result.error
  return result.data
}

function safeTimeZone(value: string | null) {
  try {
    if (value) {
      new Intl.DateTimeFormat('en-US', { timeZone: value })
      return value
    }
  } catch {
    // An unknown zone falls back to the launch timezone.
  }
  return DEFAULT_ACCOUNT_TIME_ZONE
}

/** What this tutor has done. An owner's facts cover the account; a tutor's, their own lessons. */
async function loadFacts(membership: Membership, now: Date): Promise<TutorFacts> {
  const { school_id: schoolId, person_id: personId } = membership
  const owner = membership.role === 'admin'
  const lessons = () => {
    const query = db.from('live_classes').select('scheduled_at').eq('school_id', schoolId).or(MODEL_LESSON_FILTER)
    return owner ? query : query.eq('tutor_id', personId)
  }
  const [upcoming, held, answers, tour, presence] = await Promise.all([
    lessons().in('status', UPCOMING_STATUSES).gte('scheduled_at', new Date(now.getTime() - 60 * 60 * 1000).toISOString()).order('scheduled_at', { ascending: true }).limit(100),
    lessons().eq('status', 'completed').order('scheduled_at', { ascending: false }).limit(1),
    db.from('account_onboarding_answers').select('classroom_checked_at').eq('school_id', schoolId).maybeSingle(),
    db.from('onboarding_tour_state').select('classroom_checked_at').eq('school_id', schoolId).eq('person_id', personId).maybeSingle(),
    db.from('lesson_presence').select('person_id').eq('school_id', schoolId).eq('person_id', personId).limit(1),
  ])
  const upcomingRows = read<Array<{ scheduled_at: string }>>(upcoming) ?? []
  const lastHeld = (read<Array<{ scheduled_at: string }>>(held) ?? [])[0]?.scheduled_at ?? null
  const answerRow = read<{ classroom_checked_at: string | null } | null>(answers)
  const tourRow = read<{ classroom_checked_at: string | null } | null>(tour)
  return {
    owner,
    answeredQuestions: Boolean(answerRow),
    upcomingLessons: upcomingRows.length,
    upcomingThisWeek: upcomingRows.filter((row) => Date.parse(row.scheduled_at) <= now.getTime() + WEEK).length,
    heldLessons: lastHeld ? 1 : 0,
    lastHeldAt: lastHeld,
    classroomChecked: Boolean(tourRow?.classroom_checked_at || answerRow?.classroom_checked_at || (read<unknown[]>(presence) ?? []).length),
  }
}

/**
 * Runs hourly. `dryRun` logs who would get what and writes nothing.
 * One email per person per local day, whatever else happens: the delivery key
 * is the person and the date.
 */
export async function runEarlyAccessNudgeJob({ dryRun = false, now = new Date() } = {}) {
  const memberships = read<Membership[]>(await db.from('account_memberships')
    .select('school_id, person_id, role')
    .eq('status', 'active').in('role', ['admin', 'tutor'])
    .order('joined_at', { ascending: true }).limit(BATCH_SIZE)) ?? []
  if (!memberships.length) return

  const personIds = [...new Set(memberships.map((m) => m.person_id))]
  const people = new Map((read<Person[]>(await db.from('user_profiles')
    .select('id, email, first_name, timezone, created_at, is_active').in('id', personIds)) ?? []).map((p) => [p.id, p]))
  // If the switches can't be read this throws, so nobody who said no is emailed.
  const unsubscribed = new Set((read<Array<{ person_id: string }>>(await db.from('notification_preferences')
    .select('person_id').in('person_id', personIds).is('school_id', null).eq('row_key', 'kanvise_tips').eq('email_on', false)) ?? [])
    .map((row) => row.person_id))

  // Only the earliest admin of an account is its owner; other admins get nothing.
  const ownedSchools = new Set<string>()
  const eligible = memberships.filter((m) => {
    if (m.role !== 'admin') return true
    if (ownedSchools.has(m.school_id)) return false
    ownedSchools.add(m.school_id)
    return true
  })

  const done = new Set<string>()
  for (const membership of eligible) {
    const person = people.get(membership.person_id)
    if (!person?.email || person.is_active === false || unsubscribed.has(person.id) || done.has(person.id)) continue
    try {
      if (await nudge(membership, person, { dryRun, now })) done.add(person.id)
    } catch (error) {
      console.error('nudge.failed', { personId: person.id, error })
    }
  }
}

async function nudge(membership: Membership, person: Person, { dryRun, now }: { dryRun: boolean; now: Date }) {
  const email = person.email as string
  const timeZone = safeTimeZone(person.timezone)
  const today = localTime(now, timeZone).date

  const sent = read<Array<{ event_type: string; sent_at: string }>>(await db.from('email_deliveries')
    .select('event_type, sent_at').like('idempotency_key', `nudge:${person.id}:%`).eq('status', 'sent')) ?? []
  const history: SentNudge[] = sent.flatMap((row) => {
    const step = NUDGE_STEPS.find((candidate) => row.event_type === `nudge_${candidate}`)
    return step ? [{ step, sentAt: row.sent_at }] : []
  })

  const facts = await loadFacts(membership, now)
  const decision = decideNudge({ facts, history, now, timeZone, accountCreatedAt: person.created_at })
  if (!decision) return false

  // A day with a lesson reminder or any other Kanvise email needs no nudge on top.
  const recent = read<Array<{ sent_at: string }>>(await db.from('email_deliveries')
    .select('sent_at').eq('recipient_email', email).eq('status', 'sent')
    .gte('sent_at', new Date(now.getTime() - 24 * 60 * 60 * 1000).toISOString())) ?? []
  if (recent.some((row) => localTime(new Date(row.sent_at), timeZone).date === today)) return false

  if (dryRun) {
    console.info('nudge.dry_run', { personId: person.id, step: decision.step, angle: decision.angle })
    return true
  }

  const key = `nudge:${person.id}:${today}`
  const event = `nudge_${decision.step}`
  read(await db.from('email_deliveries').upsert(
    { idempotency_key: key, event_type: event, recipient_email: email },
    { onConflict: 'idempotency_key', ignoreDuplicates: true },
  ))
  const existing = read<{ attempt_count: number } | null>(await db.from('email_deliveries')
    .select('attempt_count').eq('idempotency_key', key).maybeSingle())
  if (existing && existing.attempt_count >= MAX_ATTEMPTS) return false
  if (!read(await db.rpc('claim_email_delivery', { p_key: key, p_lease_seconds: 600 }))) return false

  let providerAccepted = false
  try {
    const config = getEmailConfig()
    const frontendUrl = (process.env.FRONTEND_URL || 'https://kanvise.com').replace(/\/$/, '')
    const token = await issueUnsubscribeToken({ personId: person.id, schoolId: null, rowKey: 'kanvise_tips' })
    const rendered = await renderEmail('early_access_nudge', {
      firstName: person.first_name || 'there',
      step: decision.step,
      angle: decision.angle,
      lessonCount: facts.upcomingThisWeek,
      actionUrl: `${frontendUrl}${LINKS[decision.step]}`,
    }, config.logoUrl, { unsubscribe: buildUnsubscribeLinks(token) })

    const result = await sendEmail({
      from: config.from,
      to: [email],
      subject: rendered.subject,
      html: rendered.html,
      text: rendered.text,
      replyTo: config.replyTo,
      headers: rendered.headers,
    }, { event, idempotencyKey: key })
    providerAccepted = true

    const recorded = await retryWrite(async () => {
      const at = new Date().toISOString()
      read(await db.from('email_deliveries').update({
        status: 'sent', delivery_state: 'accepted', delivery_state_at: at, provider_message_id: result.id,
        sent_at: at, last_error: null, claimed_until: null, updated_at: at,
      }).eq('idempotency_key', key))
    })
    if (!recorded) {
      console.error('nudge.sent_state_write_failed', { key })
      await holdSentClaim('email_deliveries', key)
    }
    return true
  } catch (error) {
    if (!providerAccepted) {
      const message = (error instanceof Error ? error.message : 'Unknown nudge delivery error').slice(0, 500)
      const at = new Date().toISOString()
      read(await db.from('email_deliveries').update({
        status: 'failed', delivery_state: 'failed', delivery_state_at: at, last_error: message, delivery_error: message, claimed_until: null, updated_at: at,
      }).eq('idempotency_key', key))
    }
    throw error
  }
}
