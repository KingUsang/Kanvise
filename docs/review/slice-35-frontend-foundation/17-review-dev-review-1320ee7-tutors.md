---
slice: OPR.99.0.2.35
candidate_sha: 1320ee7d7f93ed6b7018de6d270889ea29aaad40
parent_candidate: dfd9fef8c5bb74024f268329be925f1e60b5e1fb
artifact_type: rev1-r1
verdict: PASS_WITH_RESIDUE
reviewer: dev-review@workshop
reviewed: 2026-11-12
---

# Re-review — Wave 6 Tutors accessible assignment controls

## Decision

**PASS WITH RESIDUE.** The exact successor removes the blocking 36px override
from the assigned-Tutor removal control, restores the accepted `IconButton`
44px target and focus styling, and adds a focused regression. The prior
bounded Wave 6 review remains intact.

## Correction verified

- `tutors-client.tsx` no longer passes `h-9 min-h-9 w-9` to the assignment
  removal `IconButton`; the canonical primitive supplies `h-11 min-h-11 w-11`
  and its visible focus outline.
- The new Tutor test asserts `h-11`, `min-h-11`, `w-11`, and
  `focus-visible:outline-2` on the real assigned-Tutor removal control.
- The correction changes only the two-file follow-up delta; cumulative Wave 6
  scope remains the exact five files from the parent candidate.

## Prior contract rechecked

Active-account query keys/enablement, existing endpoint URLs and payloads,
role/capability behavior, independent Tutor/invitation/people/assignment
panel loading/error/refresh states, canonical search/filter/count and
no-results semantics, accepted primitive reuse, responsive semantic lists,
Dialog context, and preserved actions remain unchanged. No API, auth,
database, dependency, Stitch, deployment, pagination, or unrelated worktree
behavior was introduced.

## Verification

- Exact successor and two-file correction delta inspected; active checkout is
  exactly `1320ee7d7f93ed6b7018de6d270889ea29aaad40` with no candidate-file
  drift.
- First independent Tutor test run had 7/8 pass and one existing invitation
  dependency test exceed the default 5-second Vitest timeout. Rerun with
  `--testTimeout=15000` passed **1 file, 8/8 tests**; the builder’s cumulative
  run passed **5 files, 22/22 tests**.
- Scoped ESLint over the two delta files — **0 errors**; the cumulative
  builder lint has 1 existing Class-invite hook warning.
- `git show --check 1320ee7d7f93ed6b7018de6d270889ea29aaad40` passed.
- Builder typecheck retained only four unrelated staging-E2E diagnostics.

## Residue

Authenticated browser/manual verification, 200% zoom, full build,
runtime/provider, deployment, and broad repository gates remain unrun under
the bounded 4 GB WSL policy.
