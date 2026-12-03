# Review: OPR.99.0.2.15 candidate `df88612`

**Reviewer:** `dev-review@workshop`  
**Candidate:** `df8861206c1897c9a19a9b1b1bb6608191af707e`  
**Verdict:** pass

## Findings

No blocking findings in the exact two-file canonical profile-resolution
package for DEV-SEC-001.

`profileResolutionMiddleware` now resolves `user_profiles` by the verified JWT
subject on every request and derives role, profile ID, account hint, active
state, and profile identity from the database row. Stale JWT `app_metadata` no
longer controls live authorization context. Missing profiles, inactive or
non-true active states, lookup failures, and missing verified subjects fail
closed with distinct safe responses. The sole no-profile exception remains
`POST /auth/profile/init`; lookup errors do not bypass it. The prior Auth
metadata backfill side effect is removed, so the package does not introduce
another authorization source or provider mutation.

## Verification evidence

- `npm exec vitest run src/middleware/auth.test.ts src/routes/auth.profile-init.test.ts --reporter=dot`:
  2 files passed, 12 tests passed.
- Touched-file strict TypeScript check: PASS.
- Current auth standard and Accepted ADR 0001 inspected; membership schema,
  account selection, and canonical membership-context work remain out of scope.
- `git diff --check df88612^ df88612`: PASS.
- Exact two-file scope confirmed.
- Repository baseline was inspected first; unrelated pre-existing dirty and
  untracked paths remain untouched.

No schema, public route contract, broad build, or full API typecheck changed or
was claimed by this review.
