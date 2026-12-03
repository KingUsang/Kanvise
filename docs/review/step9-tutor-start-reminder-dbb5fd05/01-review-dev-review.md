# Independent review — scheduled-start Tutor reminder

Date: 2026-12-01  
Reviewer: `dev-review@workshop`  
Parent: `5825f7da82dbe1bf613350a7d300e9247c7d5e77`  
Candidate: `dbb5fd05e4ab59facb7cffc4ad97a707df4d0c4b`

## Verdict

**PASS WITH RESIDUE.** The exact 11-file candidate is bounded to the NTF-02 /
NTF-208 scheduled-start amendment and preserves the existing 30-minute
push+email reminder and 10-minute warning behavior.

## Review findings

- The scheduled-start reminder has a distinct `lesson_start_reminder` event,
  push-only channel request, and `my_lesson_reminders` preference rule, so its
  durable channel key cannot suppress the existing 30-minute event.
- The every-minute scheduler scans a bounded five-minute past-start window and
  enqueues one durable job per lesson using the lesson ID dedupe key.
- The worker re-reads the current account-scoped lesson and suppresses stale,
  cancelled, already-started, rescheduled, Tutor-changed, future, or
  already-present Tutor cases before resolving delivery.
- `staffIds` recipient resolution applies active account-membership and tenant
  filtering; the push destination remains the classroom route.
- The forward migration adds the event to both notification ledger constraints.
  The exact diff is 11 files; `git diff --check` and `git show --check` pass.

## Residue

Builder's static contract assertions and diff checks pass. Focused Vitest is
blocked because `api/node_modules/.bin/vitest` is absent. API/web typechecks,
ESLint, migration replay, generated-type comparison, pgTAP, advisors, browser,
provider, runtime, deployment, and full-build gates remain unproven. No
dependencies were installed or downloaded, and no remote mutation/provider
call/publication occurred.
