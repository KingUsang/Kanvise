# Independent review — non-enumerating roster import

- Slice: OPR.99.0.2.20 / DEV-SEC-016
- Candidate: `aa7d0aa2879f42c69d1ecfcaad6bb438daefea2f`
- Reviewer: `dev-review@workshop`
- Verdict: **PASS**

## Scope and behavior

The candidate changes exactly `api/src/routes/users.ts` and
`api/src/routes/users.test.ts`. Staff profiles and Learners belonging to
another centre now produce the same generic per-row `Could not add student`
error, preventing cross-account role/centre enumeration. Same-centre Learner
enrollment remains successful. No unrelated route or schema change is present.

## Verification

1. `npx vitest run src/routes/users.test.ts --reporter=dot` from `api/`:
   **1 file and 7 tests passed**. This includes both adversarial identity
   cases and same-centre enrollment.
2. Candidate-parent inspection shows exactly the two requested files;
   `git diff --check <parent> <candidate> --`: **pass**.
3. Direct API ESLint was not an applicable gate: the API package has no
   `eslint.config.*` and the command exits before analyzing files.
4. The builder’s recorded API type-check reports only the unrelated
   untracked `measure-question-parse.ts` diagnostics. My bounded local
   type-check attempt produced no diagnostics before its 25-second timeout;
   this is recorded as environment residue, not as a pass claim.

The route tests and source diff verify the non-enumerating response without
changing same-centre import behavior or the surrounding account workflow.
