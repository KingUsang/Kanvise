# Step 9 NTF-103/106/108/109 membership recheck builder proof

Date: 2026-12-03
Builder: dev-build@workshop
Implementation parent: 4696082e
Final candidate: the commit containing this proof (reported in the handoff)

## Boundary

This narrow successor keeps the accepted NTF-102 reminder, NTF-104/105/107
invitation sends, database outbox triggers, and delivery-ledger idempotency
unchanged. It hardens only the worker's last-mile state checks for:

- NTF-103: an accepted Student must still hold an active Learner
  `account_memberships` row in the invitation's account before current
  enrolments and course Tutors are resolved.
- NTF-106: an accepted Tutor/Admin must resolve to a profile with an accepted
  staff invitation and an active staff membership in the same account before
  the inviter receives the Page event.
- NTF-108/109: an access-removal email is sent only when the removed profile has
  an accepted staff invitation in that account; pending/invited-only staff are
  suppressed.

All recipient queries remain account-scoped. The existing trigger keys and
`deliverNotification` ledger continue to own durable idempotency and retry
behavior. NTF-115 background export email and NTF-501 daily Admin summaries
remain explicitly deferred.

## Changed files

- `api/src/notifications/account-lifecycle.ts`
- `api/src/notifications/account-lifecycle.test.ts`
- this proof

## Evidence

- `git diff --check HEAD^ HEAD` — PASS.
- Source review — PASS: accepted Student delivery checks active Learner
  membership; staff acceptance checks accepted invitation plus active staff
  membership; removal checks accepted staff invitation before email delivery.
- Focused command:
  `npm --prefix api test -- --run src/notifications/account-lifecycle.test.ts`
  — BLOCKED before collection, exit 127: `sh: 1: vitest: not found`.
- API typecheck command:
  `npm --prefix api run build`
  — BLOCKED before TypeScript compilation, exit 127: `sh: 1: tsc: not found`.

## Unproven residue

Migration replay/pgTAP/generated-schema comparison, API lint, provider/runtime
delivery, browser/accessibility, deployment, and real-email gates were not run.
No remote database/provider mutation or email send was performed.
