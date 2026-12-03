---
slice: OPR.99.0.2.35
candidate_sha: 2ca878d94a2ce1b35c930a9831964ac55004b4d0
parent_candidate: 2c233cdbbb20f906791b24361df2499833e827e8
artifact_type: rev1-r1
verdict: PASS_WITH_RESIDUE
reviewer: dev-review@workshop
reviewed: 2026-11-12
---

# Independent review — canonical Classes collection controls

## Decision

**PASS WITH RESIDUE.** The exact four-file candidate adds a small,
dependency-free collection toolbar and keeps the Classes list/workspace
bounded to the existing account-scoped query, routes, filters, mutations,
auth, copy, and data shape.

## Contract verified

- `CollectionToolbar` exposes one labelled toolbar with a persistent search
  label, native status select, result status, and the existing canonical
  Create class action.
- The result copy distinguishes the unfiltered total from a filtered result
  (`2 classes`, `1 of 2 classes`, and the corresponding singular form).
- Search and status remain owned by `ProgrammesClient`; URL parameters are
  updated through the existing `pushState` path and restored through the
  existing `popstate`/search-parameter synchronization.
- Initial empty data remains the Create-your-first-class state, while a
  non-empty collection with zero visible results uses the separate No classes
  match state and clear-filters action.
- Search, select, and canonical action controls use native semantics,
  accessible names, visible focus styles, token classes, and mobile-first
  stacking. The select is inside the 44px minimum-height labelled control
  wrapper; browser geometry/keyboard and screen-reader behavior remain manual
  residue.
- Visible classes are rendered as a semantic responsive `ul`/`li` collection
  rather than a table-only view. No pagination, query, API, dependency,
  architecture, or retiring-surface behavior was introduced.
- Existing card action behavior is preserved while using the accepted
  canonical action-control primitive; no account, route, mutation, or auth
  boundary changed.

## Scope and preservation

The exact candidate changes only:

- `web/src/components/dashboard/collection-controls.tsx`
- `web/src/components/dashboard/collection-controls.test.tsx`
- `web/src/components/dashboard/programmes/programmes-client.tsx`
- `web/src/components/dashboard/classes/class-reliability.test.tsx`

The unrelated dirty and untracked worktree changes were preserved. The active
checkout is exactly `2ca878d94a2ce1b35c930a9831964ac55004b4d0`, with no local
drift in the four candidate files.

## Verification performed

- Exact candidate and parent diff inspected independently.
- `npm test -- --run src/components/dashboard/collection-controls.test.tsx`
  — **1 file, 2 tests passed**.
- Builder focused command — **3 files, 13 tests passed** — independently
  checked against the linked builder proof.
- Scoped ESLint over the four files — **0 errors, 3 warnings**; the warnings
  are the existing touched-caller set-state-in-effect and image warnings plus
  the existing test `any` warning.
- Candidate diff/show checks passed.
- Builder’s bounded type-check reported four unrelated staging-E2E diagnostics;
  no changed Wave 4 source diagnostic was reported.

## Residue

Browser/manual mobile, keyboard/focus, screen-reader, 200% zoom, full build,
runtime/provider, deployment, and remote-database gates remain unrun under the
bounded policy. This review does not claim those gates.
