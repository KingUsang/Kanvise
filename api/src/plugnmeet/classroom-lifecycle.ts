export type ClassroomReadiness =
  | { state: 'ready' }
  | { state: 'unavailable'; message: string }

type Fetcher = typeof fetch

// The PlugNMeet server runs all the time, so there is nothing to start. This
// only answers "is it reachable right now?" so a person gets a clear message
// instead of a broken classroom.
function serverUrl(env = process.env) {
  const value = env.PLUGNMEET_HEALTH_URL || env.PLUGNMEET_SERVER_URL
  if (!value) throw new Error('PLUGNMEET_SERVER_URL is not configured')
  return value.replace(/\/$/, '')
}

export async function isPlugNmeetHealthy(fetcher: Fetcher = fetch, env = process.env) {
  const controller = new AbortController()
  const timeout = setTimeout(() => controller.abort(), 2_500)
  try {
    const response = await fetcher(serverUrl(env), { signal: controller.signal, cache: 'no-store', headers: { 'Cache-Control': 'no-cache' } })
    return response.ok
  } catch {
    return false
  } finally {
    clearTimeout(timeout)
  }
}

export async function ensurePlugNmeetReady(fetcher: Fetcher = fetch, env = process.env): Promise<ClassroomReadiness> {
  if (await isPlugNmeetHealthy(fetcher, env)) return { state: 'ready' }
  console.warn('live_class.plugnmeet_unhealthy')
  return { state: 'unavailable', message: 'The classroom is not available right now. Please try again in a moment.' }
}
