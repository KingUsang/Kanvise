import type { NextConfig } from "next";
import { withSentryConfig } from "@sentry/nextjs/config";

const nextConfig: NextConfig = {
  allowedDevOrigins: ["127.0.0.1", "localhost", "172.24.91.206"],
  experimental: {
    // The CLI-backed checker can lose `tsc --showConfig` output under some
    // Node/Next combinations. The compiler API performs the same check without
    // spawning that fragile subprocess.
    useTypeScriptCli: false,
  },
  // PostHog calls end in a trailing slash that must not be redirected away.
  skipTrailingSlashRedirect: true,
  // Same-origin proxy for product analytics (EU cloud). Ad blockers and strict
  // networks drop third-party analytics hosts; this keeps events flowing and
  // sends no first-party cookies upstream.
  async rewrites() {
    return [
      { source: '/ingest/static/:path*', destination: 'https://eu-assets.i.posthog.com/static/:path*' },
      { source: '/ingest/array/:path*', destination: 'https://eu-assets.i.posthog.com/array/:path*' },
      { source: '/ingest/:path*', destination: 'https://eu.i.posthog.com/:path*' },
    ]
  },
  async headers() {
    return [{
      source: '/sw.js',
      headers: [
        { key: 'Content-Type', value: 'application/javascript; charset=utf-8' },
        { key: 'Cache-Control', value: 'no-cache, no-store, must-revalidate' },
        { key: 'Content-Security-Policy', value: "default-src 'self'; script-src 'self'" },
        { key: 'Service-Worker-Allowed', value: '/' },
      ],
    }]
  },
};

// Source maps are uploaded to Sentry at build time so error stack traces read as source code.
// Without SENTRY_AUTH_TOKEN the build still succeeds, but nothing is uploaded and every
// stack trace stays minified, so say so loudly on a deployed build instead of staying silent.
if (!process.env.SENTRY_AUTH_TOKEN && process.env.VERCEL_ENV === "production") {
  console.warn("[sentry] SENTRY_AUTH_TOKEN is not set: source maps were NOT uploaded for this production build.");
}

export default withSentryConfig(nextConfig, {
  org: "kanvise",
  project: "kanvise-web",
  // The Kanvise organisation lives in Sentry's EU data region.
  sentryUrl: "https://de.sentry.io",
  silent: !process.env.SENTRY_AUTH_TOKEN,
  widenClientFileUpload: true,
  // Upload the maps, then remove them from the build so visitors cannot download the source.
  sourcemaps: { deleteSourcemapsAfterUpload: true },
});
