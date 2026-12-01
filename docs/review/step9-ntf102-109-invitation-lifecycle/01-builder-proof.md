# Step 9 NTF-102–109 invitation lifecycle builder proof

Date: 2026-12-02
Builder: dev-build@workshop

## Candidate

This bounded candidate completes the missing safe NTF-102 Student invitation
reminder path while preserving the existing NTF-104/105 invitation sends,
NTF-107 resend behavior, and the already durable NTF-103/106/108/109 paths.

The reminder trigger schedules only pending, emailed, non-held Student
invitations for `created_at + 72 hours`. The worker rechecks the invitation,
uses a service-role RPC to rotate only the stored token hash, and constructs the
raw one-time token only in process for the email. The raw token is not stored in
`account_invitations`, `durable_jobs`, or notification payloads. A provider-
accepted reminder is recognized through the stable email-delivery idempotency
key so a retry does not invalidate an already-sent link.

## Scope

Changed source files:

- `api/src/notifications/account-lifecycle.ts`
- `api/src/notifications/account-lifecycle.test.ts`
- `api/src/lib/database.types.ts`
- `supabase/migrations/20261228090000_step9_invitation_lifecycle_completion.sql`

No export code, NTF-04/05 code, remote database/provider, deployment, or
unrelated worktree was changed.

## Checks

- `git diff --check` — PASS.
- Static migration/source scan for the reminder RPC, 72-hour enqueue, token
  hash input, delivery-ledger idempotency, and absence of `reminder_url` or
  `durable_jobs.payload` raw-token storage — PASS.
- `npm --prefix api test -- --run src/notifications/account-lifecycle.test.ts`
  — BLOCKED before collection: `sh: 1: vitest: not found` (exit 127).
- `npm --prefix api run build` — BLOCKED before TypeScript compilation:
  `sh: 1: tsc: not found` (exit 127).

Unproven residue: executable Vitest/typecheck, migration replay/pgTAP,
generated-schema comparison, provider registration/events, browser, runtime,
deployment, and real-email gates. No acceptance claim is made for those gates.
