---
slice: OPR.99.0.2.31
candidate_sha: c7683c0a50e8276d070ae6a78ffcb48448a1bee3
reviewer: dev-review@workshop
verdict: BLOCKING
---

# Independent review

## Scope checked

Reviewed the exact committed 12-file scope for the Class list, Class builder,
Add Subject route, Class workspace, schedule workspace, account-aware query-key
factories, focused tests, and the three documentation records. No product files
were changed during review.

## Evidence

- `npm exec -- vitest run src/lib/class-query-keys.test.ts src/components/dashboard/classes/class-reliability.test.tsx src/components/dashboard/classes/class-workspace-client.test.tsx`
  from `web`: 3 files and 10 tests passed.
- `git diff c7683c0^ c7683c0 --check`: passed.
- Exact committed scope: 12 files, matching the builder handoff.
- Builder proof was read at
  `/home/kingusang/.openrig/workspace/missions/deviation-remediation/slices/31-reliable-class-workspace/proof/builder-c7683c0.md`.

## Blocking finding

The cached-refresh contract is not complete for the two root list/workspace
queries:

1. In `web/src/components/dashboard/classes/class-workspace-client.tsx`, the
   root class query exits through the full `This class could not be loaded`
   screen on `classQuery.isError || !data`. TanStack Query retains the previous
   `data` on a failed background refetch, so a transient refresh failure hides
   the already-rendered class, subject chips, and all cached panel data instead
   of showing the data with a retry warning.
2. In `web/src/components/dashboard/programmes/programmes-client.tsx`, the
   `programmesQuery.isError` branch similarly replaces a previously loaded
   Class list with the full error state, even when `programmesQuery.data` is
   still present after a failed refresh.

The candidate’s new secondary-panel branches correctly distinguish initial
failure from cached refresh failure, and the schedule workspace does the same,
but these root branches violate the same recovery contract and the Slice 31
documentation claim that retained Class data remains visible during background
refresh failure. Correct both branches so initial failure (`!data`) is a
blocking error/retry state while `isError && data` keeps the cached surface
visible with an explicit non-blocking retry notice. Add focused regression
coverage for both cached-root cases.

## Other checks and residue

The account-aware query-key factories and the inspected invalidations include
the reactive active-account ID. URL subject state uses browser history and the
focused deep-link test passes. Class-builder payout absence is distinct from a
payout-service HTTP failure, and Add Subject/session/prerequisite failures have
retryable states. Full browser, runtime database, deployment, and full-build
gates remain outside the Slice 31 brief and should remain explicit residue.

