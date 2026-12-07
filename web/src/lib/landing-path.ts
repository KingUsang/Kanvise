const LOOKUP_TIMEOUT_MS = 5_000

/**
 * Where a sign-in lands (21 AU-03, 23 onboarding tour): an account owner who never
 * answered Kavi's questions goes back to them; everyone else goes to the
 * dashboard, where the tour picks up. A link they came from wins, and anything
 * that cannot be read leaves the destination alone, so sign-in never blocks.
 */
export async function signInLandingPath({ destination, redirect, role, accessToken, apiUrl }: {
  destination: string
  redirect?: string | null
  role: string
  accessToken: string
  apiUrl: string
}): Promise<string> {
  if (redirect || role !== 'admin' || destination !== '/dashboard') return destination
  try {
    const response = await fetch(`${apiUrl}/onboarding`, {
      headers: { Authorization: `Bearer ${accessToken}` },
      cache: 'no-store',
      signal: AbortSignal.timeout(LOOKUP_TIMEOUT_MS),
    })
    if (!response.ok) return destination
    return (await response.json())?.data?.needs_onboarding === true ? '/onboarding' : destination
  } catch {
    return destination
  }
}
