import { getApiUrl } from '@/config/api'
import { authenticatedApiFetch } from '@/lib/authenticated-fetch'
import { readConsent } from './consent'
import { setSupportIdentity } from './posthog-client'

/**
 * Gives the PostHog Support widget a server-signed proof of who is signed in, so
 * a person sees only their own tickets. Skipped without analytics consent. Any
 * failure (API without the secret, offline) leaves the widget anonymous, which
 * still works for sending a message.
 */
export async function syncSupportIdentity() {
  if (readConsent() !== 'granted') return
  try {
    const response = await authenticatedApiFetch(`${getApiUrl()}/support/identity`, { cache: 'no-store' })
    if (!response.ok) return
    const body = await response.json().catch(() => null) as { distinct_id?: unknown; hash?: unknown } | null
    if (typeof body?.distinct_id === 'string' && typeof body?.hash === 'string') setSupportIdentity(body.distinct_id, body.hash)
  } catch {
    // Widget stays anonymous.
  }
}
