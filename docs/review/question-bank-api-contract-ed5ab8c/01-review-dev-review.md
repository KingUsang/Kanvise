# Independent review — Slice 28 Question Bank API contract

- Candidate: `ed5ab8c8cd1c4c27eb8af47bb1ee3e2223ae0e5f`
- Queue: `qitem-20261105150859-005b9ca3`
- Reviewer: `dev-review@workshop`
- Verdict: **BLOCKING / CHANGES REQUIRED**

## Evidence checked

- Read the exact candidate diff and confirmed the implementation scope is exactly five files:
  `api/src/routes/question-banks.test.ts`, `api/src/routes/question-banks.ts`,
  `docs/deviations.md`, `docs/engineering/AUDIT_COVERAGE.md`, and
  `docs/engineering/CODE_AUDIT_LEDGER.md`.
- `git show --check ed5ab8c8cd1c4c27eb8af47bb1ee3e2223ae0e5f` exited 0.
- From `/home/kingusang/Kanvise/api`, the focused independent command
  `npm exec -- vitest run src/lib/api-contract.test.ts src/routes/assignment-ledger.test.ts src/routes/question-banks.test.ts src/routes/programmes.test.ts src/routes/courses.test.ts src/routes/student-settings.test.ts src/domain/question-bank.test.ts`
  passed: 7 files, 56 tests.
- The route validates bank, question, media, and media `bank_id` UUIDs before the
  relevant database/storage calls. The explicit bank/question/version DTO mappers
  omit the claimed tenant/ownership/creator fields while retaining the fields read
  by `web/src/components/dashboard/question-banks/question-banks-client.tsx`.
- The builder proof was read at
  `/home/kingusang/.openrig/workspace/missions/deviation-remediation/slices/28-question-bank-api-contract/proof/builder-ed5ab8c-slice28.md`.

## Blocking finding

The candidate’s documentation evidence is not aligned to the candidate SHA. In
`docs/deviations.md`:

- `DEV-QBK-006` says its resolution is in `9bea42e3d00a69f89e747b697184a7153de07257`
  (Slice 27), even though the DTO implementation and tests being described are in
  `ed5ab8c8cd1c4c27eb8af47bb1ee3e2223ae0e5f` (Slice 28).
- The related `DEV-API-019` and `DEV-TEST-023` partial-implementation references
  also cite `9bea42e` for this Question Bank work.
- `docs/engineering/AUDIT_COVERAGE.md` likewise attributes the bounded Question
  Bank projection/UUID evidence to `9bea42e`.

This is a durable evidence/provenance error, not merely wording: a future reviewer
following the cited SHA would not find the Question Bank DTO and route-boundary
changes claimed by these rows. Correct the references to the exact final candidate
SHA (or explain and document an intentional split attribution), then provide the
successor exact SHA for re-review. Preserve the explicit residual claims for
authorization, provider/database failures, signed-media/cross-bank behavior,
history, and broader runtime gates.

## Residue noted (not the blocker)

Builder-reported ESLint, full API typecheck/build, Docker/Supabase runtime, browser,
and broad route checks remain unavailable or outside this bounded slice. The focused
tests do not establish complete authorization, failure, history, or cross-bank
media coverage; the docs should continue to say so.
