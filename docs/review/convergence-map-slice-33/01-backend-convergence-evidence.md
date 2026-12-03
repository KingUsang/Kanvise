---
slice: OPR.99.0.2.33
artifact_type: review
scope: backend-database-durable-release
reviewer: dev-review@workshop
---

# Slice 33 convergence evidence

This is a read-only source inventory. It does not approve architecture, change
product behavior, mutate schema/deployment, query a remote database, or turn a
plan/deviation into authority.

## Authority and method

Read `AGENTS.md`, `docs/engineering/README.md`,
`DOCUMENT_AUTHORITY.md`, `ADOPTION_PLAN.md`, `docs/deviations.md`, the
accepted ADR set under `docs/engineering/decisions/`, standards 02–05 and
08–13, the Slice 33 specification/briefs, current API/web source, migrations,
policy inventory, and release workflows. Numbered feature documents remain
evidence under the authority map; no current feature contract was located for
the broad convergence question. `backlog.json` was not present in this
checkout; deviation IDs and audit ledgers are the available generated/current
evidence registers.

Commands used included `rg --files`, `rg -n/-l`, `wc -l`, focused Vitest for
`api/src/policy/route-policy-inventory.test.ts`, and source inspection of the
route policy, middleware, migrations, jobs, webhooks, health route, and release
workflows. Counts below are source counts, not runtime adoption claims.

## Measured baseline

| Area | Measured source baseline | Interpretation |
|---|---:|---|
| API route modules | 83 files under `api/src/routes` | Broad route surface; source-file count is not endpoint count. |
| Route modules importing JWT verification | 64 | Authentication code is widespread, but does not prove canonical account scope. |
| Route modules importing account context directly | 16 | Most route modules still rely on legacy/local composition or shared mounted behavior. |
| Route policy inventory | 44 router entries; 36 `protected-account` entries | Policy coverage exists for mounted routers; it is a declaration/check, not runtime proof. |
| Inventory membership sequence | 7 entries | These explicitly use JWT + profile + active account context. |
| Inventory full sequence | 13 entries | These include the stronger account/user projection and membership capability gate. |
| Inventory JWT/profile-only entries | 15 references | Several are recorded with `DEV-SEC-006` known gaps. |
| Inventory known gaps | 13 entries | The policy test passed 3/3, meaning gaps are registered, not resolved. |
| Raw JSON request parsing | 33 API route modules | Boundary-schema adoption remains partial; current API standard requires schemas at boundaries. |
| Route modules using `zValidator`/`safeParse` | 6 | Strong typed validation is concentrated in a minority of route modules. |
| Route modules with raw error-message response patterns | 20 | Requires targeted safe-error migration; this is a static candidate count. |
| `Idempotency-Key`/idempotency references in routes/domains | 14 references | Retry protection is selective, not a platform-wide write contract. |
| Route files mentioning pagination/cursor/limit/offset | 112 references | Presence does not establish bounded or consistent semantics; route-by-route proof remains needed. |
| Web source files | 196 TS/TSX files | Product surface is large and mixed-generation. |
| Web files using `authenticatedApiFetch` | 43 | Shared transport adoption is material but not dominant. |
| Web files using direct `fetch` | 59 | Direct transport remains a substantial migration seam. |
| Web files using `getSession` | 32 | Session/token ownership is still duplicated. |
| Web files using `useQuery` | 12 | Query adoption is narrower than the overall dashboard data surface. |
| Web files using `useMutation` | 1 | Most writes still use manual request/effect handlers. |
| Web files using `useEffect` | 64 | Manual loading/failure/cache state remains widespread. |
| Raw hex colors in web source | 3,832 occurrences | Static duplication signal; not a judgment of visual correctness. |
| Raw color utility occurrences | 317 | Token migration is incomplete. |
| Semantic dashboard-token occurrences | 757 | Shared tokens exist but coexist with raw styling. |
| Ad-hoc overlay/dialog patterns | 39 references | Accessibility and interaction primitives need consolidation. |
| Screenshot/mockup/report path hits | 29 | These are artifacts/evidence paths, not a verified visual baseline. |
| Applied migration files | 79 SQL files | The audit ledger still contains older 77/77 prose; current filesystem count is 79. |
| `CREATE TABLE` statements | 91 | Includes historical/retired structures; does not equal current product tables. |
| RLS enable statements | 87 | Source posture is broad, but policy correctness and applied grants are unverified. |
| `CREATE POLICY` statements | 42 | Static policy count only. |
| Grant/revoke statements | 161 | Direct privilege posture requires clean runtime verification. |
| FK/reference statements | 111 | Composite tenant consistency is not established repository-wide. |
| `NOT VALID`/`VALIDATE CONSTRAINT` statements | 6 | Recent rollout-safe FK work is bounded, not a global constraint proof. |
| Generated API database types | 4,081 lines | Full freshness was not generated from a clean local database here. |
| GitHub workflows | 5 | Release, staging certification, migration, and cleanup controls exist. |

## Domain findings

### Backend authorization and contracts

The accepted tenancy direction is membership-scoped account context, not
mutable profile `school_id`/role. The source has a real middleware seam and
the policy inventory test passes, but the measured route-module baseline shows
legacy composition remains dominant. The inventory itself records JWT/profile-
only known gaps for avatars, dashboard, sub-programmes, enrolments, payments,
storage, notes, feedback, demo analysis, guest transfer, and student mocks.
Those are evidence-linked gaps, not permission to extend the legacy pattern.

The API has 1,048 `c.json` references, but compatible envelope/error adoption
cannot be inferred from that count. Thirty-three route modules parse raw JSON;
only six route modules expose direct schema-validator usage. Twenty route
modules contain static raw-error response candidates. Pagination markers are
common but do not prove bounded, deterministic cursors or a common response
shape. The next contract batch should establish shared schemas, safe error
mapping, request IDs, envelope compatibility, and bounded pagination at one
vertical boundary before a repository-wide ratchet.

### Transactions, idempotency, and durable effects

The source has durable tables and seams: email deliveries with idempotency
keys, payment checkout keys, Telegram delivery records, PlugNmeet webhook inbox
and live-class jobs, mock-import jobs, and job runners/scheduler code. It also
has process-local guarding (`createGuardedJob`) and direct provider calls in
routes. The standard requires durable inbox/outbox/job records, leases,
attempts, replay/dead-letter behavior, and idempotent consumers; the source
inventory does not prove those properties across all effect-bearing paths.

Known evidence gaps include feedback receipt/support delivery coupling,
provider delivery guarantees, invitation partial commits, storage orphan
cleanup, process-local scheduling, Telegram retirement, and webhook/job
reconciliation. These map primarily to `DEV-FDB-*`, `DEV-INT-*`,
`DEV-OPS-009/012`, `DEV-PERF-009`, `DEV-TEST-009/013`, and the Phase 4
deviations in the adoption plan.

### Database and runtime proof

The migration source contains broad RLS/grant/FK/function work, including
recent account-membership and composite-FK changes. However, `supabase` and
`psql` are not installed in this checkout; only Docker is present, and no
runtime was started or queried. Therefore clean rebuild ordering, actual
grants, RLS predicates, function signatures/privileges, generated output,
advisors, lock behavior, and replay/backfill effects remain unknown/unrun.

The current evidence register explicitly retains `DEV-DB-001/002/003`,
`DEV-DB-005/006/007/008/009/014/015/016/017`. The database standard requires
clean rebuild tests for constraints, RLS/grants, functions, tenant crossing,
atomicity, idempotency, locking, replay, and generated drift; source counts
cannot substitute for those checks.

### Release, observability, and recovery

The API deploy workflow verifies/tests/builds API, applies migrations through
Supabase CLI in CI, requires an exact-commit staging journey for `main`,
deploys compiled artifacts, checks a release SHA health response, and performs
a previous-artifact rollback on restart/health failure. Staging certification
checks matching web/API identities and runs real-provider journeys with cleanup
and report validation. These are meaningful controls, but this checkout did not
observe a deployed release, rollback drill, remote migration state, provider
journey, alert, SLO dashboard, restore drill, or host-loss exercise.

The release workflow still performs `git fetch/checkout/pull` and `npm ci` in
the target deployment directory after uploading an artifact; the adoption plan
and deployment standard require immutable release directories/artifacts and no
mutable live-checkout install. Existing `DEV-REL-*`, `DEV-OPS-*`,
`DEV-TEST-007/009/013`, and `DEV-REPO-*` records remain relevant. Health
release identity is implemented in API and web source, but identity response
does not prove readiness, migration compatibility, rollback success, or
post-deploy observation.

## Dependency-safe major sequence

This is a proposed execution map, not approval of a new architecture:

1. **Convergence contract and attribution.** Baseline route/policy inventory,
   generated backlog/deviation ownership, request IDs, safe envelopes, and
   release evidence vocabulary. Exit: deterministic inventory and one owner per
   remaining boundary.
2. **Membership and database authority.** Finish protected-route migration,
   active membership/capability resolution, composite tenant constraints,
   RLS/grants/functions, generated types, and clean rebuild/adversarial proof.
   Depends on 1; exit: clean disposable database and cross-account negatives.
3. **Typed API boundary.** Shared schemas, safe errors, request IDs,
   pagination, response envelopes, and route contract tests. Depends on 2;
   exit: one representative vertical proves HTTP-to-domain-to-UI contract
   drift detection.
4. **Durable effects and provider reconciliation.** Inbox/outbox/jobs,
   leases/attempts/replay, idempotent consumers, storage lifecycle, webhook and
   provider outage tests. Depends on 2–3; exit: kill/retry/replay drills do not
   duplicate grants or lose accepted work.
5. **Frontend data convergence.** Shared authenticated transport, account-keyed
   query options, mutation ownership, typed API consumption, and truthful
   loading/refresh/error/session states. Depends on 3; exit: representative
   Admin/Tutor/Learner journeys pass state and account-switch tests.
6. **Kanvise UI system and product language.** Design brief, semantic tokens,
   shared accessible primitives, responsive workspace patterns, terminology
   adapters, and retirement boundaries for legacy Quiz surfaces. Depends on 5
   and the product owner’s named decisions where scope changes; exit: visual,
   keyboard, responsive and screenshot comparisons on representative routes.
7. **Release, observability, and recovery proof.** Immutable promotion,
   configuration/secret inventory, SLO/alert dashboards, restore/rollback and
   provider drills, exact-SHA staging journeys. Depends on 2–6; exit: measured
   release, rollback, restore and post-deploy smoke evidence with an owner.

## Explicit unknowns

No remote database or deployment was queried. No Docker/Supabase runtime was
started. No browser was downloaded or run. No full build, provider delivery
test, RLS/grant execution test, generated-type regeneration, SLO dashboard,
restore drill, rollback drill, or production readiness decision was performed.
No architecture approval is implied by this inventory.

