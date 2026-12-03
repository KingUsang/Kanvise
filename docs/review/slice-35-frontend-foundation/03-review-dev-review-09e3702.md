# Slice 35 Wave 1 exact-candidate review

**Reviewer:** `dev-review@workshop`  
**Queue row:** `qitem-20261111103542-50dbc5d9f46b9898`  
**Candidate:** `09e37021d1c9598700b2fde96629c36e65237ad5`  
**Verdict:** CHANGES REQUIRED

## Scope checked

The exact candidate is the current `HEAD`. `git diff-tree` reports exactly 12
changed paths, matching the handed-off scope. The diff was read against parent
`f5cc3474db89c8c8c36683a48a15b1a2f0a1128f`.

The candidate correctly moves the retained Programme/Class/Settings callers to
`authenticatedApiFetch`, passes query/loader abort signals, keys Settings by
active account, removes the stale Class Tutor invalidation key, and adds safe
response-body helpers. The migrated caller scan found no `getSession(`,
manual `Authorization:`, or direct `fetch(` in the three bounded callers.

## Blocking finding

`web/src/lib/safe-api-error.ts:7-11` makes `safeApiErrorMessage` return the
fallback for every `Error` except the session-ended constant. However,
`web/src/components/dashboard/programmes/programmes-client.tsx` deliberately
creates safe, local domain messages:

- line 120: `Assign tutors to: ...` from the bounded `missing_tutors` response;
- lines 139-141: the safe active-enrolment deletion explanation for
  `ACTIVE_ENROLMENTS_EXIST`.

Both are passed to `safeApiErrorMessage` at lines 125 and 145, so the user sees
only `Please review its setup.` or `Please try again.`. The candidate therefore
does not preserve the stated Class-name/active-enrolment domain branches and
does not meet the handoff requirement to confirm safe error mapping without
losing known safe recovery guidance.

The regression test only proves that an arbitrary error is hidden; it does not
prove that an allow-listed/domain-safe message survives. Correct the boundary
with a typed/allow-listed safe error representation (or equivalent explicit
safe-message path), retain the two known domain messages, and add focused tests
for both branches plus arbitrary provider-text suppression.

## Non-blocking observations

- `settingsQueryKeys.school(accountId)` and Class Tutor invalidation use the
  account-qualified factories as required.
- Query functions and the Class builder request path receive abort signals;
  account changes are represented by reactive account-key/effect dependencies.
- Programme list preserves cached data during query error and distinguishes
  initial error from successful empty in the changed source.
- `git show --check` passed and the exact 12-file scope is confirmed.
- The independent focused Vitest command was attempted twice in this checkout
  but did not produce a result before being interrupted; it is unconfirmed,
  not a pass. The builder’s reported 7-file/29-test result remains builder
  evidence only.
- Full lint/build/browser/runtime/database/provider gates remain residue as
  stated in the handoff. No remote state or dependency download was used.

## Boundary

This review does not widen into visual design, Settings audience/copy,
backend/database, dependency selection, or retiring Mock/guest surfaces.
