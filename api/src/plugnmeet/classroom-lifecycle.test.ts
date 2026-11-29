import { describe, expect, it, vi } from 'vitest'
import { ensurePlugNmeetReady } from './classroom-lifecycle'

describe('classroom readiness (DEV-PNM-002)', () => {
  const env = { PLUGNMEET_SERVER_URL: 'https://pnm.example' } as NodeJS.ProcessEnv

  it('reports unavailable without attempting an infrastructure action when the persistent provider is down', async () => {
    const fetcher = vi.fn(async () => { throw new Error('down') }) as unknown as typeof fetch
    await expect(ensurePlugNmeetReady(fetcher, env)).resolves.toMatchObject({ state: 'unavailable' })
    expect(fetcher).toHaveBeenCalledTimes(1)
  })

  it('reports ready when the provider probe succeeds', async () => {
    const fetcher = (async () => new Response('ok', { status: 200 })) as unknown as typeof fetch
    await expect(ensurePlugNmeetReady(fetcher, env)).resolves.toEqual({ state: 'ready' })
  })
})
