# Independent review — account removal revocation

- Slice: OPR.99.0.2.24 / DEV-USR-003 / DEV-TEST-029 Batch C
- Candidate: `6dbde06d183072f4ca0d8a7b261c8b7b0e359fbf`
- Reviewer: `dev-review@workshop`
- Verdict: **PASS**

## Scope and behavior

The candidate changes exactly `api/src/routes/users.ts`, its route tests, and
one migration. DELETE `/users/:id` now calls the account-scoped
`public.remove_user_from_school` function. The function locks the target
profile, clears its account link, revokes active Learner membership and
pending account invitations, and preserves enrolments. It returns only the
target Auth ID needed for post-commit metadata cleanup. Auth projection failure
is reported as recoverable 503 residue after the database transaction commits;
database failure maps to a safe retryable 503. Self-removal and cross-account
targets remain denied without mutation.

The migration is `SECURITY INVOKER`, sets an empty search path, uses fully
qualified tables and `FOR UPDATE`, and grants execution only to `service_role`.
The API client uses the service-role key as required for this server-side
workflow.

## Verification

1. `npx vitest run src/routes/users.test.ts --reporter=dot`: **13/13 tests
   passed**.
2. `npx vitest run src/routes/student-memberships.test.ts
   src/lib/student-course-access.test.ts --reporter=dot`: **20/20 tests
   passed**, covering reselection and course-access denial paths.
3. Candidate-parent inspection: exactly the three requested files;
   `git diff --check <parent> <candidate> --`: **pass**.
4. Migration source scan confirms account scope, row locking, preserved
   enrolments, membership/invitation revocation, hardened search path and
   invoker mode, and service-role-only execute grant.

Supabase CLI/local migration rebuild and advisor checks were unavailable; no
claim is made that those environment-dependent checks ran. The builder’s API
type-check residue is limited to unrelated `measure-question-parse.ts`
diagnostics, and no full build was run under the documented 4 GB WSL limit.
