# Review: dashboard data-boundary candidate `82cbd65`

**Reviewer:** `dev-review@workshop`  
**Candidate:** `82cbd656f38f680297f1deea9421e96a53abab27`  
**Parent:** `3dbaae368bc4c539021421d56b62887ea505cfcb`  
**Verdict:** changes requested

## Blocking findings

### HIGH — session expiry is retried and leaves the user in a dead-end retry state

`web/src/components/dashboard/setup/school-setup-route-client.tsx:27-28`
turns a `401`/`SESSION_EXPIRED` response into an ordinary `Error`, while the
query at lines 39-43 does not override retry behavior. The production
`QueryProvider` supplies `retry: 1`, so this authorization failure executes the
whole authenticated query twice even though `authenticatedApiFetch` already
owns token refresh. The final UI at lines 52-57 offers only `Try again`; it
does not return the user to sign-in with a safe continuation as the current
frontend standard requires.

The component-test provider sets `retry: false` at
`school-setup-route-client.test.tsx:16`, masking production behavior, and the
session test at lines 52-58 asserts only the message. A QueryClient scratch
reproduction using the production `retry: 1` default observed two query calls
for the same session-ended error.

**Consequence:** an expired session causes duplicate authorization work and
then strands the Admin on a button that repeats a request that cannot succeed.
This does not satisfy the slice's explicit session-ended behavior or the
approved rule that authorization failures are not automatically retried.

**Required correction:** classify session expiry separately, disable TanStack
retry for authorization/validation/not-found outcomes, and use the existing
safe login-continuation path. Exercise that behavior with production-equivalent
retry configuration and assert the navigation rather than only static text.

### HIGH — the new error state renders arbitrary exception text

`web/src/components/dashboard/setup/school-setup-route-client.tsx:30` copies
the upstream `error` string into an ordinary `Error`, and line 55 renders any
`schoolQuery.error.message`, including rejected network/client exceptions. The
test at `school-setup-route-client.test.tsx:43-49` explicitly locks this in by
rejecting with an arbitrary `Error` and expecting its message in the document.

**Consequence:** internal/backend/client exception text can reach the page, and
this newly touched route enlarges registered deviation `DEV-FE-010` instead of
following the current frontend rule that only typed safe API errors may be
shown. The previous school-setup Server Component used fixed safe copy.

**Required correction:** render fixed safe recovery copy or a typed safe API
error only; add a negative assertion proving arbitrary exception text is not
displayed. The broader typed-client migration in `DEV-FE-030` remains outside
this slice and is not required to make this route safe.

## Verified evidence

- The candidate contains exactly the named seven-file dashboard/governance
  delta; `git diff --check` exits 0.
- The parent dashboard layout retains the server-side `getUser()` gate and
  shell composition. The two changed route pages contain no business fetch or
  credential prop.
- The bounded source scan found no `fetch`, `authenticatedFetch`, or
  `authenticatedApiFetch` call in a non-client dashboard `page`/`layout` file.
- Independently ran the exact focused suite with Vitest: 3 files passed, 13
  tests passed.
- Independently ran scoped ESLint for the five changed web source/test files
  using the repository-root binary: exit 0.
- Reused Builder's web type-check classification. No full build, broad suite,
  database, or deployment command was run under the 4 GB policy.

The Server Component-to-client-query ownership move is otherwise correctly
bounded. The resolved claims in `docs/deviations.md` and the Code Audit Ledger
remain premature until the two runtime failure-state findings above are fixed.
