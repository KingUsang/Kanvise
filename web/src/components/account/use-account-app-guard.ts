'use client'

import { useEffect } from 'react'
import { appForMembershipRole, appHome, type AccountApp } from '@/lib/account-cookie'
import { setActiveAccountId } from '@/lib/account-preference'

/**
 * Where to go when the selected account belongs to the other app, or null when
 * the person is already in the right one. Pure so it can be tested directly.
 */
export function accountAppRedirect(selected: { role: string } | null | undefined, currentApp: AccountApp): string | null {
  if (!selected) return null
  const app = appForMembershipRole(selected.role)
  return app === currentApp ? null : appHome(app)
}

/**
 * Guards against a missing or stale app hint (a new device, a cleared cookie):
 * once the memberships are loaded and the selected account opens the other
 * app, store the right hint and load that app. The hint is only a redirect
 * convenience; the API still checks the membership on every request.
 */
export function useAccountAppGuard(
  selected: { school_id: string; role: string } | null | undefined,
  currentApp: AccountApp,
  enabled = true,
) {
  const destination = enabled ? accountAppRedirect(selected, currentApp) : null
  useEffect(() => {
    if (!destination || !selected) return
    setActiveAccountId(selected.school_id, selected.role)
    window.location.assign(destination)
  }, [destination, selected])
}
