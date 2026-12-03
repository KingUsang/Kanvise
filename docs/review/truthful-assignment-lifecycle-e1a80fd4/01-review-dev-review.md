# Independent review — Slice 30 truthful Assignment lifecycle

- Candidate: `e1a80fd4f73ae9d3a2cff6152e1ba1f97fbfc67e`
- Queue: `qitem-20261105183855-825be042`
- Reviewer: `dev-review@workshop`
- Verdict: **BLOCKING / CHANGES REQUIRED**

## Evidence checked

- Read the exact 15-file candidate, Builder proof/capability matrix, API and web
  diffs, current Assignment deviations, and the frontend server-state standard.
- `git show --check e1a80fd4f73ae9d3a2cff6152e1ba1f97fbfc67e` passed and the
  committed scope is exactly the 15 files reported by Builder.
- Independent focused API command passed: 4 files, 15 tests.
- Independent focused web command passed: 3 files, 10 tests.
- The API changes support active-account context, safe failure-vs-absence
  mapping, and committed submission responses independent of optional URL
  signing. The Learner client includes the active account in its query key and
  preserves cached data during refresh failure.

## Blocking finding: Tutor query keys are not account-scoped

The candidate capability matrix claims:

> Tutor Assignment/review clients — Query keys are account-aware through the
> shared authenticated client.

That claim does not match the implementation:

- `web/src/components/dashboard/assignments/assignments-client.tsx` uses
  `queryKey: ["assignments", contextualCourseId ?? null, classContextId ?? null]`.
- `web/src/components/dashboard/assignments/submissions-client.tsx` uses
  `queryKey: ["assignment-submissions", assignmentId]`.
- Neither key includes `getActiveAccountId()` or an equivalent account-scoped
  query-key factory. A shared request header is not part of TanStack Query's
  cache identity.

The current frontend standard explicitly requires keys to include the active
account and every parameter that changes the result. `AccountSwitcher` clearing
the whole QueryClient on its normal switch path is useful mitigation, but it is
not equivalent to account-scoped keys and does not establish correctness for
other active-account context changes. The proof and audit addendum therefore
overstate the verified account-isolation behavior of the Tutor consumers.

Add the active account to both Tutor query keys (prefer the feature query-key
factory), update exact invalidation keys, and test that two account contexts do
not share cached Assignment/review data. Then correct the capability matrix and
docs if the final behavior differs. Preserve the already-correct API failure
mapping, commit/signing separation, Learner cached-refresh behavior, and
explicit unresolved policy residue.

## Residue noted (not the blocker)

API/web TypeScript, API ESLint availability, runtime DB/provider replay, full
build, broad lint, and browser evidence remain as Builder documented. The
existing unresolved grading scale, resubmission/recovery, deletion race,
pagination, and other policy rows must remain excluded rather than implicitly
closed.
