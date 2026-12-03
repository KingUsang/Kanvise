# Independent review — bounded student-centre membership list

- Slice: OPR.99.0.2.22 / DEV-API-022
- Candidate: `b3614c5176c1989e4607dc1d1520f14cd02fea21`
- Reviewer: `dev-review@workshop`
- Verdict: **PASS**

## Scope and behavior

The candidate changes exactly `api/src/routes/student-memberships.ts` and its
existing focused test. `GET /centres` now validates `limit` from 1 through
100, defaults to 20, fetches one extra row for continuation, orders by
`joined_at` then `id`, and returns an opaque base64url cursor containing only
validated timestamp/id data. Cursor continuation retains the authenticated
Learner's `student_id` filter. The existing membership projection and `active`
flag are preserved, and database failures map to a safe coded 500 response.

## Verification

1. `npx vitest run src/routes/student-memberships.test.ts
   src/routes/student-memberships.mount.test.ts --reporter=dot` from `api/`:
   **2 files and 15 tests passed**.
2. Coverage includes default and requested limits, over-fetch continuation,
   opaque cursor continuation, deterministic ordering, malformed pagination,
   Learner scope preservation, compatible projection/active flag, mount
   behavior, and safe database failure mapping.
3. Candidate-parent inspection: exactly the two requested files;
   `git diff --check <parent> <candidate> --`: **pass**.
4. The API package has no `eslint.config.*`, so direct ESLint is not an
   applicable gate. Builder type-check evidence reports only unrelated
   untracked `measure-question-parse.ts` diagnostics; no full build was run
   under the documented 4 GB WSL constraint.

No unrelated route, schema, or membership-authorization change is included.
