import { useQuery } from '@tanstack/react-query'
import { getApiUrl } from '@/config/api'
import { useActiveAccountId } from '@/lib/account-preference'
import { authenticatedApiFetch } from '@/lib/authenticated-fetch'
import { onboardingQueryKeys } from '@/lib/onboarding-api'
import { parseTour, type TourData } from '@/lib/tour'

export type TourEvent = 'welcome_seen' | 'hidden' | 'shown_again' | 'finished'

export async function fetchTour(): Promise<TourData> {
  const response = await authenticatedApiFetch(`${getApiUrl()}/onboarding/tour`)
  const body = await response.json().catch(() => null)
  if (!response.ok || !body?.data) throw new Error('Could not load the tour')
  return parseTour(body.data)
}

export async function sendTourEvent(event: TourEvent) {
  const response = await authenticatedApiFetch(`${getApiUrl()}/onboarding/tour`, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ event }),
  })
  if (!response.ok) throw new Error('Could not save the tour')
}

/**
 * Shares the setup query key, so adding a student, scheduling a lesson or adding
 * a bank account anywhere in the app refreshes the tour's ticks.
 */
export function useTourQuery(enabled: boolean) {
  const accountId = useActiveAccountId()
  return useQuery({
    queryKey: [...onboardingQueryKeys.setup, 'tour', accountId],
    queryFn: fetchTour,
    enabled,
    staleTime: 30_000,
    retry: 1,
  })
}
