# Kanvise authority, operations, deviations and archive map

**Reviewer:** `dev-review@workshop`  
**Survey refs:** `origin/staging` (`90ee445cff985fdf1e49d505fe6bb39dfe4c6494`),
`origin/final/b-homework-quizzes-check`
(`87612f533e91ba4e09cb2d012d60487612515f28`), and the current Candidate A
follow-up ref (`53342b51e6b2d0bfeab9598c99911a1fa50ec8a5`).  
**Verdict:** map/evidence handoff; no product or architecture approval inferred.

The repository worktree was already dirty and on an unrelated research branch.
This survey used Git objects and source reads without checkout, code changes,
remote queries, deployment, installation, commit, or push.

## Authority order

1. Current `docs/engineering/standards/*`.
2. ADRs in `docs/engineering/decisions/*` only where `Status: Accepted`, plus
   `DECISION_LEDGER.md` for approval state.
3. Current code and applied append-only migrations as implementation evidence;
   they do not authorize behavior that conflicts with 1–2.
4. `docs/deviations.md`, audit ledgers, execution slices, redesign specs,
   operations notes, and archives are evidence/planning unless individually
   marked current and verified. A deviation is not permission to enlarge it.

## Per-file map: engineering

| File | Classification | What it is useful for |
|---|---|---|
| `README.md` | Current | Canonical index and status vocabulary. |
| `DOCUMENT_AUTHORITY.md` | Current authority | Family-level classification; supersedes filename/old “Approved” labels. |
| `DECISION_LEDGER.md` | Current authority | Decision index and approval state. |
| `ADOPTION_PLAN.md` | Current execution order | Sequence: safety → tenancy/data → API → UI/domain → durable effects → launch proof. |
| `AUDIT_COVERAGE.md` | Current audit evidence | Coverage and explicit residue; not behavior authority. |
| `CODE_AUDIT_LEDGER.md` | Current audit evidence | Detailed findings/deviation trace; not approval. |
| `EXECUTION_SLICES.md` | Proposed planning evidence | Scope/exit suggestions; explicitly does not approve architecture/product. |
| `standards/README.md` | Current | Standards index. |
| `standards/01-product-domain-and-terminology.md` | Current authority | Tutoring account, Admin/Tutor/Learner, Class/Subject/Session, workspace objective Quiz and Assignment boundaries. |
| `standards/02-system-architecture.md` | Current authority | Web/API/data/provider ownership boundaries. |
| `standards/03-auth-authorization-tenancy.md` | Current authority | Active membership, selected account, capability and resource relationship sequence. |
| `standards/04-database-and-migrations.md` | Current authority | Append-only migrations, composite tenant integrity, RLS/grants, clean rebuild/type/advisor gates. |
| `standards/05-backend-api.md` | Current authority | Safe envelopes, stable codes, request IDs, schema validation, no raw DB/provider errors. |
| `standards/06-frontend.md` | Current authority | Shared authenticated client/query/state and recoverable route states. |
| `standards/07-ui-design-accessibility.md` | Current authority | Semantic tokens, responsive/accessibility and interaction verification. |
| `standards/08-integrations-storage-async.md` | Current authority | Typed provider boundaries, durable jobs/outbox, notification/storage/payment effects. |
| `standards/09-testing-quality-gates.md` | Current authority | Layered unit/API/database/browser/provider evidence; security negatives regardless of coverage. |
| `standards/10-reliability-observability-performance.md` | Current authority | Correlated telemetry, readiness, SLO and bounded work. |
| `standards/11-git-repository-dependencies.md` | Current authority | Exact-SHA promotion, worktree preservation, one lockfile and artifact hygiene. |
| `standards/12-deployment-operations.md` | Current authority | Environment/release/migration/recovery and least-privilege operations. |
| `standards/13-enforcement-and-adoption.md` | Current authority | Authority order, deviation/waiver lifecycle and required gates. |
| `decisions/README.md` | Current authority | ADR status rules; Proposed/Rejected ADRs are non-authoritative. |
| `decisions/0001-membership-scoped-tenancy.md` | Accepted ADR | Active account membership is authorization; JWT/profile metadata is not current authority. |
| `decisions/0002-imperative-migrations.md` | Accepted ADR | Ordered hand-written migrations remain canonical; corrections are forward-only. |
| `decisions/0003-compatible-api-envelope-and-schema-validation.md` | Accepted ADR | Compatible `{data}`/safe `{error,code,request_id}` contract and typed boundary validation. |
| `decisions/0004-dashboard-server-state.md` | Accepted ADR | Client feature queries own authenticated dashboard data and account-scoped cache keys. |
| `decisions/0005-semantic-dashboard-design-system.md` | Accepted ADR | Shared semantic primitives; Class workspace is structure reference, not raw style authority. |
| `decisions/0006-postgres-durable-jobs.md` | Accepted ADR | PostgreSQL jobs/inbox/outbox default; leases, retries and idempotency remain proof obligations. |
| `decisions/0007-risk-based-test-gates.md` | Accepted ADR | Mocked API tests do not prove DB/RLS/concurrency; use layered gates. |
| `decisions/0008-slo-led-observability.md` | Accepted ADR | SLO-led correlated logs/metrics/traces and meaningful readiness. |
| `decisions/0009-staging-sha-promotion-and-single-lockfile.md` | Accepted ADR | Promote the exact certified staging SHA; root lockfile is canonical. |
| `decisions/0010-immutable-release-and-recovery.md` | Accepted ADR | Immutable release artifacts, atomic API pointer, compatible migration rollback/recovery. |
| `deviations.md` | Current evidence register | 700-line debt/conflict register; it authorizes no new behavior. |

All ten ADRs are marked Accepted in the surveyed refs. The authority map
requires named owner evidence for major decisions; the deviation register
records that explicit approval evidence is complete for ADR 0001 and ADR 0006,
but not equivalently traceable for every other major ADR. Do not infer owner
approval from “Accepted” alone where the project rule requires named evidence.

## Per-file map: operations and runbooks

| File | Classification | Use/limit |
|---|---|---|
| `docs/runbooks/README.md` | Current policy | Only individually marked Current and verified procedures are executable; operations files are not current automatically. |
| `docs/operations/cloudflare-r2-public-setup.md` | Current setup guide, not live proof | Private/public bucket split, presign/confirm lifecycle and CORS checklist; hosted bucket/domain state remains unverified. |
| `docs/operations/email-notification-deployment-checklist.md` | Current checklist, hosted items unverified | Environment-specific Auth URLs, RLS/advisor/email-provider checks and staging delivery steps. |
| `docs/operations/email-setup.md` | Current setup guide, hosted items unverified | Resend/Brevo/Mailjet variables, Supabase email hook, unsubscribe and scheduler configuration; provider keys/topology remain unverified. |
| `docs/operations/oracle-api-deployment.md` | Operational evidence/guide | Oracle staging/production systemd/artifact flow; verify actual host, runner and release identity before execution. |
| `docs/operations/plugnmeet-integration-reference.md` | Reference/audit evidence | Code-verified client facts plus upstream contract; deployed PlugNmeet version and upstream claims remain unverified. |
| `docs/operations/pwa-and-web-push-deployment.md` | Current deployment guide, environment state unverified | Push migration/flag/release order and device verification; no repository proof of real-device run. |
| `docs/operations/plugnmeet-enrolled-pilot.md` | Reference/audit evidence | Useful provider flags, room profile, recorder/R2 flow and smoke/rollback checklist; verify deployment/configuration before execution. |
| `docs/operations/livekit-on-demand-worker.md` | Historical | Retired LiveKit/Azure worker behavior; conflicts with current PlugNmeet direction. |
| `docs/operations/scaleway-exit-plan.md` | Historical/stale plan | Scaleway/PM2/LiveKit migration options and secret-bearing recovery-copy warnings; not current topology authority. |

## Per-file map: archive

Every file below is historical/superseded evidence under
`DOCUMENT_AUTHORITY.md`, regardless of old internal “Approved” wording.

| Files | Conflict or useful evidence |
|---|---|
| `01_ACADA_Technical_Stack_Decision.md`, `01_KANVISE_Technical_Stack_Decision.md`, `01_technical_stack_decision.md` | Old stack decisions: Scaleway/LiveKit, old Acada naming, one-school assumptions. |
| `02_KANVISE_System_Architecture_Overview.md`, `02_system_architecture_overview.md` | Old architecture/runtime flows; not current provider or tenancy authority. |
| `03_KANVISE_Multi_Tenancy_Architecture.md`, `03_multi_tenancy_architecture.md`, `Multi Tenanacy Arvhitecture.md` | `school_id`/`centre_id` and JWT/profile tenancy models superseded by ADR 0001. |
| `04_KANVISE_ERD_Database_Schema.md` | Partial old ERD; migrations are the schema source. |
| `05_KANVISE_API_Specification.md`, `Api spec.md` | Exhaustive legacy API/Mock contract; superseded by standards/runtime schemas. |
| `06_KANVISE_Auth_Authorisation_Spec.md`, `Authentication And authorizations.md` | Mixed/old auth claims and route policy; do not use for fresh authorization. |
| `07_KANVISE_LiveKit_Integration_Contract.md` | Retired LiveKit contract; do not extend current PlugNmeet behavior. |
| `08_KANVISE_Feature_Specifications.md` | Old feature/Mock/assignment/payment specification; evidence only. |
| `09_KANVISE_Infrastructure_Deployment_Plan.md`, `Technical Stack Decision.md` | Old Scaleway/PM2 deployment guidance and topology. |
| `10_EMAIL_IMPLEMENTATION_PROGRESS.md` | Progress snapshot; its “complete” claims are not release proof and retain retired Mock/Telegram scope. |
| `12_CLOUDFLARE_R2_AUDIT_CHECKPOINT.md` | Audit checkpoint; useful R2 findings, not current lifecycle authority. |
| `14_DASHBOARD_UX_AND_STITCH_AUDIT.md` | UX audit snapshot; not current route/capability proof. |
| `15_MOCK_ENGINE_AND_QUESTION_BANK_IMPLEMENTATION_PLAN.md`, `18_MOCK_MARKETPLACE_DELIVERY_PLAN.md` | Historical Mock/marketplace plans conflict with workspace-only objective Quiz decisions. |
| `16_AUTH_ONBOARDING_ALIGNMENT_PROGRESS.md`, `17_DASHBOARD_ROLES_AND_PRIVILEGES.md` | Progress/legacy role evidence; verify against current auth standard and middleware. |
| `19_TELEGRAM_MVP_IMPLEMENTATION.md` | Retired Telegram implementation evidence; current notification standard does not make it a required channel. |
| `25_LIVE_CLASS_WORKSPACE_UX_RESEARCH.md` | Research/audit evidence; current provider and authority must come from standards/code. |
| `26_MOBILE_UX_DEFECT_AUDIT.md`, `27_MOCK_IMPORT_RELIABILITY_AND_UX_BACKLOG.md` | Defect/planning evidence; no implementation approval. |
| `28_ASSIGNMENT_SUBMISSION_NOTIFICATIONS.md`, `28_LIVE_CLASS_PRODUCTION_INCIDENTS.md` | Proposal/incident evidence; environment and delivery claims require current proof. |
| `29_LIVE_CLASS_RETURN_PATH_BACKLOG.md`, `30_LIVE_CLASS_LIFECYCLE_REDESIGN.md` | Backlog/design evidence; do not treat proposed lifecycle changes as accepted architecture. |
| `JOINKANVISE.md`, `KANVISE -Product Email Library & Design Specification.md`, `THE KANVISE EXPERIENCE.md` | Brand/product concept evidence; not engineering authority. |
| `System Architecture Overview.md`, `kanvise-live-class-architecture-v3.md` | Legacy/transition architecture; PlugNmeet sections are reference only. |
| `kanvise_class_model_context.md` | Context/product sketch; current terminology and capability rules come from standard 01/ADR 0001. |
| `plugnmeet-phase-0-validation-plan.md` | Validation plan and open evidence, not proof that provider/deployment checks passed. |
| `privacy-policy.md`, `terms-of-service.md` | Legal/product evidence; reconcile served/current policy and retention promises before relying on claims. |

The surveyed Git refs contain 42 archive files. The current dirty checkout did
not materialize `docs/archive/`, so this map deliberately used the archive tree
from the reviewed refs rather than silently treating the worktree omission as a
repository deletion.

## Redesign Steps 5–7 versus current implementation

The redesign set is itself planning/design evidence, not authority; its current
domain and security claims must be reconciled with standards and code.

- **05 Lessons and scheduling:** current code/migrations use legacy
  `live_classes`, `courses`, lesson lifecycle RPCs and account-context routes.
  The intended Class/Subject/Session vocabulary is an adapter boundary, not a
  permission to rename persistence. Open evidence includes lifecycle races,
  provider recovery, schedule replay/idempotency and role/relationship gaps in
  `DEV-LVC-*`, `DEV-CLS-*` and `DEV-ATD-*`.
- **06 Students:** current membership/account work uses `account_memberships`
  with compatibility projections and active-account selection. People and
  roster work has improved active-only/non-enumerating behavior, but legacy
  readers, enrolment/RLS behavior, account linking/removal and clean database
  proof remain open (`DEV-SEC-004/005/006`, `DEV-DB-006/015`, `DEV-USR-*`).
- **07 Classroom:** current code uses PlugNmeet adapters and protected
  classroom routes; historical LiveKit/Scaleway documents must not drive new
  work. The surveyed migration lineage includes PlugNmeet-only classroom and
  live-class lifecycle/share-link/keepalive migrations. Provider asset
  availability, VM/control coordination, remount/re-entry, recording and
  webhook recovery remain evidence gaps (`DEV-PNM-*`, `DEV-LVC-*`,
  `DEV-REC-*`). The Candidate A follow-up added the private test-room surface;
  its owner-only onboarding tick defect is recorded in the separate exact-SHA
  review, not silently waived here. Current owner direction is to follow 07
  CR-09 with **Watch hidden for now**. Older `00-decisions`/`HANDOFF` wording
  that offers Watch is superseded for current implementation; it is historical
  evidence, not a current product conflict or an open owner decision.

Adjacent redesign specs 08 (lesson summaries), 10 (Homework), and 11 (Quizzes)
are also not current authority. Their implementation is constrained by
accepted tenancy/API/database standards. Named owner evidence in
`docs/design/redesign/00-decisions.md` makes **Student** the definitive
product wording; standard 01's `Learner` wording is an adoption/amendment task,
not an unresolved product decision. Current implementation remains subject to
the open deviations, especially active membership, composite tenant integrity,
safe errors, retired public/guest Quiz residue, and clean DB/RLS proof.

## Cross-cutting conflicts and gaps

1. **Topology:** current implementation direction is PlugNmeet, Vercel/Hono,
   Supabase/R2 and systemd/immutable releases. Archive-only LiveKit, Scaleway
   and PM2 material is historical/non-authoritative; verify current runtime
   inventory and do not copy old commands or endpoints.
2. **Tenancy:** old docs use one global `school_id`/JWT claim; ADR 0001 requires
   fresh active membership in the selected account. Compatibility projections
   remain and route/RLS/runtime adoption is partial.
3. **Product:** named owner evidence and the current reconfirmation make
   **Student** the definitive product wording. Standard 01's `Learner` term is
   an adoption/amendment item. Any current Mock/Quiz/guest residue is an
   implementation/deviation question only; archive-only Mock, guest, paid-Quiz
   and theory/adaptive plans are historical/non-authoritative and do not create
   a product conflict or authorize new work.
4. **Database:** migration source is canonical, but clean replay, grants/RLS,
   advisors and generated-type parity are not globally proven. Current code or
   a CI declaration is not runtime proof.
5. **Effects/operations:** ADR 0006 is accepted, but durable job leases,
   independent notification delivery, provider ambiguity, reminder catch-up,
   release identity, backups and restore drills remain incomplete or unverified.
6. **Legal/privacy:** archived policy/terms and current deviations contain
   retention/deletion promises without repository-verifiable lifecycle evidence.
7. **Classroom owner correction:** 07 CR-09 is the current authority for the
   admin classroom choice, with Watch hidden for now. The older
   `00-decisions`/`HANDOFF` offer-Watch wording is superseded and must not be
   used to infer current behavior.

## Genuine unresolved owner decisions

- Record named product-owner evidence for major accepted ADRs lacking it; do not
  infer approval from general continuation messages.
- Amend standard 01 to record the owner-confirmed **Student** wording and
  execute compatibility-safe adoption; the product wording decision itself is
  closed. Any remaining legacy surface cleanup belongs in current deviations
  and implementation work, not in archived plans.
- Define mandatory versus optional notifications, preference/suppression rules,
  inbox/history, Telegram retirement, and durable channel semantics.
- Set and verify current provider/host topology, release identity, backup RPO/RTO,
  restore drills and production certification evidence.
- Decide legal retention/deletion workflows and reconcile served privacy/terms
  against implementable PostgreSQL/Auth/R2 lifecycle controls.

## Evidence boundary

This map is a navigation and conflict record, not a conformance certificate.
For implementation, read the applicable current standard/accepted ADR, inspect
the owning code and applied migration, then attach focused runtime/test evidence
and update the relevant deviation rather than treating this survey as approval.
