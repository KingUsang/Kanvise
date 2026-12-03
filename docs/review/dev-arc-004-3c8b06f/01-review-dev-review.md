# Review: DEV-ARC-004 candidate `3c8b06f`

**Reviewer:** `dev-review@workshop`  
**Candidate:** `3c8b06ff65e4f3e3ad6cfc329824e50e74eed45b`  
**Parent:** `277fb70aa338abb7068bd3f85ec95ee044e9520c`  
**Verdict:** changes requested

## Findings

### HIGH — the Next route is not a transparent proxy and still owns validation

`web/src/app/api/waitlist/route.ts:6-26` still parses the request with
`req.json()`, returns its own malformed-JSON `400`, reserializes the body,
parses the upstream response as JSON, and rebuilds it with
`NextResponse.json`. This means malformed input never reaches Hono, byte and
content-type fidelity are not preserved, and an upstream non-JSON/empty error
is rewritten as the proxy's transport `502`.

The tests explicitly lock in the conflicting behavior:
`web/src/app/api/waitlist/route.test.ts:50-58` requires Next to reject malformed
JSON before contacting Hono, and lines 71-78 require a non-JSON upstream
response to be replaced. Those are the opposite of the authored acceptance
contract, which requires exact request-byte forwarding and upstream
body/status/content-type relay without `response.json()`.

**Consequence:** Next remains a second request/response contract owner, so
DEV-ARC-004 is not resolved and the new deviation/audit claims are inaccurate.
This is a blocking architecture and documentation-honesty failure introduced
by marking the duplicated boundary Resolved.

### HIGH — the Hono boundary does not validate malformed JSON or optional field types

`api/src/routes/waitlist.ts:53` lets `c.req.json()` throw into the broad catch at
lines 101-103, so malformed JSON returns `500 Internal server error` instead of
the required validation `400`. The Next handler currently masks this defect,
which is another reason it cannot be removed as a validation owner yet.

The runtime parser also coerces arbitrary values rather than validating their
declared types. `parseStudentCount` at lines 39-42 maps
`estimated_student_count: false` to `0`, while line 81 maps
`wants_beta_testing: "false"` to `true`; both values can then be persisted.
Numeric phone values are silently converted to `null`. The focused Hono tests
only cover a non-numeric string and valid typed values; their helper always
uses `JSON.stringify`, so malformed JSON and these wrong-type cases are absent.

**Consequence:** unverified external callers can store materially incorrect
waitlist metadata, and malformed requests are misclassified as server faults.
This violates the current API standard and the package's explicit acceptance
checks for malformed JSON and wrong field types. Blocking until the sole Hono
boundary rejects these cases before database access and tests prove them.

## Verified evidence

- The candidate has exactly the named seven-file allowlist and parent; `git
  diff --check` exits 0.
- The active mounted path remains `page.tsx` -> `ModernLanding` ->
  `/api/waitlist`; the landing component, count route, suggestions, analytics,
  and legacy `FinalCTA` are outside the diff.
- Hono route extraction and duplicate-race handling are otherwise scoped and
  preserve the current schema/migration boundary.
- Independently reran the exact focused files:
  - Next route: 1 file passed, 5 tests passed.
  - Hono route: 1 file passed, 8 tests passed.
- The green results do not cover the two findings above. No broad build,
  typecheck, lint, database, or deployment command was run for this review.

## Required correction boundary

- Forward the raw request body and incoming content type from Next without
  parsing or reconstruction; relay upstream body/status/content type without
  parsing. Retain only the bounded deadline and safe transport-failure `502`.
- Make Hono return a safe validation `400` for malformed JSON/non-object input
  and explicitly validate every optional field type before normalization.
- Replace the conflicting focused tests with byte/content-type relay cases,
  malformed JSON reaching Hono, non-JSON upstream relay, and wrong-type Hono
  rejection before store access.
- Keep the existing seven-file scope and all named out-of-scope concerns.
