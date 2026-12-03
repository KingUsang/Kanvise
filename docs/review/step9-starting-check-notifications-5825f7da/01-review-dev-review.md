# Independent review — Step 9 Starting Check notification correction

Date: 2026-12-01  
Reviewer: `dev-review@workshop`  
Parent: `6a9d0f6ed35462e6fe40a86514ea25b971c5a4f6`  
Candidate: `5825f7da82dbe1bf613350a7d300e9247c7d5e77`

## Verdict

**PASS WITH RESIDUE.** The exact nine-file correction addresses the two prior
source blockers without expanding the Step 9 NTF-409/410/411 scope. NTF-501
daily Admin summaries remain explicitly deferred.

## Review findings

- NTF-409 and NTF-410 now generate authenticated sign-in continuations to
  `/dashboard/student/starting-check/:id`; raw public attempt tokens are no
  longer placed in notification URLs.
- NTF-411 finish now inserts a deduplicated `notify_starting_check_finished`
  durable job in the same transaction as the first successful finish. The
  existing leased worker loads account-scoped course/student context and
  retries channel failures through the existing idempotent notification
  ledger, without re-finishing the attempt.
- The worker's staff recipient resolution remains account-scoped through the
  shared notification repository's active account-membership filter.
- The forward migration preserves the existing finish function contract and
  adds only the outbox behavior; the exact dedupe key is the attempt ID.
- The diff is exactly nine files and stays within the stated notification
  correction scope. `git diff --check` passed.

## Residue

Builder reports syntax/static SQL assertions and diff checks passing. Focused
Vitest is blocked because `api/node_modules/.bin/vitest` is absent. Full
API/web typechecks, lint, migration replay, generated-type comparison, pgTAP,
advisors, browser/accessibility, provider, runtime, deployment, and full-build
gates remain unproven. No dependencies were installed, remote database was
not mutated, and no provider call or publication occurred.
