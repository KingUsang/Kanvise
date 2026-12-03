# Step 9 full notification-contract audit

**Reviewer:** dev-review@workshop  
**Date:** 2026-12-01  
**Target:** current staging `4d077109`; candidate `917291f6012123cc9ee82dc5d05b60c30f43eea1`  
**Scope:** read-only source/requirements audit requested by `qitem-20261201103456-886b7b15bf174641`.

## Authority and method

`docs/design/redesign/18-notifications.md` is marked Draft for owner review, so it is a product reference rather than authority for inventing new behavior. The cross-cutting authority used here is the current engineering standards, especially account/membership authorization (03), API and idempotency conventions (05), frontend state conventions (06), and notification/async delivery (08). The candidate is assessed as evidence of the bounded Step 9 settings correction, not as proof that the full draft contract is shipped.

Inspected source includes `api/src/notifications/{rows,types,repository,service,triggers,held-messages}.ts`, `api/src/jobs/{lesson-alerts,runners,scheduler}.ts`, student settings/notification routes, push/email delivery code, relevant migrations, and focused tests. No remote database, provider, deployment, or email was used.

## Matrix

Status means: **Present** is materially wired in current source; **Partial** is a bounded implementation or a contract mismatch; **Missing** has no current trigger/route/job implementing the requirement.

| Requirement(s) | Status | Source evidence and finding |
|---|---|---|
| NTF-101, NTF-104 | Partial | Student/tutor invitation emails exist in `api/src/emails/send-student-invitation.tsx` and `send-tutor-invitation.tsx`, and are called from roster/team routes. The full contract details (expiry, resend, acceptance-side page updates and all channel/link behavior) are not represented by the shared notification ledger. |
| NTF-102, NTF-103, NTF-105–109 | Missing | No 72-hour invitation catch-up job, acceptance/removal page notification use case, team-member invitation event, resend event, or removal email is wired through `api/src/notifications/triggers.ts`/scheduler. |
| NTF-110–111 | Missing | No course-assignment or tutor-change notification trigger/call site was found. |
| NTF-112–115 | Missing | Email-change, password, reset, and export flows are not represented as the specified notification events in the NTF catalogue/trigger set. |
| NTF-201–206 | Missing | No schedule, reschedule, series-change, lesson-add, or lesson-removal notification trigger is wired. Cancellation is the only related lesson lifecycle event currently represented. |
| NTF-207 | Present, bounded | `notifyLessonReminder` plus `runLessonReminders` implement 30-minute and optional 24-hour student reminders, skip recently changed lessons, paginate upcoming lessons, use per-student join links, and honor the student push/email switches. Evidence: `api/src/notifications/triggers.ts`, `api/src/jobs/lesson-alerts.ts`, `api/src/jobs/lesson-alerts.test.ts`. |
| NTF-208 | Missing | The scheduled reminder path targets lesson students only. No scheduled tutor reminder with `Open classroom` was found; `my_lesson_reminders` exists as a catalogue row but has no corresponding tutor recipient/job path. |
| NTF-209–211 | Present, bounded | Start, tutor-remind, and student-waiting triggers are wired from `lesson-classroom.ts`; recipient and push/in-app behavior have focused tests. Email/no-email and all product copy details remain narrower than the draft. |
| NTF-212 | Partial | `runLessonNotStarted` is scheduled and sends a tutor push with waiting names, but `notifyLessonNotStarted` explicitly has no email template, while NTF-212 requires push and email. |
| NTF-213–218 | Missing | No not-held cancellation, student message chip, second-device link, concern email, or related trigger/recipient path was found. |
| NTF-301 | Partial | `notifyClassRecapPublished` provides in-app and push recap delivery, but it is a recap publication event with a recording-oriented payload, not the specified held summary-completed flow with its exact recipient/content semantics. |
| NTF-302–304 | Missing | No summary-edit notification or 24-hour “summary still to write” scheduled job/trigger was found. |
| NTF-305 | Partial | `kavi_draft_ready` exists in the event/type catalogue and push classification, but no current builder/call site was found; the source comments explicitly defer it until Kavi exists. |
| NTF-306–308 | Partial | Recording state UI exists, and candidate `917291f6` adds the CFG-N `recording_failed` row. No recording-ready/failed notification trigger or delivery wiring was found, so the row is catalogue-only. |
| NTF-401–403 | Missing | No homework-set, due-date-change, or tutor-remind-on-homework notification trigger was found. |
| NTF-404–406 | Partial | `notifyAssignmentDeadline` and `notifySubmissionGraded` exist, but they cover the legacy assignment/deadline/graded-email paths, not the specified homework hand-in grouping, marking, and redo Bell/Push contract. |
| NTF-407 | Partial | `notifyMockPublished` is wired and mapped to `mock_published`; this is a legacy Mock publication path, not a verified Quiz “Send to students” implementation with the NTF-407 contract. |
| NTF-408 | Missing | No grouped quiz-finished recipient/page/push path was found. |
| NTF-409–411 | Missing | Starting-check routes and attempts exist, but no NTF send/remind/finished notification trigger or scheduler path was found. |
| NTF-501 | Deferred from this delivery scope | No daily-summary aggregation, 7:00 account-timezone job, or admin email path was found. `daily_summary` is only a catalogue row; per the owner decision, this is explicitly deferred rather than a current delivery blocker. |
| NTF-02 | Partial | Student reminder timing and account setting are implemented. The owner-required “every lesson reminds its tutor” path is absent; automatic chase rules are not represented as a complete policy layer. |
| NTF-03 | Partial | `held-messages.ts` provides durable hold/release/undo, latest-state handling, and retry tests. The current source does not show builders wired for the full list of NTF-03 events, so this is infrastructure, not complete feature conformance. |
| NTF-04 | Partial | Switchable email unsubscribe tokens, sender/timezone context, per-channel ledgers, provider acceptance handling, and RFC-style one-click routes exist. The implementation records provider acceptance as sent and has no delivered/bounced telemetry in this path; full bounce/suppression/activity behavior is not established. |
| NTF-05 | Missing | No current tutor-facing Send on WhatsApp/Copy message notification fallback orchestration was found. No-email recipients are skipped by `deliverNotification`, but the specified fallback is not supplied. |
| NTF-06 | Missing | No daily-summary content builder, admin recipient query, or scheduled email was found. |
| NTF-07 | Partial | Student push onboarding and subscription routes/tests exist, and browser permission is requested from an explicit action. The full tutor CFG-N presentation and installed-app guidance are not demonstrated by the inspected current settings surface. |
| NTF-08 | Partial | Student notification list has loading, empty, error/retry, unread-count, and mark-read behavior; settings save failures return a safe error. Full responsive/error/loading coverage for every notification surface is not present. |
| NTF-09 | Partial | `notificationRepository` resolves active learner enrolments and `deliverNotification` rejects cross-tenant recipients; student routes scope reads/writes to the active account. The wider invitation/staff/account-recipient rules are not implemented across the missing event families. |

## Candidate-specific result

Candidate `917291f6` is a bounded correction to the Step 9 settings catalogue: it adds the two stale CFG-N rows **My lesson didn't take place** and **A recording didn't save**, updates the settings surface and tests, and preserves their push-only defaults. That correction aligns the 13-row catalogue with the current NTF-01/CFG-N reference. It does not close the broader gaps above and must not be described as full NTF contract completion.

## Durable conclusion

**Full Step 9 NTF contract: PARTIAL / substantial residue.** The current system has a reusable, account-scoped multi-channel delivery foundation and a real lesson-alert slice, but most NTF-101..501 behaviors remain absent or are legacy/partial mappings. The highest-impact gaps are tutor reminder delivery (NTF-208), notification trigger wiring for lifecycle/homework/quiz/starting-check/summary/recording events, no-email fallback (NTF-05), and accepted-vs-delivered/bounce truth (NTF-04). NTF-501 daily admin summaries are explicitly deferred from this delivery scope by owner decision. This is a source audit only; no code change or publication is authorized by this review.
