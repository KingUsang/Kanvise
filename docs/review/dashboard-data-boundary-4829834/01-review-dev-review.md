# Re-review: dashboard data-boundary candidate `4829834`

**Reviewer:** `dev-review@workshop`  
**Candidate:** `48298349a8f3411ca0111755a7ca780c78259a0d`  
**Parent:** `82cbd656f38f680297f1deea9421e96a53abab27`  
**Verdict:** changes requested

## Blocking finding

### HIGH — non-session authorization failures are still retried as service outages

`web/src/components/dashboard/setup/school-setup-route-client.tsx:40`
classifies only `400` and `404` as `INVALID_RESPONSE`; every other non-session
status becomes `UNAVAILABLE`. The retry predicate at line 54 then retries that
class once.

`GET /schools/me` is mounted behind `requireRole('admin')` at
`api/src/routes/schools.ts:138`. The role guard returns `403
INSUFFICIENT_ROLE` at `api/src/middleware/auth.ts:200-207`; authentication and
profile middleware can also return `403` for inactive or unresolved accounts.
Those authorization denials therefore receive a second request, contrary to
the approved frontend rule and the first review's required correction to avoid
automatic retries for authorization outcomes.

The revised session test proves only the `401/SESSION_EXPIRED` subtype. There
is no `403` case, so the focused suite remains green while this production
branch is unproved.

**Consequence:** a Tutor, inactive account, stale role projection, or other
forbidden request is misclassified as a transient dependency failure and sent
twice. The UI also presents the generic outage retry affordance for a request
that cannot succeed unchanged.

**Required correction:** make automatic retry an allow-list of genuinely
transient outcomes (for example, server failures) rather than treating unknown
4xx statuses as `UNAVAILABLE`, and add a production-equivalent `403` test that
asserts one call. Keep the safe generic display copy; broader forbidden-state
UI redesign is outside this correction.

## Verified evidence

- The follow-up parent is the reviewed `82cbd656` candidate and changes only
  the route client and its focused test; `git diff --check` exits 0.
- The prior arbitrary-error finding is resolved: the UI uses fixed safe copy
  and the test proves transport exception text is absent.
- The prior session-expiry case is resolved for `401/SESSION_EXPIRED`: it is
  non-retryable and the sign-in action uses `loginHref` with a safe route
  continuation.
- Independently reran the exact focused suite: 3 files passed, 13 tests passed.
- Independently reran scoped ESLint for the two follow-up files: exit 0.
- No broad suite, typecheck, build, database, or deployment command was run.

The correction remains two-file scoped and needs only the residual status
classification/test adjustment above.
