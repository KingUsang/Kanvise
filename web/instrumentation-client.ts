import * as Sentry from "@sentry/nextjs";
import { startAnalytics } from "@/lib/analytics/posthog-client";

const dsn = process.env.NEXT_PUBLIC_SENTRY_DSN?.trim();

if (dsn) {
  Sentry.init({
    dsn,
    environment: process.env.NEXT_PUBLIC_SENTRY_ENVIRONMENT ?? process.env.VERCEL_ENV ?? process.env.NODE_ENV,
    release: process.env.NEXT_PUBLIC_SENTRY_RELEASE ?? process.env.VERCEL_GIT_COMMIT_SHA,
    tracesSampleRate: process.env.NODE_ENV === "production" ? 0.1 : 1,
    // A person refusing, dismissing or lacking a microphone or camera, or leaving the tab while
    // the browser asks, is not a Kanvise fault. Only the browser's own wording is matched.
    ignoreErrors: [
      /Permission (was )?(denied|dismissed)/i,
      /Requested device not found/i,
      /Document is hidden/i,
      /The request is not allowed by the user agent or the platform in the current context/i,
    ],
  });
}

startAnalytics();

export const onRouterTransitionStart = Sentry.captureRouterTransitionStart;
