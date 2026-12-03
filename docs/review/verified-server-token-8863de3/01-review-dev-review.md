# Independent review — verified server token helper

- Slice: OPR.99.0.2.17 / DEV-SEC-007
- Candidate: `8863de3a0d002984c5abccc9eb9df13046d4e1ec`
- Reviewer: `dev-review@workshop`
- Verdict: **PASS**

## Scope and behavior

The candidate contains exactly `web/src/lib/server-session.ts` and its focused
test. `requireServerAccessToken()` now calls `getClaims()` before
`getSession()`. Missing or failed claims redirect to `/auth/login` without a
session request; valid claims allow the session lookup, and a missing bearer
token redirects as well. The exported helper name and return contract are
unchanged. All four existing production callers are untouched.

## Verification

1. `npx vitest run src/lib/server-session.test.ts --reporter=dot` from `web/`:
   **1 file and 4 tests passed**. The tests verify call ordering, absent
   claims, failed claims, and absent bearer token behavior.
2. `npx eslint src/lib/server-session.ts src/lib/server-session.test.ts`:
   **exit 0**, with no diagnostics.
3. Candidate-parent diff inspection: exactly the two requested files;
   `git diff --check <parent> <candidate> --`: **pass**.
4. `rg` confirms four existing production callers remain present and unchanged;
   no caller, route contract, membership, or account-model change is included.

No unrelated production change or broad type-check/build claim is needed for
this bounded helper review.
