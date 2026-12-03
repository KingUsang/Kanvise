# Independent re-review — Slice 29 Class account-context correction

- Candidate: `6154e1f8c8f675be4c8288553740153a09442a98`
- Underlying candidate: `0bea2f66ef8f4ebfddcf585d7eb522b09459bd8c`
- Queue: `qitem-20261105155502-e169813a`
- Reviewer: `dev-review@workshop`
- Verdict: **PASS WITH RESIDUE**

## Evidence checked

- Read the exact three-file successor diff, Builder proof, corrected capability
  matrix, and the inherited Slice 29 matrix.
- `git show --check 6154e1f8c8f675be4c8288553740153a09442a98` and the successor
  diff check passed.
- Exact successor scope is three files:
  `api/src/policy/route-policy-inventory.ts`,
  `api/src/routes/classes.test.ts`, and `api/src/routes/classes.ts`.
- Independent command from `api/`:
  `npm exec -- vitest run src/policy/route-policy-inventory.test.ts src/middleware/auth.account-context.test.ts src/routes/courses.test.ts src/routes/course-tutors.test.ts src/routes/classes.test.ts src/routes/programmes.test.ts`
  passed: 6 files, 41 tests.

## Review result

The prior trust-boundary blocker is corrected. All changed Class alias endpoints
compose JWT verification, profile resolution, `accountContextMiddleware`, a
verified-account compatibility projection, and `requireMembershipRole`. The
projection replaces the legacy profile `school_id` and role with the selected
active account's ID and membership role before handlers run. The route-policy
inventory now records the membership sequence for `/classes`.

The tests cover missing context, membership-role rejection, selected-account
identity overriding a conflicting profile school ID, malformed Tutor UUIDs
before lookups/RPC, and preserved schedule/timetable behavior. This matches the
ADR 0001 capability matrix for persona, active account, resource relationship,
result scope, and non-disclosing failures without introducing role-only or
frontend-visibility authorization.

## Residue

No full build, runtime database/Docker/Supabase replay, browser journey, or broad
lint was run under the stated resource policy. Standalone API TypeScript remains
non-zero only on unrelated untracked `measure-question-parse.ts` diagnostics;
no changed Slice 29 file appears in that output. Broader integration/runtime
proof remains open as documented.
