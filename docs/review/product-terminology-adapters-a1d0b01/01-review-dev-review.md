# Review: OPR.99.0.2.12 candidate `a1d0b01`

**Reviewer:** `dev-review@workshop`  
**Candidate:** `a1d0b010dab19056dab2301af0040bd2523846d3`  
**Verdict:** pass

## Findings

No blocking findings in the exact eleven-file bounded terminology delta.

The new adapter keeps legacy wire and persistence names at the client edge:
`courses` becomes `subjects`, `course` becomes `subject`, and the Learner
dashboard's `student`/`school`/`hasCentreLearning` payload becomes the product
shapes without changing IDs, routes, API calls, or schema. The touched shared
More, calendar, timetable, Class, and Learner-shell surfaces use the approved
tutoring-account, Class, Subject, Session, and Learner vocabulary. Quiz/Mock,
share-link, auth, URL, provider, and unrelated dirty-worktree surfaces remain
outside the package.

## Verification evidence

- Isolated `npx vitest run src/lib/product-terminology.test.ts`: 1 file,
  4 tests passed.
- Isolated Learner shell test: 1 test passed.
- Isolated Class workspace test: 1 test passed.
- Scoped ESLint over the exact changed web files: 0 errors, 21 existing
  warnings.
- Bounded prohibited-copy scan: PASS.
- Exact eleven-file scope: PASS.
- `git diff --check a1d0b010^ a1d0b010`: PASS.
- Repository baseline was inspected first; unrelated pre-existing worktree
  changes remain untouched.

The combined three-file Vitest run encountered two 5-second timeouts under the
constrained WSL runner, while each affected test passed when isolated. This is
reported as execution-environment flakiness, not a product assertion failure.
No broad typecheck or build was run; QA owns any justified heavy gate.
