# Independent review: Candidate A post-Step-5 follow-ups

**Reviewer:** `dev-review@workshop`  
**Candidate:** `53342b51e6b2d0bfeab9598c99911a1fa50ec8a5`  
**Base:** `90ee445cff985fdf1e49d505fe6bb39dfe4c6494` (`origin/staging`)  
**Scope:** seven post-Step-5 commits only; Step 6 and Step 7 excluded.  
**Verdict:** CHANGES REQUIRED

The exact commit objects were reviewed without checking out or modifying the
dirty worktree. No remote database, provider, deployment, commit, or push was
performed.

## Blocking finding

**The test-classroom route lets any Admin mutate the account owner's setup
state.** `api/src/routes/lesson-classroom.ts:201-218` documents that opening
the room ticks the setup row for the account owner, but the route is guarded
only by `staff` (`admin` or `tutor`). After creating the room, it updates
`account_onboarding_answers.classroom_checked_at` whenever
`account.role === 'admin'`; it never calls or reproduces the existing
`isAccountOwner` check in `api/src/routes/onboarding.ts:23-42`. An invited or
secondary active Admin can therefore mark the owner's account-level checklist
complete. Split room access from the owner-only completion mutation, or enforce
the same canonical owner capability before writing the timestamp, with a
negative test for a non-owner Admin.

## Other checks

- Positive: the route remains behind JWT, profile resolution, active account
  context, and admin/tutor membership-role middleware; Learners receive 403.
- Positive: the test-room provider request removes the webhook, disables
  recording, uses a 60-second empty timeout, and the route does not create
  lesson, attendance, or notification rows. The migration is additive and
  uses `ADD COLUMN IF NOT EXISTS`.
- Positive: the candidate's new UI route is static but obtains the room token
  only through the protected API; it does not contain provider credentials.
- Positive: removal of the Watch choice is bounded to the UI; the existing
  server-side Watch state remains compatible.
- Residue: builder evidence reports API focused tests 70/70 and API TypeScript
  exit 0. Web tests could not collect because the shared environment lacks
  `jsdom`; no web runtime result is claimed here.
- Residue: the provider request uses `max_participants: 2` while the UI says
  “Nobody else can join.” The bearer token is only issued by the protected API,
  but the candidate does not demonstrate a provider-level one-person admission
  invariant. Confirm this against the deployed PlugNmeet contract or reduce
  the capacity if the product promise is literal.

## Verification

- `git diff --check 90ee445cff985fdf1e49d505fe6bb39dfe4c6494 53342b51e6b2d0bfeab9598c99911a1fa50ec8a5` — clean.
- The supplied proof records API focused tests `70/70`, API `tsc --noEmit`
  exit `0`, and the web `jsdom` collection gap.
- The seven-commit scope and empty PR #91 changed-file overlap were accepted
  from the supplied boundary evidence.

Candidate A should not be accepted until the owner-only onboarding mutation is
fixed and covered by a negative authorization test. The provider capacity
question should be resolved before release as well.
