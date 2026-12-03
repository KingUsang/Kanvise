# Independent review — Slice 34 Wave 2

## Verdict

**PASS WITH RESIDUE** for exact cumulative candidate
`d575b0985d3a5ed7b012221f2690171e3411e0e6`, building on accepted Wave 1
`6e7c82b4c0421e5f988c2da92e5332b4e2c66fce`.

The nine-file Wave 2 scope is exact. Avatars, storage, and Notes now resolve
fresh selected-account context before route handling, preserve own-person
avatar ownership, bind storage intents to the selected account and named
Class/Subject/assignment/Question Bank relationships, and enforce Admin/Tutor/
Learner Notes access relationships. Database/provider failures are mapped to
safe stable responses where this wave owns them. No remote database, provider,
deployment, or product decision was changed.

## Exact scope and source checks

From `/home/kingusang/Kanvise`:

- `git show --no-ext-diff --check <SHA>` passed.
- The candidate changes exactly nine files: route policy inventory,
  `avatars.ts` plus its test, `storage.ts`, `notes.ts`, public-storage and
  question-media tests, student-materials tests, and `docs/deviations.md`.
- The inventory moves `/avatars`, `/storage`, and `/notes` to the
  `membershipSequence`; remaining protected-router gaps stay recorded in
  `DEV-SEC-006`.
- Avatars force `user_id` to the verified person and `school_id` to the
  selected account, while masking read/write provider details with stable
  `AVATAR_LOAD_FAILED` and `AVATAR_SAVE_FAILED` responses.
- Storage checks selected-account ownership before private/public upload and
  download intents: Admin/Tutor course or Question Bank relationships,
  Learner assignment/enrolment access, and own-person profile-photo access.
- Notes use named membership gates, then enforce Admin account scope, Tutor
  Subject/Class assignment, or Learner enrolment-derived course access. The
  candidate retains compatibility response shapes and maps route-owned
  failures to stable safe codes.

## Focused verification

From `/home/kingusang/Kanvise/api`:

```text
npm exec vitest run \
  src/routes/avatars.test.ts src/routes/public-storage.test.ts \
  src/routes/question-media-storage.test.ts src/routes/student-materials.test.ts \
  src/policy/route-policy-inventory.test.ts src/routes/dashboard.test.ts \
  src/routes/sub-programmes.test.ts src/routes/enrolments.test.ts \
  src/routes/classes.test.ts src/routes/programmes.test.ts \
  src/routes/assignments.test.ts src/middleware/auth.test.ts \
  src/middleware/auth.account-context.test.ts
```

Result: **13 test files, 73 tests passed**.

Coverage includes missing account context, own-person avatar protection,
selected-account rather than profile-account projection, public media account
binding, Tutor Question Bank relationship checks, Learner denial, Notes
relationship gates, safe avatar provider errors, revoked-membership failure,
account isolation, route inventory, and Wave 1 regression cases.

`npm exec tsc --noEmit` completed with only the five known unrelated dirty
diagnostics in `src/scripts/measure-question-parse.ts`; no Wave 2 file was
reported. No broad lint, full build, runtime database/RLS/grant/advisor,
provider, deployment, or remote replay was run.

## Residue and limits

- Generic storage lifecycle authorization and remaining protected-router
  migration remain tracked separately, including `DEV-SEC-006` and
  `DEV-UPL-019`.
- Existing Notes signing/availability behavior outside this bounded policy
  migration remains tracked by the relevant materials deviations; this review
  does not claim repository-wide materials or provider correctness.
- Runtime database, storage-provider, browser, deployment, and release proof
  remain unknown. Existing dirty worktree changes were preserved.

## Evidence references

- `/home/kingusang/.openrig/workspace/missions/deviation-remediation/slices/34-account-policy-completion/SPEC.md`
- `/home/kingusang/.openrig/workspace/missions/deviation-remediation/slices/34-account-policy-completion/PROOF.md`
- `/home/kingusang/.openrig/workspace/missions/deviation-remediation/slices/34-account-policy-completion/proof/builder-guard-wave2-d575b098.md`
- `docs/engineering/standards/03-auth-authorization-tenancy.md`
- `docs/engineering/decisions/0001-membership-scoped-tenancy.md`
- `api/src/middleware/auth.ts`
- `api/src/policy/route-policy-inventory.ts`

