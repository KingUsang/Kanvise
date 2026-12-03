# Independent review: Candidate A owner-only successor

**Reviewer:** `dev-review@workshop`  
**Candidate:** `dff8fbe6629d512d924780bee7fdc9cb19af0f20`  
**Base:** `90ee445cff985fdf1e49d505fe6bb39dfe4c6494` (`origin/staging`)  
**Parent:** `53342b51e6b2d0bfeab9598c99911a1fa50ec8a5`  
**Scope:** `api/src/routes/lesson-classroom.ts` and
`api/src/routes/lesson-classroom.test.ts` correction delta only  
**Verdict:** **READY FOR PUBLICATION DECISION WITH RESIDUE**

Owner exception recorded at 2026-11-30 05:16Z: this is a minor Step-5
follow-up, so fresh screenshots are not required for this gate. Existing visual
evidence remains explicit residue. The full screenshot/Bobbin gates continue for
substantive Steps 6–10.

## Review result

The exact commit corrects the prior authorization defect. The protected
`POST /test-room` route still permits staff room access, but it now writes
`account_onboarding_answers.classroom_checked_at` only when the caller is the
earliest active Admin membership for the selected account. The lookup is
account-scoped, filters active Admin memberships, orders deterministically by
`joined_at` and `person_id`, and fails closed on a lookup error. The existing
null-only update preserves the one-time checkpoint behavior.

The added focused test proves a secondary active Admin can open the room while
the owner's setup checkpoint remains unchanged. The existing owner test still
proves the earliest seeded Admin can tick the checkpoint, and the existing
student/room-readiness tests preserve the negative and failure paths.

## Scope and compatibility

- `git show --check dff8fbe6629d512d924780bee7fdc9cb19af0f20` passed.
- The correction delta contains exactly the two handed-off files.
- No Step 6 or Step 7 behavior, migration, provider capacity, money, or public
  route contract was added.
- The provider room creation and `max_participants: 2` behavior are unchanged.
- The implementation follows the existing onboarding owner rule rather than
  changing the account or membership model.

## Evidence and residue

The handoff records an isolated focused API run of 71/71 and API
`tsc --noEmit` exit 0. It records that the full API suite could not collect
because `vitest` was unavailable, the shared TypeScript attempt was blocked by
`TS5103 ignoreDeprecations`, and changed-file ESLint was blocked by the ESLint
9 flat-config gap. Lead has identified existing local Vitest and
Playwright/Next packages that may make some of these residues avoidable via
temporary isolated-worktree symlinks. No install or download is authorized.

The exact Step 5 screenshot path remains blocked before rendering because the
isolated worktree cannot resolve Playwright and has no app/auth fixture. No new
visual, responsive, browser, or accessibility acceptance is claimed for this
API-only correction. Under the owner exception, this is retained as residue and
does not block the publication decision for this minor follow-up. It remains a
mandatory gate for substantive Steps 6–10.

Broader tooling residue also remains explicit: the recorded full API and API
TypeScript evidence is now superseded by Lead's receipt of 181 files/2,106
tests and a passing API `tsc`; web TypeScript remains incomplete and ESLint's
flat-config gap remains. No push or PR is authorized by this verdict.

## Review boundary

Watch-hidden and Student wording are settled owner decisions. Step 6 is
excluded. This verdict does not authorize a merge, push, deployment, remote
database change, or provider/runtime certification.

The prior Candidate A blocker—secondary Admin mutation of the owner setup
checkpoint—is corrected and covered by the new negative test. The exact SHA is
ready for the owner's publication decision with the residues above; this record
does not itself authorize publication, push, or PR creation.
