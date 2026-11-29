import { getApiUrl } from '@/config/api'
import { apiRequest, ApiRequestError } from '@/lib/api-request'

export type PersonStatus = 'active' | 'invited' | 'declined' | 'removed'
export type CourseLink = { id: string; name: string; colour?: string | null }

/** One row of Tutors (TM-01) or Team (TM-07). Invitations that were not accepted have no profile. */
export type StaffRow = {
  id: string
  kind: 'person' | 'invitation'
  first_name: string
  last_name: string
  email: string
  timezone: string | null
  status: PersonStatus
  expired: boolean
  /** An admin (on Tutors: an admin who teaches too). */
  is_admin: boolean
  teaches: boolean
  is_you: boolean
  courses: CourseLink[]
  invited_at: string | null
}

export type TutorStatusFilter = 'all' | 'active' | 'invited' | 'removed'
export type TutorCounts = Record<TutorStatusFilter, number>
export type TutorList = { rows: StaffRow[]; counts: TutorCounts; hasTutors: boolean; youTeach: boolean }

export type AddPersonValues = { first_name: string; last_name: string; email: string; timezone: string; course_ids: string[] }
export type Moved = { course_id: string; course_name: string; tutor_id: string; tutor_name: string }
export type RemoveResult = { removed: boolean; stopped_teaching: boolean; moved: Moved[] }

const base = () => `${getApiUrl()}/team-roster`
const json = (method: string, body?: unknown): RequestInit => ({
  method,
  headers: { 'Content-Type': 'application/json' },
  body: body === undefined ? undefined : JSON.stringify(body),
})
const send = <T,>(path: string, fallback: string, init?: RequestInit) => apiRequest<T>(`${base()}${path}`, fallback, init)

export const staffName = (row: Pick<StaffRow, 'first_name' | 'last_name' | 'email'>) =>
  `${row.first_name} ${row.last_name}`.trim() || row.email

export async function fetchTutors(filters: { status: TutorStatusFilter; q: string }): Promise<TutorList> {
  const params = new URLSearchParams()
  if (filters.status !== 'all') params.set('status', filters.status)
  if (filters.q) params.set('q', filters.q)
  const text = params.toString()
  const body = await send<{ data: StaffRow[]; counts: TutorCounts; has_tutors: boolean; you_teach: boolean }>(
    text ? `/tutors?${text}` : '/tutors', "Couldn't load tutors. Try again.")
  return { rows: body.data, counts: body.counts, hasTutors: body.has_tutors, youTeach: body.you_teach }
}

export async function fetchTutor(id: string) {
  return (await send<{ data: StaffRow }>(`/tutors/${encodeURIComponent(id)}`, "Couldn't load this tutor. Try again.")).data
}

export async function fetchTeam() {
  return (await send<{ data: StaffRow[] }>('/team', "Couldn't load your team. Try again.")).data
}

/** What Add tutor needs to ask: the person is an admin who is not a tutor yet (TM-10). */
export function adminConfirmOf(error: unknown): { id: string; name: string; isSelf: boolean } | null {
  if (!(error instanceof ApiRequestError) || error.code !== 'ADMIN_CONFIRM_REQUIRED') return null
  const details = error.details as { id?: string; name?: string; is_self?: boolean } | undefined
  return details?.id ? { id: details.id, name: details.name ?? '', isSelf: Boolean(details.is_self) } : null
}

/** The row an "already in your agency" failure points at, for Open their page. */
export function existingPersonOf(error: unknown): string | null {
  if (!(error instanceof ApiRequestError) || error.code !== 'ALREADY_IN_AGENCY') return null
  return (error.details as { id?: string } | undefined)?.id ?? null
}

export type AddResult = { id: string; kind: 'person' | 'invitation'; invited: boolean; is_self?: boolean; email_sent?: boolean }

export async function addTutor(values: AddPersonValues, confirmAdmin = false) {
  return (await send<{ data: AddResult }>('/tutors', "We couldn't add this tutor. Try again.",
    json('POST', { ...values, timezone: values.timezone || null, confirm_admin: confirmAdmin }))).data
}

export async function addTeamMember(values: Pick<AddPersonValues, 'first_name' | 'last_name' | 'email'>) {
  return (await send<{ data: AddResult }>('/team', "We couldn't add this team member. Try again.", json('POST', values))).data
}

export async function addMeAsTutor() {
  await send('/me/teaching', "We couldn't add you as a tutor. Try again.", json('POST'))
}

export async function editTutor(id: string, values: { first_name: string; last_name: string; timezone: string; email?: string }) {
  return (await send<{ data: { id: string } }>(`/tutors/${encodeURIComponent(id)}`, "We couldn't save these changes. Try again.",
    json('PATCH', { ...values, timezone: values.timezone || null }))).data
}

export async function resendInvite(kind: 'tutors' | 'team', id: string, again = false) {
  return (await send<{ data: { id: string; email: string } }>(`/${kind}/${encodeURIComponent(id)}/${again ? 'invite-again' : 'resend'}`,
    "We couldn't send the invitation. Try again.", json('POST'))).data
}

/** Courses a person teaches that still need a new tutor, from a 409 REASSIGN_REQUIRED. */
export function reassignNeeded(error: unknown): CourseLink[] | null {
  if (!(error instanceof ApiRequestError) || error.code !== 'REASSIGN_REQUIRED') return null
  return (error.details as { courses?: CourseLink[] } | undefined)?.courses ?? null
}

export async function removePerson(kind: 'tutors' | 'team', id: string, reassign: Record<string, string> = {}) {
  return (await send<{ data: RemoveResult }>(`/${kind}/${encodeURIComponent(id)}/remove`, "We couldn't remove this person. Try again.", json('POST', { reassign }))).data
}

export type CourseChoice = { id: string; name: string; colour?: string | null; otherTutors: string[] }

/** The agency's running courses with who already teaches each (Add tutor, TM-03). */
export async function fetchCourseChoices(): Promise<CourseChoice[]> {
  const body = await apiRequest<{ data?: Array<{ id: string; name: string; colour?: string | null; tutors?: Array<{ first_name: string; last_name: string }> }> }>(
    `${getApiUrl()}/course-hub/options`, "We couldn't load your courses.")
  return (body.data || []).map((course) => ({
    id: course.id,
    name: course.name,
    colour: course.colour ?? null,
    otherTutors: (course.tutors || []).map((tutor) => `${tutor.first_name} ${tutor.last_name}`.trim()).filter(Boolean),
  }))
}

/** Toast after Remove (TM-06): "Michael Chen removed. 2 courses moved to Priya Shah." */
export function removedMessage(name: string, result: RemoveResult) {
  if (result.stopped_teaching) return `${name} stopped teaching. They stay an admin.`
  if (result.moved.length === 0) return `${name} removed.`
  const who = [...new Set(result.moved.map((item) => item.tutor_name))]
  const target = who.length === 1 ? who[0] : `${who.length} tutors`
  return `${name} removed. ${result.moved.length} ${result.moved.length === 1 ? 'course' : 'courses'} moved to ${target}.`
}
