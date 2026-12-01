# NTF-05 email-present Copy regression — correction proof

## Candidate

The exact successor SHA is recorded in the durable queue handoff so this proof
does not self-reference its later proof commit. It is the narrow correction on
top of `bff0b04ed86c3acf0e2ce13953bbad3c3a461b01`.

## Correction

- `student-links.tsx` now copies the existing `link.url` for email-present
  Students, while no-email Students copy the prepared `link.message` (with the
  URL as a safe fallback).
- The existing button labels remain truthful: email-present is `Copy`; no-email
  is `Copy message`.
- The lesson-page regression asserts the email-present clipboard value is the
  join URL, and the existing no-email regression asserts the prepared message
  is copied.
- API authorization, active-membership filtering, idempotent issuance,
  WhatsApp behavior, immediate JSON export, and the deferred NTF-115 export
  email work are unchanged.

## Scope and checks

- Exact correction scope: two files:
  `web/src/components/dashboard/lessons/student-links.tsx` and
  `web/src/components/dashboard/lessons/lesson-page-view.test.tsx`.
- `git diff --check` passed.
- `git show --check --oneline HEAD` passed for the code successor.
- Static source assertions passed for the email-present URL branch and both
  clipboard regression branches.
- Focused web command attempted:
  `npm --prefix web test -- --run src/components/dashboard/lessons/lesson-page-view.test.tsx`
  could not start because `sh: 1: vitest: not found` (exit 127).

## Residue

No executable test, typecheck, lint, browser, runtime, database, provider,
build, deployment, or publication gate is claimed as passing from this
correction. No remote state or real email was touched.
