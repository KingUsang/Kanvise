# Re-review: DEV-ARC-004 candidate `3dbaae3`

**Reviewer:** `dev-review@workshop`  
**Candidate:** `3dbaae368bc4c539021421d56b62887ea505cfcb`  
**Parent:** `3c8b06ff65e4f3e3ad6cfc329824e50e74eed45b`  
**Verdict:** pass

## Findings

No blocking findings in the corrected five-file delta. The two findings from
the review of `3c8b06f` are resolved.

## Resolution evidence

- `web/src/app/api/waitlist/route.ts:7-23` reads the request as bytes, forwards
  only those bytes and the caller's `Content-Type`, retains the bounded
  deadline, and relays the upstream bytes, status, and content type without
  parsing or rebuilding JSON. Lines 24-29 retain the safe `502` only for a
  transport/read failure.
- `api/src/routes/waitlist.ts:55-77` maps malformed JSON and non-object bodies
  to `400`, and rejects wrong required/optional field types before the first
  store call at line 90. Lines 79-107 keep normalization and persistence in
  Hono.
- The corrected focused tests cover raw forwarding, malformed JSON reaching
  Hono, non-JSON upstream relay, malformed/non-object Hono requests, and wrong
  optional-field types before storage. Existing success, normalization,
  duplicate, and unique-index-race coverage remains.
- `docs/deviations.md` now records the expanded 13-test Hono evidence rather
  than the stale 8-test count.

## Scope and verification

- The follow-up is exactly the five named files under parent `3c8b06f`; the
  cumulative DEV-ARC-004 change remains within the original seven-file
  allowlist.
- `git diff --check 3c8b06ff65e4f3e3ad6cfc329824e50e74eed45b
  3dbaae368bc4c539021421d56b62887ea505cfcb` exits 0.
- Reused Builder's focused evidence as directed by the lead: Next proxy 5/5
  and Hono route 13/13. The reviewer did not duplicate those runs and did not
  invoke package scripts, broad suites, typechecks, builds, database access, or
  deployment checks.
- The active caller, count/suggestion routes, landing behavior, public-abuse
  policy, and other named out-of-scope paths are unchanged.

This pass is limited to DEV-ARC-004's single-owner and transparent-proxy
acceptance boundary. Existing API-wide error-envelope and public waitlist
policy deviations remain governed by their separate deviation rows.
