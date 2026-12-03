# Independent review — verified protected server pages

- Slice: OPR.99.0.2.18 / DEV-SEC-007
- Candidate: `14bbfeb8410cfc5340df474ccc98b90fff307faa`
- Reviewer: `dev-review@workshop`
- Verdict: **PASS**

## Scope and behavior

The candidate contains exactly the five requested server pages and the focused
regression test. Each page now calls `auth.getClaims()` and fail-closed
redirects when claims are absent or return an error. None retains a
`getSession()` access check. Notes and assignment submissions use
`claims.app_metadata` for staff role checks; Notes also reads `profile_id` from
the same verified claim source. Existing redirect destinations and visible page
behavior remain unchanged. The excluded class page has no candidate diff.

## Verification

1. `npx vitest run src/lib/verified-protected-pages.test.ts --reporter=dot`
   from `web/`: **1 file and 2 tests passed**.
2. Scoped ESLint over the five pages and test: **exit 0**, with no diagnostics.
3. Candidate-parent diff inspection: exactly the six requested files;
   `git diff --check <parent> <candidate> --`: **pass**.
4. Source inspection confirms the five pages contain no `auth.getSession()`
   access check, and the excluded class page is untouched.

The repository-wide type-check baseline remains as reported by the builder,
with unrelated generated-route, staging-spec, and `classes-workspace` errors;
no changed file is implicated.
