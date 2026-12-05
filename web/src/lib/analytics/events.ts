/**
 * The product-analytics event contract.
 *
 * Every event Kanvise sends to PostHog is declared here with the properties it
 * may carry. `track()` only accepts names and properties from this map, so a
 * new event or property is a reviewed change, and free-text or personal fields
 * cannot be added by accident. Never put notes, names, emails or message text
 * in a property.
 *
 * Properties that apply to every event (`environment`, `release_sha`) are
 * registered once at start-up in `posthog-client.ts`.
 */
export type AnalyticsEvents = {
  signed_up: { flow: 'independent' | 'student' | 'invited' }
  role_switched: { account_id: string; view: 'admin' | 'tutor' }
}

export type AnalyticsEventName = keyof AnalyticsEvents
