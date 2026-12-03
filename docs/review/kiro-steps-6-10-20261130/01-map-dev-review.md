# Kiro Steps 6–10 authority and capability audit

Date: 2026-11-30
Reviewer: `dev-review@workshop`
Exact tree: `87612f533e91ba4e09cb2d012d60487612515f28`
Scope: read-only reconciliation of redesign Steps 6–10 against current
standards, accepted ADRs, source and applied migrations.

No checkout, code, migration, remote database, deployment, installation,
commit, or push was performed. `git show --check 87612f53` passed.

## Authority boundary

Current engineering standards, accepted ADRs, the decision ledger and
`DOCUMENT_AUTHORITY.md` outrank the redesign documents. Specs 08–12, 18 and 20
are explicitly draft-for-owner-review evidence. Current source and migrations
show what exists; they do not approve behavior that conflicts with the current
authorization, safe-error, database, notification, or testing standards.

The settled owner corrections remain in force: product wording is **Student**;
standard 01 `Learner` is adoption debt; current CR-09 keeps Watch hidden; and
archive-only LiveKit/Scaleway/PM2/JWT/Mock/guest/paid-Quiz material is not
current authority.

## Capability matrix

| Step | Intended capability | Exact-tree evidence | Assessment | Authority/security boundary |
|---|---|---|---|---|
| 6 · Lesson summary | Tutor writes/completes or closes a summary; Student reads only completed summaries; topic proposals and undo/reopen behavior | `api/src/lib/lesson-summary.ts`, `api/src/lib/dashboard-lessons.ts`, `api/src/routes/lesson-summary.test.ts`, `web/src/components/dashboard/lessons/summary/*`, `web/src/app/dashboard/lessons/[id]/summary/page.tsx`, `20261216090000_lesson_summaries.sql` | **Implemented/partial**. The `live_class_recaps`/summary boundary, completion states, student projection, topic proposals and UI are present. No Kavi service is present, and the current review evidence identifies active-membership gaps in summary audiences/read paths. | Must use canonical active membership/enrolment resolution on every read/write. Draft spec 08 cannot authorize a second summary model or email behavior. ADR 0003 safe envelopes and ADR 0007 layered proof remain required. |
| 7 · Homework/quizzes | Account/course-scoped Homework and objective MCQ Quiz creation, sending, hand-in, marking and results; retired public/guest/paid flows stay retired | `api/src/routes/homework.ts`, `api/src/routes/quizzes.ts`, related web pages/components, `20261217090000_homework_quizzes.sql` | **Present but CHANGES REQUIRED**. The exact candidate exposes the new routers and schema, but prior review found public `error.message` leakage, unrelationship-authorized reminder targets, inactive-membership recipients, and missing composite tenant constraints. No route/SQL proof closes those findings. | Current standard requires safe stable error mapping, active membership at request time, resource relationship checks, and database-enforced same-account relationships. The draft specs are not approval. |
| 8 · Starting check | Separate diagnostic flow: tutor sends/edits, Student takes via scoped link, tutor reviews and accepts topic proposals | No starting-check route, page, dedicated table, or migration was found. The tree contains only supporting `starting_check` status/source labels in topic-status code/tests and references in course-plan logic; question-bank/mock code is not the approved diagnostic flow. | **Missing**. Supporting status vocabulary is not an implementation of DIAG-D/P/S/R, its link/expiry rules, or its result acceptance path. | Do not infer a starting check from Quiz or legacy Mock/question-bank routes. It needs its own bounded vertical, active Student/account scoping, opaque link rules, safe errors and layered proof. |
| 9 · Notification preferences/push | Per-person notification switches, in-app Student bell, push subscriptions/delivery, channel preferences, idempotent delivery and event-specific recipients | `api/src/notifications/*`, `api/src/push/*`, `api/src/routes/push.ts`, `api/src/routes/student-settings.ts`, `web/src/app/dashboard/student/notifications/page.tsx`, `web/src/components/pwa/*`, notification/push migrations, jobs and triggers | **Infrastructure implemented; product surface/event coverage partial**. Protected push subscription CRUD, Student notification reads/settings, preference rows, delivery claims and channel orchestration exist. Several row types are marked CFG-N/SA-10 “not built yet”; event rows include future Starting-check/Kavi/daily-summary capabilities, while current triggers/jobs cover only a subset. | Do not claim the full draft 18 matrix is shipped. Verify active-account recipient isolation, preference defaults, provider failure/sent-state semantics, scheduler wiring and actual delivery telemetry. ADR 0006/0008 and safe-error rules apply. |
| 10 · Kavi | Tutor-only drafts/suggestions for summaries, plans, homework feedback and quiz/check questions; explicit settings, consent/data boundary and failure behavior | **Current target continuity:** `dff8fbe6`/`origin/staging` contain `api/src/kavi/*`, `api/src/routes/kavi.ts`, its tests, provider/config/privacy/store/jobs modules, and `/kavi` API mounting. The Kiro-final `87612f53` snapshot predates this foundation and therefore cannot establish its absence. The current target has no dedicated frontend Kavi route/screens; only `web/src/components/onboarding/kavi-line.tsx` is present. | **Backend foundation implemented; product surface partial.** The current target has real contracts, providers, privacy guards, feature services and route wiring, but frontend integration and end-to-end product proof remain absent. | Treat current-target Kavi as a separate already-current foundation, not as FEAT-003/Step-7 acceptance. Verify account/capability/resource scope, safe errors, provider mode/configuration, privacy/data boundaries, durable jobs, frontend states and actual feature wiring before claiming a shipped Step-10 product. |

## Cross-step coupling and risks

1. **Step 6 → Step 7:** summary UI and lesson tools contain homework entry
   points, while the handoff rule requires Homework links hidden before Step 7.
   Keep summary completion and topic proposals independent from the unaccepted
   Homework/Quiz schema until Step 7 is corrected and accepted.
2. **Step 7 → Step 8:** the Homework/Quiz migration comments and fields mention
   Kavi and starting-check reuse, but no diagnostic implementation exists. Do
   not turn those columns or comments into authorization for Step 8.
3. **Step 8 → Step 9:** notification rows already enumerate “Starting check
   finished” and the source enum already accepts `starting_check`; this is
   registry/supporting vocabulary only, not proof that a sender or recipient
   flow exists.
4. **Step 9 → Step 10:** notification rows and settings include `kavi_draft_ready`
   and Kavi copy, but there is no Kavi producer. Keep those rows dormant and do
   not report delivery capability for an unimplemented producer.
5. **Legacy residue:** current Mock/question-bank/guest/direct-assignment routes
   and migrations remain in the exact tree. They are implementation residue and
   compatibility evidence, not permission to revive retired product flows or
   evidence that the new Quiz/Starting-check contracts are implemented.

6. **Kiro/current-target continuity:** the Kiro final tree is a historical
   snapshot for this audit. Current `dff8fbe6`/`origin/staging` already include
   a substantial API-side Kavi foundation and the existing notification/push
   foundation. These must be audited as current implementation surfaces, while
   the Kiro Checkpoint A/B work remains progress testimony and does not absorb
   or redefine those current foundations.

## Owner-provided Kiro transcript evidence

Lead supplied additional transcript history after the source audit:

- Kiro treated Checkpoint A at `b0369d4` as completed, but it never received a
  standard-based independent review. This is progress testimony, not acceptance
  evidence.
- FEAT-003 Step-7 Checkpoint B began from that unreviewed state. The transcript
  ends during web work adding `beforeHomework`, after reporting an API build and
  full API tests as passing. Those reported results are not independently
  reproducible evidence for the exact final tree and do not override the
  previously recorded Step-7 blockers.
- Sandbox artifacts referenced by the transcript are missing locally. Their
  absence is an evidence gap, not proof that the reported work or visual states
  were absent.

The required Step-7 acceptance scope is therefore explicitly broader than the
API/migration slice visible in the current tree. A successor must cover, with
exact-source and layered proof:

- homework set, Student hand-in, and tutor/admin marking;
- one-attempt objective MCQ Quiz behavior;
- Student pages and course Homework/Quiz tabs;
- lesson, classroom, lesson-summary, and dashboard seams;
- legacy redirects/retirement behavior;
- additive migration safety and generated-type/database proof; and
- focused API, web, browser/accessibility, and negative authorization tests.

Until that scope is reviewed against an exact successor with recoverable
artifacts, Checkpoint A/B remain historical progress claims and Step 7 remains
unaccepted.

The current-target Kavi foundation is not retroactively attributed to Kiro's
Step-7 transcript. It is a separate continuity input: backend code exists on
the current target, while dedicated frontend Kavi screens were not found.

## Current conclusions for Lead

- Step 6 is a real but incomplete vertical: preserve the existing summary
  boundary and close active-membership/relationship proof before acceptance.
- Step 7 is not acceptable from `87612f53`; the four previously recorded
  blockers remain material and should be carried into its successor gate.
- Step 8 is not implemented; supporting labels and shared question-card code do
  not constitute the diagnostic flow.
- Step 9 has reusable notification/push infrastructure, but the settings UI,
  event matrix and runtime delivery coverage are not complete enough to claim
  the full draft capability.
- Step 10 has a substantial current-target API foundation but no dedicated
  frontend route/screens in the reviewed target; it remains incomplete as a
  product surface and must not be conflated with the older Kiro snapshot.
- No Step 6–10 conclusion changes the blocked Candidate A visual gate. This
  audit is separate and does not authorize merge, push, deployment, or remote
  database changes.
