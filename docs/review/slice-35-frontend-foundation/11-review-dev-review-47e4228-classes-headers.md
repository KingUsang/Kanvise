---
slice: OPR.99.0.2.35
candidate_sha: 47e42282fb85701413be9a9c5da817b26f7e232c
parent_candidate: d0a0c8c71e4432dfddf07c5f4fb8d7af6cee711e
artifact_type: rev1-r1
verdict: PASS_WITH_RESIDUE
reviewer: dev-review@workshop
reviewed: 2026-11-11
---

# Re-review — corrected canonical Classes headers

## Decision

**PASS WITH RESIDUE.** The exact successor resolves the prior blocking
`SubjectChip` accessibility finding. The original PageHeader/WorkspaceHeader
and Classes list/workspace behavior remains within scope, and the correction is
limited to the subject-chip implementation and its focused assertions.

## Correction verified

All three subject filters — All subjects, Physics, and Chemistry in the
focused fixture — now have:

- explicit `type="button"`;
- `inline-flex min-h-11` for the 44px-class target;
- `outline-none` plus a 2px dashboard-primary `focus-visible` outline with
  offset; and
- focused assertions covering type, target class, and focus class.

The existing subject selection and URL/history behavior is unchanged.

## Scope and preservation

The successor diff from parent `d0a0c8c71e4432dfddf07c5f4fb8d7af6cee711e`
contains exactly two files:

- `web/src/components/dashboard/classes/class-workspace-client.tsx`
- `web/src/components/dashboard/classes/class-workspace-client.test.tsx`

The cumulative candidate remains the original four-file header change plus
this two-file correction, with no unrelated product, data, auth, route,
dependency, database, deployment, or worktree mutation. The pre-existing dirty
and untracked worktree changes were preserved.

## Verification performed

- Exact successor inspected at `47e42282fb85701413be9a9c5da817b26f7e232c`.
- Cumulative file list from the parent contains only the two correction files;
  successor `git show --check` is clean.
- `npm test -- --run src/components/dashboard/page-header.test.tsx src/components/dashboard/classes/class-workspace-client.test.tsx`
  — **2 files, 8 tests passed**.
- Scoped ESLint over the cumulative touched files — **0 errors, 13 warnings**;
  warnings are existing caller/test hygiene and are not introduced by the
  correction’s behavior.

## Residue

Full web type-check, browser visual/accessibility runs, keyboard-only and 200%
zoom checks, full build, runtime/provider, and deployment gates remain
unverified. This review does not claim those gates or repository-wide visual
convergence.
