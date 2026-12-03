---
slice: OPR.99.0.2.35
candidate_sha: 1e462cb3a9f554651d063603eaf530e6a8b738e2
parent_candidate: 2ca878d94a2ce1b35c930a9831964ac55004b4d0
artifact_type: rev1-r1
verdict: PASS_WITH_RESIDUE
reviewer: dev-review@workshop
reviewed: 2026-11-12
---

# Independent review — canonical Class invitation dialog

## Decision

**PASS WITH RESIDUE.** The exact five-file candidate adds bounded,
dependency-free dialog and field primitives to the existing Class Add student
invitation flow without changing the endpoint, payload, refresh callback,
account/Class scope, auth boundary, or success/error intent.

## Contract verified

- `Dialog` exposes a native dialog landmark with modal semantics, labelled
  title/description, initial focus, Tab containment, Escape dismissal, safe
  backdrop dismissal, focus restoration, and body-scroll locking.
- Close, Cancel, and Escape/backdrop dismissal are disabled while the
  invitation request is pending; the canonical close/action controls and form
  fields provide 44px-class targets.
- The layout is a mobile bottom sheet and desktop centred panel, uses semantic
  tokens, reduced-motion-safe transition classes, and preserves the existing
  Class context.
- `Field` associates labels and controls by stable IDs. Required fields,
  optional phone semantics, input types/autocomplete, inline field errors,
  alert summary, `aria-invalid`, and error descriptions are present. Empty
  submission focuses the first invalid field.
- The existing `POST /users/students/import` URL, JSON payload, invitation
  flag, callback refresh, toast success, and failure behavior remain intact.
- No API, auth, database, dependency, route, Stitch, deployment, unrelated
  modal, or page-surface expansion was introduced.

## Scope and preservation

The exact candidate changes only:

- `web/src/components/dashboard/dialog.tsx`
- `web/src/components/dashboard/dialog.test.tsx`
- `web/src/components/dashboard/form-fields.tsx`
- `web/src/components/dashboard/classes/class-student-invite-dialog.tsx`
- `web/src/components/dashboard/classes/class-student-invite-dialog.test.tsx`

The active checkout is exactly `1e462cb3a9f554651d063603eaf530e6a8b738e2`,
with no local drift in the five candidate files. Unrelated dirty and
untracked worktree changes were preserved.

## Verification performed

- Exact candidate and parent diff inspected independently.
- `npm test -- --run src/components/dashboard/dialog.test.tsx src/components/dashboard/classes/class-student-invite-dialog.test.tsx src/components/dashboard/action-controls.test.tsx --maxWorkers=1`
  — **3 files, 10 tests passed**.
- Scoped ESLint over the five files — **0 errors, 1 warning**; the warning is
  the touched component's existing open-reset set-state-in-effect pattern.
- `git show --check 1e462cb3a9f554651d063603eaf530e6a8b738e2` passed.
- Builder’s bounded type-check reported only four unrelated staging-E2E
  diagnostics; no changed-file diagnostic was reported.

## Residue

Authenticated browser/manual focus and dismissal proof, 200% zoom, full build,
runtime/provider, deployment, and broad repository gates remain unrun under
the 4 GB WSL policy. This review does not claim those gates.
