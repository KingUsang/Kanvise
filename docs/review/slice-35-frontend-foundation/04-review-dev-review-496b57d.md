# Slice 35 Wave 1 corrected exact-candidate re-review

**Reviewer:** `dev-review@workshop`  
**Queue row:** `qitem-20261111104814-035814b3cc77f320`  
**Candidate:** `496b57d47ecf98e5eec7c24b85fd4ce17c449a93`  
**Verdict:** PASS WITH RESIDUE

## Review result

The candidate is the current `HEAD`. It is a three-file correction on top of
`09e37021d1c9598700b2fde96629c36e65237ad5`; the cumulative Wave 1 scope remains
the original 12 files.

The prior blocker is fixed. `safeApiErrorMessage` now accepts an explicit
allow-list. `ProgrammesClient` passes only locally constructed safe messages for
missing Tutors and active enrolments. Arbitrary provider/transport messages
still resolve to the fallback, while the centralized session-ended message is
preserved. Focused regression coverage includes both allow-listed messages and
provider-text suppression.

The account-aware seam remains intact: the migrated callers use
`authenticatedApiFetch`, query/loader cancellation signals, active-account
query keys, and matching Class invalidation factories. `git show --check` passed
for the exact candidate, and the correction delta is exactly three files.

## Residue

Builder evidence reports 7 focused files / 30 tests passed and bounded TypeScript
passed. An independent single-file Vitest rerun was attempted with a 30-second
bound in this checkout but timed out with status 124 before producing a result;
it is unconfirmed, not a failure or pass.

ESLint is unavailable because no ESLint v9 flat config exists. Full repository
typecheck/build, browser/auth journey, runtime DB/provider, deployment, and
remote checks remain unrun. No product code outside the handed-off candidate,
backend/database, dependency, Settings-audience, or retiring-surface scope was
reviewed or changed.
