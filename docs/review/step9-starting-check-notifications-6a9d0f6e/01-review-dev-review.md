# Independent review — Step 9 Starting Check notifications

Date: 2026-12-01  
Reviewer: `dev-review@workshop`  
Parent: `d52576c96cb939ffdad877a70c0ba86ff3319625`  
Candidate: `6a9d0f6ed35462e6fe40a86514ea25b971c5a4f6`

## Verdict

**CHANGES REQUIRED.** The candidate is correctly bounded to the declared 22
files and does not implement deferred NTF-501, but two source-level contract
blockers remain.

## Findings

1. **NTF-409 email link bypasses the required sign-in boundary.**
   `api/src/routes/starting-checks.ts` builds the sent/reminder URL as
   `/starting-check/<raw-token>`. That resolves to the public token page
   (`web/src/app/starting-check/[token]/page.tsx`), while the notification
   authority requires the emailed Student link to go through sign-in. The new
   authenticated page at `/dashboard/student/starting-check/[id]` is not used
   by the email trigger. This leaves the email path as bearer-token access
   rather than the required authenticated Student flow.

2. **NTF-411 can lose the notification permanently after a successful finish.**
   Both authenticated and public `finish` handlers call
   `finish_starting_check` first, then invoke `notifyFinishedStartingCheck`.
   Notification errors are caught, logged, and suppressed. A later retry sees
   `finished_at` and does not invoke the notification again, and no outbox or
   pending notification marker is written. Thus a provider/database failure
   after the finish RPC can permanently omit the assigned Tutor notification,
   contrary to the required durable, retryable channel behavior.

## Scope and evidence

- Exact diff: 22 files, `397 insertions(+), 21 deletions(-)` from the stated
  parent; `git diff --check` and `git show --check` passed.
- Builder proof reports TypeScript syntax and scoped web ESLint passing
  (0 errors, 3 existing `any` warnings).
- API/web Vitest, clean API/web typechecks, API lint, migration replay,
  generated types, pgTAP, browser/accessibility, provider, deployment, and
  full-build gates remain unproven. No remote mutation or provider call was
  performed.
- The candidate migration is forward-only and includes the three event values,
  but replay/type/generated-contract verification remains outstanding.

## Handoff

This review is for the exact candidate above. Builder should correct the two
contract findings, then provide a successor SHA with the same bounded scope and
fresh evidence. NTF-501 remains explicitly deferred.
