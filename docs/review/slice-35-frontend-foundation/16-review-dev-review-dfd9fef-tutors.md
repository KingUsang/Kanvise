---
slice: OPR.99.0.2.35
candidate_sha: dfd9fef8c5bb74024f268329be925f1e60b5e1fb
parent_candidate: 1e462cb3a9f554651d063603eaf530e6a8b738e2
artifact_type: rev1-r1
verdict: CHANGES_REQUIRED
reviewer: dev-review@workshop
reviewed: 2026-11-12
---

# Independent review — Wave 6 Tutors canonical foundation

## Decision

**CHANGES REQUIRED.** The exact five-file candidate otherwise preserves the
existing Tutor, invitation, people, assignment, account, endpoint, payload,
role, and action behavior, and the focused suite passes. It does not satisfy
the explicit Wave 6 44px keyboard/focus-safe control contract.

## Blocking finding

`web/src/components/dashboard/tutors/tutors-client.tsx` overrides the
canonical `IconButton` used to remove an assigned Tutor with:

```text
className="h-9 min-h-9 w-9"
```

The accepted `IconButton` primitive's icon size is 44px (`h-11 min-h-11
w-11`), but this consumer explicitly requests a 36px target. This affects a
real assignment mutation control and fails the Wave 6 requirement for 44px
keyboard/focus-safe controls. Remove the compact override or otherwise make
the control 44px while preserving the chip layout, then add/update focused
coverage for that target.

## Contract reviewed

- Active-account-scoped `peopleQueryKeys`, query enablement, existing endpoint
  URLs/payloads, role behavior, invalidation, and mutations remain unchanged.
- Tutor, invitation, people, and assignment panels have independent initial
  error and cached-refresh branches with truthful collection/no-results copy.
- The canonical header, collection toolbar, async states, action controls,
  `Field`, and `Dialog` primitives are reused; the Tutor list is semantic and
  responsive; no pagination or API/auth/database/dependency expansion was
  introduced.
- The Dialog eyebrow remains explicitly `Class students`, preserving the
  accepted Class invitation context.
- The no-active-account query gating and invitation surface are inherited from
  the parent rather than a new candidate expansion; no additional finding is
  raised for that behavior here.

## Scope and verification

The candidate changes exactly:

- `web/src/components/dashboard/tutors/tutors-client.tsx`
- `web/src/components/dashboard/tutors/tutors-client.test.tsx`
- `web/src/components/dashboard/dialog.tsx`
- `web/src/components/dashboard/form-fields.tsx`
- `web/src/components/dashboard/classes/class-student-invite-dialog.tsx`

The active checkout is exactly `dfd9fef8c5bb74024f268329be925f1e60b5e1fb`,
with no local drift in those files; unrelated worktree changes were
preserved.

- Builder focused suite: **5 files, 21 tests passed**.
- Scoped ESLint: **0 errors, 1 existing React hook warning**.
- `git show --check`: passed.
- Builder typecheck: four unrelated staging-E2E diagnostics only; no changed
  file diagnostics.

The browser/manual, zoom, full build, runtime/provider, deployment, and broad
repository gates remain residue, but they do not alter this source-level
blocking finding.
