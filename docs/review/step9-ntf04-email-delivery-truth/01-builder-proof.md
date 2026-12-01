# NTF-04 email delivery truth — builder proof

## Candidate

The source candidate is `adb8cc3c0b8c29c5bf769b181fc3f76fc5e3da90`. The final
proof commit and exact handoff SHA are recorded in the durable queue row so this
artifact does not self-reference a later commit.

## Bounded behavior

- Existing `email_deliveries.status = 'sent'` compatibility remains, but its
  meaning is explicit: the provider accepted the submission.
- New `delivery_state` values distinguish `pending`, `accepted`, `delivered`,
  `bounced`, `suppressed`, and `failed`. Existing rows are backfilled
  conservatively: legacy `sent` becomes `accepted`, never `delivered`.
- Provider-accepted writes in the shared notification, welcome, payment, and
  onboarding paths record `accepted`; pre-acceptance failures record `failed`.
- A normalized provider-event ledger and idempotent `record_email_delivery_event`
  function correlate provider message IDs and update only non-terminal rows.
  Contradictory later events cannot overwrite terminal delivery truth.
- `/webhooks/email-delivery` requires a timestamped HMAC signature, bounded
  body, normalized provider state, provider event ID, and message ID. It stores
  only normalized metadata; it does not infer delivery from a send response.
- Account scoping, unsubscribe generation, idempotency keys, existing sends,
  immediate Student JSON export, and deferred NTF-115 export email are unchanged.

## Scope and checks

- Exact source scope: 14 files, including one append-only migration, the
  normalized webhook boundary/test, existing email ledger writers, generated
  database types, and the current email setup note.
- `git show --check --oneline adb8cc3c0b8c29c5bf769b181fc3f76fc5e3da90`: passed.
- `git diff --check` for the source candidate: passed.
- Static source checks for the migration function, signed webhook route, and
  all four provider-acceptance writers: passed.
- Focused API command:
  `npm --prefix api test -- --run src/routes/email-delivery-webhook.test.ts src/notifications/service.test.ts`
  could not start: `sh: 1: vitest: not found` (exit 127).
- API build command:
  `npm --prefix api run build`
  could not start the compiler: `sh: 1: tsc: not found` (exit 127).

## Explicit residue

The provider-specific Resend/Brevo/Mailjet dashboard webhook registrations and
staging delivery events are environment-dependent and remain unverified. No
delivered, bounced, or suppressed outcome is claimed without a signed provider
event. Runtime database migration/pgTAP, generated-type regeneration, provider,
browser, deployment, and real-email gates remain unrun. No remote database,
provider, deployment, or real-email mutation occurred.
