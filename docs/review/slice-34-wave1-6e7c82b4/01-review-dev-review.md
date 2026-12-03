# Independent review — Slice 34 Wave 1

## Verdict

**PASS WITH RESIDUE** for exact candidate
`6e7c82b4c0421e5f988c2da92e5332b4e2c66fce`.

The nine-file scope is exact and the candidate moves `/dashboard`,
`/sub-programmes`, and `/enrolments` to fresh active-account context with
named membership gates. The standalone Mock student home/progress exception is
explicit and bounded. Compatibility response shapes remain JSON with stable
status/code fields; the migrated role failures use the existing
`INSUFFICIENT_ROLE` convention. No product decision, database, provider,
deployment, or remote runtime state was changed.

## Exact-scope and source checks

From `/home/kingusang/Kanvise`:

- `git rev-parse HEAD` returned the exact candidate SHA.
- `git show --no-ext-diff --check <SHA>` passed.
- `git show --name-status <SHA>` contained exactly these nine files:
  `api/src/middleware/auth.ts`, `api/src/policy/route-policy-inventory.ts`,
  `api/src/routes/dashboard.ts`, `dashboard.test.ts`, `enrolments.ts`,
  `enrolments.test.ts`, `sub-programmes.ts`, `sub-programmes.test.ts`, and
  `docs/deviations.md`.
- The route policy inventory changes the three migrated routers to the
  `membershipSequence`; the standalone dashboard exception is documented in
  the inventory and `DEV-SEC-006`.
- `dashboard.ts` only bypasses account resolution for the exact student home
  and progress paths when the profile has no school and no account header.
  Account-backed dashboard requests use `accountContextMiddleware` and the
  selected account projection.
- Sub-programme and enrolment handlers use the selected account projection for
  legacy `school_id` query fields, preventing profile-account drift. Their
  Admin/Admin-or-Tutor gates use `requireMembershipRole`.
- The current tenancy standard and accepted ADR 0001 require this sequence:
  verified identity, fresh person, active membership/account context, named
  capability, then scoped data access. The candidate follows that boundary for
  the three Wave 1 routers.

## Focused verification

Command from `/home/kingusang/Kanvise/api`:

```text
npm exec vitest run src/routes/dashboard.test.ts \
  src/routes/sub-programmes.test.ts src/routes/enrolments.test.ts \
  src/policy/route-policy-inventory.test.ts src/routes/classes.test.ts \
  src/routes/programmes.test.ts src/routes/assignments.test.ts \
  src/middleware/auth.test.ts src/middleware/auth.account-context.test.ts
```

Result: **9 test files, 53 tests passed**.

The focused tests cover missing account context, selected-account projection
instead of profile `school_id`, learner/tutor role denial before database
lookups, revoked membership fail-closed behavior, account isolation, and
route-policy inventory coverage.

`npm exec tsc --noEmit` completed with only the pre-existing unrelated dirty
file diagnostics in `src/scripts/measure-question-parse.ts` (five property
errors). No diagnostic referenced a Slice 34 file. No broad lint, build,
runtime database/RLS/grant/advisor, provider, deployment, or remote replay was
run.

## Residue and limits

- The remaining protected routers and resource relationships remain tracked in
  `DEV-SEC-006`; this Wave 1 does not claim repository-wide policy completion.
- Existing sub-programme creation dependency-error mapping (`DEV-SUB-005`)
  remains outside this auth-boundary slice; the candidate preserves it rather
  than silently widening scope.
- Existing dirty worktree changes were preserved. The candidate's response
  contract was checked at the JSON shape/status/code level; no browser or
  provider consumer journey was run.

## Evidence references

- `/home/kingusang/.openrig/workspace/missions/deviation-remediation/slices/34-account-policy-completion/SPEC.md`
- `/home/kingusang/.openrig/workspace/missions/deviation-remediation/slices/34-account-policy-completion/PROOF.md`
- `/home/kingusang/.openrig/workspace/missions/deviation-remediation/slices/34-account-policy-completion/proof/builder-guard-6e7c82b4.md`
- `docs/engineering/standards/03-auth-authorization-tenancy.md`
- `docs/engineering/decisions/0001-membership-scoped-tenancy.md`
- `api/src/middleware/auth.ts`
- `api/src/policy/route-policy-inventory.ts`

