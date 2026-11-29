// @vitest-environment node
import { NextRequest } from 'next/server'
import { beforeEach, describe, expect, it, vi } from 'vitest'

const mocks = vi.hoisted(() => ({ getClaims: vi.fn() }))
vi.mock('@supabase/ssr', () => ({ createServerClient: () => ({ auth: { getClaims: mocks.getClaims } }) }))

import { updateSession } from './middleware'

const claims = (role: string) => ({ data: { claims: { app_metadata: { kanvise_role: role, school_id: 'school-1' } } }, error: null })
const at = (path: string, cookie?: string) => new NextRequest(`https://kanvise.test${path}`, cookie ? { headers: { cookie } } : undefined)
const target = (response: Response) => response.headers.get('location')

beforeEach(() => vi.clearAllMocks())

describe('dashboard redirects use the selected account\'s app', () => {
  it('sends a tutor-claim person whose selected account is a student one to the student app', async () => {
    mocks.getClaims.mockResolvedValue(claims('tutor'))
    expect(target(await updateSession(at('/dashboard', 'kanvise_account_app=student')))).toBe('https://kanvise.test/dashboard/student')
  })

  it('sends a student-claim person whose selected account is a staff one to /dashboard', async () => {
    mocks.getClaims.mockResolvedValue(claims('student'))
    expect(target(await updateSession(at('/dashboard/student', 'kanvise_account_app=staff')))).toBe('https://kanvise.test/dashboard')
  })

  it('lets a student-claim person with a staff hint open staff pages', async () => {
    mocks.getClaims.mockResolvedValue(claims('student'))
    const response = await updateSession(at('/dashboard/students', 'kanvise_account_app=staff'))
    expect(target(response)).toBeNull()
  })

  it('falls back to the claim without a hint', async () => {
    mocks.getClaims.mockResolvedValue(claims('student'))
    expect(target(await updateSession(at('/dashboard')))).toBe('https://kanvise.test/dashboard/student')
    mocks.getClaims.mockResolvedValue(claims('tutor'))
    expect(target(await updateSession(at('/dashboard/student')))).toBe('https://kanvise.test/dashboard')
  })

  it('ignores a hint that is not student or staff', async () => {
    mocks.getClaims.mockResolvedValue(claims('student'))
    expect(target(await updateSession(at('/dashboard', 'kanvise_account_app=admin')))).toBe('https://kanvise.test/dashboard/student')
  })
})
