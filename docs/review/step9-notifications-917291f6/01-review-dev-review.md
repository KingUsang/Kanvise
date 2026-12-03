# Independent re-review — Step 9 CFG-N correction

Date: 2026-12-01
Candidate: `917291f6012123cc9ee82dc5d05b60c30f43eea1`
Parent: `2c6557d2edf040b964350550d3b7ea73593c6222`
Base: `3e4c327ede47c80d98babdaf24635d4497326395`
Worktree inspected: `/tmp/kanvise-step9-notifications`

## Verdict

**PASS WITH RESIDUE**

The successor corrects the source-level blocker from the parent. It adds both
missing canonical CFG-N rows as push-only switches with the specified defaults:

- `lesson_not_held`: “My lesson didn't take place” — push on, email off
- `recording_failed`: “A recording didn't save” — push on, email off

The existing account/role filtering and generic GET/PATCH behavior remain
bounded and unchanged.

## Evidence

- Exact correction delta is four files: `api/src/notifications/rows.ts`,
  `api/src/notifications/rows.test.ts`,
  `api/src/routes/settings.test.ts`, and
  `web/src/components/dashboard/settings/settings-client.test.tsx`.
- Cumulative diff from `origin/staging` is 13 intended files.
- Catalogue source and test now enumerate 13 CFG-N rows in the contract order.
- API route test expects 12 rows for a teaching Tutor and asserts both new rows
  are returned with `email: null`.
- Web test asserts both push switches render and the “didn't take place” email
  switch is absent.
- `git diff --check` and `git show --check` pass for the exact candidate.

## Residue

Fresh executable successor tests, TypeScript, and lint were not claimable:
offline installation was blocked by an uncached TypeScript package; API Vitest
was permission-denied; web Vitest lacked `@vitest/utils`; and API ESLint still
lacks flat configuration. The parent’s recorded focused gates remain inherited
context, not fresh successor evidence.

Supabase/psql migration, generated-type, advisor/RLS, browser/manual responsive,
real-device push, provider/scheduler/runtime, staging, deployment, and release
gates remain unrun. No migration, delivery service, student SA-10, provider, or
remote state changed.
