import type { Context } from 'hono'
import { routePath } from 'hono/route'

/**
 * What Sentry receives for a handled 409 or 5xx response. The path is the route
 * template (`/public/lesson-links/:token/connect`), never the raw URL, so join
 * tokens and record ids stay out of Sentry. The fingerprint separates one failing
 * route and status from another, so a new failure is a new issue and not one more
 * event in a catch-all group.
 */
export function handledFailureReport(c: Context) {
  const status = c.res.status
  const matched = routePath(c, -1)
  const route = !matched || matched === '/*' ? 'unmatched' : matched
  return {
    level: status >= 500 ? ('error' as const) : ('warning' as const),
    tags: {
      http_status: String(status),
      http_method: c.req.method,
      api_path: route,
    },
    fingerprint: ['api-handled-failure', String(status), c.req.method, route],
  }
}
