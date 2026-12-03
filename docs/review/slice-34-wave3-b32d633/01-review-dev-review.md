# Independent review — Slice 34 Wave 3

## Verdict

**PASS WITH RESIDUE** for exact cumulative candidate
`b32d633f36e4bfa258baa6f09b8ccd63bf6a0791`, building on accepted Wave 2
`d575b0985d3a5ed7b012221f2690171e3411e0e6`.

The six-file Wave 3 scope is exact. Authenticated feedback creation and demo
analysis now resolve selected active-account context and named membership gates;
Class/person/account relationships are checked before analysis data access;
database failures are non-disclosing and retryable. The signed public support-
feedback resolution route remains a separate explicit exception. Synthetic
demo analysis retirement remains explicitly unresolved and is not falsely
marked complete.

## Exact scope and source checks

From `/home/kingusang/Kanvise`:

- `git show --no-ext-diff --check <SHA>` passed.
- The candidate changes exactly six files: `feedback.ts`, `feedback.test.ts`,
  `demo-analysis.ts`, `demo-analysis.test.ts`, the route-policy inventory, and
  `docs/deviations.md`.
- The inventory moves authenticated `/feedback` and `/demo/analyze` to the
  `membershipSequence`, while `/support/feedback` remains public with signed
  support-token verification as its explicit policy.
- Feedback creation projects the selected account while retaining the verified
  reporter person and allows only supported Admin/Tutor/Learner memberships.
- Demo analysis gates Admin/Tutor membership, scopes Tutor Class ownership and
  Learner lookup to the selected account, and maps Class/Learner/attempt lookup
  failures to `DEMO_ANALYSIS_UNAVAILABLE` without exposing database details.
- `DEV-SEC-006`, `DEV-API-005`, `DEV-DEMO-002`, and `DEV-DEMO-003` document the
  bounded migration and remaining synthetic-demo/route residue.

## Focused verification

From `/home/kingusang/Kanvise/api`:

```text
npm exec vitest run \
  src/routes/feedback.test.ts src/routes/demo-analysis.test.ts \
  src/routes/avatars.test.ts src/routes/public-storage.test.ts \
  src/routes/question-media-storage.test.ts src/routes/student-materials.test.ts \
  src/routes/dashboard.test.ts src/routes/sub-programmes.test.ts \
  src/routes/enrolments.test.ts src/routes/classes.test.ts \
  src/routes/programmes.test.ts src/routes/assignments.test.ts \
  src/middleware/auth.test.ts src/middleware/auth.account-context.test.ts \
  src/policy/route-policy-inventory.test.ts
```

Result: **15 test files, 83 tests passed**.

The tests cover missing account context, unsupported membership denial before
persistence, selected-account versus legacy profile scoping, Tutor-owned Class
authorization, cross-account non-disclosure, signed public resolution
separation, safe database failure responses, route inventory, and Wave 1–2
regressions.

`npm exec tsc --noEmit` completed with only the five known unrelated dirty
diagnostics in `src/scripts/measure-question-parse.ts`; no Wave 3 file was
reported. No broad lint, full build, runtime database/RLS/grant/advisor,
provider, deployment, or remote replay was run.

## Residue and limits

- The synthetic analysis behavior remains tracked by `DEV-DEMO-001/002`; the
  route now has a bounded policy but still returns fabricated analysis and must
  not be treated as a product-quality insight capability.
- Remaining protected-router migration stays tracked in `DEV-SEC-006`, and
  durable support notification behavior remains outside this auth-boundary
  wave.
- Runtime database, provider, browser, deployment, and release proof remain
  unknown. Existing dirty worktree changes were preserved.

## Evidence references

- `/home/kingusang/.openrig/workspace/missions/deviation-remediation/slices/34-account-policy-completion/SPEC.md`
- `/home/kingusang/.openrig/workspace/missions/deviation-remediation/slices/34-account-policy-completion/PROOF.md`
- `/home/kingusang/.openrig/workspace/missions/deviation-remediation/slices/34-account-policy-completion/proof/builder-guard-wave3-b32d633.md`
- `docs/engineering/standards/03-auth-authorization-tenancy.md`
- `docs/engineering/decisions/0001-membership-scoped-tenancy.md`
- `api/src/middleware/auth.ts`
- `api/src/policy/route-policy-inventory.ts`

