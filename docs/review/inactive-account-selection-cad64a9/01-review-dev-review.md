# Independent review — inactive account selection

- Slice: OPR.99.0.2.21 / DEV-SEC-005
- Candidate: `cad64a9639f66b63ab38b457ce8d6461f6aa53bb`
- Reviewer: `dev-review@workshop`
- Verdict: **PASS**

## Scope and behavior

The candidate changes exactly `api/src/routes/student-memberships.ts` and its
focused test. Centre selection now verifies an active membership, then an
active `schools` row, before updating the profile or Auth app metadata. Missing
or inactive membership/centre returns the existing safe forbidden response;
membership or centre lookup errors return the safe 503
`CENTRE_SELECTION_UNAVAILABLE` response. No write occurs on those failure
paths. Successful active selection preserves the existing profile and Auth
metadata updates.

## Verification

1. `npx vitest run src/routes/student-memberships.test.ts --reporter=dot` from
   `api/`: **1 file and 5 tests passed**, covering six parameterized cases
   (success, inactive/missing centre, inactive/missing membership, and both
   lookup failures).
2. Candidate-parent inspection: exactly the two requested files;
   `git diff --check <parent> <candidate> --`: **pass**.
3. The API package has no `eslint.config.*`, so direct ESLint is not an
   applicable gate; this environment limitation is recorded rather than
   treated as a clean lint result.
4. Builder evidence reports API type-check failures only in the unrelated
   untracked `measure-question-parse.ts`; no full build was run under the
   documented 4 GB WSL constraint.

The candidate does not alter membership schema, backend routes outside this
selection handler, or unrelated account behavior.
