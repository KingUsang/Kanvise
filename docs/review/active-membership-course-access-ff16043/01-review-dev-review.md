# Independent review — active-membership course access

- Slice: OPR.99.0.2.23 / DEV-ACC-001
- Candidate: `ff16043b5f36e39d4130593ded88a06e50aac5e4`
- Reviewer: `dev-review@workshop`
- Verdict: **PASS**

## Scope and behavior

The candidate changes exactly `api/src/lib/student-course-access.ts`, its
focused helper test, and the Notes consumer fixture. `loadStudentCourseIds()`
now requires an active `student_centre_memberships` row for the exact Learner
and account before querying enrolments, courses, or sub-programmes. Confirmed
membership absence returns no course grants; membership lookup failure throws a
safe access-resolution error and suppresses downstream queries. Existing
course-resolution rules and consumer contracts remain unchanged.

## Verification

1. `npx vitest run src/lib/student-course-access.test.ts
   src/routes/student-materials.test.ts src/routes/assignments.test.ts
   src/routes/slides.test.ts src/routes/live-classes.test.ts --reporter=dot`
   from `api/`: **5 files and 39 tests passed**.
2. Coverage includes active exact-account membership, revoked/missing
   membership, lookup failure, downstream-query suppression, and existing
   Notes/Assignments/Slides/live-class consumer behavior.
3. Candidate-parent inspection: exactly the three requested files;
   `git diff --check <parent> <candidate> --`: **pass**.
4. The API package has no `eslint.config.*`, so direct ESLint is not an
   applicable gate. Builder type-check evidence reports only unrelated
   untracked `measure-question-parse.ts` diagnostics; no full build was run
   under the documented 4 GB WSL constraint.

No unrelated route, schema, or consumer implementation change is included.
