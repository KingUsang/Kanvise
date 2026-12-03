# Independent review — Batch D membership-tenancy DB isolation

- Slice: OPR.99.0.2.25 / Batch D Wave 1
- Candidate: `44b2dd412dce41be0a9745c01c7b5cf9483acef7`
- Reviewer: `dev-review@workshop`
- Verdict: **CHANGES REQUESTED**

## What passed

The exact candidate is the claimed 15-file scope and its diff is clean. The
focused Hono tests pass **3 files / 21 tests**, covering explicit account
headers, active-membership/account checks, fail-closed behavior, concurrent
request isolation, no-write account selection, and Learner settings role
resolution. The migration source statically contains the intended
`account_memberships` backfill/legacy trigger, service-only grants, hardened
function boundaries, and both composite tenant FKs.

The pgTAP call uses the documented six-argument shape for a no-argument
function: `function_privs_are('public', name, ARRAY[]::text[], role,
ARRAY['EXECUTE'], description)`. The installed extension could not be
executed here because `supabase`, Docker, and `psql` are unavailable.

## Blocking findings

1. **CI does not reject generated-type drift.** The workflow generates types to
   `/tmp/database.types.ts` and only runs `grep -q 'account_memberships:'`.
   It never compares that output with the checked-in
   `api/src/lib/database.types.ts`. The checked-in file has the new table but
   does not contain the new `enrolments_account_membership_fkey` or
   `student_programme_subjects_account_membership_fkey` relationship metadata,
   and it does not contain `student_programme_subjects` at all. A broad schema
   drift would therefore pass the advertised CI gate.

2. **Composite-FK rollout safety is not established.** Both FKs are added as
   immediately validated constraints, with no `NOT VALID`/`VALIDATE` strategy,
   preflight orphan check, or lock/maintenance plan. Existing `enrolments`
   have a plausible compatibility lineage through the earlier membership
   backfill and trigger, but `student_programme_subjects` has no migration-time
   backfill or database invariant proving all existing rows have a matching
   `account_memberships` row. With no local database available, the migration
   replay and existing-row validation remain unproven.

These must be resolved or explicitly addressed in the migration/CI proof before
this deep DB-isolation gate can pass. The full API type-check also retains the
builder-reported unrelated `measure-question-parse.ts` residue.
