---
slice: OPR.99.0.2.35
candidate_sha: 2c233cdbbb20f906791b24361df2499833e827e8
parent_candidate: b30e555612c8cb8c1e91da4552bfa72b385840d2
artifact_type: rev1-r1
verdict: PASS_WITH_RESIDUE
reviewer: dev-review@workshop
reviewed: 2026-11-11
---

# Independent review — canonical Classes async states

## Decision

**PASS WITH RESIDUE.** The exact five-file candidate introduces bounded,
dependency-free async primitives and migrates only the Classes list and Class
workspace states. Existing query ownership, cached data, account isolation,
filters, mutations, routes, auth, copy intent, and data shape remain intact.

## Contract verified

- `PageLoadingState` and `SectionLoadingState` use labelled `role="status"`,
  `aria-busy`, semantic surfaces/tokens, and reduced-motion-safe skeleton
  animation.
- Successful empty states use a separate `EmptyState` surface and relevant
  action rather than a loading or error presentation.
- Initial failures use assertive `ErrorState` alerts with safe copy and 44px
  canonical retry buttons.
- Cached refresh failures use a polite `RefreshNotice`, retain useful content,
  and expose a retry action.
- `WorkspaceQueryNotice` remains a small state adapter that chooses initial
  error versus cached refresh behavior; no boolean-heavy universal abstraction
  or duplicate page loader was introduced.
- The candidate reuses the Wave 2 action controls and Lucide icons.

## Scope and preservation

The exact candidate changes only:

- `web/src/components/dashboard/async-states.tsx`
- `web/src/components/dashboard/async-states.test.tsx`
- `web/src/components/dashboard/programmes/programmes-client.tsx`
- `web/src/components/dashboard/classes/class-workspace-client.tsx`
- `web/src/components/dashboard/classes/class-reliability.test.tsx`

The pre-existing dirty and untracked worktree changes were preserved. No
product capability, route, auth, query ownership, dependency, database,
provider, deployment, Stitch, or retiring-surface behavior was changed.

## Verification performed

- Exact candidate inspected at `2c233cdbbb20f906791b24361df2499833e827e8`.
- `npm test -- --run src/components/dashboard/async-states.test.tsx src/components/dashboard/classes/class-reliability.test.tsx src/components/dashboard/classes/class-workspace-client.test.tsx`
  — **3 files, 16 tests passed**.
- Scoped ESLint — **0 errors, 13 warnings**; warnings are existing touched
  caller/test hygiene.
- Builder’s bounded type-check reported four unrelated staging-E2E
  diagnostics; no changed async or Classes source was reported.
- Candidate diff/show checks are clean.

## Residue

Browser/manual 390/768/desktop, keyboard-only, 200% zoom, full build,
runtime/provider, and deployment gates remain unrun. This review does not
claim those gates or repository-wide async-state convergence.
