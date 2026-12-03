import { beforeEach, describe, expect, it, vi } from 'vitest'

const { getUser, activeAccountId, activeApp } = vi.hoisted(() => ({ getUser: vi.fn(), activeAccountId: vi.fn(), activeApp: vi.fn() }))
vi.mock('next/headers', () => ({ cookies: async () => ({ getAll: () => [] }) }))
vi.mock('next/navigation', () => ({ redirect: (path: string) => { throw new Error(`REDIRECT:${path}`) } }))
vi.mock('@supabase/ssr', () => ({ createServerClient: () => ({ auth: { getUser } }) }))
vi.mock('@/lib/server/server-account', () => ({ serverActiveAccountId: activeAccountId, serverActiveAccountApp: activeApp }))
vi.mock('@/components/dashboard/shell', () => ({ DashboardShell: (props: { setupRequired?: boolean }) => props }))

import { SignedInDashboardLayout } from '@/components/dashboard/signed-in-layout'

const admin = (appMetadata: Record<string, unknown> = {}) => ({ data: { user: { app_metadata: { kanvise_role: 'admin', ...appMetadata }, user_metadata: {} } } })
async function setupRequired() {
  const tree = await SignedInDashboardLayout({ children: null }) as { props: { children: { props: { setupRequired?: boolean } } } }
  return Boolean(tree.props.children.props.setupRequired)
}

describe('DashboardLayout account detection', () => {
  beforeEach(() => { vi.clearAllMocks(); activeAccountId.mockResolvedValue(null); activeApp.mockResolvedValue(null) })

  it('treats an Admin with the school claim as set up', async () => {
    getUser.mockResolvedValue(admin({ school_id: 'school-1' }))
    expect(await setupRequired()).toBe(false)
  })

  it('does not trust a selected-account cookie without the claim (it cannot be checked against memberships here)', async () => {
    getUser.mockResolvedValue(admin())
    activeAccountId.mockResolvedValue('11111111-1111-4111-8111-111111111111')
    expect(await setupRequired()).toBe(true)
  })

  it('requires setup for an Admin with neither a selected account nor a claim', async () => {
    getUser.mockResolvedValue(admin())
    expect(await setupRequired()).toBe(true)
  })

  describe('which app wraps the page (the selected account decides)', () => {
    const person = (role: string) => ({ data: { user: { app_metadata: { kanvise_role: role, school_id: 'school-1' }, user_metadata: {}, email: 'a@example.com' } } })
    const shellRole = async () => {
      const tree = await SignedInDashboardLayout({ children: null }) as { props: { children: { props: { user?: { role: string } } } } }
      return tree.props.children?.props?.user?.role ?? null
    }

    it('shows the staff shell for a student-claim person whose selected account is a staff one', async () => {
      getUser.mockResolvedValue(person('student'))
      activeApp.mockResolvedValue('staff')
      expect(await shellRole()).toBe('tutor')
    })

    it('leaves the page bare (the student shell wraps it) for a tutor-claim person in a student account', async () => {
      getUser.mockResolvedValue(person('tutor'))
      activeApp.mockResolvedValue('student')
      expect(await shellRole()).toBeNull()
    })

    it('falls back to the claim without a hint', async () => {
      getUser.mockResolvedValue(person('tutor'))
      expect(await shellRole()).toBe('tutor')
    })
  })
})
