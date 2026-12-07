import { Hono } from 'hono'
import { z } from 'zod'
import { supabase } from '../lib/supabase'
import {
  accountContextMiddleware,
  jwtVerificationMiddleware,
  profileResolutionMiddleware,
  requireMembershipRole,
} from '../middleware/auth'
import { createAccountInvitation, holdStudentInvitation, isHeldInvitation } from '../lib/account-invitations'
import { syncSignInHint } from '../lib/account-hint'
import { attachStudentsToCourse, detachStudentFromCourse, loadWaitingCourseLinks, productCourseName, productCoursesById, studentIdsOnCourse } from '../lib/course-links'
import { loadWaitingInvitations } from '../lib/waiting-students'
import { sendStudentInvitation } from '../emails/send-student-invitation'
import { tutorStudentIds, tutorTeaching, type SearchCaller } from '../lib/global-search'
import {
  buildDuplicateIndex,
  fullName,
  normaliseStudentInput,
  studentProblems,
  studentStatus,
  STUDENT_MESSAGES,
  STUDENT_STATUSES,
  type StudentInput,
} from '../lib/student-directory'
import type { AccountContext, TenantVariables } from '../types'
import { trackForProfile } from '../lib/analytics'

/*
 * Students (06). One router for the staff Students pages, mounted at
 * /student-roster so its router-wide middleware never touches /students/me.
 *
 * | Who                 | Sees                                    | Changes            |
 * |---------------------|-----------------------------------------|--------------------|
 * | admin (agency/owner)| every student in the account            | everything         |
 * | agency tutor        | only students on courses they teach     | student notes only |
 *
 * A student is a profile with school_id = the account (invited or joined) or
 * an active account_memberships learner row (a person who joined from
 * another account). Goal and recording consent live in student_details, one
 * row per account, so one person can differ between accounts.
 */

export const studentRosterRouter = new Hono<{ Variables: TenantVariables }>()

studentRosterRouter.use('*', jwtVerificationMiddleware, profileResolutionMiddleware, accountContextMiddleware)

const staff = requireMembershipRole('admin', 'tutor')
const adminOnly = requireMembershipRole('admin')

const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i
const MAX_ROWS = 5_000
const IMPORT_CHECK_ROWS = 500
const IMPORT_BATCH_ROWS = 50
const PAGE_SIZE = 25
const RESEND_COOLDOWN_MS = 60 * 60 * 1000
const PROFILE_COLUMNS = 'id, school_id, kanvise_user_id, first_name, last_name, email, phone, timezone, onboarding_status, created_at, role'

type Person = {
  id: string
  school_id: string | null
  kanvise_user_id: string
  first_name: string | null
  last_name: string | null
  email: string | null
  phone: string | null
  timezone: string | null
  onboarding_status: string | null
  created_at: string
  /** True for a person who has a sign-in elsewhere and has not accepted this account's invitation yet. */
  waiting?: boolean
}
type Details = {
  student_id: string
  goal: string | null
  recording_consent: boolean
  recording_consent_by: string | null
  recording_consent_at: string | null
  can_watch_recordings: boolean
}
/** `legacy` marks a link to a programme or an older subject; only product courses can be added (04). */
type Link = { id: string; name: string; colour?: string; legacy?: true }

const db = supabase as any

function rethrow<T>(result: { data: T | null; error: unknown }) {
  if (result.error) throw result.error
  return result.data
}

function callerOf(c: any): SearchCaller {
  const account = c.get('account') as AccountContext
  return { personId: c.get('user').id, accountId: account.id, role: account.role === 'admin' ? 'admin' : 'tutor', timezone: 'UTC' }
}

function chunks<T>(items: T[], size = 100) {
  const out: T[][] = []
  for (let index = 0; index < items.length; index += size) out.push(items.slice(index, index + size))
  return out
}

/**
 * Ids of the students this caller may see: null means every student in the
 * account (admins), an array means only those (an agency tutor, or an admin
 * working in the tutor view).
 */
async function visibleStudentIds(caller: SearchCaller): Promise<string[] | null> {
  if (caller.role === 'admin') return null
  const teaching = await tutorTeaching(caller)
  return teaching ? tutorStudentIds(caller, teaching) : []
}

function typedText(value: unknown) {
  return typeof value === 'string' && value.trim() ? value : null
}

/**
 * People who were invited here but have not accepted yet, and who already have
 * a Kanvise sign-in elsewhere: one row per pending or expired student
 * invitation. The row is built only from what this account typed into the
 * invitation (name, email, date). The person's profile is never read for its
 * data, so the inviting account sees nothing the person has not shared. The
 * profile is checked only for "joined and active" with an id-only read.
 * Anyone with an active learner membership here is a member, not waiting.
 */
async function loadWaiting(accountId: string, onlyIds: string[] | null, skip: Set<string>): Promise<Person[]> {
  return (await loadWaitingInvitations(accountId, onlyIds, skip))
    .map((row) => ({
      id: row.student_profile_id,
      school_id: null,
      kanvise_user_id: '',
      first_name: String(row.metadata?.first_name || ''),
      last_name: String(row.metadata?.last_name || ''),
      email: row.email,
      phone: typedText(row.metadata?.phone),
      timezone: typedText(row.metadata?.timezone),
      onboarding_status: 'invited',
      created_at: row.created_at,
      waiting: true,
    }))
}

/**
 * Every active student in the account, newest first. Capped at MAX_ROWS. With
 * no id list (the admin view) it also returns the people who are waiting to
 * accept an invitation from this account.
 */
async function loadPeople(accountId: string, onlyIds: string[] | null): Promise<Person[]> {
  const found = new Map<string, Person>()
  const take = (rows: unknown) => { for (const row of (rows || []) as Person[]) found.set(row.id, row) }
  if (onlyIds) {
    for (const ids of chunks(onlyIds)) {
      const rows = (rethrow(await supabase.from('user_profiles').select(PROFILE_COLUMNS)
        .eq('is_active', true).in('id', ids)) as Array<Person & { role?: string }> | null) || []
      // A tutor or admin is a student here only through an active learner membership.
      const staff = rows.filter((row) => row.role !== 'student').map((row) => row.id)
      const learners = new Set<string>()
      if (staff.length) {
        for (const row of (rethrow(await supabase.from('account_memberships').select('person_id')
          .eq('school_id', accountId).eq('role', 'learner').eq('status', 'active').in('person_id', staff)) as Array<{ person_id: string }> | null) || []) learners.add(row.person_id)
      }
      take(rows.filter((row) => row.role === 'student' || learners.has(row.id)))
    }
  } else {
    for (let from = 0; from < MAX_ROWS; from += 1000) {
      const rows = rethrow(await supabase.from('user_profiles').select(PROFILE_COLUMNS)
        .eq('school_id', accountId).eq('role', 'student').eq('is_active', true)
        .order('created_at', { ascending: false }).order('id', { ascending: false })
        .range(from, from + 999)) as unknown[] | null
      take(rows)
      if ((rows?.length || 0) < 1000) break
    }
    const memberships = rethrow(await supabase.from('account_memberships').select('person_id')
      .eq('school_id', accountId).eq('role', 'learner').eq('status', 'active').limit(MAX_ROWS)) as Array<{ person_id: string }> | null
    const missing = (memberships || []).map((row) => row.person_id).filter((id) => !found.has(id))
    for (const ids of chunks(missing)) {
      take(rethrow(await supabase.from('user_profiles').select(PROFILE_COLUMNS).eq('is_active', true).in('id', ids)))
    }
    for (const row of await loadWaiting(accountId, null, new Set(found.keys()))) found.set(row.id, row)
  }
  return [...found.values()].sort((a, b) => b.created_at.localeCompare(a.created_at) || b.id.localeCompare(a.id))
}

async function loadDetails(accountId: string, ids: string[]) {
  const map = new Map<string, Details>()
  for (const chunk of chunks(ids)) {
    const rows = rethrow(await db.from('student_details').select('student_id, goal, recording_consent, recording_consent_by, recording_consent_at, can_watch_recordings')
      .eq('school_id', accountId).in('student_id', chunk)) as Details[] | null
    for (const row of rows || []) map.set(row.student_id, row)
  }
  return map
}

type EnrolmentRow = {
  student_id: string
  programme_id: string | null
  sub_programme_id: string | null
  course_id: string | null
  programmes: Link | Link[] | null
  sub_programmes: (Link & { programme_id?: string | null }) | Array<Link & { programme_id?: string | null }> | null
  courses: (Link & { programme_id?: string | null; kind?: string | null }) | Array<Link & { programme_id?: string | null; kind?: string | null }> | null
}
const one = <T,>(value: T | T[] | null | undefined) => (Array.isArray(value) ? value[0] : value) ?? null

/**
 * The courses (programmes) each student is on, and the next planned lesson
 * in any of the subjects they are enrolled in.
 */
async function loadCourseLinks(accountId: string, ids: string[]) {
  const courses = new Map<string, Link[]>()
  const nextLesson = new Map<string, { id: string; title: string | null; scheduled_at: string }>()
  if (!ids.length) return { courses, nextLesson }
  const enrolments: EnrolmentRow[] = []
  for (const chunk of chunks(ids)) {
    enrolments.push(...(rethrow(await supabase.from('enrolments').select(`
      student_id, programme_id, sub_programme_id, course_id,
      programmes!enrolments_programme_id_fkey (id, name),
      sub_programmes!enrolments_sub_programme_id_fkey (id, name),
      courses!enrolments_course_id_fkey (id, name, programme_id, kind, colour)
    `).eq('school_id', accountId).in('student_id', chunk)) as unknown as EnrolmentRow[] | null) || [])
  }
  for (const row of enrolments) {
    const programme = one(row.programmes)
    const sub = one(row.sub_programmes)
    const subject = one(row.courses)
    const link = programme || (subject?.programme_id ? { id: subject.programme_id, name: subject.name } : null) || sub || subject
    if (!link) continue
    // A one-off lesson's hidden course is not a course the student is on.
    if (link === subject && subject?.kind === 'lesson_only') continue
    const list = courses.get(row.student_id) || []
    // Only a link to a product course can be changed from here; the older ones are shown as they were.
    const legacy = !(link === subject && subject?.kind === 'course')
    // A product course carries its colour so every list shows the swatch the course page does.
    const colour = !legacy && subject?.colour ? { colour: subject.colour } : {}
    if (!list.some((item) => item.id === link.id)) list.push({ id: link.id, name: link.name, ...colour, ...(legacy ? { legacy: true as const } : {}) })
    courses.set(row.student_id, list)
  }

  // Courses waiting for an invited student to accept also show on their row.
  for (const chunk of chunks(ids)) {
    const pending = rethrow(await db.from('pending_student_enrolments').select('student_profile_id, programme_id, programmes(id, name)')
      .eq('school_id', accountId).not('programme_id', 'is', null).in('student_profile_id', chunk)) as Array<{ student_profile_id: string; programmes: Link | Link[] | null }> | null
    for (const target of pending || []) {
      const programme = one(target.programmes)
      if (!programme) continue
      const list = courses.get(target.student_profile_id) || []
      if (!list.some((item) => item.id === programme.id)) list.push({ id: programme.id, name: programme.name, legacy: true })
      courses.set(target.student_profile_id, list)
    }
  }
  // Product courses a student has not accepted yet show on their row too.
  for (const [studentId, waiting] of await loadWaitingCourseLinks(accountId, ids)) {
    const list = courses.get(studentId) || []
    for (const link of waiting) if (!list.some((item) => item.id === link.id)) list.push(link)
    courses.set(studentId, list)
  }

  const programmeIds = [...new Set(enrolments.map((row) => row.programme_id).filter((id): id is string => Boolean(id)))]
  const subProgrammeIds = [...new Set(enrolments.map((row) => row.sub_programme_id).filter((id): id is string => Boolean(id)))]
  const directIds = [...new Set(enrolments.map((row) => row.course_id).filter((id): id is string => Boolean(id)))]
  const subjects: Array<{ id: string; programme_id: string | null; sub_programme_id: string | null }> = []
  const wanted: Array<['programme_id' | 'sub_programme_id' | 'id', string[]]> = [['programme_id', programmeIds], ['sub_programme_id', subProgrammeIds], ['id', directIds]]
  for (const [column, values] of wanted) {
    for (const chunk of chunks(values)) {
      subjects.push(...(rethrow(await supabase.from('courses').select('id, programme_id, sub_programme_id')
        .eq('school_id', accountId).in(column, chunk)) as typeof subjects | null) || [])
    }
  }
  const subjectIds = [...new Set(subjects.map((subject) => subject.id))]
  if (!subjectIds.length) return { courses, nextLesson }
  const lessons: Array<{ id: string; title: string | null; scheduled_at: string; course_id: string | null }> = []
  for (const chunk of chunks(subjectIds)) {
    lessons.push(...(rethrow(await supabase.from('live_classes').select('id, title, scheduled_at, course_id')
      .eq('school_id', accountId).neq('status', 'cancelled').gte('scheduled_at', new Date().toISOString())
      .in('course_id', chunk).order('scheduled_at', { ascending: true }).limit(500)) as typeof lessons | null) || [])
  }
  lessons.sort((a, b) => a.scheduled_at.localeCompare(b.scheduled_at))
  for (const student of ids) {
    const mine = new Set<string>()
    for (const row of enrolments.filter((item) => item.student_id === student)) {
      for (const subject of subjects) {
        if ((row.programme_id && subject.programme_id === row.programme_id)
          || (row.sub_programme_id && subject.sub_programme_id === row.sub_programme_id)
          || (row.course_id && subject.id === row.course_id)) mine.add(subject.id)
      }
    }
    const lesson = lessons.find((item) => item.course_id && mine.has(item.course_id))
    if (lesson) nextLesson.set(student, { id: lesson.id, title: lesson.title, scheduled_at: lesson.scheduled_at })
  }
  return { courses, nextLesson }
}

/**
 * When each pending student was last sent an invitation ("3 days ago"). A held
 * record (never emailed) is not a send: the date and the one-hour resend wait
 * stay empty, as for a person who was never invited.
 */
async function loadInvitedAt(accountId: string, ids: string[]) {
  const map = new Map<string, string>()
  for (const chunk of chunks(ids)) {
    const rows = rethrow(await supabase.from('account_invitations').select('student_profile_id, created_at, metadata')
      .eq('school_id', accountId).eq('role', 'student').in('student_profile_id', chunk)
      .order('created_at', { ascending: false })) as Array<{ student_profile_id: string; created_at: string; metadata: Record<string, unknown> | null }> | null
    for (const row of rows || []) if (!isHeldInvitation(row) && !map.has(row.student_profile_id)) map.set(row.student_profile_id, row.created_at)
  }
  return map
}

const listQuerySchema = z.object({
  status: z.enum(['all', ...STUDENT_STATUSES]).default('all'),
  q: z.string().trim().max(100).optional(),
  course_id: z.string().regex(UUID_PATTERN).optional(),
  tutor_id: z.string().regex(UUID_PATTERN).optional(),
  page: z.coerce.number().int().min(1).max(10_000).default(1),
})

async function filteredPeople(c: any, query: z.infer<typeof listQuerySchema>) {
  const caller = callerOf(c)
  let allowed = await visibleStudentIds(caller)
  if (query.tutor_id && caller.role === 'admin') {
    const theirs = await tutorStudentIdsFor(caller.accountId, query.tutor_id)
    allowed = theirs
  }
  if (query.course_id) {
    // A product course (enrolled or waiting to accept) or, as before, a programme.
    const onCourse = await studentIdsOnCourse(caller.accountId, query.course_id)
    allowed = (allowed ?? [...onCourse]).filter((id) => onCourse.has(id))
  }
  let people = await loadPeople(caller.accountId, allowed)
  if (allowed) {
    const keep = new Set(allowed)
    people = people.filter((person) => keep.has(person.id))
  }
  if (query.status !== 'all') people = people.filter((person) => studentStatus(person) === query.status)
  const term = query.q?.toLowerCase()
  if (term) {
    people = people.filter((person) => `${fullName(person)} ${person.email || ''}`.toLowerCase().includes(term))
  }
  return people
}

async function tutorStudentIdsFor(accountId: string, tutorId: string) {
  const caller: SearchCaller = { personId: tutorId, accountId, role: 'tutor', timezone: 'UTC' }
  const teaching = await tutorTeaching(caller)
  return teaching ? tutorStudentIds(caller, teaching) : []
}

function unavailable(c: any, error: unknown, what: string) {
  console.error(`[student-roster] ${what} failed`, { message: error instanceof Error ? error.message : (error as any)?.message || 'unknown' })
  return c.json({ error: "We couldn't load your students.", code: 'STUDENTS_UNAVAILABLE' }, 503)
}

// GET /student-roster?status=&q=&course_id=&tutor_id=&page=
// 25 per page. `has_students` tells an empty account (STU-02) from a search
// with no results.
studentRosterRouter.get('/', staff, async (c) => {
  const parsed = listQuerySchema.safeParse(Object.fromEntries(new URL(c.req.url).searchParams))
  if (!parsed.success) return c.json({ error: 'Invalid student filters', code: 'VALIDATION_ERROR' }, 400)
  const query = parsed.data
  try {
    const filtered = await filteredPeople(c, query)
    const total = filtered.length
    const pageCount = Math.max(1, Math.ceil(total / PAGE_SIZE))
    const page = Math.min(query.page, pageCount)
    const slice = filtered.slice((page - 1) * PAGE_SIZE, page * PAGE_SIZE)
    const accountId = (c.get('account') as AccountContext).id
    const ids = slice.map((person) => person.id)
    const [details, links, invitedAt] = await Promise.all([
      loadDetails(accountId, ids),
      loadCourseLinks(accountId, ids),
      loadInvitedAt(accountId, slice.filter((person) => studentStatus(person) === 'invited').map((person) => person.id)),
    ])
    const hasFilters = query.status !== 'all' || Boolean(query.q) || Boolean(query.course_id) || Boolean(query.tutor_id)
    return c.json({
      data: slice.map((person) => ({
        id: person.id,
        first_name: person.first_name || '',
        last_name: person.last_name || '',
        email: person.email,
        status: studentStatus(person),
        invited_at: invitedAt.get(person.id) ?? null,
        courses: links.courses.get(person.id) || [],
        next_lesson_at: links.nextLesson.get(person.id)?.scheduled_at ?? null,
        recording_consent: details.get(person.id)?.recording_consent ?? false,
      })),
      pagination: { page, page_size: PAGE_SIZE, total, page_count: pageCount },
      has_students: hasFilters ? (await filteredPeople(c, { status: 'all', page: 1 })).length > 0 : total > 0,
    })
  } catch (error) {
    return unavailable(c, error, 'list')
  }
})

// GET /student-roster/export: every student matching the filters, with the
// import template columns plus courses and status (STU-10). Admins only.
studentRosterRouter.get('/export', adminOnly, async (c) => {
  const parsed = listQuerySchema.safeParse(Object.fromEntries(new URL(c.req.url).searchParams))
  if (!parsed.success) return c.json({ error: 'Invalid student filters', code: 'VALIDATION_ERROR' }, 400)
  try {
    const people = await filteredPeople(c, parsed.data)
    const accountId = (c.get('account') as AccountContext).id
    const ids = people.map((person) => person.id)
    const [details, links] = await Promise.all([loadDetails(accountId, ids), loadCourseLinks(accountId, ids)])
    return c.json({
      data: people.map((person) => ({
        first_name: person.first_name || '',
        last_name: person.last_name || '',
        email: person.email || '',
        phone: person.phone || '',
        timezone: person.timezone || '',
        recording_consent: details.get(person.id)?.recording_consent ? 'yes' : 'no',
        courses: (links.courses.get(person.id) || []).map((course) => course.name).join('; '),
        status: studentStatus(person),
      })),
    })
  } catch (error) {
    return unavailable(c, error, 'export')
  }
})

type CreateContext = {
  accountId: string
  actorId: string
  actorName: string
  schoolName: string
  frontendUrl: string | null
}

async function invitationContext(c: any, needInvitations: boolean): Promise<CreateContext | { error: Response }> {
  const account = c.get('account') as AccountContext
  const user = c.get('user')
  const frontendUrl = process.env.FRONTEND_URL?.replace(/\/$/, '') || null
  if (needInvitations && !frontendUrl) {
    return { error: c.json({ error: 'Student invitations are not configured', code: 'INVITATIONS_UNAVAILABLE' }, 503) }
  }
  const school = rethrow(await supabase.from('schools').select('name').eq('id', account.id).maybeSingle()) as { name: string } | null
  return {
    accountId: account.id,
    actorId: user.id,
    actorName: `${user.first_name || ''} ${user.last_name || ''}`.trim() || 'Your tutor',
    schoolName: school?.name || '',
    frontendUrl,
  }
}

type InvitedStudent = { id: string; email: string; first_name: string | null; last_name: string | null; phone?: string | null; timezone?: string | null }

function invitationMetadata(ctx: CreateContext, student: InvitedStudent, courseName: string | null) {
  return {
    first_name: student.first_name || '',
    last_name: student.last_name || '',
    // What this account typed. A person who has not accepted yet is shown and
    // edited from this alone (loadWaiting), never from their own profile.
    phone: student.phone || '',
    timezone: student.timezone || '',
    school_name: ctx.schoolName,
    programme_name: courseName || 'your centre',
    invited_by_name: ctx.actorName,
    app_url: ctx.frontendUrl,
  }
}

async function sendInvitation(ctx: CreateContext, student: InvitedStudent, courseName: string | null) {
  const durable = await createAccountInvitation({
    schoolId: ctx.accountId,
    invitedBy: ctx.actorId,
    role: 'student',
    email: student.email,
    studentProfileId: student.id,
    metadata: invitationMetadata(ctx, student, courseName),
  })
  await sendStudentInvitation({
    to: student.email,
    inviteUrl: `${ctx.frontendUrl}/invite?token=${encodeURIComponent(durable.token)}`,
    invitedByName: ctx.actorName,
    schoolName: ctx.schoolName,
    programmeName: courseName || 'your centre',
    expiresAt: durable.expiresAt,
  })
  return durable.expiresAt
}

async function saveDetails(accountId: string, studentId: string, patch: Record<string, unknown>) {
  const { error } = await db.from('student_details').upsert(
    { school_id: accountId, student_id: studentId, updated_at: new Date().toISOString(), ...patch },
    { onConflict: 'school_id,student_id' },
  )
  if (error) throw error
}

// The same keys and value types for every person: nothing here may tell the
// account whether the person already has a sign-in.
type Created = { id: string; created: boolean; invited: boolean; invitation_failed: boolean }

/**
 * Add one student: a profile (new, or the person's existing one when the email
 * is known), an optional course, optional consent, and the invitation email.
 * The caller has already validated the input and checked for duplicates.
 */
async function createStudent(ctx: CreateContext, input: StudentInput, options: { courseId: string | null; courseName: string | null; invite: boolean }): Promise<Created> {
  let id: string
  let profileCreated = false
  let onboarding = 'not_invited'
  let needsAcceptance = false
  if (input.email) {
    const { data, error } = await db.rpc('import_roster_students', {
      p_school_id: ctx.accountId,
      p_invited_by: ctx.actorId,
      p_rows: [{ row: 1, first_name: input.first_name, last_name: input.last_name, email: input.email, phone: input.phone }],
    })
    const result = Array.isArray(data) ? data[0] : null
    if (error || !result?.ok || !result.student_profile_id) throw error || new Error('Roster import failed')
    id = result.student_profile_id
    profileCreated = Boolean(result.created)
    onboarding = result.onboarding_status || 'not_invited'
    // A person who already joined another account is never attached silently:
    // they get an invitation and the course waits until they accept. This stays
    // inside the function; the response is the same either way.
    needsAcceptance = result.needs_acceptance === true
  } else {
    const sequence = await db.rpc('increment_user_sequence', { p_role: 'student' })
    const next = sequence.data
    if (sequence.error || !next) throw sequence.error || new Error('ID allocation unavailable')
    const inserted = await db.from('user_profiles').insert({
      supabase_auth_id: null,
      school_id: ctx.accountId,
      role: 'student',
      kanvise_user_id: `KNV-STU-${String(next).padStart(5, '0')}`,
      first_name: input.first_name,
      last_name: input.last_name,
      email: null,
      phone: input.phone,
      onboarding_status: 'not_invited',
      onboarding_source: 'admin_import',
      added_by: ctx.actorId,
    }).select('id').single()
    if (inserted.error || !inserted.data) throw inserted.error || new Error('Could not add student')
    id = inserted.data.id
    profileCreated = true
  }
  if (profileCreated && input.timezone) {
    const { error } = await supabase.from('user_profiles').update({ timezone: input.timezone }).eq('id', id)
    if (error) throw error
  }
  if (input.recording_consent) {
    await saveDetails(ctx.accountId, id, { recording_consent: true, recording_consent_by: ctx.actorId, recording_consent_at: new Date().toISOString() })
  }
  if (!options.invite && input.email && needsAcceptance) {
    // Invitations are off. A new person is listed from their own profile; a person who
    // has to accept has none here, so a record that is never emailed keeps them in the
    // list as "Invited" (no date), exactly like a new person. Sending later issues a new
    // record. The staging above is already committed when this runs, so if this write
    // fails the person stays staged with no record and is not listed. The import reports
    // the row as skipped, and importing it again recovers the person: the duplicate check
    // cannot see them, and staging them twice changes nothing.
    await holdStudentInvitation({
      schoolId: ctx.accountId,
      invitedBy: ctx.actorId,
      email: input.email,
      studentProfileId: id,
      metadata: invitationMetadata(ctx, { id, email: input.email, first_name: input.first_name, last_name: input.last_name, phone: input.phone, timezone: input.timezone }, options.courseName),
    })
  }
  let invited = false
  let invitationFailed = false
  if (options.invite && input.email && (onboarding !== 'active' || needsAcceptance)) {
    try {
      await sendInvitation(ctx, { id, email: input.email, first_name: input.first_name, last_name: input.last_name, phone: input.phone, timezone: input.timezone }, options.courseName)
      invited = true
    } catch (error) {
      console.error('[student-roster] Invitation delivery failed', { message: error instanceof Error ? error.message : 'unknown' })
      invitationFailed = true
    }
  }
  if (options.courseId) {
    // After the invitation record exists, so a person who has to accept can wait on the
    // course. The database decides: a student with no email, or who already joined,
    // is on the course at once; anyone else waits until they accept.
    const attached = await attachStudentsToCourse(ctx.accountId, ctx.actorId, options.courseId, [id])
    if (attached.skipped > 0) throw new Error('The student could not be put on the course')
  }
  // A student record was added for this account, whether or not the person's
  // profile existed before. Duplicates are rejected before this function runs.
  return { id, created: true, invited, invitation_failed: invitationFailed }
}

const createBodySchema = z.object({
  first_name: z.unknown().optional(),
  last_name: z.unknown().optional(),
  email: z.unknown().optional(),
  phone: z.unknown().optional(),
  timezone: z.unknown().optional(),
  recording_consent: z.unknown().optional(),
  course_id: z.string().regex(UUID_PATTERN).nullish(),
  // False when the student is added while making a lesson: their join link needs no account.
  invite: z.boolean().optional(),
})

async function existingIndex(accountId: string) {
  return buildDuplicateIndex(await loadPeople(accountId, null))
}

// POST /student-roster: Add student (STU-03).
studentRosterRouter.post('/', adminOnly, async (c) => {
  const parsed = createBodySchema.safeParse(await c.req.json().catch(() => null))
  if (!parsed.success) return c.json({ error: 'Check the student details', code: 'VALIDATION_ERROR' }, 400)
  const input = normaliseStudentInput(parsed.data as Record<string, unknown>)
  const problems = studentProblems(input)
  if (problems.length) return c.json({ error: problems[0].message, code: 'VALIDATION_ERROR', problems }, 400)
  try {
    const account = c.get('account') as AccountContext
    const invite = parsed.data.invite ?? true
    const ctx = await invitationContext(c, invite && Boolean(input.email))
    if ('error' in ctx) return ctx.error
    const duplicateOf = (await existingIndex(account.id)).find(input)
    if (duplicateOf) {
      return c.json({ error: `${fullName(input)} is already a student`, code: 'DUPLICATE_STUDENT', details: { student_id: duplicateOf, name: fullName(input) } }, 409)
    }
    const courseId = parsed.data.course_id ?? null
    const courseName = await productCourseName(account.id, courseId)
    if (courseId && !courseName) return c.json({ error: 'That course is not in your account', code: 'COURSE_NOT_FOUND' }, 400)
    const result = await createStudent(ctx, input, { courseId, courseName, invite })
    trackForProfile('student_added', ctx.actorId, { account_id: account.id, course_id: courseId })
    return c.json({ data: result }, 201)
  } catch (error) {
    console.error('[student-roster] create failed', { message: error instanceof Error ? error.message : (error as any)?.message || 'unknown' })
    return c.json({ error: "We couldn't add this student. Try again.", code: 'STUDENT_CREATE_FAILED' }, 503)
  }
})

const importBodySchema = z.object({
  rows: z.array(z.record(z.string(), z.unknown())).min(1).max(IMPORT_CHECK_ROWS),
  course_id: z.string().regex(UUID_PATTERN).nullish(),
  send_invitations: z.boolean().default(true),
  skip_problem_rows: z.boolean().default(true),
})

type RowCheck = { row: number; problems: string[]; duplicate: boolean }

function checkRows(rows: Array<Record<string, unknown>>, index: ReturnType<typeof buildDuplicateIndex>) {
  const seen = buildDuplicateIndex([])
  const inputs = rows.map((raw) => normaliseStudentInput(raw))
  const checks: RowCheck[] = inputs.map((input, position) => {
    const problems = studentProblems(input).map((problem) => problem.message)
    const duplicate = Boolean(index.find(input)) || Boolean(seen.find(input))
    if (!problems.length) seen.add(`row-${position}`, input)
    return { row: position + 1, problems, duplicate }
  })
  return { inputs, checks }
}

// POST /student-roster/import/check: STU-04 step 3. Marks every row: the
// problem wording from STU-03, and "Already a student" for rows that would be
// skipped. Writes nothing.
studentRosterRouter.post('/import/check', adminOnly, async (c) => {
  const parsed = importBodySchema.pick({ rows: true }).safeParse(await c.req.json().catch(() => null))
  if (!parsed.success) return c.json({ error: `Check up to ${IMPORT_CHECK_ROWS} rows at a time`, code: 'VALIDATION_ERROR' }, 400)
  try {
    const account = c.get('account') as AccountContext
    const { checks } = checkRows(parsed.data.rows, await existingIndex(account.id))
    return c.json({
      data: {
        rows: checks,
        ready: checks.filter((row) => !row.problems.length && !row.duplicate).length,
        need_fixing: checks.filter((row) => row.problems.length).length,
        already_added: checks.filter((row) => !row.problems.length && row.duplicate).length,
      },
    })
  } catch (error) {
    return unavailable(c, error, 'import check')
  }
})

// POST /student-roster/import: STU-04 step 4. Adds one batch (up to 50 rows);
// the page sends a long list in batches so it can show progress, and a retry
// adds nothing twice because known students are skipped.
studentRosterRouter.post('/import', adminOnly, async (c) => {
  const parsed = importBodySchema.safeParse(await c.req.json().catch(() => null))
  if (!parsed.success || parsed.data.rows.length > IMPORT_BATCH_ROWS) {
    return c.json({ error: `Add up to ${IMPORT_BATCH_ROWS} students at a time`, code: 'VALIDATION_ERROR' }, 400)
  }
  const { rows, send_invitations: sendInvitations, skip_problem_rows: skipProblems } = parsed.data
  try {
    const account = c.get('account') as AccountContext
    const ctx = await invitationContext(c, sendInvitations)
    if ('error' in ctx) return ctx.error
    const courseId = parsed.data.course_id ?? null
    const courseName = await productCourseName(account.id, courseId)
    if (courseId && !courseName) return c.json({ error: 'That course is not in your account', code: 'COURSE_NOT_FOUND' }, 400)
    const index = await existingIndex(account.id)
    const { inputs, checks } = checkRows(rows, index)
    if (!skipProblems && checks.some((check) => check.problems.length)) {
      return c.json({ error: 'Fix the highlighted rows first', code: 'VALIDATION_ERROR', data: { rows: checks } }, 400)
    }
    const summary = { added: 0, skipped: 0, invited: 0, invitation_failed: 0, skipped_rows: [] as Array<{ row: number; reason: string }> }
    for (const [position, input] of inputs.entries()) {
      const check = checks[position]
      if (check.problems.length || check.duplicate) {
        summary.skipped += 1
        summary.skipped_rows.push({ row: check.row, reason: check.problems[0] || STUDENT_MESSAGES.duplicate })
        continue
      }
      try {
        const result = await createStudent(ctx, input, { courseId, courseName, invite: sendInvitations })
        index.add(result.id, input)
        summary.added += 1
        if (result.invited) summary.invited += 1
        if (result.invitation_failed) summary.invitation_failed += 1
      } catch (error) {
        console.error('[student-roster] import row failed', { row: check.row, message: error instanceof Error ? error.message : 'unknown' })
        summary.skipped += 1
        summary.skipped_rows.push({ row: check.row, reason: 'Could not add this student' })
      }
    }
    return c.json({ data: summary }, 201)
  } catch (error) {
    console.error('[student-roster] import failed', { message: error instanceof Error ? error.message : 'unknown' })
    return c.json({ error: 'We could not add these students.', code: 'IMPORT_UNAVAILABLE' }, 503)
  }
})

async function findStudent(c: any, id: string): Promise<{ person: Person } | { error: Response }> {
  if (!UUID_PATTERN.test(id)) return { error: c.json({ error: 'Student not found', code: 'NOT_FOUND' }, 404) }
  const caller = callerOf(c)
  const allowed = await visibleStudentIds(caller)
  if (allowed && !allowed.includes(id)) return { error: c.json({ error: 'Student not found', code: 'NOT_FOUND' }, 404) }
  if (!allowed) {
    // Someone invited here who has not accepted yet is built from the invitation only.
    const [waiting] = await loadWaiting(caller.accountId, [id], new Set())
    if (waiting) return { person: waiting }
  }
  const [person] = await loadPeople(caller.accountId, [id])
  if (!person) return { error: c.json({ error: 'Student not found', code: 'NOT_FOUND' }, 404) }
  if (!allowed && person.school_id !== caller.accountId) {
    // A person who joined from another account belongs here through an active membership.
    const membership = rethrow(await supabase.from('account_memberships').select('id')
      .eq('school_id', caller.accountId).eq('person_id', id).eq('role', 'learner').eq('status', 'active').maybeSingle())
    if (!membership) return { error: c.json({ error: 'Student not found', code: 'NOT_FOUND' }, 404) }
  }
  return { person }
}

async function nameOf(personId: string | null) {
  if (!personId) return null
  const row = rethrow(await supabase.from('user_profiles').select('first_name, last_name').eq('id', personId).maybeSingle()) as { first_name: string | null; last_name: string | null } | null
  return row ? fullName(row) : null
}

async function studentPayload(c: any, person: Person) {
  const accountId = (c.get('account') as AccountContext).id
  const [details, links, invitedAt] = await Promise.all([
    loadDetails(accountId, [person.id]),
    loadCourseLinks(accountId, [person.id]),
    loadInvitedAt(accountId, [person.id]),
  ])
  const detail = details.get(person.id)
  const status = studentStatus(person)
  return {
    id: person.id,
    first_name: person.first_name || '',
    last_name: person.last_name || '',
    email: person.email,
    phone: person.phone,
    timezone: person.timezone,
    status,
    invited_at: invitedAt.get(person.id) ?? null,
    goal: detail?.goal ?? null,
    courses: links.courses.get(person.id) || [],
    next_lesson: links.nextLesson.get(person.id) ?? null,
    recording: {
      consent: detail?.recording_consent ?? false,
      recorded_by_name: await nameOf(detail?.recording_consent_by ?? null),
      recorded_at: detail?.recording_consent_at ?? null,
      can_watch: detail?.can_watch_recordings ?? true,
    },
    can_manage: (c.get('account') as AccountContext).role === 'admin',
  }
}

// GET /student-roster/:id: the student page (STU-05).
studentRosterRouter.get('/:id', staff, async (c) => {
  try {
    const found = await findStudent(c, c.req.param('id') as string)
    if ('error' in found) return found.error
    return c.json({ data: await studentPayload(c, found.person) })
  } catch (error) {
    return unavailable(c, error, 'detail')
  }
})

const editBodySchema = z.object({
  first_name: z.unknown().optional(),
  last_name: z.unknown().optional(),
  email: z.unknown().optional(),
  phone: z.unknown().optional(),
  timezone: z.unknown().optional(),
  goal: z.string().trim().max(300).nullish(),
})

// PATCH /student-roster/:id: Edit student (STU-07) and the goal (STU-05).
// A student who has joined keeps their name, email, phone and timezone on
// their own Me page. Their profile is shared by every account they belong to,
// so no account edits it, and the answer never depends on whether the person
// has other accounts.
function detailsLockedResponse(c: any, person: Person) {
  return c.json({
    error: `${person.first_name || 'This student'} keeps these details up to date on their own Me page, so they can't be changed here.`,
    code: 'STUDENT_DETAILS_LOCKED',
  }, 409)
}

function lockedDetailsChange(person: Person, input: StudentInput) {
  // The stored values go through the same cleaning as the typed ones, so a
  // value the dialog sends back unchanged is never read as a change.
  const stored = normaliseStudentInput({
    first_name: person.first_name, last_name: person.last_name, email: person.email, phone: person.phone, timezone: person.timezone,
  })
  return (['first_name', 'last_name', 'email', 'phone', 'timezone'] as const).some((key) => input[key] !== stored[key])
}

studentRosterRouter.patch('/:id', adminOnly, async (c) => {
  const parsed = editBodySchema.safeParse(await c.req.json().catch(() => null))
  if (!parsed.success) return c.json({ error: 'Check the student details', code: 'VALIDATION_ERROR' }, 400)
  try {
    const found = await findStudent(c, c.req.param('id') as string)
    if ('error' in found) return found.error
    const { person } = found
    const body = parsed.data as Record<string, unknown>
    const touchesProfile = ['first_name', 'last_name', 'email', 'phone', 'timezone'].some((key) => key in body)
    const account = c.get('account') as AccountContext
    const joined = person.onboarding_status === 'active' && !person.waiting
    let invited = false
    // Set when the address was corrected on a new row (see changeEmail).
    let replacement: Person | null = null
    const input = normaliseStudentInput({
      first_name: 'first_name' in body ? body.first_name : person.first_name,
      last_name: 'last_name' in body ? body.last_name : person.last_name,
      email: 'email' in body ? body.email : person.email,
      phone: 'phone' in body ? body.phone : person.phone,
      timezone: 'timezone' in body ? body.timezone : person.timezone,
    })
    // First, before any validation or duplicate check, so the answer depends on
    // nothing but the student having joined. The whole request is refused.
    if (joined && touchesProfile && lockedDetailsChange(person, input)) return detailsLockedResponse(c, person)
    // A joined student's profile is never written from here, even with equal values.
    if (touchesProfile && !joined) {
      const problems = studentProblems(input)
      if (problems.length) return c.json({ error: problems[0].message, code: 'VALIDATION_ERROR', problems }, 400)
      const emailChanged = (input.email || null) !== (person.email?.toLowerCase() || null)
      // A student who was invited needs an address to be invited again. The same
      // answer for everyone, so it never depends on who the person is elsewhere.
      if (emailChanged && !input.email) {
        return c.json({ error: 'Enter an email address, or remove them and add them again without one.', code: 'VALIDATION_ERROR' }, 400)
      }
      if (emailChanged || nameChanged(person, input)) {
        const index = buildDuplicateIndex((await loadPeople(account.id, null)).filter((other) => other.id !== person.id))
        const duplicateOf = index.find(input)
        if (duplicateOf) return c.json({ error: `${fullName(input)} is already a student`, code: 'DUPLICATE_STUDENT', details: { student_id: duplicateOf, name: fullName(input) } }, 409)
      }
      if (emailChanged) {
        // In place or replaced, the answer has the same status and shape.
        const changed = await changeEmail(c, person, input)
        if ('error' in changed) return changed.error
        replacement = changed.replacement
        invited = changed.invited
      } else if (person.waiting) {
        // Only what this account typed into its own invitation changes.
        await saveWaitingDetails(account.id, person.id, input)
      } else if (person.school_id === account.id) {
        const { error } = await supabase.from('user_profiles').update({
          first_name: input.first_name, last_name: input.last_name, email: input.email, phone: input.phone, timezone: input.timezone,
          updated_at: new Date().toISOString(),
        }).eq('id', person.id)
        if (error) throw error
      }
      // A student who has not joined and whose profile belongs to another
      // account is never written here: the shared row is not this account's.
      // The reply is the same as for any edit. Known limit, see pr-summary.md.
    }
    const target = replacement || person
    if ('goal' in body) await saveDetails(account.id, target.id, { goal: parsed.data.goal || null })
    // A waiting person's profile is never read for this account's pages.
    const [fresh] = replacement ? [replacement] : person.waiting ? await loadWaiting(account.id, [person.id], new Set()) : await loadPeople(account.id, [person.id])
    return c.json({ data: await studentPayload(c, fresh || target), invited })
  } catch (error) {
    console.error('[student-roster] edit failed', { message: error instanceof Error ? error.message : (error as any)?.message || 'unknown' })
    return c.json({ error: "We couldn't save these changes. Try again.", code: 'STUDENT_UPDATE_FAILED' }, 503)
  }
})

// Name, phone and timezone typed for a person who has not accepted yet live
// in this account's invitation, so an edit rewrites that record and nothing
// of the person's own profile.
async function saveWaitingDetails(accountId: string, studentId: string, input: StudentInput) {
  const rows = (rethrow(await db.from('account_invitations').select('id, metadata')
    .eq('school_id', accountId).eq('role', 'student').eq('student_profile_id', studentId).in('status', ['pending', 'expired'])) as Array<{ id: string; metadata: Record<string, unknown> | null }> | null) || []
  for (const row of rows) {
    const { error } = await db.from('account_invitations').update({
      metadata: { ...(row.metadata || {}), first_name: input.first_name, last_name: input.last_name, phone: input.phone || '', timezone: input.timezone || '' },
      updated_at: new Date().toISOString(),
    }).eq('id', row.id)
    if (error) throw error
  }
}

function nameChanged(person: Person, input: StudentInput) {
  return (person.first_name || '') !== input.first_name || (person.last_name || '') !== input.last_name
}

/**
 * A student who is listed for this account, as the student page finds them for
 * an admin: someone invited here who has not accepted (built from the invitation
 * alone), a profile this account owns, or an active learner here. The profile of
 * a person who is not listed is never returned.
 */
async function personInAccount(accountId: string, id: string): Promise<Person | null> {
  const [waiting] = await loadWaiting(accountId, [id], new Set())
  if (waiting) return waiting
  const [person] = await loadPeople(accountId, [id])
  if (!person) return null
  if (person.school_id !== accountId) {
    const membership = rethrow(await supabase.from('account_memberships').select('id')
      .eq('school_id', accountId).eq('person_id', id).eq('role', 'learner').eq('status', 'active').maybeSingle())
    if (!membership) return null
  }
  return person
}

// Whether a profile other than this one already uses the address. A like match
// with the wildcards escaped, then an exact check, so "a_b@x.com" never matches "axb@x.com".
async function addressUsedElsewhere(email: string, exceptId: string) {
  const rows = (rethrow(await supabase.from('user_profiles').select('id, email')
    .ilike('email', email.replace(/[\\%_]/g, '\\$&')).neq('id', exceptId).limit(5)) as Array<{ id: string; email: string | null }> | null) || []
  return rows.some((row) => row.id !== exceptId && row.email?.toLowerCase() === email)
}

// The old link must stop working, whatever address it went to.
async function revokePendingInvitations(accountId: string, studentId: string) {
  const { error } = await db.from('account_invitations').update({ status: 'revoked', updated_at: new Date().toISOString() })
    .eq('school_id', accountId).eq('role', 'student').eq('student_profile_id', studentId).eq('status', 'pending')
  if (error) throw error
}

/**
 * Put a student on a product course. The database function waits a student who can
 * still accept an invitation as a pending target and enrols anyone else. Safe to repeat.
 */
async function putOnCourse(accountId: string, actorId: string, person: Pick<Person, 'id'>, courseId: string) {
  const attached = await attachStudentsToCourse(accountId, actorId, courseId, [person.id])
  if (attached.skipped > 0) throw new Error('The student could not be put on the course')
}

/**
 * Take a student out of this account (STU-09). Their data stays. A person who is
 * only waiting for this account has its invitation withdrawn and nothing else.
 */
async function retireStudent(accountId: string, person: Person) {
  if (person.waiting) {
    // Not a member here yet: withdraw this account's invitation and waiting courses.
    // The person's profile and their other accounts are left alone.
    const { data, error } = await db.rpc('cancel_student_invitation', { p_school_id: accountId, p_student_id: person.id })
    if (error || !data?.found) throw error || new Error('Invitation not found')
    return
  }
  const { data, error } = await db.rpc('remove_user_from_school', { p_target_user_id: person.id, p_school_id: accountId })
  if (error) throw error
  if (data?.found) await syncSignInHint('student-roster', data.supabase_auth_id, data.remaining_school_id ?? null)
  if (!data?.found) {
    // A person who joined from another account has no profile link to this
    // one; revoke their membership here instead.
    const revoked = await supabase.from('student_centre_memberships')
      .update({ status: 'revoked', revoked_at: new Date().toISOString() })
      .eq('student_id', person.id).eq('school_id', accountId).eq('status', 'active')
    if (revoked.error) throw revoked.error
  }
}

/**
 * Correct the email of a student who has not joined (STU-07). The reply never
 * depends on whether the new address belongs to someone who already uses Kanvise.
 *
 * In place: the profile is this account's and nobody else uses the address. The
 * row keeps its id, the old links are revoked, and a new invitation goes to the
 * new address when one had been sent before (or the student had no address yet).
 *
 * Replaced: the student is waiting on this account's invitation, or the address
 * is someone else's. The student is added again for the new address through the
 * add flow, keeping the courses, notes, goal and consent, and the old row is
 * retired last. The id changes; the web follows it. Steps are ordered so a
 * failure leaves the old row in place and a retry is safe. Records outside
 * courses, notes, goal and consent stay with the old row (see pr-summary.md).
 */
async function changeEmail(c: any, person: Person, input: StudentInput): Promise<{ replacement: Person | null; invited: boolean } | { error: Response }> {
  const account = c.get('account') as AccountContext
  const actorId = (c.get('user') as { id: string }).id
  const email = input.email as string
  // A held record was never emailed and a student never invited has nothing to
  // redo. A student with no address yet is invited, as when they were added.
  const wasSent = (await loadInvitedAt(account.id, [person.id])).has(person.id)
  const invite = wasSent || !person.email
  const ctx = await invitationContext(c, invite)
  if ('error' in ctx) return ctx

  if (!person.waiting && person.school_id === account.id && !(await addressUsedElsewhere(email, person.id))) {
    await revokePendingInvitations(account.id, person.id)
    const { error } = await supabase.from('user_profiles').update({
      first_name: input.first_name, last_name: input.last_name, email, phone: input.phone, timezone: input.timezone,
      updated_at: new Date().toISOString(),
    }).eq('id', person.id)
    if (!error) {
      let invited = false
      if (invite) {
        try {
          await sendInvitation(ctx, { id: person.id, email, first_name: input.first_name, last_name: input.last_name, phone: input.phone, timezone: input.timezone }, null)
          invited = true
        } catch (inviteError) {
          console.error('[student-roster] edit invitation failed', { message: inviteError instanceof Error ? inviteError.message : 'unknown' })
        }
      }
      return { replacement: null, invited }
    }
    // Someone took the address after the check: replace instead.
    if ((error as any).code !== '23505') throw error
  }

  const links = await loadCourseLinks(account.id, [person.id])
  const linked = (links.courses.get(person.id) || []).map((course) => course.id)
  const courses = await productCoursesById(account.id, linked)
  const [first, ...rest] = courses
  const created = await createStudent(ctx, input, { courseId: first?.id ?? null, courseName: first?.name ?? null, invite })
  const replacement = await personInAccount(account.id, created.id)
  if (!replacement || replacement.id === person.id) throw new Error('The corrected student is not listed')
  for (const course of rest) await putOnCourse(account.id, actorId, replacement, course.id)
  await moveAccountRecords(account.id, person.id, replacement.id)
  await retireStudent(account.id, person)
  return { replacement, invited: created.invited }
}

// Notes, goal and recording consent are this account's records about the
// student. They follow the student to the new row. A row the new student
// already has here (they were a student here before) is kept as it is.
async function moveAccountRecords(accountId: string, fromId: string, toId: string) {
  const notes = await db.from('student_notes').update({ student_id: toId, updated_at: new Date().toISOString() }).eq('school_id', accountId).eq('student_id', fromId)
  if (notes.error) throw notes.error
  const [old, existing] = [await loadDetails(accountId, [fromId]), await loadDetails(accountId, [toId])]
  if (!old.has(fromId)) return
  const moved = existing.has(toId)
    ? await db.from('student_details').delete().eq('school_id', accountId).eq('student_id', fromId)
    : await db.from('student_details').update({ student_id: toId, updated_at: new Date().toISOString() }).eq('school_id', accountId).eq('student_id', fromId)
  if (moved.error) throw moved.error
}

// PUT /student-roster/:id/recording-consent: Record or Withdraw consent (STU-05).
studentRosterRouter.put('/:id/recording-consent', adminOnly, async (c) => {
  const parsed = z.object({ given: z.boolean() }).safeParse(await c.req.json().catch(() => null))
  if (!parsed.success) return c.json({ error: 'Say whether consent is given', code: 'VALIDATION_ERROR' }, 400)
  try {
    const found = await findStudent(c, c.req.param('id') as string)
    if ('error' in found) return found.error
    const account = c.get('account') as AccountContext
    await saveDetails(account.id, found.person.id, {
      recording_consent: parsed.data.given,
      recording_consent_by: c.get('user').id,
      recording_consent_at: new Date().toISOString(),
    })
    return c.json({ data: await studentPayload(c, found.person) })
  } catch (error) {
    return unavailable(c, error, 'consent')
  }
})

// PUT /student-roster/:id/recording-access: Casey can watch recordings On/Off.
studentRosterRouter.put('/:id/recording-access', adminOnly, async (c) => {
  const parsed = z.object({ allowed: z.boolean() }).safeParse(await c.req.json().catch(() => null))
  if (!parsed.success) return c.json({ error: 'Say whether the student can watch recordings', code: 'VALIDATION_ERROR' }, 400)
  try {
    const found = await findStudent(c, c.req.param('id') as string)
    if ('error' in found) return found.error
    const account = c.get('account') as AccountContext
    await saveDetails(account.id, found.person.id, { can_watch_recordings: parsed.data.allowed })
    return c.json({ data: await studentPayload(c, found.person) })
  } catch (error) {
    return unavailable(c, error, 'recording access')
  }
})

// POST /student-roster/:id/resend-invite (STU-08). One send an hour.
studentRosterRouter.post('/:id/resend-invite', adminOnly, async (c) => {
  try {
    const found = await findStudent(c, c.req.param('id') as string)
    if ('error' in found) return found.error
    const { person } = found
    if (person.onboarding_status === 'active') return c.json({ error: 'This student has already joined', code: 'STUDENT_ACTIVE' }, 409)
    if (!person.email) return c.json({ error: 'This student has no email address', code: 'EMAIL_REQUIRED' }, 400)
    const account = c.get('account') as AccountContext
    const last = (await loadInvitedAt(account.id, [person.id])).get(person.id)
    if (last && Date.now() - Date.parse(last) < RESEND_COOLDOWN_MS) {
      return c.json({ error: 'Sent less than an hour ago.', code: 'RECENTLY_SENT', data: { retry_at: new Date(Date.parse(last) + RESEND_COOLDOWN_MS).toISOString() } }, 429)
    }
    const ctx = await invitationContext(c, true)
    if ('error' in ctx) return ctx.error
    const expiresAt = await sendInvitation(ctx, { id: person.id, email: person.email, first_name: person.first_name, last_name: person.last_name, phone: person.phone, timezone: person.timezone }, null)
    return c.json({ data: { email: person.email, expires_at: expiresAt } })
  } catch (error) {
    console.error('[student-roster] resend failed', { message: error instanceof Error ? error.message : (error as any)?.message || 'unknown' })
    return c.json({ error: "We couldn't send the invitation. Try again.", code: 'INVITATION_UNAVAILABLE' }, 503)
  }
})

// DELETE /student-roster/:id: Remove student (STU-09). Keeps their data.
studentRosterRouter.delete('/:id', adminOnly, async (c) => {
  try {
    const found = await findStudent(c, c.req.param('id') as string)
    if ('error' in found) return found.error
    const account = c.get('account') as AccountContext
    await retireStudent(account.id, found.person)
    return c.json({ message: 'Student removed' })
  } catch (error) {
    console.error('[student-roster] remove failed', { message: error instanceof Error ? error.message : (error as any)?.message || 'unknown' })
    return c.json({ error: "We couldn't remove this student. Try again.", code: 'STUDENT_REMOVE_FAILED' }, 503)
  }
})

// POST /student-roster/:id/courses: put the student on a course (STU-05 Courses card).
// Product courses only. A student who still has to accept an invitation waits on it.
studentRosterRouter.post('/:id/courses', adminOnly, async (c) => {
  const parsed = z.object({ course_id: z.string().regex(UUID_PATTERN) }).safeParse(await c.req.json().catch(() => null))
  if (!parsed.success) return c.json({ error: 'Choose a course', code: 'VALIDATION_ERROR' }, 400)
  try {
    const found = await findStudent(c, c.req.param('id') as string)
    if ('error' in found) return found.error
    const { person } = found
    const account = c.get('account') as AccountContext
    const courseName = await productCourseName(account.id, parsed.data.course_id)
    if (!courseName) return c.json({ error: 'That course is not in your account', code: 'COURSE_NOT_FOUND' }, 400)
    try {
      await putOnCourse(account.id, c.get('user').id, person, parsed.data.course_id)
    } catch (error) {
      if (String((error as any)?.message) === 'COURSE_NOT_AVAILABLE') return c.json({ error: 'That course is not in your account', code: 'COURSE_NOT_FOUND' }, 400)
      throw error
    }
    return c.json({ data: await studentPayload(c, person) }, 201)
  } catch (error) {
    console.error('[student-roster] add to course failed', { message: error instanceof Error ? error.message : (error as any)?.message || 'unknown' })
    return c.json({ error: "We couldn't add this student to the course. Try again.", code: 'COURSE_UPDATE_FAILED' }, 503)
  }
})

// DELETE /student-roster/:id/courses/:courseId: take the student off a course.
// Past lessons and summaries stay; only the enrolment goes.
studentRosterRouter.delete('/:id/courses/:courseId', adminOnly, async (c) => {
  const courseId = c.req.param('courseId') as string
  if (!UUID_PATTERN.test(courseId)) return c.json({ error: 'Course not found', code: 'NOT_FOUND' }, 404)
  try {
    const found = await findStudent(c, c.req.param('id') as string)
    if ('error' in found) return found.error
    const account = c.get('account') as AccountContext
    await detachStudentFromCourse(account.id, found.person.id, courseId)
    return c.json({ data: await studentPayload(c, found.person) })
  } catch (error) {
    console.error('[student-roster] remove from course failed', { message: error instanceof Error ? error.message : (error as any)?.message || 'unknown' })
    return c.json({ error: "We couldn't remove this student from the course. Try again.", code: 'COURSE_UPDATE_FAILED' }, 503)
  }
})

// ---- Student notes (STU-06) ------------------------------------------------

type NoteRow = { id: string; author_id: string | null; body: string; pinned: boolean; edited_at: string | null; created_at: string }
const noteBodySchema = z.object({ body: z.string().trim().min(1).max(2000) })

async function notePayload(rows: NoteRow[], viewerId: string, isAdmin: boolean) {
  const authors = new Map<string, string>()
  for (const id of new Set(rows.map((row) => row.author_id).filter((id): id is string => Boolean(id)))) {
    authors.set(id, (await nameOf(id)) || 'Former tutor')
  }
  return rows.map((row) => ({
    id: row.id,
    body: row.body,
    pinned: row.pinned,
    edited: Boolean(row.edited_at),
    created_at: row.created_at,
    author_name: row.author_id ? authors.get(row.author_id) || 'Former tutor' : 'Former tutor',
    can_change: isAdmin || row.author_id === viewerId,
  }))
}

// GET /student-roster/:id/notes: newest first, pinned note on top.
studentRosterRouter.get('/:id/notes', staff, async (c) => {
  try {
    const found = await findStudent(c, c.req.param('id') as string)
    if ('error' in found) return found.error
    const account = c.get('account') as AccountContext
    const rows = rethrow(await db.from('student_notes').select('id, author_id, body, pinned, edited_at, created_at')
      .eq('school_id', account.id).eq('student_id', found.person.id)
      .order('pinned', { ascending: false }).order('created_at', { ascending: false }).limit(200)) as NoteRow[] | null
    return c.json({ data: await notePayload(rows || [], c.get('user').id, account.role === 'admin') })
  } catch (error) {
    return unavailable(c, error, 'notes')
  }
})

// POST /student-roster/:id/notes: admins, and tutors for students on their courses.
studentRosterRouter.post('/:id/notes', staff, async (c) => {
  const parsed = noteBodySchema.safeParse(await c.req.json().catch(() => null))
  if (!parsed.success) return c.json({ error: 'A note is 1 to 2,000 characters.', code: 'VALIDATION_ERROR' }, 400)
  try {
    const found = await findStudent(c, c.req.param('id') as string)
    if ('error' in found) return found.error
    const account = c.get('account') as AccountContext
    const { data, error } = await db.from('student_notes')
      .insert({ school_id: account.id, student_id: found.person.id, author_id: c.get('user').id, body: parsed.data.body })
      .select('id, author_id, body, pinned, edited_at, created_at').single()
    if (error || !data) throw error || new Error('No note returned')
    return c.json({ data: (await notePayload([data], c.get('user').id, account.role === 'admin'))[0] }, 201)
  } catch (error) {
    console.error('[student-roster] note create failed', { message: error instanceof Error ? error.message : (error as any)?.message || 'unknown' })
    return c.json({ error: "We couldn't save this note. Try again.", code: 'NOTE_SAVE_FAILED' }, 503)
  }
})

async function findNote(c: any, studentId: string, noteId: string): Promise<{ note: NoteRow } | { error: Response }> {
  const found = await findStudent(c, studentId)
  if ('error' in found) return found
  const account = c.get('account') as AccountContext
  if (!UUID_PATTERN.test(noteId)) return { error: c.json({ error: 'Note not found', code: 'NOT_FOUND' }, 404) }
  const note = rethrow(await db.from('student_notes').select('id, author_id, body, pinned, edited_at, created_at')
    .eq('id', noteId).eq('school_id', account.id).eq('student_id', studentId).maybeSingle()) as NoteRow | null
  if (!note) return { error: c.json({ error: 'Note not found', code: 'NOT_FOUND' }, 404) }
  // Edit, pin and delete belong to the author or an admin.
  if (account.role !== 'admin' && note.author_id !== c.get('user').id) {
    return { error: c.json({ error: 'Only the author or an admin can change this note.', code: 'INSUFFICIENT_ROLE' }, 403) }
  }
  return { note }
}

// PATCH /student-roster/:id/notes/:noteId: edit the text, or pin or unpin.
studentRosterRouter.patch('/:id/notes/:noteId', staff, async (c) => {
  const parsed = z.object({ body: z.string().trim().min(1).max(2000).optional(), pinned: z.boolean().optional() })
    .refine((value) => value.body !== undefined || value.pinned !== undefined)
    .safeParse(await c.req.json().catch(() => null))
  if (!parsed.success) return c.json({ error: 'A note is 1 to 2,000 characters.', code: 'VALIDATION_ERROR' }, 400)
  try {
    const studentId = c.req.param('id') as string
    const located = await findNote(c, studentId, c.req.param('noteId') as string)
    if ('error' in located) return located.error
    const account = c.get('account') as AccountContext
    const now = new Date().toISOString()
    if (parsed.data.pinned) {
      const cleared = await db.from('student_notes').update({ pinned: false }).eq('school_id', account.id).eq('student_id', studentId).eq('pinned', true)
      if (cleared.error) throw cleared.error
    }
    const patch: Record<string, unknown> = { updated_at: now }
    if (parsed.data.body !== undefined && parsed.data.body !== located.note.body) { patch.body = parsed.data.body; patch.edited_at = now }
    if (parsed.data.pinned !== undefined) patch.pinned = parsed.data.pinned
    const { data, error } = await db.from('student_notes').update(patch).eq('id', located.note.id).eq('school_id', account.id)
      .select('id, author_id, body, pinned, edited_at, created_at').single()
    if (error || !data) throw error || new Error('No note returned')
    return c.json({ data: (await notePayload([data], c.get('user').id, account.role === 'admin'))[0] })
  } catch (error) {
    console.error('[student-roster] note update failed', { message: error instanceof Error ? error.message : (error as any)?.message || 'unknown' })
    return c.json({ error: "We couldn't save this note. Try again.", code: 'NOTE_SAVE_FAILED' }, 503)
  }
})

studentRosterRouter.delete('/:id/notes/:noteId', staff, async (c) => {
  try {
    const located = await findNote(c, c.req.param('id') as string, c.req.param('noteId') as string)
    if ('error' in located) return located.error
    const account = c.get('account') as AccountContext
    const { error } = await db.from('student_notes').delete().eq('id', located.note.id).eq('school_id', account.id)
    if (error) throw error
    return c.json({ message: 'Note deleted' })
  } catch (error) {
    console.error('[student-roster] note delete failed', { message: error instanceof Error ? error.message : (error as any)?.message || 'unknown' })
    return c.json({ error: "We couldn't delete this note. Try again.", code: 'NOTE_DELETE_FAILED' }, 503)
  }
})
