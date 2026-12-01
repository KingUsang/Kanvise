import { beforeEach, describe, expect, it, vi } from 'vitest'

vi.mock('../lib/supabase', () => ({ supabase: { from: vi.fn() } }))

import { supabase } from '../lib/supabase'
import { buildStudentExport } from './data-export'

const SCHOOL = '11111111-1111-4111-8111-111111111111'
const STUDENT = '22222222-2222-4222-8222-222222222222'

function chain(result: { data: unknown; error: null }) {
  const value: Record<string, unknown> = {
    select: () => value,
    eq: () => value,
    in: () => value,
    limit: () => Promise.resolve(result),
    maybeSingle: () => Promise.resolve(result),
  }
  return value
}

describe('data export preparation', () => {
  beforeEach(() => {
    vi.mocked(supabase.from).mockImplementation((table: string) => {
      if (table === 'user_profiles') {
        return chain({ data: {
          id: STUDENT, first_name: 'No', last_name: 'Email', email: null,
          phone: null, timezone: 'UTC', created_at: '2026-12-01T00:00:00Z',
          role: 'student', school_id: SCHOOL,
        }, error: null }) as never
      }
      return chain({ data: [], error: null }) as never
    })
  })

  it('builds an export for a student without email because delivery targets the requester', async () => {
    await expect(buildStudentExport(SCHOOL, STUDENT)).resolves.toMatchObject({
      student: { id: STUDENT, email: null },
    })
  })
})
