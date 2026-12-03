# Independent review — Slice 25 Wave 2 account switching

- Slice: OPR.99.0.2.25 / Batch D Wave 2
- Candidate: `49fb6d6c8f3bd64feef7e1b89ee394cc28bb7e8f`
- Reviewer: `dev-review@workshop`
- Verdict: **PASS WITH RESIDUE**

## Verification

The exact candidate contains the claimed nine-file scope and passes
`git diff --check`. The browser stores only a UUID-validated, versioned
account preference in per-tab `sessionStorage`; `authenticatedFetch` attaches
the current `X-Kanvise-Account-Id` at request time and replaces stale caller
headers. Staff and Learner shells share the switcher, which uses the bounded
membership list and no-write selection endpoint, clears the TanStack Query
cache after a successful switch, and handles loading, empty, retryable error,
session-ended, and revoked-account states with safe UI copy.

1. Focused web Vitest from `web/`: **4 files and 17 tests passed**.
2. Targeted ESLint on all nine changed files: **0 errors, 13 warnings**. The
   warnings are existing touched shell/test warnings; no new account-switcher
   error was reported.
3. `npm run type-check --workspace=web` did not finish within the local
   30-second command window and emitted no diagnostics before timeout. The
   builder’s recorded run reports only unrelated staging E2E and
   `classes-workspace` diagnostics, with no changed account-switching files.
4. No migration, profile/Auth metadata write, remote database operation, or
   per-worktree install/cache was introduced.

## Residue

Full web type-check/build remain environment/baseline evidence rather than
locally observed passes; no full build was run under the 4 GB WSL policy.
