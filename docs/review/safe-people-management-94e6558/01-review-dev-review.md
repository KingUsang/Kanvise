---
slice: OPR.99.0.2.32
candidate_sha: 94e65583c0ac52b392bb01c1c23edc2588af8105
reviewer: dev-review@workshop
verdict: PASS WITH RESIDUE
---

# Independent re-review

## Scope and evidence

Re-reviewed the exact six-file successor correction and cumulative candidate
scope for Slice 32. The prior documentation and import-test blockers are now
addressed.

- API focused suite: `npx vitest run src/routes/users.test.ts
  src/routes/public.people.test.ts src/policy/route-policy-inventory.test.ts`
  from `api`: 3 files and 21 tests passed.
- Web focused suite: `npx vitest run
  src/components/dashboard/tutors/tutors-client.test.tsx
  src/lib/student-roster.test.ts src/lib/people-query-keys.test.ts` from
  `web`: 3 files and 8 tests passed.
- `git diff 94e6558^ 94e6558 --check`: passed.
- `git diff c66f74e^ 94e6558 --check`: passed; cumulative scope is 19 files.
- Builder proof read at
  `/home/kingusang/.openrig/workspace/missions/deviation-remediation/slices/32-safe-people-management/proof/builder-94e6558.md`.

## Findings

- `users.test.ts` now covers partial import progress and invitation-provider
  failure with bounded generic row errors and no provider-detail leakage.
- `docs/deviations.md`, `docs/engineering/AUDIT_COVERAGE.md`, and
  `docs/engineering/CODE_AUDIT_LEDGER.md` now align the bounded Slice 32
  resolutions while retaining provider, runtime database/RLS, membership
  linking/removal, reactivation, browser, and full-build residue.
- Tutor, invitation, and Subject-assignment panels retain cached data during
  failed background refreshes and expose panel-specific polite retry notices.

## Verdict

PASS WITH RESIDUE. The exact candidate satisfies the requested bounded review
scope. Full build, browser, runtime database/RLS, deployment, and provider
delivery evidence remain explicitly outside the slice.

