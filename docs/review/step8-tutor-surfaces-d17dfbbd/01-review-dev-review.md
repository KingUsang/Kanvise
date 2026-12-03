# Independent review — Step 8 Tutor Starting Check retry correction

- Candidate: `d17dfbbdf99626e6717e308a2e1a734c87961803`
- Parent: `2af09fc9cb37b027c82804cd3ad0cd9a25268db6`
- Queue: `qitem-20261130223957-deb80e030d5c0fd4`
- Verdict: **PASS WITH RESIDUE**

## Source and scope verification

The exact candidate was inspected with `git show`, `git diff-tree`, and
`git show --check`. The correction changes only:

- `web/src/components/dashboard/courses/starting-check-tutor.tsx`
- `web/src/components/dashboard/courses/starting-check-tutor.test.tsx`

The source fix stores `saved.id` immediately after draft create/save and before
`sendStartingCheck`. A failed delivery therefore preserves the draft identity and
the next attempt uses the existing draft save path rather than creating a duplicate.
The added regression test asserts failed-send retry calls `saveStartingCheck` with
`check-1` and calls `createStartingCheck` exactly once.

No API, migration, unrelated product surface, or Step 9 change was introduced.
The inherited account/role and API-boundary implementation remains unchanged.

## Evidence

Builder proof reports:

- Tutor flow: 1 file / 3 tests passed;
- course integration: 1 file / 32 tests passed;
- Starting Check API: 1 file / 5 tests passed;
- `git diff --check` passed.

The exact proof also records the responsive visual attempt against named Bobbin
references. The route returned HTTP 500 because local Supabase URL/key configuration
was unavailable, so no actual candidate render or keyboard inspection was accepted.

## Residue

Web type-check timed out without diagnostics, final lint was not rerun after cleanup,
and production build, browser, staging runtime, provider, deployment, and merge gates
remain unrun. Visual acceptance is therefore still a separate pending QA gate; this
review does not claim rendered acceptance.
