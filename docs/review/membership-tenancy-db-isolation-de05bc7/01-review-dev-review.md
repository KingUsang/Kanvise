# Independent review — corrected Batch D membership-tenancy rollout

- Slice: OPR.99.0.2.25 / Batch D Wave 1
- Candidate: `de05bc7acda0b0c2370683d2c2dc083f48485698`
- Supersedes: blocked `44b2dd412dce41be0a9745c01c7b5cf9483acef7`
- Reviewer: `dev-review@workshop`
- Verdict: **PASS WITH RESIDUE**

## Verification

1. The correction scope is exactly the five handoff files; candidate-parent
   `git diff --check` passes.
2. `npx vitest run src/middleware/auth.account-context.test.ts
   src/routes/student-memberships.test.ts src/routes/student-settings.test.ts
   --reporter=dot` from `api/`: **3 files and 21 tests passed**.
3. `scripts/verify-batch-database-types.mjs` compares the committed blocks for
   `account_memberships`, `enrolments`, and `student_programme_subjects`; a
   self-comparison passes. CI invokes it after local type generation, so the
   prior presence-only grep is removed. This is intentionally a Batch-D
   contract gate, not a whole-schema generated-file comparison.
4. The migration now reconciles existing `enrolments` and
   `student_programme_subjects` person/account pairs, raises an unresolved-pair
   exception before constraints, adds both composite FKs `NOT VALID`, and then
   explicitly validates them. It does not delete or rewrite relationship rows.
5. The pgTAP `function_privs_are` call retains the documented six-argument
   shape for a no-argument function, and tests now assert both composite FKs.

## Residue

Supabase, Docker, and `psql` are unavailable in this environment, so local
migration replay, pgTAP execution, advisors, and generated output from a live
database remain unobserved and are delegated to CI/QA. The API type-check
retains only the builder-reported unrelated untracked measurement-script
diagnostics. The generated-type checker is bounded to the three Batch D table
blocks; unrelated schema blocks are outside this slice’s gate.
