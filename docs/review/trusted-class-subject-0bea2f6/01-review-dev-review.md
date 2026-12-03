# Independent review — Slice 29 trusted Class and Subject access

- Candidate: `0bea2f66ef8f4ebfddcf585d7eb522b09459bd8c`
- Queue: `qitem-20261105154704-c1710157`
- Reviewer: `dev-review@workshop`
- Verdict: **BLOCKING / CHANGES REQUIRED**

## Evidence checked

- Read the exact candidate, Builder proof, capability matrix, route-policy diff,
  Class/Subject route changes, tests, and current ADR 0001/product-domain authority.
- Exact scope is 12 files; `git show --check 0bea2f66ef8f4ebfddcf585d7eb522b09459bd8c` passes.
- Independent focused command from `api/`:
  `npm exec -- vitest run src/policy/route-policy-inventory.test.ts src/middleware/auth.account-context.test.ts src/routes/courses.test.ts src/routes/course-tutors.test.ts src/routes/classes.test.ts src/routes/programmes.test.ts`
  passed: 6 files, 40 tests.

## Blocking finding: Class alias remains profile/role-trusted

The Builder capability matrix explicitly covers `POST /classes/:id/subjects` and
claims an Admin with a verified active-account membership and account-scoped
Class relationship. The implementation does not establish that boundary:

- `api/src/routes/classes.ts` defines `classAccessMiddleware()` as only
  `jwtVerificationMiddleware`, `profileResolutionMiddleware`, `tenantMiddleware`,
  and `requireRole('admin', 'tutor')`; it does not run
  `accountContextMiddleware` or project the verified account context.
- The changed subject-creation handler reads `user.school_id`, `user.id`, and
  `user.role` from the profile projection and sends those values into the RPC.
  That is precisely the mutable profile school/role authority ADR 0001 requires
  this vertical to stop trusting.
- `api/src/policy/route-policy-inventory.ts` still records `/classes` with the
  legacy `fullSequence`, while only `/programmes` and `/courses` use the new
  `membershipSequence`.
- `api/src/routes/classes.test.ts` mocks `accountContextMiddleware`, but the
  route's middleware list never invokes it, so the passing test does not prove
  active-membership enforcement for the changed Class endpoint.

This is a capability mismatch, not a cosmetic omission: a caller's active
account membership is not the trust boundary for the changed Class alias.
Add the account-context middleware/projection (or an equivalent verified
capability path), update the inventory, and add a test that fails when the
profile `school_id`/role disagrees with the selected active membership. Keep
the capability matrix and deviation/audit claims aligned with the exact final
scope. Re-submit the corrected exact SHA.

## Residue noted (not the blocker)

The Builder reports no full build/runtime DB/Docker/Supabase/browser/broad lint
run, and standalone TypeScript exits 2 on unrelated untracked script diagnostics.
Those limitations are acceptable as explicit residue only after the trust-boundary
blocker is corrected.
