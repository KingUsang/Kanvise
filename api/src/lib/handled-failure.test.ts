import { describe, expect, it } from 'vitest'
import { Hono } from 'hono'
import { handledFailureReport } from './handled-failure'

async function reportFor(method: string, path: string, status: number) {
  const app = new Hono()
  let report: ReturnType<typeof handledFailureReport> | undefined
  app.use('/*', async (c, next) => {
    await next()
    report = handledFailureReport(c)
  })
  app.on(method, '/public/lesson-links/:token/connect', (c) => c.json({ error: 'x' }, status as 409))
  app.on(method, '/homework', (c) => c.json({ error: 'x' }, status as 500))
  await app.request(path, { method })
  return report!
}

describe('handledFailureReport', () => {
  it('reports the route template so a join token never reaches Sentry', async () => {
    const report = await reportFor('POST', '/public/lesson-links/LLG8-secret-token/connect', 409)
    expect(report.tags.api_path).toBe('/public/lesson-links/:token/connect')
    expect(JSON.stringify(report)).not.toContain('LLG8-secret-token')
    expect(report.level).toBe('warning')
  })

  it('groups by status, method and route so different failures are different issues', async () => {
    const a = await reportFor('GET', '/homework', 500)
    const b = await reportFor('POST', '/public/lesson-links/t/connect', 409)
    expect(a.fingerprint).toEqual(['api-handled-failure', '500', 'GET', '/homework'])
    expect(a.level).toBe('error')
    expect(b.fingerprint).not.toEqual(a.fingerprint)
  })
})
