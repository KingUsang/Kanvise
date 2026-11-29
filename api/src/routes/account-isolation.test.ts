import { beforeEach, describe, expect, it, vi } from 'vitest'

/*
 * A person who belongs to two tutoring accounts reaches each account's data
 * and nothing else. This test runs the real account middleware
 * (jwt -> profile -> active membership -> account context) against a small
 * in-memory database and records every query, so it proves two things:
 *   1. each query that reads account data carries the requested account's
 *      school_id and never the other account's, and
 *   2. what comes back belongs only to the requested account.
 * Account C, where the person has no membership, is always denied.
 */

type Row = Record<string, any>
type Query = { table: string; calls: Array<{ method: string; args: unknown[] }> }

const A = '10000000-0000-4000-8000-0000000000aa'
const B = '10000000-0000-4000-8000-0000000000bb'
const C = '10000000-0000-4000-8000-0000000000cc'

const P1 = '20000000-0000-4000-8000-000000000001' // admin in A and in B
const P2 = '20000000-0000-4000-8000-000000000002' // tutor in A, student in B
const SA = '30000000-0000-4000-8000-0000000000a1' // a student of A
const SB = '30000000-0000-4000-8000-0000000000b1' // a student of B
const TA = '40000000-0000-4000-8000-0000000000a1' // a tutor of A
const TB = '40000000-0000-4000-8000-0000000000b1' // a tutor of B

const state = vi.hoisted(() => ({
  db: {} as Record<string, any[]>,
  queries: [] as Array<{ table: string; calls: Array<{ method: string; args: unknown[] }> }>,
}))

function run(table: string, calls: Query['calls']) {
  let rows: Row[] = [...(state.db[table] || [])]
  for (const call of calls) {
    const [column, value] = call.args as [string, any]
    if (call.method === 'eq' && !String(column).includes('.')) rows = rows.filter((row) => row[column] === value)
    if (call.method === 'neq') rows = rows.filter((row) => row[column] !== value)
    if (call.method === 'in') rows = rows.filter((row) => (value as unknown[]).includes(row[column]))
    if (call.method === 'is') rows = rows.filter((row) => (row[column] ?? null) === value)
  }
  return rows
}

function from(table: string) {
  const query: Query = { table, calls: [] }
  state.queries.push(query)
  const head = () => query.calls.some((call) => call.method === 'select' && (call.args[1] as any)?.head)
  const result = () => {
    const rows = run(table, query.calls)
    return head() ? { data: null, error: null, count: rows.length } : { data: rows, error: null }
  }
  const value: any = {
    then: (resolve: (v: any) => void, reject: (e: unknown) => void) => Promise.resolve(result()).then(resolve, reject),
    maybeSingle: async () => ({ data: run(table, query.calls)[0] ?? null, error: null }),
    single: async () => ({ data: run(table, query.calls)[0] ?? null, error: null }),
  }
  for (const method of ['select', 'eq', 'neq', 'in', 'is', 'not', 'gte', 'lte', 'gt', 'lt', 'ilike', 'or', 'order', 'limit', 'range']) {
    value[method] = (...args: unknown[]) => { query.calls.push({ method, args }); return value }
  }
  return value
}

vi.mock('../lib/supabase', () => ({
  supabase: { from: (table: string) => from(table), rpc: vi.fn(async () => ({ data: null, error: null })), auth: { admin: {} } },
}))
vi.mock('../middleware/jwt-verifier', () => ({
  createJwtVerifier: () => async (token: string) => ({ sub: `auth-${token}`, email: `${token}@example.invalid` }),
}))
vi.mock('../lib/account-invitations', async () => ({
  ...(await vi.importActual<typeof import('../lib/account-invitations')>('../lib/account-invitations')),
  createAccountInvitation: vi.fn(),
}))
vi.mock('../emails/send-student-invitation', () => ({ sendStudentInvitation: vi.fn() }))
vi.mock('../emails/send-tutor-invitation', () => ({ sendTutorInvitation: vi.fn() }))

import { Hono } from 'hono'
import { studentRosterRouter } from './student-roster'
import { teamRosterRouter } from './team-roster'
import { dashboardRouter } from './dashboard'
import { studentSettingsRouter } from './student-settings'

const app = new Hono()
app.route('/student-roster', studentRosterRouter)
app.route('/team-roster', teamRosterRouter)
app.route('/dashboard', dashboardRouter)
app.route('/', studentSettingsRouter)

const profile = (id: string, over: Row = {}) => ({
  id, supabase_auth_id: `auth-${id.slice(0, 4)}`, school_id: A, role: 'tutor', kanvise_user_id: `KNV-${id.slice(-4)}`,
  first_name: 'First', last_name: 'Last', email: `${id.slice(-4)}@example.invalid`, phone: null, timezone: null,
  is_active: true, onboarding_status: 'active', created_at: '2026-11-01T10:00:00Z', ...over,
})
const membership = (person_id: string, school_id: string, role: string, over: Row = {}) => ({
  id: `m-${person_id.slice(-2)}-${school_id.slice(-2)}`, person_id, school_id, role, status: 'active', can_teach: false, ...over,
})

async function call(as: 'p1' | 'p2', account: string | null, path: string) {
  state.queries.length = 0
  const headers: Record<string, string> = { Authorization: `Bearer ${as}` }
  if (account) headers['X-Kanvise-Account-Id'] = account
  const response = await app.request(path, { headers })
  return { status: response.status, body: (await response.json()) as any, queries: [...state.queries] }
}

// Tables whose rows belong to one account. user_profiles is the person's own
// row and is reached by id (or by the home school_id, which is checked below).
const ACCOUNT_TABLES = new Set([
  'account_memberships', 'account_invitations', 'enrolments', 'pending_student_enrolments', 'student_details',
  'courses', 'tutor_course_assignments', 'live_classes', 'student_notes',
])

function schoolFilters(query: Query) {
  return query.calls.filter((call) => call.method === 'eq' && call.args[0] === 'school_id').map((call) => call.args[1])
}

/** Every account-data query names the requested account, and no query names another. */
function expectScoped(queries: Query[], requested: string, others: string[]) {
  expect(queries.length).toBeGreaterThan(0)
  for (const query of queries) {
    const named = schoolFilters(query)
    for (const other of others) expect(named, `${query.table} must not name ${other}`).not.toContain(other)
    if (ACCOUNT_TABLES.has(query.table)) expect(named, `${query.table} must be scoped to the account`).toContain(requested)
    if (query.table === 'schools') {
      const ids = query.calls.filter((entry) => entry.method === 'eq' && entry.args[0] === 'id').map((entry) => entry.args[1])
      expect(ids).not.toContain(others[0])
      expect(ids).not.toContain(others[1])
    }
  }
}

describe('a person in two accounts only reaches the account they name', () => {
  beforeEach(() => {
    vi.stubEnv('FRONTEND_URL', 'https://app.example.com')
    state.queries.length = 0
    state.db = {
      schools: [
        { id: A, name: 'Alpha Agency', account_type: 'centre', is_active: true },
        { id: B, name: 'Beta Agency', account_type: 'centre', is_active: true },
        { id: C, name: 'Gamma Agency', account_type: 'centre', is_active: true },
      ],
      user_profiles: [
        profile(P1, { supabase_auth_id: 'auth-p1', role: 'admin', first_name: 'Pat', last_name: 'One' }),
        profile(P2, { supabase_auth_id: 'auth-p2', role: 'tutor', first_name: 'Pia', last_name: 'Two', email: 'pia.two@example.invalid' }),
        profile(SA, { role: 'student', school_id: A, first_name: 'Sam', last_name: 'Alpha', email: 'sam.alpha@example.invalid' }),
        profile(SB, { role: 'student', school_id: B, first_name: 'Bea', last_name: 'Beta', email: 'bea.beta@example.invalid' }),
        profile(TA, { role: 'tutor', school_id: A, first_name: 'Tia', last_name: 'Alpha', email: 'tia.alpha@example.invalid' }),
        profile(TB, { role: 'tutor', school_id: B, first_name: 'Tom', last_name: 'Beta', email: 'tom.beta@example.invalid' }),
      ],
      account_memberships: [
        membership(P1, A, 'admin'),
        membership(P1, B, 'admin'),
        membership(P2, A, 'tutor'),
        membership(P2, B, 'learner'),
        membership(SA, A, 'learner'),
        membership(SB, B, 'learner'),
        membership(TA, A, 'tutor'),
        membership(TB, B, 'tutor'),
      ],
      account_invitations: [],
      enrolments: [],
      courses: [],
    }
  })

  it('shows an admin of A and B the students of the named account only', async () => {
    const inA = await call('p1', A, '/student-roster')
    expect(inA.status).toBe(200)
    expect(inA.body.data.map((row: any) => `${row.first_name} ${row.last_name}`)).toEqual(['Sam Alpha'])
    expectScoped(inA.queries, A, [B, C])

    const inB = await call('p1', B, '/student-roster')
    expect(inB.status).toBe(200)
    // Pia Two teaches in A but is a student in B, so B lists her as a student.
    expect(inB.body.data.map((row: any) => `${row.first_name} ${row.last_name}`).sort()).toEqual(['Bea Beta', 'Pia Two'])
    expectScoped(inB.queries, B, [A, C])
  })

  it('shows an admin of A and B the tutors of the named account only', async () => {
    const inA = await call('p1', A, '/team-roster/tutors')
    expect(inA.status).toBe(200)
    // Pia Two is a tutor in A; she is not a tutor in B.
    expect(inA.body.data.map((row: any) => row.email).sort()).toEqual(['pia.two@example.invalid', 'tia.alpha@example.invalid'])
    expectScoped(inA.queries, A, [B, C])

    const inB = await call('p1', B, '/team-roster/tutors')
    expect(inB.status).toBe(200)
    expect(inB.body.data.map((row: any) => row.email)).toEqual(['tom.beta@example.invalid'])
    expectScoped(inB.queries, B, [A, C])
  })

  it('answers each account with its own name and role on the capabilities request', async () => {
    const inA = await call('p1', A, '/dashboard/capabilities')
    expect(inA.body.data).toMatchObject({ is_admin: true, account_name: 'Alpha Agency' })
    const inB = await call('p1', B, '/dashboard/capabilities')
    expect(inB.body.data).toMatchObject({ is_admin: true, account_name: 'Beta Agency' })
    expectScoped(inB.queries, B, [A, C])
  })

  it('denies an account where the person has no membership, on every route', async () => {
    for (const path of ['/student-roster', '/team-roster/tutors', '/dashboard/capabilities', '/students/me/settings']) {
      const denied = await call('p1', C, path)
      expect(denied.status, path).toBe(403)
      expect(denied.body.code, path).toBe('ACCOUNT_ACCESS_DENIED')
      // Nothing from account C is read before the membership check fails.
      expect(denied.queries.filter((query) => ACCOUNT_TABLES.has(query.table) && query.table !== 'account_memberships'), path).toEqual([])
    }
    const secondPerson = await call('p2', C, '/student-roster')
    expect(secondPerson.status).toBe(403)
    expect(secondPerson.body.code).toBe('ACCOUNT_ACCESS_DENIED')
  })

  it('uses the role of the named account: tutor in A, student in B', async () => {
    const inA = await call('p2', A, '/dashboard/capabilities')
    expect(inA.body.data).toMatchObject({ is_admin: false, active_view: 'tutor', available_views: ['tutor'], account_name: 'Alpha Agency' })

    const inB = await call('p2', B, '/dashboard/capabilities')
    expect(inB.body.data).toMatchObject({ is_admin: false, is_tutor: false, active_view: 'student', available_views: [], account_name: 'Beta Agency' })
    expectScoped(inB.queries, B, [A, C])
  })

  it('keeps staff pages closed to the student role and student pages closed to the tutor role', async () => {
    // P2 is a student in B: the staff pages refuse them there, not in A.
    const staffPageInB = await call('p2', B, '/student-roster')
    expect(staffPageInB.status).toBe(403)
    expect(staffPageInB.body.code).toBe('INSUFFICIENT_ROLE')
    expect(staffPageInB.queries.filter((query) => ACCOUNT_TABLES.has(query.table) && query.table !== 'account_memberships')).toEqual([])
    const teamPageInB = await call('p2', B, '/team-roster/tutors')
    expect(teamPageInB.status).toBe(403)

    // P2 is a tutor in A: the student settings page refuses them there, not in B.
    const settingsInA = await call('p2', A, '/students/me/settings')
    expect(settingsInA.status).toBe(403)
    expect(settingsInA.body.code).toBe('INSUFFICIENT_ROLE')
    const settingsInB = await call('p2', B, '/students/me/settings')
    expect(settingsInB.status).toBe(200)
    expect(settingsInB.body.data.school).toMatchObject({ id: B, name: 'Beta Agency' })
    expectScoped(settingsInB.queries, B, [A, C])
  })

  it('never reads another account when the person asks for the other one by id', async () => {
    // An admin of A and B asks account A for a student who belongs to B.
    const response = await call('p1', A, `/student-roster/${SB}`)
    expect(response.status).toBe(404)
    expect(JSON.stringify(response.body)).not.toContain('Bea')
    expectScoped(response.queries, A, [B, C])
  })
})
