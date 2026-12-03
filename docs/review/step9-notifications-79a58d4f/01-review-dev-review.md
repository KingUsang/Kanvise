# Step 9 tutor reminder and Student notification review

**Reviewer:** dev-review@workshop  
**Date:** 2026-12-01  
**Candidate:** `79a58d4f7a42fb838dff4ac0427b00501329ab89`  
**Parent:** `917291f6012123cc9ee82dc5d05b60c30f43eea1`  
**Queue:** `qitem-20261201105022-ae5219ea3793543c`

## Verdict

**PASS WITH RESIDUE.** The exact candidate is a bounded 14-file successor and the source logic matches its stated scope. No substantive review blocker was found.

## Independently verified

- The candidate parent is exactly `917291f6`; `git show --check` and the parent-to-candidate `git diff --check` pass. The commit changes exactly 14 intended API/web source and test files, with no migration or unrelated file.
- NTF-208 is wired into the existing minute `runLessonReminders` path. The 30-minute tutor reminder is independent of student enrolment, is skipped when the assigned tutor is already in the room, and uses the existing classroom destination and email template.
- Tutor recipients use `staffIds`; `notificationRepository.resolveRecipients` verifies active `account_memberships` with Tutor/Admin roles in the selected `school_id` before loading profiles. This prevents a stale/global role from receiving the account's reminder.
- Tutor reminders explicitly pass `channelRules: { push: 'my_lesson_reminders', email: 'my_lesson_reminders' }`; they cannot accidentally read the Student SA-10 switches even though the durable event type is shared with Student reminders.
- Student Bell API responses now include related entity fields. Known event types map to existing destinations, unknown legacy types remain readable, and the empty state is the specified “You're all caught up.”
- Student notification, settings, switches, tutors, dashboard, and local Me cache keys include `useActiveAccountId()`. The API continues to enforce account context and learner membership; this change prevents cross-account cache/presentation reuse without inventing a new authorization path.
- Provider comments now distinguish provider acceptance from inbox delivery/bounce. The candidate makes no false delivered/bounced claim.

## Residue / gates not established

- Focused API/web Vitest, web typecheck/lint, and API compiler were blocked before execution by the isolated worktree's local dependency/bin permissions or absence, as documented in the builder proof.
- Browser/accessibility inspection, full build, database/pgTAP/generated-types/advisor checks, provider/runtime execution, deployment, and delivered/bounce telemetry remain unrun.
- The broader Step 9 NTF matrix remains partial. NTF-501/NTF-06 daily Admin summaries are explicitly owner-deferred and non-blocking for this candidate. Other missing/partial NTF events remain residue from the prior matrix and are not reclassified here.

No code, migration, remote database, provider, deployment, push, PR, or merge action was performed by this review.
