# Final re-review: dashboard data-boundary candidate `54b0299`

**Reviewer:** `dev-review@workshop`  
**Candidate:** `54b02999465d286ed99245acdc190a683d47f038`  
**Parent:** `48298349a8f3411ca0111755a7ca780c78259a0d`  
**Verdict:** pass

## Findings

No blocking findings in the final two-file correction. The residual
authorization-retry finding is resolved.

## Resolution evidence

- `school-setup-route-client.tsx` now classifies every non-session `4xx`
  response as `INVALID_RESPONSE`. The query retry predicate allows only the
  `UNAVAILABLE` class, so `403` authorization failures are no longer retried.
- The focused component test runs with production-equivalent `retry: 1`,
  supplies a `403`, and proves `authenticatedApiFetch` is called exactly once.
- Earlier corrections remain intact: `401/SESSION_EXPIRED` is non-retryable
  and routes through `loginHref`; arbitrary exception text is replaced by
  fixed safe copy.

## Scope and verification

- The final follow-up has parent `4829834` and changes only the route client
  and its focused test. `git diff --check` exits 0.
- The cumulative candidate remains within the original seven-file dashboard
  data-boundary/governance scope.
- Independently ran the exact focused Vitest suite: 3 files passed, 14 tests
  passed.
- Independently ran scoped ESLint for the two final follow-up files: exit 0.
- Reused Builder's type-check classification. No broad suite, full build,
  database, or deployment command was run under the 4 GB policy.

The candidate now satisfies the reviewed Server Component ownership,
loading/error/missing-school/session-ended, safe-error, and retry boundaries.
