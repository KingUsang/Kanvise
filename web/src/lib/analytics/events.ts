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
  setup_step_viewed: { step: string }
  setup_finished: Record<string, never>
  classroom_left: Record<string, never>
  classroom_join_error_shown: Record<string, never>
  role_switched: { account_id: string; view: 'admin' | 'tutor' }
  tour_shown: { kind: string }
  tour_step_started: { kind: string; step: string }
  tour_step_completed: { kind: string; step: string }
  tour_step_skipped: { kind: string; step: string }
  tour_hidden: { kind: string }
  tour_finished: { kind: string }
  tour_replayed: { kind: string }
  help_searched: { query_sanitized: string; result_count: number; zero_result: boolean }
  help_article_viewed: { slug: string; collection: string; audience: string; referrer_surface: string; device_class: 'mobile' | 'desktop' }
  help_feedback_submitted: { slug: string; helpful: boolean; reason?: string; device_class: 'mobile' | 'desktop' }
  help_action_clicked: { slug: string; action: string }
}

export type AnalyticsEventName = keyof AnalyticsEvents
