---
slice: OPR.99.0.2.32
candidate_sha: c66f74e5c09d243b2af9dc4975f18fcc5fe9c459
reviewer: dev-review@workshop
verdict: BLOCKING
---

# Independent review

## Evidence checked

- Exact candidate diff: 16 committed files, matching the routed scope.
- API focused suite: `npx vitest run src/routes/users.test.ts
  src/routes/public.people.test.ts src/policy/route-policy-inventory.test.ts`
  from `api`: 3 files and 19 tests passed.
- Web focused suite: `npx vitest run
  src/components/dashboard/tutors/tutors-client.test.tsx
  src/lib/student-roster.test.ts src/lib/people-query-keys.test.ts` from
  `web`: 3 files and 5 tests passed.
- `git diff c66f74e^ c66f74e --check`: passed.
- Builder proof read at
  `/home/kingusang/.openrig/workspace/missions/deviation-remediation/slices/32-safe-people-management/proof/builder-c66f74e.md`.
- The inspected API/UI implementation does use active membership context,
  active-only projections, duplicate normalized-email prevalidation,
  account-keyed independent Tutor queries, pager clamping, and bounded CSV
  serialization/formula neutralization.

## Blocking findings

1. The Slice 32 brief requires “same-commit deviation/audit alignment” and
   the SPEC requires documentation to state exactly what is resolved. The
   candidate has no documentation changes. `docs/deviations.md` still records
   `DEV-SEC-016`, `DEV-USR-005`, `DEV-USR-008`, `DEV-USR-009`, `DEV-FE-032`,
   and `DEV-FE-033` as unresolved with their old implementation descriptions.
   Update the authoritative evidence records in the successor, bounded to
   this slice, while keeping atomic removal/linking, provider delivery,
   reactivation, and runtime residue explicit.

2. The Slice 32 mini-requirement explicitly requires import tests for valid,
   duplicate, partial, cross-account/staff, and invitation-failure paths.
   The candidate adds duplicate, cross-account/staff, same-account, and list
   coverage, but `api/src/routes/users.test.ts` contains no invitation-provider
   failure test and no partial-import test proving committed rows plus bounded
   row errors. Add focused tests for both paths; do not rely on the builder
   summary as evidence.

## Residue

The builder’s documented runtime/database/provider/browser/deployment/full-build
residue is acceptable for this slice once the two blocking proof gaps are
corrected. No product files were changed during review.

