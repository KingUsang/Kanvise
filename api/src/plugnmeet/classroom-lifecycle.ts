export type ClassroomReadiness = {
  state: 'ready' | 'unavailable'
  message?: string
}

type Fetcher = typeof fetch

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
  console.warn('live_class.plugnmeet_health_check_failed')
  return { state: 'unavailable', message: 'The classroom is not available right now. Please try again in a moment.' }
}
