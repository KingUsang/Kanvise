'use client'

import posthog from 'posthog-js'
import type { AnalyticsEventName, AnalyticsEvents } from './events'

/**
 * Browser product analytics (PostHog). Everything here is a safe no-op when
 * `NEXT_PUBLIC_POSTHOG_KEY` is unset, so local development and previews without
 * a key behave exactly as before.
 *
 * Choices: autocapture is off (events are declared in `events.ts`), the browser
 * talks to the same-origin `/ingest` proxy, people are identified by their
 * internal profile id, with role and email as person properties, inputs are masked in replays, and request/response
 * bodies and console output are never recorded. Exceptions stay with Sentry.
 */

let started = false

/**
 * Kanvise look for the Support chat (tokens from `globals.css`: blue rose
 * primary, warm neutral surfaces, Poppins). Light only: the app has no dark
 * theme to match. Values must not contain `{ } ; < >` or the widget ignores them.
 */
export const SUPPORT_WIDGET_THEME = {
  colorScheme: 'light',
  primary: '#2e2877',
  primaryText: '#ffffff',
  background: '#ffffff',
  surface: '#f0eded',
  text: '#1b1c1c',
  mutedText: '#615e6b',
  border: '#e4e2e1',
  agentBubble: '#f0eded',
  fontFamily: 'Poppins, Arial, sans-serif',
  borderRadius: '16px',
  // The default is a dark drop shadow that reads as a glow around the button.
  launcherShadow: 'none',
} as const

export function analyticsEnabled() {
  return started
}

/**
 * Two modes. Both keep the visitor id on the device, so a returning visitor (or
 * a guest who rejoins a class) is one person, not a new one on every page load.
 * Keeping the id in memory made every reload a brand-new "user" and inflated
 * DAU and MAU roughly nine times. A visitor who is not signed in gets no
 * profile (`person_profiles: 'identified_only'`) and no surveys. Session replay
 * is on for everyone (owner decision, 10 December 2026; the privacy policy is
 * to be updated to say so). Inputs stay masked, and which sessions are kept is
 * set in PostHog (Replay triggers), not here.
 */
const ANONYMOUS = { persistence: 'localStorage+cookie' as const, disable_session_recording: false, disable_surveys: true }
const SIGNED_IN = { persistence: 'localStorage+cookie' as const, disable_session_recording: false, disable_surveys: false }

/** Sent with every event; `posthog.reset()` wipes them, so they are re-registered after sign-out. */
let baseProperties: { environment: string; release_sha: string | null } = { environment: 'development', release_sha: null }

/**
 * Next.js puts `NEXT_PUBLIC_*` values into browser code only where each one is
 * written out as `process.env.NAME`. Reading them from `process.env` passed
 * around as an object gives nothing in the browser.
 */
function publicEnv() {
  return {
    NODE_ENV: process.env.NODE_ENV,
    NEXT_PUBLIC_POSTHOG_KEY: process.env.NEXT_PUBLIC_POSTHOG_KEY,
    NEXT_PUBLIC_POSTHOG_UI_HOST: process.env.NEXT_PUBLIC_POSTHOG_UI_HOST,
    NEXT_PUBLIC_POSTHOG_ENVIRONMENT: process.env.NEXT_PUBLIC_POSTHOG_ENVIRONMENT,
    NEXT_PUBLIC_SENTRY_RELEASE: process.env.NEXT_PUBLIC_SENTRY_RELEASE,
  }
}

export function startAnalytics(env: NodeJS.ProcessEnv = publicEnv()) {
  const key = env.NEXT_PUBLIC_POSTHOG_KEY?.trim()
  if (started || !key || typeof window === 'undefined') return

  posthog.init(key, {
    api_host: '/ingest',
    ui_host: env.NEXT_PUBLIC_POSTHOG_UI_HOST?.trim() || 'https://eu.posthog.com',
    defaults: '2026-08-30',
    autocapture: false,
    capture_pageview: 'history_change',
    capture_pageleave: true,
    capture_exceptions: false,
    person_profiles: 'identified_only',
    session_recording: {
      maskAllInputs: true,
      recordHeaders: false,
      recordBody: false,
    },
    enable_recording_console_log: false,
    conversations: { theme: { ...SUPPORT_WIDGET_THEME } },
    ...ANONYMOUS,
  })

  // Sent with every event so staging and production share one project.
  baseProperties = {
    environment: env.NEXT_PUBLIC_POSTHOG_ENVIRONMENT?.trim() || env.NODE_ENV || 'development',
    release_sha: env.NEXT_PUBLIC_SENTRY_RELEASE?.trim() || null,
  }
  posthog.register(baseProperties)
  started = true
}

export function track<E extends AnalyticsEventName>(event: E, properties: AnalyticsEvents[E]) {
  if (!started) return
  posthog.capture(event, properties)
}

export function identifyPerson(profileId: string, properties?: { role?: string; email?: string }) {
  if (!started) return
  posthog.set_config(SIGNED_IN)
  posthog.identify(profileId, properties)
  posthog.register({ signed_in: true })
  posthog.startSessionRecording()
}

/**
 * A student who opened a lesson link has no sign-in, so the page names them with the id the API
 * gives for that link (item 11). When this browser is already signed in as someone else, it keeps
 * that person and only tags the events, so two people are never merged into one.
 */
export function identifyLinkVisitor(analyticsId: string) {
  if (!started || !analyticsId) return
  posthog.register({ link_person_id: analyticsId })
  if (posthog.get_property('$user_state') === 'identified') return
  posthog.set_config(SIGNED_IN)
  posthog.identify(analyticsId, { role: 'student' })
  posthog.register({ signed_in: false, via_lesson_link: true })
  posthog.startSessionRecording()
}

export function resetPerson() {
  if (!started) return
  posthog.reset()
  posthog.register({ ...baseProperties, signed_in: false })
  posthog.set_config(ANONYMOUS)
  // `reset()` starts a new session, so recording carries on as the next, anonymous person.
  posthog.startSessionRecording()
  posthog.clearIdentity?.()
}

/**
 * Support widget: proves who the signed-in person is so they only see their own
 * tickets. `hash` is signed by the API (`GET /support/identity`), never here.
 */
export function setSupportIdentity(distinctId: string, hash: string) {
  if (!started) return
  posthog.setIdentity(distinctId, hash)
}

/** True when PostHog has loaded the widget. */
export function supportChatAvailable() {
  return started && posthog.conversations?.isAvailable?.() === true
}

/** Opens the Support chat panel. Returns false when it cannot be shown. */
export function openSupportChat() {
  if (!supportChatAvailable()) return false
  posthog.conversations.open()
  return true
}
