import { Hono } from 'hono'
import { z } from 'zod'
import { supabase } from '../lib/supabase'
import {
  accountContextMiddleware,
  jwtVerificationMiddleware,
  profileResolutionMiddleware,
} from '../middleware/auth'
import { isReservedSchoolSlug, schoolSlugCandidates } from '../lib/school-profile'
import { ensureSampleCourse } from '../lib/sample-course'
import { defaultLessonMinutes, onboardingBodySchema, resolveOnboardingAnswers, SKIPPABLE_STEPS, type Audience } from '../lib/onboarding'
import type { AccountContext, AppVariables } from '../types'
import { loadTourState, saveTourState, TOUR_EVENTS, tourEventPatch, tourKind } from '../lib/onboarding-tour'
import { trackForProfile } from '../lib/analytics'
import { MODEL_LESSON_FILTER } from '../lib/one-off-lessons'

export const onboardingRouter = new Hono<{ Variables: AppVariables }>()

onboardingRouter.use('*', jwtVerificationMiddleware)
onboardingRouter.use('*', profileResolutionMiddleware)
onboardingRouter.use('*', accountContextMiddleware)

const db = supabase as any
const unavailable = (c: any) => c.json({ error: 'We could not load your setup right now. Please try again.', code: 'ONBOARDING_UNAVAILABLE' }, 503)

/**
 * Only the admin who created the account answers the questions and sees the
 * checklist (02 Permissions): the earliest active admin membership. Invited
 * tutors and admins only read the account's answers.
 */
async function isAccountOwner(account: AccountContext, personId: string): Promise<boolean | null> {
  if (account.role !== 'admin') return false
  const { data, error } = await db
    .from('account_memberships')
    .select('person_id')
    .eq('school_id', account.id)
    .eq('role', 'admin')
    .eq('status', 'active')
    .order('joined_at', { ascending: true })
    .order('person_id', { ascending: true })
    .limit(1)
    .maybeSingle()
  if (error) return null
  return data?.person_id === personId
}

async function loadAnswers(schoolId: string) {
  const { data, error } = await db
    .from('account_onboarding_answers')
    .select('teaching_mode, audience, class_format, subjects, has_students, used_defaults, skipped_steps')
    .eq('school_id', schoolId)
    .maybeSingle()
  return { answers: data ?? null, error }
}

async function loadAccountType(schoolId: string) {
  const { data, error } = await db.from('schools').select('account_type').eq('id', schoolId).maybeSingle()
  return { accountType: data?.account_type === 'independent' ? 'independent' : 'centre', error }
}

// ONB-02..ONB-10: the account's answers. Everyone in the account can read them
// (an invited tutor inherits them); `needs_onboarding` is true only for the owner.
onboardingRouter.get('/', async (c) => {
  const user = c.get('user')
  const account = c.get('account') as AccountContext
  const [owner, loaded, type] = await Promise.all([isAccountOwner(account, user.id), loadAnswers(account.id), loadAccountType(account.id)])
  if (owner === null || loaded.error || type.error) return unavailable(c)
  const answers = loaded.answers
  return c.json({
    data: {
      is_owner: owner,
      account_type: type.accountType,
      needs_onboarding: owner && !answers,
      answers,
      defaults: answers ? { lesson_minutes: defaultLessonMinutes(answers.audience as Audience) } : null,
    },
  })
})

// ONB-08: save the answers. Unanswered questions take the ONB-09 defaults.
onboardingRouter.put('/', async (c) => {
  const user = c.get('user')
  const account = c.get('account') as AccountContext
  const owner = await isAccountOwner(account, user.id)
  if (owner === null) return unavailable(c)
  if (!owner) return c.json({ error: 'Only the person who created this account can answer these questions', code: 'INSUFFICIENT_ROLE' }, 403)

  const parsed = onboardingBodySchema.safeParse(await c.req.json().catch(() => null))
  if (!parsed.success) {
    const field = parsed.error.issues[0]?.path[0]
    return c.json({ error: field === 'agency_name' ? "Add your agency's name." : 'Check your answers and try again', code: field === 'agency_name' ? 'INVALID_AGENCY_NAME' : 'VALIDATION_ERROR' }, 400)
  }
  const body = parsed.data
  const resolved = resolveOnboardingAnswers(body)
  if (resolved.teaching_mode === 'team' && !body.use_defaults && !body.agency_name) {
    return c.json({ error: "Add your agency's name.", code: 'INVALID_AGENCY_NAME' }, 400)
  }

  // A repeat save keeps any step the owner already skipped.
  const existing = await loadAnswers(account.id)
  if (existing.error) return unavailable(c)
  const { error } = await db.from('account_onboarding_answers').upsert({
    school_id: account.id,
    ...resolved,
    skipped_steps: existing.answers?.skipped_steps ?? [],
    answered_by: user.id,
    updated_at: new Date().toISOString(),
  }, { onConflict: 'school_id' })
  if (error) {
    console.error('[onboarding] Saving answers failed', { code: error.code })
    return unavailable(c)
  }

  // ONB-06 "Not yet" (or skipped): the sample course is created now. A failure
  // here never fails the save; the Courses page creates it on its first visit.
  if (resolved.has_students === false) {
    try {
      await ensureSampleCourse(account.id, user.id)
    } catch (sampleError) {
      console.error('[onboarding] Creating the sample course failed', { code: (sampleError as any)?.code })
    }
  }

  // ONB-07: a team's name is what tutors and students see.
  let nameSaved = true
  if (resolved.teaching_mode === 'team' && body.agency_name && !body.use_defaults) {
    const type = await loadAccountType(account.id)
    // Sign-up always creates an independent account. Choosing "With a team" on the
    // very first save turns it into an agency; a later save never converts it.
    const firstSave = !existing.answers
    const becomesAgency = !type.error && type.accountType === 'independent' && firstSave
    if (!type.error && (type.accountType === 'centre' || becomesAgency)) {
      const { error: nameError } = await db.from('schools').update(becomesAgency ? { name: body.agency_name, account_type: 'centre' } : { name: body.agency_name }).eq('id', account.id)
      if (nameError) {
        console.error('[onboarding] Agency name update failed', { code: nameError.code })
        nameSaved = false
      } else if (becomesAgency) {
        // The independent account it started as marked the owner as teaching. An agency
        // owner only teaches after choosing Add me as a tutor (19 TM-10).
        const { error: teachError } = await db.from('account_memberships').update({ can_teach: false }).eq('school_id', account.id).eq('person_id', user.id).eq('role', 'admin')
        if (teachError) console.error('[onboarding] Clearing the owner teaching flag failed', { code: teachError.code })
      }
    }
  }

  trackForProfile('setup_completed', user.id, {
    account_id: account.id, teaching_mode: resolved.teaching_mode ?? null, used_defaults: Boolean(resolved.used_defaults),
  })
  return c.json({ data: { saved: true, name_saved: nameSaved, used_defaults: resolved.used_defaults } })
})

// ONB-12: Create another account. The person is signed in already, so nothing
// else is asked. Nothing is created until the answers are sent, so cancelling
// the flow creates nothing. The new account's owner is the person (admin).
onboardingRouter.post('/another-account', async (c) => {
  const user = c.get('user')
  const account = c.get('account') as AccountContext
  if (account.membershipRole === 'learner') return c.json({ error: 'Students cannot create an account', code: 'INSUFFICIENT_ROLE' }, 403)

  const parsed = onboardingBodySchema.safeParse(await c.req.json().catch(() => null))
  if (!parsed.success) {
    const field = parsed.error.issues[0]?.path[0]
    return c.json({ error: field === 'agency_name' ? "Add your agency's name." : 'Check your answers and try again', code: field === 'agency_name' ? 'INVALID_AGENCY_NAME' : 'VALIDATION_ERROR' }, 400)
  }
  const body = parsed.data
  const resolved = resolveOnboardingAnswers(body)
  const team = resolved.teaching_mode === 'team'
  if (team && !body.use_defaults && !body.agency_name) return c.json({ error: "Add your agency's name.", code: 'INVALID_AGENCY_NAME' }, 400)

  // An agency uses the name from ONB-07; an independent tutor, their own name.
  const personName = `${user.first_name || ''} ${user.last_name || ''}`.trim()
  const name = team ? (body.agency_name ?? '') : personName
  if (!name) return c.json({ error: 'Add a name for the account.', code: 'INVALID_NAME' }, 400)
  const accountType = team ? 'centre' : 'independent'

  let school: { id: string; name: string } | null = null
  let failure: { code?: string } | null = null
  for (const slug of schoolSlugCandidates(name)) {
    if (!slug || !/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(slug) || isReservedSchoolSlug(slug)) continue
    const { data, error } = await db.rpc('create_additional_account', {
      p_person_id: user.id,
      p_name: name,
      p_account_type: accountType,
      p_slug: slug,
      p_answers: resolved,
    })
    failure = error
    school = data?.school ?? null
    if (!error || error.code !== '23505') break
  }
  if (!school) {
    console.error('[onboarding] Creating another account failed', { code: failure?.code })
    return c.json({ error: "We couldn't create your account. Try again.", code: 'ACCOUNT_CREATE_UNAVAILABLE' }, 503)
  }
  return c.json({ data: { school: { id: school.id, name: school.name } } }, 201)
})

async function countRows(table: string, schoolId: string, filter?: (query: any) => any) {
  let query = db.from(table).select('*', { count: 'exact', head: true }).eq('school_id', schoolId)
  if (filter) query = filter(query)
  const { count, error } = await query
  return error ? null : (count ?? 0)
}

// Teaching in a real classroom proves the camera and microphone as well as the test room does, so it ticks the same step.
async function hasTaughtInClassroom(schoolId: string, personId: string) {
  return Boolean(await countRows('lesson_presence', schoolId, (q) => q.eq('person_id', personId)))
}

// SET-01, SET-02: what the checklist is worked out from. Rows are decided in
// the web app; this returns the facts. Invited tutors and admins have no list.
onboardingRouter.get('/setup', async (c) => {
  const user = c.get('user')
  const account = c.get('account') as AccountContext
  const owner = await isAccountOwner(account, user.id)
  if (owner === null) return unavailable(c)
  if (!owner) return c.json({ data: { eligible: false } })

  const [loaded, type] = await Promise.all([loadAnswers(account.id), loadAccountType(account.id)])
  if (loaded.error || type.error) return unavailable(c)
  // An account that never answered the questions has no checklist.
  if (!loaded.answers) return c.json({ data: { eligible: false } })

  const [students, courses, coursePlans, lessons, tutors, classroomChecked, payoutAccount] = await Promise.all([
    // Real students only. The sample course's students are never stored, so they are never counted.
    countRows('account_memberships', account.id, (q) => q.eq('role', 'learner').eq('status', 'active')),
    // Courses the owner made: not the sample, not the older subjects. Archived ones still count.
    countRows('courses', account.id, (q) => q.eq('kind', 'course').eq('is_sample', false)),
    // Courses whose plan is Active with at least one topic (not the sample): the Build the course plan row.
    countCoursePlans(account.id),
    // A lesson (on a course, or a one-off) counts once made, even after it was held or cancelled (Schedule your first lesson stays ticked).
    countRows('live_classes', account.id, (q) => q.or(MODEL_LESSON_FILTER).neq('status', 'cancelled')),
    // Tutors, and admins who added themselves as a tutor (19 TM-10), so Add a tutor counts as done.
    countTutors(account.id),
    // Check your classroom: the owner opened the test classroom once (CR-10). Unreadable leaves the row unticked.
    classroomCheckedAt(account.id).then(async (checked) => (checked || await hasTaughtInClassroom(account.id, user.id) ? true : checked)),
    // Get paid: the account has a payout bank account. Unreadable leaves the row unticked.
    payoutAccountExists(account.id),
  ])
  return c.json({
    data: {
      eligible: true,
      account_type: type.accountType,
      has_students_answer: loaded.answers.has_students === true,
      skipped_steps: loaded.answers.skipped_steps ?? [],
      // null means that count could not be read; the row stays unticked.
      facts: { students, courses, course_plans: coursePlans, lessons, tutors, classroom_checked: classroomChecked, payout_account: payoutAccount },
    },
  })
})

async function payoutAccountExists(schoolId: string) {
  const { count, error } = await db.from('paystack_subaccounts').select('school_id', { count: 'exact', head: true }).eq('school_id', schoolId)
  return error ? null : (count ?? 0) > 0
}

async function classroomCheckedAt(schoolId: string) {
  const { data, error } = await db.from('account_onboarding_answers').select('classroom_checked_at').eq('school_id', schoolId).maybeSingle()
  return error ? null : Boolean(data?.classroom_checked_at)
}

/** null when the count cannot be read, like every other fact: the row stays unticked. */
async function countCoursePlans(schoolId: string) {
  const { data, error } = await db.rpc('count_courses_with_active_plan', { p_school_id: schoolId })
  return error || typeof data !== 'number' ? null : data
}

async function countTutors(schoolId: string) {
  const [tutors, admins] = await Promise.all([
    countRows('account_memberships', schoolId, (q) => q.eq('role', 'tutor').eq('status', 'active')),
    countRows('account_memberships', schoolId, (q) => q.eq('role', 'admin').eq('status', 'active').eq('can_teach', true)),
  ])
  return tutors === null || admins === null ? null : tutors + admins
}

const skipSchema = z.object({ step: z.enum(SKIPPABLE_STEPS), skipped: z.boolean() }).strict()

// SET-01 rules: only the course plan and Get paid steps can be skipped, and undone.
onboardingRouter.post('/setup/skip', async (c) => {
  const user = c.get('user')
  const account = c.get('account') as AccountContext
  const owner = await isAccountOwner(account, user.id)
  if (owner === null) return unavailable(c)
  if (!owner) return c.json({ error: 'Only the person who created this account can change setup', code: 'INSUFFICIENT_ROLE' }, 403)
  const parsed = skipSchema.safeParse(await c.req.json().catch(() => null))
  if (!parsed.success) return c.json({ error: 'Only the course plan and Get paid steps can be skipped', code: 'VALIDATION_ERROR' }, 400)

  const loaded = await loadAnswers(account.id)
  if (loaded.error) return unavailable(c)
  if (!loaded.answers) return c.json({ error: 'Answer the setup questions first', code: 'ONBOARDING_REQUIRED' }, 409)
  const current: string[] = loaded.answers.skipped_steps ?? []
  const next = parsed.data.skipped
    ? Array.from(new Set([...current, parsed.data.step]))
    : current.filter((step) => step !== parsed.data.step)
  const { error } = await db.from('account_onboarding_answers').update({ skipped_steps: next, updated_at: new Date().toISOString() }).eq('school_id', account.id)
  if (error) return unavailable(c)
  return c.json({ data: { skipped_steps: next } })
})

/** The next lesson on the calendar, for the tour's finish card. Best effort. */
async function nextLesson(schoolId: string) {
  const { data, error } = await db.from('live_classes')
    .select('scheduled_at, timezone')
    .eq('school_id', schoolId).eq('status', 'scheduled').or(MODEL_LESSON_FILTER)
    .gte('scheduled_at', new Date().toISOString())
    .order('scheduled_at', { ascending: true }).limit(1).maybeSingle()
  return error ? null : data ?? null
}

// 23 onboarding tour: which tour this person gets, what they have seen, and the
// facts its steps tick from. Steps and wording are decided in the web app.
onboardingRouter.get('/tour', async (c) => {
  const user = c.get('user')
  const account = c.get('account') as AccountContext
  const [owner, loaded, type] = await Promise.all([isAccountOwner(account, user.id), loadAnswers(account.id), loadAccountType(account.id)])
  if (owner === null || loaded.error || type.error) return unavailable(c)
  const kind = tourKind({ role: account.role, owner, answered: Boolean(loaded.answers), accountType: type.accountType as 'independent' | 'centre' })
  if (kind === 'none') return c.json({ data: { kind } })

  const tour = await loadTourState(account.id, user.id)
  // Without what the person has already seen, showing nothing beats showing it all again.
  if (tour.error) return unavailable(c)
  const state = {
    welcome_seen: Boolean(tour.state?.welcome_seen_at),
    hidden: Boolean(tour.state?.hidden_at),
    finished: Boolean(tour.state?.finished_at),
  }
  const classroomChecked = Boolean(tour.state?.classroom_checked_at) || await hasTaughtInClassroom(account.id, user.id)

  if (kind === 'invited_admin') return c.json({ data: { kind, state, facts: {} } })
  if (kind === 'invited_tutor') return c.json({ data: { kind, state, facts: { classroom_checked: classroomChecked } } })

  const [lessons, paymentLinks, bookingLinks, tutors, payoutAccount, ownerChecked, upcoming] = await Promise.all([
    countRows('live_classes', account.id, (q) => q.or(MODEL_LESSON_FILTER).neq('status', 'cancelled')),
    countRows('payment_offers', account.id, (q) => q.neq('status', 'revoked')),
    countRows('booking_pages', account.id, (q) => q.eq('active', true)),
    countTutors(account.id),
    payoutAccountExists(account.id),
    classroomCheckedAt(account.id),
    nextLesson(account.id),
  ])
  // A count that could not be read would show finished work as unfinished.
  if (lessons === null || paymentLinks === null || bookingLinks === null || tutors === null || payoutAccount === null) return unavailable(c)
  return c.json({
    data: {
      kind,
      state,
      has_students_answer: loaded.answers?.has_students === true,
      skipped_steps: loaded.answers?.skipped_steps ?? [],
      next_lesson: upcoming,
      facts: {
        lessons, payment_links: paymentLinks, booking_links: bookingLinks, tutors,
        payout_account: payoutAccount, classroom_checked: classroomChecked || ownerChecked === true,
      },
    },
  })
})

const tourEventSchema = z.object({ event: z.enum(TOUR_EVENTS) }).strict()

onboardingRouter.post('/tour', async (c) => {
  const user = c.get('user')
  const account = c.get('account') as AccountContext
  if (account.role !== 'admin' && account.role !== 'tutor') return c.json({ error: 'The tour is for tutors and admins', code: 'INSUFFICIENT_ROLE' }, 403)
  const parsed = tourEventSchema.safeParse(await c.req.json().catch(() => null))
  if (!parsed.success) return c.json({ error: 'Unknown tour event', code: 'VALIDATION_ERROR' }, 400)
  const error = await saveTourState(account, user.id, tourEventPatch(parsed.data.event))
  if (error) {
    console.error('[onboarding] Saving tour state failed', { code: (error as any).code })
    return unavailable(c)
  }
  return c.json({ data: { saved: true } })
})
