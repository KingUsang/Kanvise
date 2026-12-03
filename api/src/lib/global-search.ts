import { supabase } from './supabase'
import { DEFAULT_CLASSROOM_OPENS_MINUTES } from './dashboard-overview'
import { loadClassroomOpensMinutes } from './account-settings'

/*
 * Global search for the staff app shell (01-app-shell SH-05). Only entity
 * types whose pages exist on this branch are searched, and every group is
 * scoped to the active account and to what the caller may open:
 *
 * | Group    | Who                | Opens                        |
 * |----------|--------------------|------------------------------|
 * | Students | admins; tutors     | /dashboard/students/{id}     |
 * | Tutors   | agency admins      | /dashboard/tutors            |
 * | Courses  | admins, tutors     | /dashboard/courses/{id}      |
 * | Lessons  | admins, tutors     | /dashboard/lessons/{id}      |
 * | Settings | admins; tutors see | /dashboard/settings?section= |
 * |          | only PERSONAL rows |                              |
 *
 * Tutors only find the Courses they teach, the Students on those Courses
 * and their own Lessons. A Student result opens the student page; the Tutors
 * page takes no filter yet, so a Tutor result opens the list.
 */

export const SEARCH_MIN_LENGTH = 2
export const SEARCH_MAX_LENGTH = 100
export const SEARCH_GROUP_LIMIT = 5

export type SearchType = 'student' | 'tutor' | 'course' | 'lesson' | 'setting'
export type SearchLessonStatus = 'planned' | 'starting-soon' | 'live' | 'complete'

export type SearchResult = {
  id: string
  type: SearchType
  name: string
  detail: string | null
  href: string
  status?: SearchLessonStatus
  scheduled_at?: string
}

export type SearchGroup = { type: SearchType; label: string; results: SearchResult[] }

export type SearchCaller = {
  personId: string
  accountId: string
  role: 'admin' | 'tutor'
  timezone: string
}

const groupLabels: Record<SearchType, string> = {
  student: 'Students',
  tutor: 'Tutors',
  course: 'Courses',
  lesson: 'Lessons',
  setting: 'Settings',
}

/**
 * Settings that exist (12 Search and Jump to). Kavi and Billing remain hidden
 * until their contracts exist. `personal` rows are the only ones an agency
 * tutor sees.
 */
type SettingEntry = { id: string; title: string; section: string; sectionLabel: string; card: string | null; personal: boolean; words?: string }
const SETTINGS_CATALOGUE: SettingEntry[] = [
  { id: 'photo', title: 'Photo', section: 'profile', sectionLabel: 'My profile', card: null, personal: true, words: 'picture avatar' },
  { id: 'name', title: 'First name and last name', section: 'profile', sectionLabel: 'My profile', card: null, personal: true },
  { id: 'display-name', title: 'Display name for students', section: 'profile', sectionLabel: 'My profile', card: null, personal: true },
  { id: 'bio', title: 'Short bio', section: 'profile', sectionLabel: 'My profile', card: null, personal: true },
  { id: 'timezone', title: 'Timezone', section: 'profile', sectionLabel: 'My profile', card: null, personal: true },
  { id: 'whatsapp', title: 'WhatsApp number', section: 'profile', sectionLabel: 'My profile', card: null, personal: true, words: 'phone' },
  { id: 'email', title: 'Email', section: 'security', sectionLabel: 'Sign-in and security', card: null, personal: true, words: 'change email address' },
  { id: 'password', title: 'Password', section: 'security', sectionLabel: 'Sign-in and security', card: null, personal: true },
  { id: 'devices', title: 'Sign out everywhere else', section: 'security', sectionLabel: 'Sign-in and security', card: null, personal: true, words: 'devices sessions' },
  { id: 'notification-preferences', title: 'Notification preferences', section: 'notifications', sectionLabel: 'Notifications', card: null, personal: true, words: 'push email alerts reminders' },
  { id: 'audience', title: 'Who you mostly teach', section: 'teach', sectionLabel: 'How you teach', card: null, personal: false, words: 'children teens adults' },
  { id: 'class-format', title: 'How you usually teach', section: 'teach', sectionLabel: 'How you teach', card: null, personal: false, words: 'one-to-one small groups' },
  { id: 'subjects', title: 'Subjects', section: 'teach', sectionLabel: 'How you teach', card: null, personal: false },
  { id: 'lesson-length', title: 'Default lesson length', section: 'lessons', sectionLabel: 'Lessons and classroom', card: 'Lessons', personal: false, words: 'minutes duration' },
  { id: 'classroom-opens', title: 'Classroom opens for students', section: 'lessons', sectionLabel: 'Lessons and classroom', card: 'Lessons', personal: false, words: 'starting soon' },
  { id: 'reminders', title: 'Remind students', section: 'lessons', sectionLabel: 'Lessons and classroom', card: 'Lessons', personal: false },
  { id: 'auto-end', title: 'End lessons automatically', section: 'lessons', sectionLabel: 'Lessons and classroom', card: 'Lessons', personal: false },
  { id: 'record-lessons', title: 'Record lessons', section: 'lessons', sectionLabel: 'Lessons and classroom', card: 'Recordings', personal: false, words: 'consent' },
  { id: 'watch-recordings', title: 'Students can watch recordings', section: 'lessons', sectionLabel: 'Lessons and classroom', card: 'Recordings', personal: false },
  { id: 'keep-recordings', title: 'Keep recordings for', section: 'lessons', sectionLabel: 'Lessons and classroom', card: 'Recordings', personal: false, words: 'days delete' },
  { id: 'account-name', title: 'Name', section: 'general', sectionLabel: 'General', card: null, personal: false, words: 'agency tutoring' },
  { id: 'logo', title: 'Logo', section: 'general', sectionLabel: 'General', card: null, personal: false },
  { id: 'country', title: 'Country and currency', section: 'general', sectionLabel: 'General', card: null, personal: false },
  { id: 'account-timezone', title: 'Account timezone', section: 'general', sectionLabel: 'General', card: null, personal: false },
  { id: 'export-student', title: "Export a student's data", section: 'data', sectionLabel: 'Data and privacy', card: null, personal: false, words: 'download privacy' },
  { id: 'delete-student', title: "Delete a student's data", section: 'data', sectionLabel: 'Data and privacy', card: null, personal: false, words: 'erase privacy remove' },
]

export function searchSettings(caller: Pick<SearchCaller, 'role'>, term: string): SearchResult[] {
  const needle = term.toLowerCase()
  return SETTINGS_CATALOGUE
    .filter((entry) => caller.role === 'admin' || entry.personal)
    .filter((entry) => `${entry.title} ${entry.sectionLabel} ${entry.card ?? ''} ${entry.words ?? ''}`.toLowerCase().includes(needle))
    .slice(0, SEARCH_GROUP_LIMIT)
    .map((entry) => ({
      id: entry.id,
      type: 'setting' as const,
      name: entry.title,
      detail: entry.card ? `${entry.sectionLabel} › ${entry.card}` : entry.sectionLabel,
      href: `/dashboard/settings?section=${entry.section}&row=${entry.id}`,
    }))
}

/**
 * Turns the typed text into an ILIKE "contains" pattern that matches it
 * literally. `%`, `_` and `\` are escaped; PostgREST also reads `*` as `%`,
 * which cannot be escaped, so it becomes a single-character wildcard.
 */
export function containsPattern(term: string) {
  const escaped = term.replace(/[\\%_]/g, (character) => `\\${character}`).replace(/\*/g, '_')
  return `%${escaped}%`
}

/** Trimmed search text, or null when it is too short or too long to search. */
export function normaliseSearchTerm(raw: unknown) {
  if (typeof raw !== 'string') return null
  const term = raw.trim().replace(/\s+/g, ' ')
  if (term.length < SEARCH_MIN_LENGTH || term.length > SEARCH_MAX_LENGTH) return null
  return term
}

function fullName(row: { first_name?: string | null; last_name?: string | null }) {
  return [row.first_name, row.last_name].map((part) => (part || '').trim()).filter(Boolean).join(' ')
}

function rethrow<T>(result: { data: T | null; error: unknown }) {
  if (result.error) throw result.error
  return result.data
}

type PersonRow = { id: string; first_name: string | null; last_name: string | null; email: string | null; created_at?: string }
type MembershipRow = { person: PersonRow | PersonRow[] | null }

/**
 * People in one account with a role, matched on first name, last name, email
 * and "first last". The account comes from active account_memberships, so a
 * person who belongs to several accounts is found in each of them, not only in
 * the one stored on their profile (DEV-ACC-001). A student is a "learner"
 * membership. Separate parameterised filters keep typed text out of PostgREST
 * `or()` strings.
 */
async function searchPeople(accountId: string, role: 'student' | 'tutor', term: string, onlyPersonIds?: string[]) {
  if (onlyPersonIds && !onlyPersonIds.length) return []
  const pattern = containsPattern(term)
  const base = (personIds?: string[]) => {
    const query = supabase.from('account_memberships')
      .select('person:user_profiles!account_memberships_person_id_fkey!inner(id, first_name, last_name, email, created_at)')
      .eq('school_id', accountId)
      .eq('role', role === 'student' ? 'learner' : 'tutor')
      .eq('status', 'active')
      .eq('person.is_active', true)
      .order('joined_at', { ascending: false })
      .limit(SEARCH_GROUP_LIMIT)
    return personIds ? query.in('person_id', personIds) : query
  }
  // A long id list is sent in chunks so the request URL stays short.
  const idChunks: Array<string[] | undefined> = []
  if (onlyPersonIds) for (let offset = 0; offset < onlyPersonIds.length; offset += 100) idChunks.push(onlyPersonIds.slice(offset, offset + 100))
  else idChunks.push(undefined)
  const space = term.indexOf(' ')
  const queries = idChunks.flatMap((personIds) => {
    const chunkQueries = [
      base(personIds).ilike('person.first_name', pattern),
      base(personIds).ilike('person.last_name', pattern),
      base(personIds).ilike('person.email', pattern),
    ]
    if (space > 0) {
      chunkQueries.push(base(personIds)
        .ilike('person.first_name', containsPattern(term.slice(0, space)))
        .ilike('person.last_name', containsPattern(term.slice(space + 1))))
    }
    return chunkQueries
  })
  const results = await Promise.all(queries)
  const seen = new Map<string, PersonRow>()
  for (const result of results) {
    for (const row of (rethrow(result) || []) as unknown as MembershipRow[]) {
      const person = Array.isArray(row.person) ? row.person[0] : row.person
      if (person && !seen.has(person.id)) seen.set(person.id, person)
    }
  }
  return [...seen.values()].slice(0, SEARCH_GROUP_LIMIT)
}

async function searchStudents(caller: SearchCaller, term: string): Promise<SearchResult[]> {
  // Admins and independent owners find every student in the account. An agency
  // tutor finds only the students on the courses they teach (D-35, OQ-18).
  const teaching = await tutorTeaching(caller)
  const own = teaching ? await tutorStudentIds(caller, teaching) : undefined
  const rows = await searchPeople(caller.accountId, 'student', term, own)
  return rows.map((row) => ({
    id: row.id,
    type: 'student',
    name: fullName(row) || row.email || 'Student',
    detail: row.email || 'No email',
    href: `/dashboard/students/${encodeURIComponent(row.id)}`,
  }))
}

async function searchTutors(caller: SearchCaller, term: string): Promise<SearchResult[]> {
  const rows = await searchPeople(caller.accountId, 'tutor', term)
  return rows.map((row) => ({
    id: row.id,
    type: 'tutor',
    name: fullName(row) || row.email || 'Tutor',
    detail: row.email || 'No email',
    href: '/dashboard/tutors',
  }))
}

export type Teaching = { subjectIds: string[]; programmeIds: string[]; subProgrammeIds: string[] }

/**
 * What a tutor teaches: the subjects assigned to them, and the Course
 * containers (programmes) and sub-programmes those subjects sit in. Courses
 * follow GET /classes, which shows a tutor only Courses with a subject
 * assigned to them. Returns null for admins, who see every Course in the
 * account.
 */
export async function tutorTeaching(caller: SearchCaller): Promise<Teaching | null> {
  if (caller.role !== 'tutor') return null
  const none = { subjectIds: [], programmeIds: [], subProgrammeIds: [] }
  const assignments = rethrow(await supabase.from('tutor_course_assignments')
    .select('course_id')
    .eq('school_id', caller.accountId)
    .eq('tutor_id', caller.personId)) as Array<{ course_id: string }> | null
  const subjectIds = [...new Set((assignments || []).map((row) => row.course_id))]
  if (!subjectIds.length) return none
  const subjects = rethrow(await supabase.from('courses')
    .select('id, programme_id, sub_programme_id')
    .eq('school_id', caller.accountId)
    .in('id', subjectIds)) as Array<{ programme_id: string | null; sub_programme_id: string | null }> | null
  const ids = new Set<string>()
  const subProgrammeIds = new Set<string>()
  for (const subject of subjects || []) {
    if (subject.programme_id) ids.add(subject.programme_id)
    if (subject.sub_programme_id) subProgrammeIds.add(subject.sub_programme_id)
  }
  if (subProgrammeIds.size) {
    const parents = rethrow(await supabase.from('sub_programmes')
      .select('id, programme_id')
      .eq('school_id', caller.accountId)
      .in('id', [...subProgrammeIds])) as Array<{ programme_id: string | null }> | null
    for (const parent of parents || []) if (parent.programme_id) ids.add(parent.programme_id)
  }
  return { subjectIds, programmeIds: [...ids], subProgrammeIds: [...subProgrammeIds] }
}

/**
 * The people enrolled on what a tutor teaches ("the students on your
 * courses", 06 STU-01): an enrolment in one of their subjects, in the Course
 * or sub-programme the subject sits in. Same relationship as
 * courseAccessEnrolmentFilter.
 */
export async function tutorStudentIds(caller: SearchCaller, teaching: Teaching) {
  const filters = [
    ...teaching.subjectIds.map((id) => `course_id.eq.${id}`),
    ...teaching.programmeIds.map((id) => `programme_id.eq.${id}`),
    ...teaching.subProgrammeIds.map((id) => `sub_programme_id.eq.${id}`),
  ]
  if (!filters.length) return []
  const rows = rethrow(await supabase.from('enrolments')
    .select('student_id')
    .eq('school_id', caller.accountId)
    .or(filters.join(','))) as Array<{ student_id: string }> | null
  return [...new Set((rows || []).map((row) => row.student_id))]
}

/**
 * Courses are the product courses of the account (04): not the sample course,
 * not the older subjects and programmes. A tutor finds only those assigned to
 * them. Archived courses are found too, marked Archived.
 */
async function searchCourses(caller: SearchCaller, term: string): Promise<SearchResult[]> {
  let visibleIds: string[] | null = null
  if (caller.role === 'tutor') {
    const teaching = await tutorTeaching(caller)
    visibleIds = teaching ? teaching.subjectIds : []
    if (!visibleIds.length) return []
  }
  let query = supabase.from('courses')
    .select('id, name, subject, status')
    .eq('school_id', caller.accountId)
    .eq('kind', 'course')
    .eq('is_sample', false)
    .ilike('name', containsPattern(term))
  if (visibleIds) query = query.in('id', visibleIds)
  const rows = rethrow(await query.order('name', { ascending: true }).limit(SEARCH_GROUP_LIMIT)) as Array<{ id: string; name: string; subject: string | null; status: string }> | null
  return (rows || []).map((row) => ({
    id: row.id,
    type: 'course',
    name: row.name,
    detail: row.status === 'archived' ? 'Archived' : row.subject,
    href: `/dashboard/courses/${encodeURIComponent(row.id)}`,
  }))
}

type LessonRow = {
  id: string
  title: string | null
  scheduled_at: string
  duration_minutes: number | null
  status: string
  classroom_provider?: string | null
  provider_room_status?: string | null
  course?: { name: string | null } | Array<{ name: string | null }> | null
}

/**
 * The status chip for a lesson (SH-15). A stale "live" row is not shown as
 * Live unless its room is verified, matching GET /live-classes.
 */
export function lessonChipStatus(
  row: Pick<LessonRow, 'status' | 'scheduled_at' | 'classroom_provider' | 'provider_room_status'> & { duration_minutes?: number | null },
  now: Date,
  opensMinutes = DEFAULT_CLASSROOM_OPENS_MINUTES,
): SearchLessonStatus {
  if (row.status === 'live') {
    const verified = row.classroom_provider !== 'plugnmeet' || row.provider_room_status === 'active'
    if (verified) return 'live'
  }
  if (['completed', 'ending', 'interrupted'].includes(row.status)) return 'complete'
  // Starting soon: the classroom has opened and the lesson time has not run out.
  const startsIn = Date.parse(row.scheduled_at) - now.getTime()
  const lasts = (row.duration_minutes || 60) * 60_000
  return startsIn <= opensMinutes * 60_000 && startsIn > -lasts ? 'starting-soon' : 'planned'
}

function lessonDate(iso: string, timezone: string) {
  return new Intl.DateTimeFormat('en-GB', { timeZone: timezone, day: 'numeric', month: 'short', year: 'numeric' }).format(new Date(iso))
}

async function searchLessons(caller: SearchCaller, term: string, now: Date): Promise<SearchResult[]> {
  const nowIso = now.toISOString()
  const opensMinutes = await loadClassroomOpensMinutes(caller.accountId)
  const base = () => {
    let query = supabase.from('live_classes')
      .select('id, title, scheduled_at, duration_minutes, status, classroom_provider, provider_room_status, course:courses!live_classes_course_id_fkey(name)')
      .eq('school_id', caller.accountId)
      .neq('status', 'cancelled')
      .ilike('title', containsPattern(term))
    if (caller.role === 'tutor') query = query.eq('tutor_id', caller.personId)
    return query
  }
  // Upcoming lessons first, soonest first; then past lessons, newest first.
  const [upcoming, past] = await Promise.all([
    base().gte('scheduled_at', nowIso).order('scheduled_at', { ascending: true }).limit(SEARCH_GROUP_LIMIT),
    base().lt('scheduled_at', nowIso).order('scheduled_at', { ascending: false }).limit(SEARCH_GROUP_LIMIT),
  ])
  const rows = [...((rethrow(upcoming) || []) as LessonRow[]), ...((rethrow(past) || []) as LessonRow[])].slice(0, SEARCH_GROUP_LIMIT)
  return rows.map((row) => {
    const course = Array.isArray(row.course) ? row.course[0] : row.course
    const date = lessonDate(row.scheduled_at, caller.timezone)
    return {
      id: row.id,
      type: 'lesson',
      name: row.title?.trim() || 'Lesson',
      detail: course?.name ? `${course.name} · ${date}` : date,
      href: `/dashboard/lessons/${encodeURIComponent(row.id)}`,
      status: lessonChipStatus(row, now, opensMinutes),
      scheduled_at: row.scheduled_at,
    }
  })
}

async function accountIsAgency(accountId: string) {
  const school = rethrow(await supabase.from('schools').select('account_type').eq('id', accountId).maybeSingle()) as { account_type?: string | null } | null
  return school?.account_type !== 'independent'
}

/** Groups with at least one result, in the order the palette shows them. */
export async function globalSearch(caller: SearchCaller, term: string, now = new Date()): Promise<SearchGroup[]> {
  const isAdmin = caller.role === 'admin'
  const [students, tutors, courses, lessons] = await Promise.all([
    searchStudents(caller, term),
    isAdmin ? accountIsAgency(caller.accountId).then((agency) => (agency ? searchTutors(caller, term) : [])) : Promise.resolve([]),
    searchCourses(caller, term),
    searchLessons(caller, term, now),
  ])
  const settings = searchSettings(caller, term)
  const groups: Array<[SearchType, SearchResult[]]> = [['student', students], ['tutor', tutors], ['course', courses], ['lesson', lessons], ['setting', settings]]
  return groups
    .filter(([, results]) => results.length > 0)
    .map(([type, results]) => ({ type, label: groupLabels[type], results }))
}
