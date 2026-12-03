# Independent review — Step 8 Starting Check

Recorded: 2026-11-30

## Verdict

**CHANGES REQUIRED** for exact candidate `d29a95779c9aeef5fbc0b37b5b1eab0af8038050`.

The candidate is correctly bounded to the nine-file Without-Kavi Starting Check vertical and has sound account-keyed schema/RPC, protected staff/Student routes, opaque hashed personal tokens, answer-key omission, and route-policy inventory coverage. However, two source-level blockers remain.

### Blockers

1. **Draft updates are not failure-safe or atomic.** In `api/src/routes/starting-checks.ts:184-189`, the PUT handler ignores errors from all three deletes and all three child inserts before updating the parent and returning success. A database failure can therefore leave a partially deleted/rebuilt draft while the API reports success. These writes need checked errors with a safe failure response and, preferably, one transaction/RPC for the replacement.

2. **Cancelled checks remain usable through public GET and answer paths.** The migration defines `starting_checks.status = 'cancelled'`, and `finish_starting_check` rejects cancelled checks, but `publicAttempt` and the public GET/answers handlers only reject revoked, finished, or expired attempts. A token for an attempt whose check is cancelled can still load questions and save answers. The public boundary must resolve the check status and return the same non-disclosing expired/unavailable response for cancelled checks.

## Evidence inspected

- Builder proof: `/home/kingusang/.openrig/workspace/missions/kiro-branch-integration/proof/2026-11-30-step8-starting-check-d29a9577.md`.
- API focused policy/boundary suite: 2 files, 10 tests passed.
- API typecheck: passed.
- Exact nine-file diff and `git diff --check`: passed.

## Residue and limits

- Web typecheck/lint are blocked by missing existing dependencies.
- Supabase/psql migration replay, local PostgreSQL/RLS, generated types, pgTAP, advisors, browser, build, and deployment gates are unrun.
- No remote database, provider, staging, or deployment was touched.

These verification limits do not replace the two source-level corrections required above.
