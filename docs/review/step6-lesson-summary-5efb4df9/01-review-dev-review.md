# Independent review: exact Step 6 lesson-summary candidate

**Reviewer:** `dev-review@workshop`
**Candidate:** `5efb4df9fb3df0c7f320ee3aa290336581ea05a5`
**Base:** `dff8fbe6629d512d924780bee7fdc9cb19af0f20`
**Scope:** Step 6 lesson-summary replay and the owner-only tenancy correction;
Step 7–10 excluded
**Verdict:** **EVIDENCE_BLOCKED**

## Source review

The candidate corrects the prior Step 6 authority defect. The
`lesson_summary_audience` fallback and explicit-roster paths require an active
learner `account_memberships` row in the selected account. The proposal path
repeats that active-membership condition. This makes revoked learners stop
participating on the next request and keeps the rule at the database function
boundary rather than relying on the UI.

The migration also adds same-account composite relationships for summary topics,
marks, per-student summary rows, and objective ticks. The membership reference
uses the existing unique `(person_id, school_id)` key. The added pgTAP regression
covers a revoked student being excluded. The correction does not expose Step 7
entry points or change the product/API boundary.

## Scope and positive evidence

- Exact candidate and cumulative diff were inspected with `git show`/`git diff`.
- `git show --check 5efb4df9` and the cumulative `git diff --check` passed.
- The handoff reports the exact isolated focused API run passed 5 files/109 tests.
- The handoff reports API `tsc --noEmit` passed at the exact SHA.
- No Step 7-named files appear in the cumulative candidate diff.

## Blocking evidence residue

The following required Step 6 gates are not proven and therefore prevent a
passing verdict:

1. Web focused tests were not run; no exact-candidate web typecheck/build or
   browser journey was produced.
2. There are no exact-candidate 360/768/1280 captures or named Bobbin
   side-by-sides for the substantive Step 6 summary/student surfaces. Existing
   screenshots are residue, not candidate visual proof.
3. Supabase CLI/`psql` were unavailable. Migration-zero replay, pgTAP execution,
   generated-type regeneration/parity, and advisors are unknown. API TypeScript
   success cannot substitute for database proof.
4. No remote/staging database, provider, deployment, or email operation was
   performed; no runtime account-isolation proof is claimed.

The focused API and compiler results are meaningful source evidence, but unrun
database, web, visual, and runtime gates are not passes. This Step 6 gate is
therefore evidence-blocked rather than pass-with-residue.

## Boundary and handoff

The current summary model remains the existing `live_class_recaps`/lesson
summary boundary. Draft redesign documents remain product evidence subordinate
to current standards and accepted ADRs. Student wording, Watch-hidden CR-09,
and the current API/Kavi/notification foundations are outside this exact Step 6
correction and do not authorize later-step work.

No code, migration, remote database, deployment, push, or PR was performed or
authorized by this review.
