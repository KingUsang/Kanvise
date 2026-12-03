# Slice 35 authority, deviations, terminology and product-IA audit

**Reviewer:** `dev-review@workshop`  
**Queue row:** `qitem-20261111095429-54b9afe7f8de7a08`  
**Slice:** `OPR.99.0.2.35` / `35-frontend-foundation`  
**Verdict:** PASS WITH RESIDUE — read-only dependency map complete; no product implementation approved.

## Evidence and authority boundary

Read on 2026-11-11 from the active checkout:

- `AGENTS.md`, `docs/engineering/README.md`, `DOCUMENT_AUTHORITY.md`, and
  `ADOPTION_PLAN.md`.
- Current standards `01-product-domain-and-terminology.md`, `06-frontend.md`,
  `07-ui-design-accessibility.md`, and `09-testing-quality-gates.md`.
- `docs/deviations.md`, the generated Slice 1 `BACKLOG.md`/`backlog.json`,
  `AUDIT_COVERAGE.md`, and current Slice 35 `SPEC.md`, `PROGRESS.md`, and
  `PROOF.md`.
- Current implementation under `web/src` and the applied migration inventory
  under `supabase/migrations` (including account-membership/request-context and
  prior account-removal migrations).

The standards and accepted ADRs are authority. `docs/deviations.md`, audit
ledgers, backlog entries, Slice 35 documents, old numbered feature documents,
screenshots, and prior review records are evidence only. The backlog contains
656 generated evidence rows; its proposed waves, prerequisites, ownership, and
approval fields do not authorize behavior.

The current checkout was already dirty before this review. No unrelated files
were changed.

## Dependency-ready map

The order below is the smallest useful dependency graph for Slice 35. IDs are
registered findings, not new findings or permission to expand scope.

### 1. Loading, error, cache, and account-aware data seam

**Authority:** Frontend standard sections “State model”, “API client and
session behavior”, “TanStack Query”, and “Routes, loading, empty, and failure
states”; UI standard “Interaction and feedback”.

**Ready inputs and findings:** `DEV-FE-003`, `DEV-FE-009`, `DEV-FE-016`,
`DEV-FE-020`, `DEV-FE-021`, `DEV-FE-024`, `DEV-FE-031`, `DEV-FE-032`,
`DEV-FE-034`, `DEV-FE-036`–`DEV-FE-046`, `DEV-FE-048`, plus `DEV-UI-008`.
`DEV-CLS-011` remains the Class-workspace cross-reference. `DEV-SET-001` is
the Learner-settings hydration dependency.

**Current source map:**

- `web/src/lib/authenticated-fetch.ts` is the browser transport seam, while
  `web/src/lib/dashboard-session.ts:16-64` still exposes a token-bearing
  `DashboardSession`, calls Auth directly, and uses account-less capability
  keys. This is a seam boundary to reconcile, not a reason to add another
  client.
- `web/src/lib/account-preference.ts`, `people-query-keys.ts:1-10`, and
  `class-query-keys.ts` show the newer account-key pattern. Tutors already use
  account-scoped keys (`tutors-client.tsx:89-120`), but dashboard summary,
  timetable, capability, and several Learner queries remain literal/global
  keys. `authenticatedApiFetch` plus account-key factories must be adopted
  consistently before claiming account-switch isolation.
- `ProgrammesClient` now uses `classQueryKeys.programmes(accountId)` and has
  focused reliability coverage, but the audit must retain explicit initial
  error versus successful-empty semantics. Do not infer closure from the
  component name or from prior Slice 31 evidence.
- `SchoolSetupRouteClient` currently distinguishes `SCHOOL_NOT_CONFIGURED`,
  session expiry, invalid response, and unavailable service
  (`school-setup-route-client.tsx:25-78`). Therefore the old `DEV-FE-016`
  wording is no longer an exact description of this current source; keep it as
  a recheck/closure candidate with focused proof, while retaining the settings
  audience/copy and unscoped `['dashboard-school']` query as open Slice 35
  concerns.
- Independent resources must not be collapsed into a page-level error. The
  remaining `DEV-FE-032`, `DEV-FE-034`, `DEV-FE-039`–`DEV-FE-043`, and
  `DEV-FE-046` rows are the concrete refresh/error inventory to migrate or
  explicitly exclude. Retiring Mock surfaces (`DEV-FE-047`/`DEV-QUIZ-*`) are
  not a Slice 35 modernization target.

**Dependency order:** first settle the active-account/session contract and
query-key invalidation/cancellation rules; then shared async-state primitives;
then migrate Classes/Tutors representative paths; then Settings and one
Learner path. Each migrated path needs initial load, cached refresh failure,
empty, retry, forbidden/session-ended, and mutation recovery tests. Repository-
wide convergence is not implied.

### 2. Tokens, primitives, overlays, and responsive system

**Authority:** UI standard sections “Semantic visual language”, “Shared
primitives and variants”, “Responsive layout and data density”, and
“Accessibility baseline”.

**Ready inputs and findings:** `DEV-UI-001`–`DEV-UI-013`, `DEV-UI-016`,
`DEV-UI-017`–`DEV-UI-020`, with `DEV-DOM-001`, `DEV-DOM-004`, and `DEV-DOM-009`
as copy/domain constraints. `DEV-FE-024`/`025` and `DEV-FE-044`/`045` are
interaction-feedback consumers.

**Current source map:** `DashboardPageHeader` is a reusable hierarchy seam, but
the repository has no governed `components/ui` catalog. `globals.css` and
Tailwind semantic dashboard tokens exist, while feature files still contain raw
colours/shadows and mixed Material Symbols/Lucide usage. Current retained
overlays include Tutor confirmation (`tutors-client.tsx:639-655`), Class
invite/material dialogs, Learner detail sheets, feedback, payout, and other
fixed overlays. Many have `role="dialog"` but there is no source evidence here
of consistent focus entry/trap/restore, Escape, or nested-overlay behavior.

**Dependency order:** inventory existing overlays and installed dependencies
first; explicitly choose/reuse an installed accessible primitive or record a
product/engineering dependency decision before adding a library. Define token
roles and the primitive catalog before page migration. Then prove keyboard,
focus, reduced-motion, contrast, long-content, and mobile sheet behavior on
representative surfaces. Do not copy Class workspace raw colours or its local
component implementation.

### 3. Classes

**Authority:** domain standard Class/Subject/Session terminology and
One-to-one/Group rules; frontend/UI standards for URL state, query ownership,
hierarchy, and responsive data density.

**Ready inputs and findings:** `DEV-DOM-004`, `DEV-DOM-005`, `DEV-DOM-006`,
`DEV-DOM-009`; `DEV-CLS-001`–`DEV-CLS-012`, `DEV-CLS-016`/`017` where the
front-end consumes those contracts; `DEV-FE-017`–`021`, `DEV-FE-024`/`025`,
`DEV-FE-036`–`038`; `DEV-UI-002`, `003`, `009`, and `020`.

**Current source map:** `class-query-keys.ts` and `ClassWorkspaceClient` are
the strongest account-aware structural seams. The workspace still requests
legacy `/mocks`, `/assignments`, and `/notes` contracts and includes legacy
Student wording in invite/form consumers. `product-terminology.ts:3-14` and
`:32-69` adapt wire names at the edge, but do not yet provide count-aware
sentence/plural helpers. The Class loading shell still needs the shell-owned
gutter/semantic skeleton treatment recorded by `DEV-UI-020`.

**Dependency order:** preserve the existing Class workspace information
architecture; settle URL state and query/error contracts; then fix hierarchy,
search/filter/action priority and narrow/tablet density. One-to-one mode and
Learner-limit semantics are product/domain authority, not a visual choice.
Any change to default mode, enrolment-link task wording, or Class lifecycle
needs explicit product-owner confirmation if it changes behavior.

### 4. Tutors

**Authority:** domain capabilities (Admin may teach; Tutor teaches through
assignment), active-account membership, and UI non-disclosure/accessibility
rules.

**Ready inputs and findings:** `DEV-DOM-001`, `DEV-DOM-009`,
`DEV-FE-032`, `DEV-FE-044`, `DEV-FE-045`, `DEV-UI-005`–`DEV-UI-011`, and
the people-management evidence from Slice 32. Do not revive retired Mock or
marketplace capabilities to fill Tutor IA gaps.

**Current source map:** `TutorsClient` has separate account-scoped queries for
Tutors, invitations, people, assignments, and profile. It still falls back to
empty arrays for several independent query results and has bespoke transport
error handling. The revoke/remove confirmation is a fixed custom dialog with
no visible focus-management evidence; clipboard fallback can report success
without confirmed copy (`DEV-FE-045`). Current copy still says “centre”,
“student”, and “school” in related dashboard/setup surfaces.

**Dependency order:** make each panel’s query state explicit, then promote the
shared confirmation/clipboard/feedback primitives. Validate Admin/Tutor
capability and assignment boundaries against active account before changing IA.
Do not infer that a role label alone grants Class/Subject access.

### 5. Settings and audience

**Authority:** current domain/UI standards; accepted account-membership work;
no old settings feature document is authority-listed.

**Ready inputs and findings:** `DEV-FE-016` (recheck as noted above),
`DEV-SET-001` for Learner Settings, `DEV-DOM-001`, `DEV-DOM-009`,
`DEV-DOM-010`, `DEV-UI-001`–`003`, `008`, `010`, `016`, and the current
settings/account evidence in `AUDIT_COVERAGE.md`.

**Current source map:** `/dashboard/settings` is only a wrapper around
`SchoolSetupRouteClient mode="settings"`; its actual audience/tasks are the
Centre-profile form in `school-setup-form.tsx:256-564`. That form still calls
the account a centre, labels the public page for students, uses raw colours and
custom shadows, uses `window.confirm`, and includes public-page branding,
contact, visibility, and media tasks. The separate Learner settings route is a
different surface. Slice 35 must decide/map these audiences and tasks before a
visual restyle; it must not silently turn Settings into a generic profile or
global account page.

**Explicit product decision needed:** product owner must confirm the intended
Admin/agency versus Independent Tutor Settings IA, and whether public account
page/branding/visibility remains in this route. Do not infer this from the
legacy `school` persistence or from old product docs.

### 6. Terminology, copy, and one-to-one pluralization

**Authority:** `01-product-domain-and-terminology.md` and UI copy/localization
rules. Required terms are tutoring account, Independent Tutor, Tutoring Agency,
Admin, Tutor, Learner, Class, Subject, Session, Quiz, Assignment, and
share-link assignment. `Mock`, `school`, `centre`, and `Student` are not new
product language.

**Ready inputs and findings:** `DEV-DOM-001`, `004`, `005`, `006`, `007`,
`008`, `009`; `DEV-DOM-010`; `DEV-UI-002`, `003`, `009`, `010`; and related
`DEV-FE-*` copy rows. `product-terminology.ts` is a compatibility adapter, not
authority for new capability or marketplace behavior.

**Current source map:** the adapter covers fixed labels and legacy
`courses`→`subjects`, `student`→`learner`, and `school`→`tutoringAccount`, but
it has only fixed singular/plural constants. Current source still emits
“centre”, “school”, “student”, “Mock”, and “organisation” in retained UI and
legacy data types. The Classes workspace has a local one-to-one label branch
(`class-workspace-client.tsx`), but no named helper covers count-aware nouns in
all Class, Tutor, Settings, and Learner consumers.

**Explicit product decision needed:** copy may translate an existing task only
after the actual user task is mapped. The owner must approve any changed public
meaning, especially “enrolment” versus “share-link assignment”, settings
audience, and the retirement boundary for Mock/marketplace language.

**Dependency order:** establish domain/copy contract and named count-aware
helpers first; migrate representative surfaces; then ratchet raw terminology
searches. Do not rename persistence/routes or invent plural rules for legacy
public links in this UI slice.

### 7. Mobile layout and rendered proof

**Authority:** UI standard responsive/accessibility sections and testing
standard visual/browser requirements; Slice 35 proof contract requires narrow,
tablet, desktop, and wide evidence.

**Ready inputs and findings:** `DEV-UI-012`, `DEV-UI-016`–`020`,
`DEV-FE-017`/`018`/`019`/`031`, and Class/Tutor/Settings findings above.

**Current evidence:** source inspection shows the dashboard shell/header and
several feature layouts, but this audit did not run a browser, screenshots,
screen reader, or multi-viewport visual comparison. There is no governed
persona baseline. Therefore overflow, sticky collisions, drawer safe areas,
focus restoration, and reflow remain unknown until rendered evidence exists.

**Dependency order:** create planned Admin/Tutor/Learner references and a
design brief before implementation; then capture actual rendered comparisons
for the selected journeys. A source scan or component test cannot close the
visual/accessibility proof contract.

## Decisions and residue

No product or architecture decision is approved by this audit. Product-owner
confirmation is required for Settings audience/tasks, public enrolment/share-link
copy, One-to-one/Group copy where behavior changes, and any overlay dependency
addition. Retiring Mock/guest/marketplace surfaces remain out of scope.

Not run: browser journeys, screenshots, screen-reader/manual keyboard pass,
full lint/typecheck/build, runtime database/provider checks, remote DB/provider
actions, deployment, and any download. These are explicit residue, not passes.

## Reproducibility commands

The review used read-only commands including:

```text
sed -n '1,260p' AGENTS.md
sed -n '1,260p' docs/engineering/README.md
sed -n '1,220p' docs/engineering/DOCUMENT_AUTHORITY.md
sed -n '1,260p' docs/engineering/ADOPTION_PLAN.md
sed -n '1,300p' docs/engineering/standards/01-product-domain-and-terminology.md
sed -n '1,300p' docs/engineering/standards/06-frontend.md
sed -n '1,300p' docs/engineering/standards/07-ui-design-accessibility.md
sed -n '1,280p' docs/engineering/standards/09-testing-quality-gates.md
sed -n '1,300p' docs/deviations.md
find supabase/migrations -type f -print | sort
rg -n '...' web/src docs/engineering docs/deviations.md
```

These commands established the source map; they are not implementation or
runtime acceptance gates.
