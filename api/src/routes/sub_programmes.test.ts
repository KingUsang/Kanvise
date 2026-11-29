import { beforeEach, describe, expect, it, vi } from 'vitest'

// An admin of two accounts only touches the account named by the request.
// The router takes tenant and role from the active membership, not from the
// profile's home account.
const A = '10000000-0000-4000-8000-0000000000aa'
const B = '10000000-0000-4000-8000-0000000000bb'
const C = '10000000-0000-4000-8000-0000000000cc'
const PERSON = '20000000-0000-4000-8000-000000000001'

const state = vi.hoisted(() => ({
  memberships: [] as any[],
  eq: [] as Array<[string, unknown]>,
  writes: [] as Array<{ table: string; method: string; value: unknown }>,
}))

vi.mock('../lib/supabase', () => {
  const rowsFor = (table: string, filters: Array<[string, unknown]>) => {
    if (table === 'user_profiles') return [{ id: PERSON, supabase_auth_id: 'auth-p', role: 'admin', school_id: A, is_active: true, onboarding_status: 'active' }]
    if (table === 'account_memberships') {
      return state.memberships.filter((row) => filters.every(([column, value]) => row[column] === value))
    }
    if (table === 'schools') return [A, B, C].map((id) => ({ id })).filter((row) => filters.every(([column, value]) => (column === 'is_active' ? true : row[column as 'id'] === value)))
    return [{ id: 'sp-1', name: 'Sub' }]
  }
  const from = (table: string) => {
    const filters: Array<[string, unknown]> = []
    const value: any = {
      select: () => value,
      eq: (column: string, expected: unknown) => { filters.push([column, expected]); if (table === 'sub_programmes' || table === 'enrolments') state.eq.push([column, expected]); return value },
      update: (payload: unknown) => { state.writes.push({ table, method: 'update', value: payload }); return value },
      delete: () => { state.writes.push({ table, method: 'delete', value: null }); return value },
      maybeSingle: async () => ({ data: rowsFor(table, filters)[0] ?? null, error: null }),
      single: async () => ({ data: rowsFor(table, filters)[0] ?? null, error: null }),
      then: (resolve: (v: any) => void) => Promise.resolve({ data: rowsFor(table, filters), error: null, count: 0 }).then(resolve),
    }
    return value
  }
  return { supabase: { from } }
})
vi.mock('../middleware/jwt-verifier', () => ({ createJwtVerifier: () => async () => ({ sub: 'auth-p', email: 'p@example.invalid' }) }))

import { subProgrammesRouter } from './sub_programmes'

const member = (school_id: string, role: string) => ({ id: `m-${school_id.slice(-2)}`, person_id: PERSON, school_id, role, status: 'active', can_teach: false })

async function patch(account: string, path = '/sp-1') {
  const response = await subProgrammesRouter.request(path, {
    method: 'PATCH',
    headers: { Authorization: 'Bearer t', 'X-Kanvise-Account-Id': account, 'content-type': 'application/json' },
    body: JSON.stringify({ name: 'Renamed' }),
  })
  return { status: response.status, body: await response.json() as any }
}

describe('sub-programmes follow the account named by the request', () => {
  beforeEach(() => {
    state.eq.length = 0
    state.writes.length = 0
    state.memberships = [member(A, 'admin'), member(B, 'admin')]
  })

  it('edits in account B when B is named, never in the profile home account A', async () => {
    const response = await patch(B)

    expect(response.status).toBe(200)
    expect(state.eq).toContainEqual(['school_id', B])
    expect(state.eq).not.toContainEqual(['school_id', A])
    expect(state.writes).toHaveLength(1)
  })

  it('edits in account A when A is named', async () => {
    await patch(A)

    expect(state.eq).toContainEqual(['school_id', A])
    expect(state.eq).not.toContainEqual(['school_id', B])
  })

  it('denies an account where the person is not a member and writes nothing', async () => {
    const response = await patch(C)

    expect(response.status).toBe(403)
    expect(response.body.code).toBe('ACCOUNT_ACCESS_DENIED')
    expect(state.writes).toHaveLength(0)
  })

  it('uses the role in the named account: an admin of A who is only a tutor in B cannot edit in B', async () => {
    state.memberships = [member(A, 'admin'), member(B, 'tutor')]

    const asTutor = await patch(B)
    expect(asTutor.status).toBe(403)
    expect(asTutor.body.code).toBe('INSUFFICIENT_ROLE')
    expect(state.writes).toHaveLength(0)

    expect((await patch(A)).status).toBe(200)
  })
})
