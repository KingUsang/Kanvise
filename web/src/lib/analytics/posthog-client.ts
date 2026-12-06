'use client'

import posthog from 'posthog-js'
import type { AnalyticsEventName, AnalyticsEvents } from './events'
import { CONSENT_CHANGED_EVENT, readConsent, type AnalyticsConsent } from './consent'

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

export function analyticsEnabled() {
  return started
}

/**
 * What the visitor's choice switches. Without "granted", PostHog keeps its
 * identity in memory (nothing stored on the device), records no sessions and
 * shows no surveys. Counting events goes on either way.
 */
function consentConfig(consent: AnalyticsConsent | null) {
  const granted = consent === 'granted'
  return {
    persistence: granted ? ('localStorage+cookie' as const) : ('memory' as const),
    disable_session_recording: !granted,
    disable_surveys: !granted,
    // The Support widget attaches replay, events and identity to a ticket, so it
    // follows the same choice. PostHog reads this when it loads the widget (at
    // page load), so an Allow made now shows the widget from the next page.
    disable_conversations: !granted,
  }
}

function applyConsent(consent: AnalyticsConsent | null) {
  posthog.set_config(consentConfig(consent))
  if (consent === 'granted') posthog.startSessionRecording()
  else {
    posthog.stopSessionRecording()
    posthog.conversations?.hide?.()
    posthog.clearIdentity?.()
  }
}

export function startAnalytics(env: NodeJS.ProcessEnv = process.env) {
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
    ...consentConfig(readConsent()),
  })
  window.addEventListener(CONSENT_CHANGED_EVENT, (event) => applyConsent((event as CustomEvent<AnalyticsConsent>).detail))

  // Sent with every event so staging and production share one project.
  posthog.register({
    environment: env.NEXT_PUBLIC_POSTHOG_ENVIRONMENT?.trim() || env.NODE_ENV || 'development',
    release_sha: env.NEXT_PUBLIC_SENTRY_RELEASE?.trim() || null,
  })
  started = true
}

export function track<E extends AnalyticsEventName>(event: E, properties: AnalyticsEvents[E]) {
  if (!started) return
  posthog.capture(event, properties)
}

export function identifyPerson(profileId: string, properties?: { role?: string; email?: string }) {
  if (!started) return
  posthog.identify(profileId, properties)
}

export function resetPerson() {
  if (!started) return
  posthog.reset()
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

/** True when the visitor allowed analytics and PostHog has loaded the widget. */
export function supportChatAvailable() {
  return started && readConsent() === 'granted' && posthog.conversations?.isAvailable?.() === true
}

/** Opens the Support chat panel. Returns false when it cannot be shown. */
export function openSupportChat() {
  if (!supportChatAvailable()) return false
  posthog.conversations.open()
  return true
}
