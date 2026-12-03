---
slice: OPR.99.0.2.35
candidate_sha: d0a0c8c71e4432dfddf07c5f4fb8d7af6cee711e
artifact_type: rev1-r1
verdict: CHANGES_REQUIRED
reviewer: dev-review@workshop
reviewed: 2026-11-11
---

# Independent review — canonical Classes headers

## Decision

**Changes required.** The exact candidate is otherwise tightly scoped and its
focused tests/lint pass, but one changed workspace-header control set does not
meet the dispatched accessibility contract.

## Scope and preservation

The exact commit changes four files only:

- `web/src/components/dashboard/page-header.tsx`
- `web/src/components/dashboard/page-header.test.tsx`
- `web/src/components/dashboard/programmes/programmes-client.tsx`
- `web/src/components/dashboard/classes/class-workspace-client.tsx`

The shared `PageHeader` keeps a single H1, neutral title tokens, wrapping
actions, and backwards-compatible `DashboardPageHeader`. `WorkspaceHeader`
keeps the back path, title, status, description, contextual action, and peer
controls together. The Classes list/workspace data, auth, query, route,
terminology, and action handlers are preserved in the candidate diff. The
pre-existing dirty worktree was not modified by this review.

## Blocking finding

### `SubjectChip` misses the 44px/focus contract

In `class-workspace-client.tsx`, the subject filter buttons are rendered as
children of the new `WorkspaceHeader` but retain:

```text
rounded-full px-3.5 py-2 text-sm ... transition-colors
```

They do not set `min-h-11` (the normal text-plus-padding height is below 44px),
do not set `type="button"`, and do not provide a visible `focus-visible`
outline. This is directly within the changed Class workspace application and
violates the dispatched 44px/focus-target requirement. Add the shared control
height, explicit button type, and the semantic non-shifting focus indicator;
then extend the focused test or a targeted render assertion so the contract is
not only checked on test-injected action buttons.

This is not a request to redesign the subject filter or change its URL/state
behavior. Preserve the existing selection semantics and horizontal overflow.

## Verification performed

- Exact candidate inspected at `d0a0c8c71e4432dfddf07c5f4fb8d7af6cee711e`.
- `npm test -- --run src/components/dashboard/page-header.test.tsx src/components/dashboard/classes/class-reliability.test.tsx src/components/dashboard/classes/class-workspace-client.test.tsx` — **3 files, 12 tests passed**.
- Scoped ESLint over the four changed files — **0 errors, 12 existing warnings**
  in touched caller code.
- Candidate file list and `git show --check` are scoped/clean.

## Residue

Full web type-check was attempted by the builder but did not complete within
the bounded run and remains unverified. Browser visual/accessibility,
keyboard-only, 200% zoom, full build, runtime/provider, and deployment gates
remain downstream residue. No product code was changed by this review.
