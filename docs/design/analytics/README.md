# Kanvise product analytics (PostHog)

Status: partly built (2026-12-05). A PostHog EU project exists (project
370713). This page is product reference, not engineering authority
(`docs/engineering/DOCUMENT_AUTHORITY.md`). See "Built so far" for what is real
and what is still open.

## Built so far

On branch `claude/posthog-setup-enhance-95dzoa`, not yet merged to `staging`:

- **Web:** `posthog-js` started from `web/instrumentation-client.ts` through the
  same-origin `/ingest` proxy (`web/next.config.ts`). Autocapture and exception
  capture off. Replay on for every session with inputs masked and no body or
  console capture. People identified by Supabase auth user id, with `role` and
  `email` as person properties. `environment` and `release_sha` on every event.
  Typed events in `web/src/lib/analytics/events.ts` (only `signed_up` so far).
- **API:** `api/src/lib/analytics.ts` (typed `ServerEvents`, idempotent uuids,
  no-op without `POSTHOG_KEY`). Events sent: `lesson_started`, `lesson_ended`,
  `lesson_scheduled`, `lesson_cancelled`, `course_created`, `recording_saved`, `recording_failed`, `invitation_sent`,
  `invitation_accepted`, `invitation_declined`, `student_added`,
  `homework_assigned`, `homework_submitted`, `kavi_generation`,
  `kavi_draft_resolved` (outcome kept, edited or discarded), `setup_completed`,
  `classroom_join_failed` (provider or worker failures only),
  `lesson_notes_saved` (when the summary is completed, not each autosave),
  `role_switched` (web), `feedback_submitted`.
- **Identity rule:** the PostHog person id is the Supabase auth user id
  everywhere. The API maps a profile id to it (`trackForProfile`).
- **Erasure:** deleting a student's data (settings route
  `/data/students/:id/delete`) also deletes their PostHog person, events and
  recordings, but only when the person leaves Kanvise entirely (the same case
  where their sign-in is deleted). Needs `POSTHOG_PERSONAL_API_KEY`.
- **Dashboards (PostHog):** all eight: Weekly pulse, Tutor activation, Friction
  and reliability, Lessons and classroom, After the lesson, Students, Kavi and
  Agencies. They filter on `environment = production` and stay empty until
  production sends events.

Added on branch `feat/posthog-gaps` (6 December 2026):

- `lesson_joined` (API, on a successful classroom entry by a tutor, admin or
  student; needed for attendance).
- `setup_step_viewed` (web, each setup step shown; the account is saved once at
  the end, so the server cannot see where people stop). This replaces
  `setup_step_completed` for drop-off by step.
- Web events that trigger surveys: `setup_finished`, `classroom_left`,
  `classroom_join_error_shown`.
- Five survey drafts in PostHog, not launched: Setup experience (after
  `setup_finished`, tutors and admins), After a lesson (after `classroom_left`,
  tutors and admins), Classroom would not open (after
  `classroom_join_error_shown`), Would you recommend Kanvise (NPS every 90 days
  on the dashboard, tutors and admins) and a hosted form, Why have you not
  taught yet, to link from an email. Launch only after the consent banner
  exists (superseded: there is no banner; signed-in people are covered by the policy).
- `npm run posthog:backfill` in `api/`: sends past `signed_up` and `lesson_ended`
  with their original dates. Dry run unless `--apply`; needs `POSTHOG_KEY` and
  `POSTHOG_ENVIRONMENT`. Re-runnable (stable event ids).
- Privacy policy: PostHog named as a processor, recordings kept 30 days, and an
  analytics line in the cookies section. Pending legal review.

Added on branch `feat/posthog-consent` (6 December 2026):

- **No consent banner (removed 6 December 2026).** Two modes instead, set in
  `web/src/lib/analytics/posthog-client.ts`. Visitors who are not signed in
  (landing page, sign-in pages) are only counted: no profile, no replay, no
  surveys. **Changed 10 December 2026:** their visitor id is now kept on the
  device (it was in memory, so every page load was a new "user" and DAU/MAU
  ran about nine times too high; 318 reported against 24 signed-in people in
  30 days). Legal review must cover this stored id for signed-out visitors.
  Every event carries `signed_in`, and `environment` is re-registered after
  sign-out (`posthog.reset()` used to drop it). The starter DAU, WAU and
  monthly-active insights on "Your starter dashboard" now count signed-in
  people in production only. Signed-in people get trigger-based replay and
  surveys, covered by the privacy policy
  (analytics row, cookies section and 30-day recording retention), which must
  be live before this goes to production. Pending legal review.
- **Replay for everyone (10 December 2026, owner decision):** replay records
  every session, including visitors who are not signed in, with inputs masked
  and console-log capture off. The old triggers (error events, setup and
  classroom URLs) were cleared in the PostHog project settings (Replay,
  Triggers), which are not in the repository. Recordings are kept 30 days. The
  privacy policy still has to be updated to say this (owner is drafting it);
  watch the 5,000 recordings a month free allowance.
- **Staging:** `NEXT_PUBLIC_POSTHOG_KEY` (web, baked at build) and `POSTHOG_KEY`
  (API) are set on staging only. Production has none, so it sends nothing yet.
  The one PostHog project holds both environments; filter on `environment`.
- **Early-access nudge emails are off** unless `EARLY_ACCESS_NUDGES=on`
  (`api/src/jobs/scheduler.ts`). This is unrelated to analytics, and is listed
  here because it was decided in the same piece of work.

Added on branch `claude/compassionate-brown-e223fq` (6 December 2026), PostHog
Support (customer support inbox, called Conversations in the SDK):

- **Widget** loads from the same `posthog-js` init (owner decision, 7 December
  2026) and is themed with Kanvise tokens (`SUPPORT_WIDGET_THEME`). The Help
  menu item "Chat with support" opens it. Replay still follows the two modes
  above (signed-in people only), so a ticket carries a replay only when one was
  recorded.
- **Verified identity.** `GET /support/identity` (`api/src/routes/support.ts`,
  signed-in callers only) returns the Supabase user id and its HMAC-SHA256,
  signed with `POSTHOG_SUPPORT_IDENTITY_SECRET` (PostHog Support settings,
  "Identity verification secret"; one per project, so staging and production share
  it; not a project or personal API key). The web
  app passes them to `posthog.setIdentity` (`web/src/lib/analytics/support-identity.ts`).
  Without the secret the route answers 503 and the widget stays anonymous.
- **PostHog settings, not code:** Support enabled and the widget on (done), allowed
  domains, email channel for the support address, optional SupportHog in Slack.
- **Still open:** set `POSTHOG_SUPPORT_IDENTITY_SECRET` on the staging API, check a
  ticket end to end on staging (staging and production share one project, so
  staging tickets arrive in the same inbox; filter on `environment`), privacy
  policy wording for tickets, and whether "Share feedback" stays beside the chat.

Not built yet: alerts (declined for now), `recording_started`, the payment
events (the payment code is the retired programme checkout), launching the
survey drafts (needs `surveys_opt_in` enabled in the PostHog project and a test
with a real account), a Kavi survey, product tours (UI-only in PostHog, no code
here), and the landing-page tracker (left alone on purpose).

Not verified: that switching storage from memory to cookies mid-session takes
effect on sign-in. Check on staging: sign in and look for a PostHog cookie.

Known difference from the agreed plan, left as it is for now: email is sent as a
person property.

## What exists today

- `@vercel/analytics` in `web/package.json` and `web/src/app/layout.tsx`.
- A custom landing-page tracker: `web/src/lib/landing-analytics.ts`, the route
  `web/src/app/api/analytics/landing-events/route.ts` and the API route
  `/analytics/landing-events`. Events: `landing_view`, `hero_cta_clicked`,
  `product_cta_clicked`, `section_viewed`, `waitlist_cta_clicked`,
  `social_clicked`.
- Nudge emails in `api/src/jobs/early-access-nudges.ts`.
- Feedback: `api/src/routes/feedback.ts` (bug or feature, severity,
  screenshot, emailed to `SUPPORT_EMAIL`), the `feature_suggestions` table,
  `web/src/components/shell/share-feedback-dialog.tsx` and
  `whats-new-dialog.tsx`.
- Error tracking: Sentry.

## Agreed set-up

- PostHog EU cloud, served through a subdomain of kanvise.com (managed reverse
  proxy).
- `posthog-js` in the web app with autocapture off. `posthog-node` in the API
  for business events and Kavi's `$ai_generation` events.
- People are identified by profile id.
- The free plan has one project, so every event carries `environment`
  (staging or production).
- Group analytics is a paid add-on, so the account is an event property, not a
  PostHog group.
- Feature flags are for UI rollout only. Security rules and cost limits stay in
  the API.

Every event carries: `account_id`, `account_type`, `role`, `view`, `course_id`,
`lesson_id`, the spec state ID where there is one, `platform`, `environment`.

## Session replay

The owner decided replay is on, including students. The limits below are
suggestions, not owner rules, and can be changed.

- Record all setup pages, sessions with an error, and tutors.
- Record about half of student sessions, ignoring sessions under 10 seconds.
- Mask private-notes fields with `ph-no-capture`.
- Network request bodies off.
- Stay under 5,000 recordings a month (the free allowance).

## Events to send

| Area | Events |
|---|---|
| Sign-up and setup | `signed_up`, `setup_step_completed` (step name), `setup_completed` |
| Teaching | `course_created`, `lesson_scheduled`, `lesson_started`, `lesson_ended`, `lesson_cancelled`, `classroom_join_failed` |
| Recording | `recording_started`, `recording_saved`, `recording_failed` |
| After the lesson | `lesson_notes_saved`, `homework_assigned`, `homework_submitted` |
| People | `invitation_sent`, `invitation_accepted`, `invitation_declined`, `student_added`, `role_switched` |
| Money | `payment_started`, `payment_succeeded`, `payment_failed` |
| Kavi | `kavi_generation` (feature, model, tokens, cost, time taken, error), `kavi_draft_accepted`, `kavi_draft_edited`, `kavi_draft_discarded` |
| Feedback and errors | `feedback_submitted` (bug or idea), plus PostHog's automatic exception events |

## Dashboards

1. **Weekly pulse.** New tutors per week, active tutors (held at least one
   lesson), lessons held, active students, money collected, tutor retention
   week on week.
2. **Tutor activation.** Funnel: signed up, finished setup, created a course,
   scheduled a lesson, added a student, held a lesson. Drop-off by setup step.
   Days from sign-up to first lesson.
3. **Lessons and classroom.** Scheduled vs held vs cancelled. Share of
   successful joins. Share of recordings that saved. Average lesson length.
4. **After the lesson.** Share of lessons with notes saved within 24 hours.
   Homework assigned, and the share handed in.
5. **Students.** Invitations accepted, attendance rate, weekly active
   students, streak and badge activity.
6. **Kavi.** Uses per feature, drafts kept, edited or discarded, error rate,
   slowest features, cost per feature per week.
7. **Agencies.** Accounts with more than one tutor, invitations accepted vs
   declined, how often admins use Switch role.
8. **Friction and reliability.** Errors by page, failed classroom joins,
   failed recordings, bug and idea submissions per week, sessions with
   repeated frustrated clicks.

## Alerts

Start with email only.

- Recording failures spike (most important: recording must always work).
- Classroom join failures above a set rate.
- A new type of error, or Kavi errors jump.
- A bug report arrives (can reuse the Share feedback form).

## Privacy

- Deleting a student's data (06 STU-11) must also delete their PostHog person.
- The privacy policy must name PostHog.
- Student notes and lesson notes are never sent as event properties.

## Can an AI agent build the dashboards?

Yes, once events are being sent.

- PostHog's hosted MCP server (`https://mcp.posthog.com/mcp`) lets an agent
  create dashboards and charts, run queries, and manage flags, surveys, replay
  and errors.
- The PostHog API with a personal API key (scoped, stored as a secret, never
  pasted in chat) does the same from scripts.
- Dashboards can also be kept as code in the repo (PostHog's infrastructure as
  code docs).

Sources: [PostHog MCP docs](https://posthog.com/docs/model-context-protocol),
[PostHog API docs](https://posthog.com/docs/api). Check these against the live
docs before setting anything up.

## Open questions for the owner

1. US or EU region (EU suggested, because the servers are in Frankfurt).
2. Who adds the events to the code.
3. PostHog error tracking or keep Sentry.
4. Whether to start with only the Weekly pulse, Activation and Friction
   dashboards.

## Free plan limits (verify live before relying on them)

1M events, 5,000 session recordings, 1M feature-flag requests, 1,500 survey
responses, 100k exceptions, 100k AI events, per month.
