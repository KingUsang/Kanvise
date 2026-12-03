---
slice: OPR.99.0.2.36
candidate_sha: 697d9b8a4511bef4870470d8cf3bd22089ef1df1
parent_candidate: 20261112150455-ac3da83e7aaee5a0
artifact_type: rev1-r1
verdict: CHANGES_REQUIRED
reviewer: dev-review@workshop
reviewed: 2026-11-12
---

# Independent review — live-Class reminder catch-up candidate

## Decision

**CHANGES REQUIRED / SPECULATIVE AS A PRODUCT-OWNER REPORT RESOLUTION.**
The exact two-file change plausibly mitigates one source-level scheduling
window miss by changing the lower bound from `now + 10 minutes` to `now`, and
the focused unit suites pass. It cannot be accepted as resolution of the
reported never-sent reminder failure without runtime/deployment evidence or a
stronger durable proof path.

## Evidence gap required by lead

The candidate and builder proof do not establish the complete live path across
the environment where the report occurred:

1. scheduler process startup and five-minute tick execution;
2. deployed due-row selection and the actual `now..now+15m` query result;
3. account-scoped recipient resolution for the selected Class;
4. provider attempt and outcome, including partial channel failure; and
5. truthful durable `notification_sent` state after those outcomes.

The unit tests mock the repository, notifier, and time. They prove the runner
passes the new bounds and marks success only when the notifier returns no
failures, but they do not prove a deployed never-sent reminder reaches the
runner, recipients, or provider. The bounded window also remains a partial
mitigation: a Class already past `now` is not selected, while `DEV-JOB-003`
requires durable due/expiry/lease/catch-up semantics.

## Source review

- Repository selection remains `status = scheduled`, `notification_sent =
  false`, ordered by schedule time, limited to 50, and account-scoped through
  the existing notification recipient path.
- Recipient isolation, per-recipient email idempotency, provider failure
  reporting, and success-only sent marking are existing paths covered by the
  linked notification tests, not newly proven runtime behavior for this SHA.
- The proof correctly records that ADR 0006 conformance, runtime DB/provider,
  deployment, and durable job/outbox proof are not claimed. No false ADR 0006
  conformance claim is accepted.
- The exact diff is limited to `api/src/jobs/runners.ts` and
  `api/src/jobs/runners.test.ts`; unrelated worktree changes were preserved.

## Verification performed

- `npx vitest run src/jobs/runners.test.ts --pool=forks --maxWorkers=1
  --no-file-parallelism` — **1 file, 6 tests passed**.
- Combined runner/notification suite — **4 files, 19 tests passed**.
- Builder `git show --check` passed; no remote database/provider/runtime send
  was performed.

## Required follow-up

Provide authorized runtime/deployment evidence covering scheduler start, due
selection, recipient resolution, provider attempt, and sent-state transitions,
or revise the implementation/proof to establish a durable claimed due/outbox
path that satisfies the approved job contract. Until then this SHA is not a
resolution of the product-owner report.
