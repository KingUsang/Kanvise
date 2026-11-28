import { supabase } from './supabase'

const db = supabase as any
const MAX_ROWS = 5_000

export type WaitingInvitation = {
  student_profile_id: string
  email: string
  status: string
  created_at: string
  metadata: Record<string, unknown> | null
}

function rethrow<T>(result: { data: T | null; error: unknown }) {
  if (result.error) throw result.error
  return result.data
}

function chunks<T>(items: T[], size = 100) {
  const out: T[][] = []
  for (let index = 0; index < items.length; index += size) out.push(items.slice(index, index + size))
  return out
}

/**
 * The newest pending or expired student invitation of each person who has
 * already joined Kanvise (an active profile) and is not yet a student of this
 * account. These are the people who have to accept before they are listed, so
 * the Students list and the dashboard count read them from here and agree.
 * Only ids and what this account typed are read: the profile is checked with an
 * id-only read. `skip` is a set of profile ids to leave out.
 */
export async function loadWaitingInvitations(accountId: string, onlyIds: string[] | null, skip: Set<string>): Promise<WaitingInvitation[]> {
  const invitations: WaitingInvitation[] = []
  const wanted = (rows: unknown) => {
    for (const row of (rows || []) as WaitingInvitation[]) {
      if (row.student_profile_id && !skip.has(row.student_profile_id)) invitations.push(row)
    }
  }
  const select = 'student_profile_id, email, status, created_at, metadata'
  if (onlyIds) {
    for (const ids of chunks(onlyIds)) {
      wanted(rethrow(await db.from('account_invitations').select(select)
        .eq('school_id', accountId).eq('role', 'student').in('status', ['pending', 'expired']).in('student_profile_id', ids)
        .order('created_at', { ascending: false })))
    }
  } else {
    wanted(rethrow(await db.from('account_invitations').select(select)
      .eq('school_id', accountId).eq('role', 'student').in('status', ['pending', 'expired'])
      .order('created_at', { ascending: false }).limit(MAX_ROWS)))
  }
  // The newest invitation per person is the one that counts.
  const newest = new Map<string, WaitingInvitation>()
  for (const row of invitations) if (!newest.has(row.student_profile_id)) newest.set(row.student_profile_id, row)
  if (!newest.size) return []

  const joined = new Set<string>()
  for (const ids of chunks([...newest.keys()])) {
    for (const row of (rethrow(await supabase.from('user_profiles').select('id')
      .eq('is_active', true).eq('onboarding_status', 'active').in('id', ids)) as Array<{ id: string }> | null) || []) joined.add(row.id)
  }
  const members = new Set<string>()
  for (const ids of chunks([...joined])) {
    for (const row of (rethrow(await supabase.from('account_memberships').select('person_id')
      .eq('school_id', accountId).eq('role', 'learner').eq('status', 'active').in('person_id', ids)) as Array<{ person_id: string }> | null) || []) members.add(row.person_id)
  }
  return [...newest.values()].filter((row) => joined.has(row.student_profile_id) && !members.has(row.student_profile_id))
}
