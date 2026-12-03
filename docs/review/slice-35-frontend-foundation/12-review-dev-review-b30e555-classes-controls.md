---
slice: OPR.99.0.2.35
candidate_sha: b30e555612c8cb8c1e91da4552bfa72b385840d2
parent_candidate: 47e42282fb85701413be9a9c5da817b26f7e232c
artifact_type: rev1-r1
verdict: PASS_WITH_RESIDUE
reviewer: dev-review@workshop
reviewed: 2026-11-11
---

# Independent review — Wave 2 canonical Classes action controls

## Decision

**PASS WITH RESIDUE.** The lead explicitly clarified and accepted the bounded
scope expansion: both header and empty-state Create class actions on
`/dashboard/classes` are the same Classes action/surface and may use the
canonical control alongside Add subject and Classes back. The prior scope
finding is therefore resolved without a code change.

## Scope clarification

`web/src/components/dashboard/programmes/programmes-client.tsx` correctly
migrates the header’s Create class action, but it also replaces the empty-state
Create class link with `LinkButton`:

```text
{canCreate ? <LinkButton href="/dashboard/classes/new" ...>Create class</LinkButton> : ...}
```

Lead clarification received 2026-11-11 14:33Z accepts this bounded expansion:
the header and empty-state Create class actions are one Classes list surface,
so canonicalizing both avoids inconsistent controls. The allowed set is now
the two Create class actions on `/dashboard/classes`, workspace Add subject,
and Classes back. No other route or action migration is authorized by this
clarification.

## Positive checks

- `Button`, `LinkButton`, and `IconButton` are dependency-free and use native
  button/link elements with semantic variants: primary, secondary, quiet, and
  danger.
- Default and icon sizes provide 44px-class targets; focus-visible outlines use
  the dashboard primary token; pending buttons become disabled and expose
  `aria-busy` with a readable pending label.
- Classes header migration uses the canonical control for list Create class,
  workspace Add subject, and workspace back actions. Accessible names and
  mobile full-width/desktop auto-width composition are covered.
- The candidate contains the stated six files; unrelated dirty/untracked
  worktree changes were preserved.

## Verification performed

- Exact candidate inspected at `b30e555612c8cb8c1e91da4552bfa72b385840d2`.
- `npm test -- --run src/components/dashboard/action-controls.test.tsx src/components/dashboard/page-header.test.tsx src/components/dashboard/classes/class-workspace-client.test.tsx src/components/dashboard/classes/class-reliability.test.tsx`
  — **4 files, 17 tests passed**.
- Scoped ESLint — **0 errors, 14 warnings**; warnings are existing touched
  caller/test hygiene and not the scope finding.
- Candidate diff/show checks are clean. Builder’s bounded type-check reported
  four unrelated existing staging-E2E diagnostics; browser, 200% zoom, full
  build, runtime/provider, and deployment gates remain residue.

## Review disposition

No successor code change is required for this finding. The exact candidate’s
action-control contract, tests, semantics, and bounded Classes integrations are
accepted under the clarified scope.
