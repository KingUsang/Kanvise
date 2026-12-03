# NTF-05 no-email fallback — builder proof

## Candidate

The exact candidate SHA is recorded in the durable queue handoff so this proof
does not self-reference a later proof commit. The candidate is based on the
accepted Step 9 branch at `bc635f433797d1f41cb6993fcca5ce21686bbdd8`.

The deferred NTF-115 export-ready email work is unchanged. No export migration,
provider call, remote database, deployment, or real email action was made.

## Bounded behavior

- Lesson join-link responses now include the already-prepared, account-scoped
  message text. A no-email Student sees `Copy message`; a phone number also
  exposes the existing user-triggered `Send on WhatsApp` link. The API still
  returns no automatic WhatsApp action.
- Starting Check delivery responses now include the personal no-email message
  and a prefilled WhatsApp URL when the Student profile has a usable phone.
  The existing personal link, expiry, active course authorization, and
  idempotent send path are preserved.
- Email-present paths retain their existing Email/deferred notification
  behavior. No Bell, Push, or email behavior was changed.

## Scope and checks

- Exact candidate scope: 11 files; `git diff --check` passed before commit and
  `git show --check --oneline HEAD` passed after commit.
- Static source assertions: 5/5 passed. They checked the shared lesson message,
  account-scoped Starting Check WhatsApp builder, response message fields, and
  both `Copy message` UI surfaces.
- Focused web Vitest command:
  `npm --prefix web test -- --run src/components/dashboard/lessons/lesson-page-view.test.tsx src/components/dashboard/courses/starting-check-tutor.test.tsx`
  could not start: `sh: 1: vitest: not found`.
- Focused API Vitest command:
  `npm --prefix api test -- --run src/routes/lesson-classroom.test.ts src/routes/starting-checks.test.ts`
  could not start: `sh: 1: vitest: not found`.
- API build/type check command `npm --prefix api run build` could not start its
  compiler: `sh: 1: tsc: not found`.
- Web type check command `npm --prefix web run type-check` could not start its
  compiler: `sh: 1: tsc: not found`.
- Scoped web lint command could not start: `sh: 1: eslint: not found`.

## Residue

No browser, runtime provider, remote database, migration replay, deployment,
full build, or executable Vitest/type/lint gate is claimed as passing. The
broader NTF-05 event surfaces (lesson lifecycle/summary/chip activity beyond
the existing join-link and Starting Check handoffs) remain outside this narrow
candidate and require a separate bounded decision rather than speculative
changes here.
