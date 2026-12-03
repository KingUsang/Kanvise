# Independent critical review — Slice 34 Wave 4 payments

## Verdict

**PASS WITH RESIDUE** for exact candidate
`965f1b09093b01540ca33465c4389a5c4fb6d164`, cumulative on accepted Wave 3
`b32d633f36e4bfa258baa6f09b8ccd63bf6a0791`.

The five-file scope is exact. The candidate adds fresh selected-account
context and Admin/Learner membership gates to `payments.ts`, scopes payment
target, enrolment, idempotency, status, and confirmation reads to the active
account, preserves the amount/fee/Paystack/reference/confirmation paths, and
does not touch `internal-payments.ts`, schemas/RPCs, provider configuration,
frontend, or deployment.

## Exact-scope and policy checks

From `/home/kingusang/Kanvise`:

- `git show --no-ext-diff --check <SHA>` passed.
- The commit changes exactly five files: `api/src/routes/payments.ts`,
  `api/src/routes/payments.test.ts`,
  `api/src/policy/route-policy-inventory.ts`, `docs/deviations.md`, and
  `docs/engineering/CODE_AUDIT_LEDGER.md`.
- The policy inventory changes `/payments` to the canonical
  `membershipSequence`; internal payment handling is untouched.
- Admin summary/history/bank/subaccount operations use the selected account's
  Admin membership and projected account ID.
- Learner checkout/status/confirmation use the selected account's Learner
  membership and person identity. Target, enrolment, payment, status,
  Telegram-paid-access, and idempotency queries include the selected account.
- A reused idempotency key for another target returns the same conflict class;
  a foreign target returns the non-disclosing `TARGET_NOT_FOUND` response.
- Existing free/paid amount and fee calculation, Paystack initialization and
  verification, callback URL, references, confirmation RPC, and response
  semantics remain intact apart from the required policy/error-boundary gates.

## Focused verification

From `/home/kingusang/Kanvise/api`:

```text
npm exec vitest run src/routes/payments.test.ts src/policy/route-policy-inventory.test.ts
```

Result: **2 test files, 10 tests passed**.

The cumulative Wave 1–4 command named in the builder evidence also passed:
**16 test files, 90 tests**. Coverage includes selected-account projection,
Admin/Learner gates, foreign-target non-disclosure, idempotency target
separation, payment lookup failures, and the prior route-policy/auth waves.

## Error-contract residue

The account-policy paths newly changed in this candidate map checkout/status
and confirmation failures to stable safe codes, and the summary path maps its
database failure. However, unchanged Admin/provider handlers in the same
router still return raw `error.message` or provider `data.message` in several
branches (`GET /payments`, `/payments/banks`, `/payments/subaccount/resolve`,
and `/payments/subaccount`). The current backend standard prohibits those
responses, and `DEV-API-003` remains explicitly **Not started**. Therefore this
review does not claim repository- or router-wide payment error conformance;
the owner-deferred error-contract gap remains residue rather than being
silently marked resolved.

This does not block the bounded account-policy candidate because those handlers
were not altered and the commit's deviations still retain the broader route
and provider gaps. The builder capability matrix's generic safe-error wording
must be read only for the bounded paths verified above, not as closure of
`DEV-API-003`.

## Other residue

No clean database/RLS/grant/advisor replay, real Paystack/provider call,
deployment, full build, or broad lint was run. Existing payment state-machine,
reconciliation, currency, Telegram, and runtime database findings remain
open. API typecheck remains baseline-red only on the unrelated dirty
`src/scripts/measure-question-parse.ts` diagnostics; no Wave 4 file was
reported. Existing dirty worktree changes were preserved.

## Evidence references

- `/home/kingusang/.openrig/workspace/missions/deviation-remediation/slices/34-account-policy-completion/PROOF.md`
- `/home/kingusang/.openrig/workspace/missions/deviation-remediation/slices/34-account-policy-completion/proof/builder-guard-wave4-965f1b0.md`
- `docs/engineering/standards/03-auth-authorization-tenancy.md`
- `docs/engineering/standards/05-backend-api.md`
- `docs/engineering/decisions/0001-membership-scoped-tenancy.md`
- `api/src/routes/payments.ts`
- `api/src/policy/route-policy-inventory.ts`

